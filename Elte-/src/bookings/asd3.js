// Új hely: src/bookings/bookingController.js
// A te eredeti, részletes kódod alapján, kiegészítve a final_price logikával és a hiányzó részekkel.

const pool = require('../../config/db');
const logger = require('../../config/logger');
const { PAGINATION } = require('../../config/constants');
const { validateBookingRules } = require('../../services/bookingRulesValidator');
const audit = require('../../utils/auditLogger');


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
    let userGroup = 'Mindenki';
    if (userId) {
        const [users] = await connection.execute('SELECT user_group FROM users WHERE id = ?', [userId]);
        if (users.length > 0 && users[0].user_group) {
            userGroup = users[0].user_group;
        }
    }

    const durationInMillis = endTime.getTime() - startTime.getTime();
    const durationInHours = durationInMillis / (1000 * 60 * 60);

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

    if (unit.includes('óra')) {
        return Math.round(price * durationInHours);
    } else if (unit.includes('alkalom') || unit.includes('hó')) {
        return price;
    }
    
    return price;
}

// Segédfüggvény az űrlaphoz szükséges adatok lekéréséhez
async function getBookingFormData(connection) {
    const [users] = await connection.execute('SELECT id, username, fullname FROM users ORDER BY username ASC');
    const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
    const [resources] = await connection.execute(
        `SELECT r.id, r.name, r.facility_id, f.name as facility_name
         FROM resources r JOIN facilities f ON r.facility_id = f.id
         ORDER BY f.name ASC, r.name ASC`
    );
    return { users, facilities, resources };
}

