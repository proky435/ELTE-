// controllers/admin/bookingController.js
const pool = require('../../config/db');
const logger = require('../../config/logger');
const { PAGINATION } = require('../../config/constants');
const { formatServerDateTime } = require('../../utils/dateTimeHelpers');
const { isWithinBusinessHours, BUSINESS_HOURS } = require('../../utils/businessHours');
const { validateBookingRules } = require('../../services/bookingRulesValidator');
const { auditLog } = require('../../utils/auditLogger');

/**
 * Kiszámítja egy foglalás végleges árát az erőforrás, felhasználó és időtartam alapján.
 * @param {object} connection - Adatbázis kapcsolat.
 * @param {number} resourceId - A lefoglalt erőforrás ID-ja.
 * @param {number} userId - A foglaló felhasználó ID-ja.
 * @param {Date} startTime - A foglalás kezdő időpontja.
 * @param {Date} endTime - A foglalás befejező időpontja.
 * @returns {Promise<number|null>} A kiszámított végleges ár, vagy null, ha nem található ár.
 */
async function calculateBookingPrice(connection, resourceId, userId, startTime, endTime) {
    try {
        // 1. Felhasználói csoport lekérdezése
        let userGroup = 'Mindenki';
        if (userId) {
            const [users] = await connection.execute('SELECT user_group FROM users WHERE id = ?', [userId]);
            if (users.length > 0 && users[0].user_group) {
                userGroup = users[0].user_group;
            }
        }

        // 2. Időtartam kiszámítása órában
        const durationInMillis = endTime.getTime() - startTime.getTime();
        const durationInHours = durationInMillis / (1000 * 60 * 60);

        // 3. Megfelelő ár lekérdezése
        const priceQuery = `
            SELECT price, unit FROM prices 
            WHERE resource_id = ? AND user_group IN (?, 'Mindenki')
            ORDER BY FIELD(user_group, ?, 'Mindenki') 
            LIMIT 1
        `;
        const [prices] = await connection.execute(priceQuery, [resourceId, userGroup, userGroup]);

        if (prices.length === 0) {
            logger.warn(`Nem található ár a resourceId: ${resourceId}, userGroup: ${userGroup} pároshoz.`);
            return null;
        }

        const { price, unit } = prices[0];

        // 4. Végleges ár kiszámítása az egység alapján
        if (unit.includes('óra')) {
            return Math.round(price * durationInHours);
        } else if (unit.includes('alkalom')) {
            return price;
        }
        
        return price;
    } catch (error) {
        logger.error('Hiba az ár számításakor:', {
            error: error.message,
            resourceId,
            userId,
            context: 'calculateBookingPrice'
        });
        return null;
    }
}

// Segédfüggvény az űrlaphoz szükséges adatok lekéréséhez
async function getBookingFormData(connection) {
    try {
        const [users] = await connection.execute('SELECT id, username, fullname FROM users ORDER BY username ASC');
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        const [resources] = await connection.execute(
            `SELECT r.id, r.name, r.facility_id, f.name as facility_name
             FROM resources r JOIN facilities f ON r.facility_id = f.id
             ORDER BY f.name ASC, r.name ASC`
        );
        return { users, facilities, resources };
    } catch (error) {
        logger.error('Hiba az űrlap adatok lekérdezésekor:', {
            error: error.message,
            context: 'getBookingFormData'
        });
        throw error;
    }
}

// GET /admin/bookings/new - Új foglalás űrlap megjelenítése adminnak
exports.showNewBookingFormAdmin = async (request, response, next) => {
    logger.info('Admin új foglalás űrlap kérése.', { 
        adminUserId: request.session.userId, 
        context: 'AdminBookingController:showNewBookingFormAdmin' 
    });
    
    let connection;
    try {
        connection = await pool.getConnection();
        const { users, facilities, resources } = await getBookingFormData(connection);

        response.render('admin/booking_form', {
            title: 'Új Foglalás Létrehozása (Admin)',
            booking: null,
            users,
            facilities,
            resources,
            formData: {},
            isEditMode: false,
            current: 'bookings'
        });
    } catch (error) {
        logger.error("Hiba az admin új foglalás űrlap megjelenítésekor.", { 
            errorMessage: error.message, 
            stack: error.stack, 
            context: 'AdminBookingController:showNewBookingFormAdmin' 
        });
        next(error);
    } finally {
        if (connection) { 
            try { 
                await connection.release(); 
            } catch (e) { 
                logger.error("DB connection release error.", { 
                    errorMessage: e.message, 
                    context: 'showNewBookingFormAdmin' 
                }); 
            } 
        }
    }
};