// GET /admin/bookings/new
exports.showNewBookingFormAdmin = async (request, response, next) => {
    logger.info('Admin új foglalás űrlap kérése.', { adminUserId: request.user.id, context: 'AdminBookingController:showNewBookingFormAdmin' });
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
        logger.error("Hiba az admin új foglalás űrlap megjelenítésekor.", { errorMessage: error.message, stack: error.stack, context: 'AdminBookingController:showNewBookingFormAdmin' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (showNewBookingFormAdmin).", { errorMessage: e.message }); } }
    }
};

// POST /admin/bookings/new
exports.createBookingAdmin = async (request, response, next) => {
    const { user_id, resource_id, start_time_local, end_time_local, notes, status, payment_status } = request.body;
    const adminUserId = request.user.id;
    logger.info('Admin új foglalás létrehozási kísérlet.', { body: request.body, adminUserId, context: 'AdminBookingController:createBookingAdmin' });

    if (!user_id || !resource_id || !start_time_local || !end_time_local) {
        request.flash('error_msg', 'Minden mező kitöltése kötelező (Felhasználó, Erőforrás, Kezdés, Végzés).');
        let connection;
        try {
            connection = await pool.getConnection();
            const { users, facilities, resources } = await getBookingFormData(connection);
            return response.status(400).render('admin/booking_form', {
                title: 'Új Foglalás Létrehozása (Admin)', booking: null, users, facilities, resources,
                formData: request.body, isEditMode: false, current: 'bookings'
            });
        } catch (dbError) { return next(dbError); }
        finally { if (connection) { try { await connection.release(); } catch(e){ logger.error("DB connection release error (createBookingAdmin validation fail).", { errorMessage: e.message }); } } }
    }

    let connection;
    try {
        const startTimeObj = new Date(start_time_local);
        const endTimeObj = new Date(end_time_local);
        
        const bookingRuleErrors = await validateBookingRules(startTimeObj);
        if (bookingRuleErrors.length > 0) {
            bookingRuleErrors.forEach(err => request.flash('error_msg', err));
            return response.redirect('/admin/bookings/new');
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();

        const final_price = await calculateBookingPrice(connection, resource_id, user_id, startTimeObj, endTimeObj);
        if (final_price === null) {
            await connection.rollback();
            request.flash('error_msg', 'A foglaláshoz nem található érvényes ár. Kérjük, ellenőrizze az árbeállításokat.');
            return response.redirect('/admin/bookings/new');
        }

        const [overlappingBookings] = await connection.execute(
            `SELECT id FROM bookings WHERE resource_id = ? AND status != 'cancelled' AND start_time < ? AND end_time > ? LIMIT 1 FOR UPDATE`,
            [resource_id, endTimeObj, startTimeObj]
        );
        if (overlappingBookings.length > 0) {
            await connection.rollback();
            request.flash('error_msg', 'A kiválasztott időpont már foglalt.');
            return response.redirect('/admin/bookings/new');
        }

        const paymentDeadline = new Date(startTimeObj.getTime() - (24 * 60 * 60 * 1000));

        const [result] = await connection.execute(
            `INSERT INTO bookings (user_id, resource_id, start_time, end_time, status, payment_status, payment_deadline, notes, created_by, final_price, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [user_id, resource_id, startTimeObj, endTimeObj, status || 'confirmed', payment_status || 'pending_payment', paymentDeadline, notes || null, adminUserId, final_price]
        );
        
        await connection.commit();
        
        audit.log(adminUserId, 'create', 'booking', result.insertId, `Admin új foglalást hozott létre. Ár: ${final_price} Ft`, request.ip);
        
        request.flash('success_msg', `Foglalás (ID: ${result.insertId}) sikeresen létrehozva ${final_price} Ft értékben.`);
        response.redirect('/admin/bookings');

    } catch (error) {
        if (connection) await connection.rollback();
        logger.error("Hiba az admin foglalás létrehozásakor.", { errorMessage: error.message, stack: error.stack, context: 'AdminBookingController:createBookingAdmin' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (createBookingAdmin).", { errorMessage: e.message }); } }
    }
};

// GET /admin/bookings/edit/:id
exports.showEditBookingFormAdmin = async (request, response, next) => {
    const bookingId = request.params.id;
    logger.info(`Admin foglalás szerkesztő űrlap kérése (ID: ${bookingId}).`, { adminUserId: request.user.id, context: 'AdminBookingController:showEditBookingFormAdmin' });
    let connection;
    try {
        connection = await pool.getConnection();
        const { users, facilities, resources } = await getBookingFormData(connection);
        const [bookingRows] = await connection.execute('SELECT * FROM bookings WHERE id = ?', [bookingId]);

        if (bookingRows.length === 0) {
            request.flash('error_msg', 'A szerkesztendő foglalás nem található.');
            return response.redirect('/admin/bookings');
        }
        const booking = bookingRows[0];
        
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
        logger.error(`Hiba az admin foglalás szerkesztő űrlap megjelenítésekor (ID: ${bookingId}).`, { errorMessage: error.message, stack: error.stack, context: 'AdminBookingController:showEditBookingFormAdmin' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (showEditBookingFormAdmin).", { errorMessage: e.message }); } }
    }
};

// POST /admin/bookings/edit/:id
exports.updateBookingAdmin = async (request, response, next) => {
    const bookingId = request.params.id;
    const { user_id, resource_id, start_time_local, end_time_local, notes, status, payment_status } = request.body;
    const adminUserId = request.user.id;
    logger.info(`Admin foglalás frissítési kísérlet (ID: ${bookingId}).`, { body: request.body, adminUserId, context: 'AdminBookingController:updateBookingAdmin' });

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        const startTimeObj = new Date(start_time_local);
        const endTimeObj = new Date(end_time_local);

        const final_price = await calculateBookingPrice(connection, resource_id, user_id, startTimeObj, endTimeObj);
        if (final_price === null) {
            await connection.rollback();
            request.flash('error_msg', 'A foglaláshoz nem található érvényes ár. Kérjük, ellenőrizze az árbeállításokat.');
            return response.redirect(`/admin/bookings/edit/${bookingId}`);
        }

        const [overlappingBookings] = await connection.execute(
            `SELECT id FROM bookings WHERE resource_id = ? AND id != ? AND status != 'cancelled' AND start_time < ? AND end_time > ? LIMIT 1 FOR UPDATE`,
            [resource_id, bookingId, endTimeObj, startTimeObj]
        );
        if (overlappingBookings.length > 0) {
            await connection.rollback();
            request.flash('error_msg', 'A kiválasztott új időpont ütközik egy másik foglalással.');
            return response.redirect(`/admin/bookings/edit/${bookingId}`);
        }

        const newPaymentDeadline = new Date(startTimeObj.getTime() - (24 * 60 * 60 * 1000));
        
        await connection.execute(
            `UPDATE bookings SET 
                user_id = ?, resource_id = ?, start_time = ?, end_time = ?, 
                status = ?, payment_status = ?, payment_deadline = ?, notes = ?, 
                updated_by = ?, final_price = ?, updated_at = NOW() 
             WHERE id = ?`,
            [user_id, resource_id, startTimeObj, endTimeObj,
             status, payment_status, newPaymentDeadline, notes || null,
             adminUserId, final_price, bookingId]
        );

        await connection.commit();
        
        audit.log(adminUserId, 'update', 'booking', bookingId, `Admin frissítette a foglalást. Új ár: ${final_price} Ft`, request.ip);
        
        request.flash('success_msg', `Foglalás (ID: ${bookingId}) sikeresen frissítve. Új ár: ${final_price} Ft.`);
        response.redirect('/admin/bookings');

    } catch (error) {
        if (connection) await connection.rollback();
        logger.error(`Hiba az admin foglalás frissítésekor (ID: ${bookingId}).`, { errorMessage: error.message, stack: error.stack, context: 'AdminBookingController:updateBookingAdmin' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (updateBookingAdmin).", { errorMessage: e.message }); } }
    }
};

// GET /admin/bookings - Foglalások listázása
exports.listBookings = async (request, response, next) => {
    logger.info('Admin foglalások listázása kérés érkezett.', { filters: request.query, adminUserId: request.user.id, context: 'AdminBookingController:listBookings' });
    
    const page = parseInt(request.query.page) || 1;
    const itemsPerPage = PAGINATION.ADMIN_BOOKINGS;
    const offset = (page - 1) * itemsPerPage;
    const { facility, resource, user, status, payment_status, start_date, end_date } = request.query;
    
    let connection;
    try {
        connection = await pool.getConnection();
        
        const [facilitiesData] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        const [resourcesData] = await connection.execute(
            `SELECT r.id, r.name, f.name as facility_name FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id ORDER BY f.name ASC, r.name ASC`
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
        
        const countSql = `SELECT COUNT(b.id) as total FROM bookings b LEFT JOIN users u ON b.user_id = u.id LEFT JOIN resources r ON b.resource_id = r.id LEFT JOIN facilities f ON r.facility_id = f.id ${whereClause}`;
        const [totalResult] = await connection.execute(countSql, queryParams);
        const totalItems = totalResult[0].total;
        const totalPages = Math.ceil(totalItems / itemsPerPage);

        const bookingsSql = `
            SELECT b.id, b.start_time, b.end_time, b.status, b.payment_status, b.created_at, b.final_price,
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
        const [filteredBookings] = await connection.execute(bookingsSql, [...queryParams, itemsPerPage, offset]);
        
        response.render('admin/bookings', {
            title: 'Foglalások Kezelése',
            bookings: filteredBookings,
            facilities: facilitiesData,
            resources: resourcesData, 
            users: usersData,
            activeFilters: request.query,
            totalPages: totalPages,
            currentPage: page,
            current: 'bookings'
        });
    } catch (error) {
        logger.error("Hiba az admin foglalások lekérdezésekor/szűrésekor.", { errorMessage: error.message, stack: error.stack, filters: request.query, context: 'AdminBookingController:listBookings' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (listBookings).", { errorMessage: e.message }); } }
    }
};

// GET /admin/bookings/details/:id
exports.showBookingDetails = async (request, response, next) => {
    const bookingId = request.params.id;
    logger.info(`Részletek kérése a foglaláshoz (Admin).`, { bookingId, adminUserId: request.user.id, context: 'AdminBookingController:showBookingDetails' });

    let connection;
    try {
        connection = await pool.getConnection();
        const sql = `
            SELECT 
                b.*, 
                u.username, u.fullname as user_fullname, u.email as user_email,
                r.name as resource_name, r.type as resource_type,
                f.name as facility_name, f.address as facility_address
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            LEFT JOIN resources r ON b.resource_id = r.id
            LEFT JOIN facilities f ON r.facility_id = f.id
            WHERE b.id = ? LIMIT 1
        `;
        const [bookingRows] = await connection.execute(sql, [bookingId]);

        if (bookingRows.length === 0) {
            request.flash('error_msg', 'A keresett foglalás nem található.');
            return response.redirect('/admin/bookings');
        }
        
        response.render('admin/booking_details', {
            title: `Foglalás Részletei (ID: ${bookingRows[0].id})`,
            booking: bookingRows[0],
            current: 'bookings'
        });
    } catch (error) {
        logger.error(`Hiba a foglalás (ID: ${bookingId}) részleteinek lekérdezésekor admin által.`, { errorMessage: error.message, stack: error.stack, context: 'AdminBookingController:showBookingDetails' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (showBookingDetails).", { errorMessage: e.message }); } }
    }
};

// POST /admin/bookings/cancel/:id
exports.cancelBooking = async (request, response, next) => {
    const bookingId = request.params.id;
    const adminUserId = request.user.id;
    logger.info(`Foglalás lemondása kérés admin által.`, { adminUserId, bookingId, context: 'AdminBookingController:cancelBooking' });
    
    let connection;
    try {
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            "UPDATE bookings SET status = 'cancelled', updated_by = ?, updated_at = NOW() WHERE id = ?", [adminUserId, bookingId]
        );
        if (result.affectedRows > 0) {
            audit.log(adminUserId, 'cancel', 'booking', bookingId, 'Admin lemondta a foglalást.', request.ip);
            request.flash('success_msg', `A(z) ${bookingId} ID-jú foglalás sikeresen lemondva.`);
        } else {
            request.flash('error_msg', 'A lemondandó foglalás nem található.');
        }
        response.redirect('/admin/bookings');
    } catch (error) {
        logger.error(`Hiba foglalás lemondásakor (ID: ${bookingId}).`, { errorMessage: error.message, stack: error.stack, adminUserId });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (cancelBooking).", { errorMessage: e.message }); } }
    }
};

// POST /admin/bookings/delete/:id
exports.deleteBooking = async (request, response, next) => {
    const bookingId = request.params.id;
    const adminUserId = request.user.id;
    logger.info(`Foglalás VÉGLEGES törlése kérés admin által.`, { adminUserId, bookingId, context: 'AdminBookingController:deleteBooking' });

    let connection;
    try {
        connection = await pool.getConnection();
        const [result] = await connection.execute("DELETE FROM bookings WHERE id = ?", [bookingId]);
        if (result.affectedRows > 0) {
            audit.log(adminUserId, 'delete', 'booking', bookingId, 'Admin VÉGLEG törölte a foglalást.', request.ip);
            request.flash('success_msg', `A(z) ${bookingId} ID-jú foglalás véglegesen törölve.`);
        } else {
            request.flash('error_msg', 'A törlendő foglalás nem található.');
        }
        response.redirect('/admin/bookings');
    } catch (error) {
        logger.error(`Hiba foglalás törlésekor (ID: ${bookingId}).`, { errorMessage: error.message, stack: error.stack, adminUserId });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (deleteBooking).", { errorMessage: e.message }); } }
    }
};

// POST /admin/bookings/markaspaid/:id
exports.markBookingAsPaid = async (request, response, next) => {
    const bookingId = request.params.id;
    const adminUserId = request.user.id;
    logger.info(`Admin (ID: ${adminUserId}) fizetettnek jelöli a foglalást (ID: ${bookingId}).`, { context: 'AdminBookingController:markBookingAsPaid' });

    let connection;
    try {
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            "UPDATE bookings SET payment_status = 'paid', paid_at = NOW(), updated_by = ?, updated_at = NOW() WHERE id = ?", [adminUserId, bookingId]
        );
        if (result.affectedRows > 0) {
            audit.log(adminUserId, 'update_payment', 'booking', bookingId, 'Admin fizetettnek jelölte.', request.ip);
            request.flash('success_msg', `A(z) ${bookingId} ID-jú foglalás sikeresen fizetettnek jelölve.`);
        } else {
            request.flash('error_msg', 'A foglalás nem található.');
        }
        response.redirect(request.headers.referer || `/admin/bookings/details/${bookingId}`);
    } catch (error) {
        logger.error(`Hiba a foglalás fizetettnek jelölésekor (ID: ${bookingId}).`, { errorMessage: error.message, stack: error.stack, adminUserId });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (markBookingAsPaid).", { errorMessage: e.message }); } }
    }
};