// POST /admin/bookings/new - Új foglalás létrehozása admin által
exports.createBookingAdmin = async (request, response, next) => {
    const { user_id, resource_id, start_time_local, end_time_local, notes, status, payment_status } = request.body;
    const adminUserId = request.session.userId;
    
    logger.info('Admin új foglalás létrehozási kísérlet.', { 
        body: request.body, 
        adminUserId, 
        context: 'AdminBookingController:createBookingAdmin' 
    });

    // Validáció
    if (!user_id || !resource_id || !start_time_local || !end_time_local) {
        request.flash('error_msg', 'Minden mező kitöltése kötelező (Felhasználó, Erőforrás, Kezdés, Végzés).');
        
        let connection;
        try {
            connection = await pool.getConnection();
            const { users, facilities, resources } = await getBookingFormData(connection);
            return response.status(400).render('admin/booking_form', {
                title: 'Új Foglalás Létrehozása (Admin)', 
                booking: null, 
                users, 
                facilities, 
                resources,
                formData: request.body, 
                isEditMode: false, 
                current: 'bookings'
            });
        } catch (dbError) { 
            return next(dbError); 
        } finally { 
            if (connection) { 
                try { 
                    await connection.release(); 
                } catch(e) {
                    logger.error("DB connection release error.", { 
                        errorMessage: e.message, 
                        context: 'createBookingAdmin-validation' 
                    }); 
                } 
            } 
        }
    }

    let startTimeObj, endTimeObj;
    try {
        startTimeObj = new Date(start_time_local);
        endTimeObj = new Date(end_time_local);
        
        if (isNaN(startTimeObj.getTime()) || isNaN(endTimeObj.getTime())) {
            throw new Error('Érvénytelen dátum formátum.');
        }
        if (startTimeObj >= endTimeObj) {
            throw new Error('A kezdés nem lehet későbbi vagy azonos a végével.');
        }

        // Foglalási szabályok validálása
        const bookingRuleErrors = await validateBookingRules(startTimeObj);
        if (bookingRuleErrors.length > 0) {
            bookingRuleErrors.forEach(err => request.flash('error_msg', err));
            return response.redirect('/admin/bookings/new');
        }
    } catch (e) {
        request.flash('error_msg', `Dátum validációs hiba: ${e.message}`);
        return response.redirect('/admin/bookings/new');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Ütközésellenőrzés
        const [overlappingBookings] = await connection.execute(
            `SELECT id FROM bookings 
             WHERE resource_id = ? AND status != 'cancelled' 
             AND start_time < ? AND end_time > ? 
             LIMIT 1 FOR UPDATE`,
            [resource_id, endTimeObj.toISOString(), startTimeObj.toISOString()]
        );
        
        if (overlappingBookings.length > 0) {
            await connection.rollback();
            request.flash('error', 'A kiválasztott időpont már foglalt vagy ütközik egy másik foglalással.');
            return response.redirect('/admin/bookings/new');
        }

        // Ár számítása a calculateBookingPrice függvénnyel
        const calculatedPrice = await calculateBookingPrice(connection, resource_id, user_id, startTimeObj, endTimeObj);
        
        const paymentDeadline = new Date(startTimeObj.getTime() - (24 * 60 * 60 * 1000));

        const [result] = await connection.execute(
            `INSERT INTO bookings (
                user_id, resource_id, start_time, end_time, status, 
                payment_status, payment_deadline, notes, created_by, 
                calculated_price, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [
                user_id, 
                resource_id, 
                startTimeObj.toISOString(), 
                endTimeObj.toISOString(), 
                status || 'confirmed', 
                payment_status || 'pending_payment', 
                paymentDeadline.toISOString(), 
                notes || null, 
                adminUserId,
                calculatedPrice
            ]
        );
        
        await connection.commit();
        
        logger.info(`Admin (ID: ${adminUserId}) új foglalást hozott létre (ID: ${result.insertId}).`, { 
            context: 'AdminBookingController:createBookingAdmin' 
        });
        
        request.flash('success', `Foglalás (ID: ${result.insertId}) sikeresen létrehozva. Számított ár: ${calculatedPrice || 'N/A'} Ft`);
        response.redirect('/admin/bookings');

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                logger.error("Rollback hiba:", { 
                    errorMessage: rollbackError.message, 
                    context: 'createBookingAdmin' 
                });
            }
        }
        logger.error("Hiba az admin foglalás létrehozásakor.", { 
            errorMessage: error.message, 
            stack: error.stack, 
            context: 'AdminBookingController:createBookingAdmin' 
        });
        next(error);
    } finally {
        if (connection) { 
            try { 
                await connection.release(); 
            } catch (e) { 
                logger.error("DB connection release error.", { 
                    errorMessage: e.message, 
                    context: 'createBookingAdmin' 
                }); 
            } 
        }
    }
};

// GET /admin/bookings/edit/:id
exports.showEditBookingFormAdmin = async (request, response, next) => {
    const bookingId = request.params.id;
    logger.info(`Admin foglalás szerkesztő űrlap kérése (ID: ${bookingId}).`, { 
        adminUserId: request.session.userId, 
        context: 'AdminBookingController:showEditBookingFormAdmin' 
    });
    
    let connection;
    try {
        connection = await pool.getConnection();
        const { users, facilities, resources } = await getBookingFormData(connection);
        const [bookingRows] = await connection.execute('SELECT * FROM bookings WHERE id = ?', [bookingId]);

        if (bookingRows.length === 0) {
            request.flash('error', 'A szerkesztendő foglalás nem található.');
            return response.redirect('/admin/bookings');
        }
        
        const booking = bookingRows[0];
        
        // Datetime-local input formátumhoz
        const toLocalISOStringForInput = (dateStr) => {
            if (!dateStr) return '';
            const d = new Date(dateStr);
            const offset = d.getTimezoneOffset();
            const localDate = new Date(d.getTime() - (offset * 60000));
            return localDate.toISOString().slice(0,16);
        };

        booking.start_time_local = toLocalISOStringForInput(booking.start_time);
        booking.end_time_local = toLocalISOStringForInput(booking.end_time);

        response.render('admin/booking_form', {
            title: `Foglalás Szerkesztése (ID: ${booking.id})`,
            booking: booking,
            users,
            facilities,
            resources,
            formData: booking,
            isEditMode: true,
            current: 'bookings'
        });
    } catch (error) {
        logger.error(`Hiba az admin foglalás szerkesztő űrlap megjelenítésekor (ID: ${bookingId}).`, { 
            errorMessage: error.message, 
            stack: error.stack, 
            context: 'AdminBookingController:showEditBookingFormAdmin' 
        });
        next(error);
    } finally {
        if (connection) { 
            try { 
                await connection.release(); 
            } catch (e) { 
                logger.error("DB connection release error.", { 
                    errorMessage: e.message, 
                    context: 'showEditBookingFormAdmin' 
                }); 
            } 
        }
    }
};

// POST /admin/bookings/edit/:id
exports.updateBookingAdmin = async (request, response, next) => {
    const bookingId = request.params.id;
    const { user_id, resource_id, start_time_local, end_time_local, notes, status, payment_status } = request.body;
    const adminUserId = request.session.userId;
    
    logger.info(`Admin foglalás frissítési kísérlet (ID: ${bookingId}).`, { 
        body: request.body, 
        adminUserId, 
        context: 'AdminBookingController:updateBookingAdmin' 
    });

    let startTimeObj, endTimeObj;
    try {
        startTimeObj = new Date(start_time_local);
        endTimeObj = new Date(end_time_local);
        
        if (isNaN(startTimeObj.getTime()) || isNaN(endTimeObj.getTime())) {
            throw new Error('Érvénytelen dátum formátum.');
        }
        if (startTimeObj >= endTimeObj) {
            throw new Error('A kezdés nem lehet későbbi vagy azonos a végével.');
        }
    } catch (e) {
        request.flash('error', `Dátum validációs hiba: ${e.message}`);
        return response.redirect(`/admin/bookings/edit/${bookingId}`);
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Ütközésellenőrzés (kivéve a jelenlegi foglalást)
        const [overlappingBookings] = await connection.execute(
            `SELECT id FROM bookings 
             WHERE resource_id = ? AND id != ? AND status != 'cancelled' 
             AND start_time < ? AND end_time > ? 
             LIMIT 1 FOR UPDATE`,
            [resource_id, bookingId, endTimeObj.toISOString(), startTimeObj.toISOString()]
        );
        
        if (overlappingBookings.length > 0) {
            await connection.rollback();
            request.flash('error', 'A kiválasztott új időpont ütközik egy másik foglalással.');
            return response.redirect(`/admin/bookings/edit/${bookingId}`);
        }

        // Ár újraszámítása
        const calculatedPrice = await calculateBookingPrice(connection, resource_id, user_id, startTimeObj, endTimeObj);
        
        const newPaymentDeadline = new Date(startTimeObj.getTime() - (24 * 60 * 60 * 1000));
        let paidAtValue = null;
        
        if (payment_status === 'paid' && !request.body.paid_at_current) {
            paidAtValue = new Date().toISOString();
        } else if (payment_status === 'paid' && request.body.paid_at_current) {
            paidAtValue = new Date(request.body.paid_at_current).toISOString();
        }

        const [result] = await connection.execute(
            `UPDATE bookings SET 
                user_id = ?, resource_id = ?, start_time = ?, end_time = ?, 
                status = ?, payment_status = ?, payment_deadline = ?, paid_at = ?, 
                notes = ?, calculated_price = ?, updated_by = ?, updated_at = NOW() 
             WHERE id = ?`,
            [
                user_id, resource_id, startTimeObj.toISOString(), endTimeObj.toISOString(),
                status, payment_status, newPaymentDeadline.toISOString(), paidAtValue, 
                notes || null, calculatedPrice, adminUserId, bookingId
            ]
        );

        if (result.affectedRows === 0) {
            await connection.rollback();
            request.flash('error', 'A foglalás frissítése sikertelen (nem található).');
            return response.redirect('/admin/bookings');
        }

        await connection.commit();
        
        logger.info(`Admin (ID: ${adminUserId}) frissítette a foglalást (ID: ${bookingId}).`, { 
            context: 'AdminBookingController:updateBookingAdmin' 
        });
        
        request.flash('success', `Foglalás (ID: ${bookingId}) sikeresen frissítve. Új ár: ${calculatedPrice || 'N/A'} Ft`);
        response.redirect('/admin/bookings');

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                logger.error("Rollback hiba:", { 
                    errorMessage: rollbackError.message, 
                    context: 'updateBookingAdmin' 
                });
            }
        }
        logger.error(`Hiba az admin foglalás frissítésekor (ID: ${bookingId}).`, { 
            errorMessage: error.message, 
            stack: error.stack, 
            context: 'AdminBookingController:updateBookingAdmin' 
        });
        next(error);
    } finally {
        if (connection) { 
            try { 
                await connection.release(); 
            } catch (e) { 
                logger.error("DB connection release error.", { 
                    errorMessage: e.message, 
                    context: 'updateBookingAdmin' 
                }); 
            } 
        }
    }
};

// GET /admin/bookings - Foglalások listázása (SZŰRŐKKEL)
exports.listBookings = async (request, response, next) => {
    logger.info('Admin foglalások listázása kérés érkezett.', { 
        filters: request.query, 
        adminUserId: request.session.userId,
        context: 'AdminBookingController:listBookings' 
    });
    
    const page = parseInt(request.query.page) || 1;
    const itemsPerPage = PAGINATION.ADMIN_BOOKINGS;
    const offset = (page - 1) * itemsPerPage;

    const { facility, resource, user, status, payment_status, start_date, end_date } = request.query;
    let connection;
    try {
        connection = await pool.getConnection();
        
        const [facilitiesData] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        const [resourcesData] = await connection.execute(
            `SELECT r.id, r.name, f.name as facility_name 
             FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id 
             ORDER BY f.name ASC, r.name ASC`
        );
        const [usersData] = await connection.execute('SELECT id, username FROM users ORDER BY username ASC');

        let whereClause = ' WHERE 1=1 ';
        const queryParams = [];

        if (facility) { whereClause += ` AND f.id = ?`; queryParams.push(facility); }
        if (resource) { whereClause += ` AND r.id = ?`; queryParams.push(resource); }
        if (user) { whereClause += ` AND u.id = ?`; queryParams.push(user); }
        if (status) { whereClause += ` AND b.status = ?`; queryParams.push(status); }
        if (payment_status) { whereClause += ` AND b.payment_status = ?`; queryParams.push(payment_status); }
        if (start_date) { whereClause += ` AND DATE(b.end_time) >= ?`; queryParams.push(start_date); }
        if (end_date) { whereClause += ` AND DATE(b.start_time) <= ?`; queryParams.push(end_date); }
        
        const countSql = `
            SELECT COUNT(b.id) as total 
            FROM bookings b 
            LEFT JOIN users u ON b.user_id = u.id 
            LEFT JOIN resources r ON b.resource_id = r.id 
            LEFT JOIN facilities f ON r.facility_id = f.id 
            ${whereClause}
        `;
        const [totalResult] = await connection.execute(countSql, queryParams);
        const totalItems = totalResult[0].total;
        const totalPages = Math.ceil(totalItems / itemsPerPage);
        const currentPageNum = page;

        const bookingsSql = `
            SELECT b.id, b.start_time, b.end_time, b.status, b.payment_status, 
                   b.created_at, b.calculated_price,
                   u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, r.id as resource_id, 
                   f.name as facility_name, f.id as facility_id 
            FROM bookings b 
            LEFT JOIN users u ON b.user_id = u.id 
            LEFT JOIN resources r ON b.resource_id = r.id 
            LEFT JOIN facilities f ON r.facility_id = f.id 
            ${whereClause}
            ORDER BY b.start_time DESC 
            LIMIT ? OFFSET ?
        `;
        const bookingsParamsWithLimit = [...queryParams, itemsPerPage, offset];
        const [filteredBookings] = await connection.execute(bookingsSql, bookingsParamsWithLimit);
        
        const activeFilters = { facility, resource, user, status, payment_status, start_date, end_date };

        response.render('admin/bookings', {
            title: 'Foglalások Kezelése',
            bookings: filteredBookings,
            facilities: facilitiesData,
            resources: resourcesData, 
            users: usersData,
            activeFilters: activeFilters,
            totalPages: totalPages,
            currentPage: currentPageNum,
            current: 'bookings'
        });
    } catch (error) {
        logger.error("Hiba az admin foglalások lekérdezésekor/szűrésekor.", { 
            errorMessage: error.message, 
            stack: error.stack, 
            filters: request.query,
            context: 'AdminBookingController:listBookings' 
        });
        next(error);
    } finally {
        if (connection) { 
            try { 
                await connection.release(); 
            } catch (e) { 
                logger.error("DB connection release error (listBookings).", { 
                    errorMessage: e.message, 
                    context: 'AdminBookingController:listBookings' 
                }); 
            } 
        }
    }
};

// POST /admin/bookings/cancel/:id - Foglalás Lemondása (Admin)
exports.cancelBooking = async (request, response, next) => {
    const bookingId = request.params.id;
    const adminUserId = request.session.userId;
    
    logger.info(`Foglalás lemondása kérés admin által.`, { 
        adminUserId, 
        bookingId, 
        context: 'AdminBookingController:cancelBooking' 
    });

    if (isNaN(parseInt(bookingId))) { 
        request.flash('error', 'Érvénytelen foglalás azonosító.');
        return response.status(400).redirect('/admin/bookings'); 
    }
    
    let connection;
    try {
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            "UPDATE bookings SET status = 'cancelled', updated_at = NOW(), updated_by = ? WHERE id = ?", 
            [adminUserId, bookingId]
        );
        
        if (result.affectedRows > 0) {
            logger.info(`Foglalás (ID: ${bookingId}) sikeresen lemondva admin által (Admin ID: ${adminUserId}).`, { 
                context: 'AdminBookingController:cancelBooking' 
            });
            request.flash('success', `A(z) ${bookingId} ID-jú foglalás sikeresen lemondva.`);
            response.redirect('/admin/bookings');
        } else {
            logger.warn(`Nem található lemondandó foglalás (ID: ${bookingId}) admin általi lemondáshoz.`, { 
                context: 'AdminBookingController:cancelBooking' 
            });
            request.flash('error', 'A lemondandó foglalás nem található, vagy a lemondás sikertelen.');
            response.status(404).redirect('/admin/bookings');
        }
    } catch (error) {
        logger.error(`Hiba foglalás lemondásakor admin által (Booking ID: ${bookingId}).`, { 
            errorMessage: error.message, 
            stack: error.stack, 
            adminUserId,
            context: 'AdminBookingController:cancelBooking' 
        });
        next(error);
    } finally {
        if (connection) { 
            try { 
                await connection.release(); 
            } catch (e) { 
                logger.error("DB connection release error (cancelBooking).", { 
                    errorMessage: e.message, 
                    context: 'AdminBookingController:cancelBooking' 
                }); 
            } 
        }
    }
};

// POST /admin/bookings/delete/:id - Foglalás VÉGLEGES Törlése (Admin)
exports.deleteBooking = async (request, response, next) => {
    const bookingId = request.params.id;
    const adminUserId = request.session.userId;
    
    logger.info(`Foglalás VÉGLEGES törlése kérés admin által.`, { 
        adminUserId, 
        bookingId, 
        context: 'AdminBookingController:deleteBooking' 
    });

    if (isNaN(parseInt(bookingId))) { 
        request.flash('error', 'Érvénytelen foglalás azonosító.');
        return response.status(400).redirect('/admin/bookings'); 
    }
    
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        
        // Audit log készítése törlés előtt
        const [bookingData] = await connection.execute(
            "SELECT * FROM bookings WHERE id = ?", 
            [bookingId]
        );
        
        const [result] = await connection.execute("DELETE FROM bookings WHERE id = ?", [bookingId]);
        
        if (result.affectedRows > 0) {
            await connection.commit();
            
            logger.info(`Foglalás (ID: ${bookingId}) VÉGLEG törölve admin által (Admin ID: ${adminUserId}).`, { 
                context: 'AdminBookingController:deleteBooking' 
            });
            request.flash('success', `A(z) ${bookingId} ID-jú foglalás véglegesen törölve.`);
            response.redirect('/admin/bookings');
        } else {
            await connection.rollback();
            logger.warn(`Nem található végleg törlendő foglalás (ID: ${bookingId}) admin általi törléshez.`, { 
                context: 'AdminBookingController:deleteBooking' 
            });
            request.flash('error', 'A törlendő foglalás nem található, vagy a törlés sikertelen.');
            response.status(404).redirect('/admin/bookings');
        }
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                logger.error("Rollback hiba:", { 
                    errorMessage: rollbackError.message, 
                    context: 'deleteBooking' 
                });
            }
        }
        logger.error(`Hiba foglalás VÉGLEGES törlésekor admin által (Booking ID: ${bookingId}).`, { 
            errorMessage: error.message, 
            stack: error.stack, 
            adminUserId,
            context: 'AdminBookingController:deleteBooking' 
        });
        next(error);
    } finally {
        if (connection) { 
            try { 
                await connection.release(); 
            } catch (e) { 
                logger.error("DB connection release error (deleteBooking).", { 
                    errorMessage: e.message, 
                    context: 'AdminBookingController:deleteBooking' 
                }); 
            } 
        }
    }
};

// GET /admin/bookings/details/:id - Foglalás Részletező Oldal (Admin)
exports.showBookingDetails = async (request, response, next) => {
    const bookingId = request.params.id;
    
    logger.info(`Részletek kérése a foglalás