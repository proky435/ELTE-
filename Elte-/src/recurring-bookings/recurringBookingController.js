// controllers/admin/recurringBookingController.js
const pool = require('../../config/db');
const logger = require('../../config/logger');
const { auditLog } = require('../../utils/auditLogger');
const validator = require('validator');

// Segédfüggvény a régi foglalási alkalmak törléséhez újragenerálás előtt
async function deleteExistingBookingInstances(connection, seriesId) {
    const [result] = await connection.execute(
        'DELETE FROM bookings WHERE recurring_booking_series_id = ?',
        [seriesId]
    );
    return result.affectedRows;
}

// Segédfüggvény a foglalási alkalmak automatikus generálásához
async function generateBookingInstancesForSeries(connection, seriesId, adminUserId, regenerate = false) {
    // Ha újragenerálás, töröljük a régi alkalmakat
    if (regenerate) {
        const deletedCount = await deleteExistingBookingInstances(connection, seriesId);
        logger.info(`Újragenerálás: ${deletedCount} régi foglalási alkalom törölve sorozatból (ID: ${seriesId}).`);
    }
    const [seriesRows] = await connection.execute('SELECT * FROM recurring_booking_series WHERE id = ?', [seriesId]);
    if (seriesRows.length === 0) return;
    
    const series = seriesRows[0];
    const seriesStartDateObj = new Date(series.series_start_date);
    const seriesEndDateObj = new Date(series.series_end_date);
    seriesEndDateObj.setHours(23, 59, 59, 999);
    
    // Első megfelelő nap megkeresése a sorozat kezdő dátumától
    let currentIterationDate = new Date(seriesStartDateObj);
    const targetDayOfWeek = parseInt(series.day_of_week);
    
    // Ha a kezdő dátum nem a megfelelő hét napjára esik, keressük meg az első megfelelő napot
    while (currentIterationDate.getDay() !== targetDayOfWeek && currentIterationDate <= seriesEndDateObj) {
        currentIterationDate.setDate(currentIterationDate.getDate() + 1);
    }
    
    const [startHourLocal, startMinuteLocal] = series.slot_start_time.split(':').map(Number);
    const [endHourLocal, endMinuteLocal] = series.slot_end_time.split(':').map(Number);
    
    let instancesToInsert = [];
    let generatedCount = 0;
    
    // Ár lekérdezése a sorozat beállításai alapján
    const durationHours = (endHourLocal * 60 + endMinuteLocal - startHourLocal * 60 - startMinuteLocal) / 60;
    const [priceRows] = await connection.execute(
        `SELECT price, unit FROM prices 
         WHERE resource_id = ? AND user_group = ? 
         ORDER BY id DESC LIMIT 1`,
        [series.resource_id, series.user_group || 'Mindenki']
    );
    
    const pricePerUnit = priceRows.length > 0 ? priceRows[0].price : 0;
    const calculatedPrice = Math.round(pricePerUnit * durationHours);
    
    while (currentIterationDate <= seriesEndDateObj) {
        // JavaScript getDay(): vasárnap=0, hétfő=1, kedd=2, ..., szombat=6
        // Adatbázis day_of_week: vasárnap=0, hétfő=1, kedd=2, ..., szombat=6
        // Nincs konverzió szükséges - mindkettő ugyanazt a számozást használja
        const jsDay = currentIterationDate.getDay();
        
        // Most már biztosan a megfelelő hét napján vagyunk
        let shouldGenerateThisOccurrence = true;
        
        if (series.recurrence_frequency === 'biweekly') {
            const weekDiff = Math.floor((currentIterationDate - seriesStartDateObj) / (1000 * 60 * 60 * 24 * 7));
            if (weekDiff % 2 !== 0) shouldGenerateThisOccurrence = false;
        }
        
        if (shouldGenerateThisOccurrence) {
            const bookingStartTime = new Date(currentIterationDate);
            bookingStartTime.setHours(startHourLocal, startMinuteLocal, 0, 0);
            const bookingEndTime = new Date(currentIterationDate);
            bookingEndTime.setHours(endHourLocal, endMinuteLocal, 0, 0);
            
            const startTimeISO = bookingStartTime.toISOString().slice(0, 19).replace('T', ' ');
            const endTimeISO = bookingEndTime.toISOString().slice(0, 19).replace('T', ' ');
            
            // Ütközés ellenőrzése
            const [conflictingBookings] = await connection.execute(
                `SELECT id FROM bookings 
                 WHERE resource_id = ? AND status != 'cancelled' 
                 AND start_time < ? AND end_time > ? 
                 LIMIT 1`,
                [series.resource_id, endTimeISO, startTimeISO]
            );
            
            if (conflictingBookings.length === 0) {
                const paymentDeadline = new Date(bookingStartTime.getTime() - (24 * 60 * 60 * 1000));
                
                instancesToInsert.push([
                    series.user_id || null, series.resource_id, 
                    startTimeISO, endTimeISO,
                    'confirmed', series.notes || `Ismétlődő: ${series.title || 'Sorozat'}`, 
                    'pending_payment', 
                    paymentDeadline.toISOString().slice(0, 19).replace('T', ' '),
                    calculatedPrice, // Kiszámított ár hozzáadása
                    null, null, null, null, 
                    adminUserId, null, 
                    new Date().toISOString().slice(0, 19).replace('T', ' '), 
                    new Date().toISOString().slice(0, 19).replace('T', ' '), 
                    null, null, 
                    seriesId 
                ]);
                generatedCount++;
            }
        }
        
        // Következő hét ugyanezen napjára lépés
        currentIterationDate.setDate(currentIterationDate.getDate() + 7);
    }
    
    if (instancesToInsert.length > 0) {
        const insertSql = `
            INSERT INTO bookings (
                user_id, resource_id, start_time, end_time, status, notes, payment_status, payment_deadline,
                final_price, payment_intent_id, payment_method, payment_gateway_response, paid_at,
                created_by, updated_by, created_at, updated_at, 
                upcoming_reminder_sent_at, payment_due_reminder_sent_at, recurring_booking_series_id
            ) VALUES ?`;
        await connection.query(insertSql, [instancesToInsert]);
        logger.info(`${instancesToInsert.length} foglalási alkalom automatikusan generálva a sorozathoz (ID: ${seriesId}).`);
        
        // Visszaadjuk a generált alkalmakat ár számításhoz
        return instancesToInsert.map(instance => ({
            price: instance[7] // A final_price mező a 7. indexen van (0-tól számolva)
        }));
    }
    
    return [];
} 

// Segédfüggvény az űrlaphoz szükséges adatok (felhasználók, erőforrások) lekéréséhez
async function getFormData(connection) {
    const [users] = await connection.execute('SELECT id, username, fullname FROM users ORDER BY username ASC');
    const [resources] = await connection.execute(
        `SELECT r.id, r.name, f.name as facility_name 
         FROM resources r 
         JOIN facilities f ON r.facility_id = f.id 
         ORDER BY f.name ASC, r.name ASC`
    );
    return { users, resources };
}

// GET /admin/recurring-bookings - Ismétlődő foglalási sorozatok listázása
exports.listRecurringBookingSeries = async (request, response, next) => {
    logger.info('Admin ismétlődő foglalási sorozatok listázása kérés.', { adminUserId: request.session.userId, context: 'RecurringBookingController:listRecurringBookingSeries' });
    let connection;
    try {
        connection = await pool.getConnection();
        const sql = `
            SELECT 
                rbs.id, rbs.title, rbs.day_of_week, 
                TIME_FORMAT(rbs.slot_start_time, '%H:%i') as slot_start_time_formatted, 
                TIME_FORMAT(rbs.slot_end_time, '%H:%i') as slot_end_time_formatted,
                DATE_FORMAT(rbs.series_start_date, '%Y-%m-%d') as series_start_date_formatted,
                DATE_FORMAT(rbs.series_end_date, '%Y-%m-%d') as series_end_date_formatted,
                rbs.recurrence_frequency, rbs.status,
                res.name as resource_name,
                fac.name as facility_name,
                rbs.created_by_admin_id,
                u.username as assigned_user_username,
                admin.username as created_by_admin_username
            FROM recurring_booking_series rbs
            JOIN resources res ON rbs.resource_id = res.id
            JOIN facilities fac ON res.facility_id = fac.id
            LEFT JOIN users u ON rbs.user_id = u.id
            LEFT JOIN users admin ON rbs.created_by_admin_id = admin.id
            ORDER BY rbs.series_start_date DESC, rbs.slot_start_time ASC
        `;
        // Lekérjük a sorozatok listáját
        const [seriesList] = await connection.execute(sql);
        // Lekérjük a kapcsolódó példányok payment_status-ait minden sorozathoz
        const seriesIds = seriesList.map(s => s.id);
        let paymentStatusMap = {};
        if (seriesIds.length > 0) {
            const [statusRows] = await connection.query(
                `SELECT recurring_booking_series_id as series_id, payment_status, COUNT(*) as count
                 FROM bookings
                 WHERE recurring_booking_series_id IN (${seriesIds.map(() => '?').join(',')})
                 GROUP BY recurring_booking_series_id, payment_status`,
                seriesIds
            );
            // Aggregáljuk a státuszokat
            seriesIds.forEach(id => {
                const rows = statusRows.filter(r => r.series_id === id);
                if (rows.length === 0) {
                    paymentStatusMap[id] = 'none';
                } else if (rows.length === 1) {
                    paymentStatusMap[id] = rows[0].payment_status;
                } else {
                    // Vegyes státusz
                    const allPaid = rows.length === 1 && rows[0].payment_status === 'paid';
                    if (allPaid) paymentStatusMap[id] = 'paid';
                    else if (rows.some(r => r.payment_status === 'pending_payment')) paymentStatusMap[id] = 'pending_payment';
                    else if (rows.some(r => r.payment_status === 'expired_unpaid')) paymentStatusMap[id] = 'expired_unpaid';
                    else paymentStatusMap[id] = 'mixed';
                }
            });
        }
        // DEBUG: Logoljuk a paymentStatusMap-et
        console.log('DEBUG recurring_booking_series fizetési státusz:', paymentStatusMap);
        // DEBUG: Logoljuk a releváns mezőket minden sorozatra
        console.log('DEBUG recurring_booking_series:', seriesList.map(s => ({
          id: s.id,
          created_by_admin_id: s.created_by_admin_id,
          created_by_admin_username: s.created_by_admin_username,
          assigned_user_username: s.assigned_user_username
        })));

        // JAVÍTOTT dayOfWeekMap - az adatbázis számozás szerint
        // DB: 0=Vasárnap, 1=Hétfő, 2=Kedd, 3=Szerda, 4=Csütörtök, 5=Péntek, 6=Szombat
        const dayOfWeekMap = ['Vasárnap', 'Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat'];
        const frequencyMap = {
            'weekly': 'Minden héten',
            'biweekly': 'Minden második héten'
        };
        const statusMap = {
            'active': 'Aktív',
            'inactive': 'Inaktív',
            'ended': 'Lejárt'
        };

        const formattedSeriesList = seriesList.map(s => ({
            ...s,
            day_of_week_text: dayOfWeekMap[s.day_of_week] || 'Ismeretlen nap',
            recurrence_frequency_text: frequencyMap[s.recurrence_frequency] || s.recurrence_frequency,
            status_text: statusMap[s.status] || s.status,
            payment_status_agg: paymentStatusMap[s.id] || 'none'
        }));

        response.render('admin/recurring_bookings_list', {
            title: 'Ismétlődő Foglalási Sorozatok',
            seriesList: formattedSeriesList,
            current: 'recurring_bookings' 
        });
    } catch (error) {
        logger.error("Hiba az ismétlődő sorozatok listázásakor.", { errorMessage: error.message, stack: error.stack, context: 'RecurringBookingController:listRecurringBookingSeries' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB conn release error (listRecurringBookingSeries).", { errorMessage: e.message, context: 'RecurringBookingController:listRecurringBookingSeries' }); } }
    }
};

// GET /admin/recurring-bookings/add - Új ismétlődő sorozat űrlap megjelenítése
exports.showRecurringBookingForm = async (request, response, next) => {
    logger.info('Admin új ismétlődő foglalási sorozat űrlap kérése.', { adminUserId: request.session.userId, context: 'RecurringBookingController:showRecurringBookingForm' });
    let connection;
    try {
        connection = await pool.getConnection();
        const { users, resources } = await getFormData(connection);
        response.render('admin/recurring_booking_form', {
            title: 'Új Ismétlődő Sorozat',
            pageTitle: 'Új Ismétlődő Sorozat Létrehozása', 
            series: null, 
            users,
            resources,
            formData: {}, 
            isEditMode: false, // Jelzi, hogy ez a "add" útvonal
            current: 'recurring_bookings' 
        });
    } catch (error) {
        logger.error("Hiba az admin új ismétlődő sorozat űrlap megjelenítésekor.", { errorMessage: error.message, stack: error.stack, context: 'RecurringBookingController:showRecurringBookingForm' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB conn release error (showRecurringBookingForm).", { errorMessage: e.message, context: 'RecurringBookingController:showRecurringBookingForm' }); } }
    }
};

// POST /admin/recurring-bookings/add - Új ismétlődő sorozat létrehozása
exports.createRecurringBookingSeries = async (request, response, next) => {
    const {
        resource_id, user_id, title, day_of_week, 
        slot_start_time, slot_end_time, series_start_date, series_end_date, 
        recurrence_frequency, notes, price, user_group 
    } = request.body;
    const created_by_admin_id = request.user.id;

    logger.info('Admin új ismétlődő foglalási sorozat létrehozási kísérlet.', { body: request.body, adminUserId: created_by_admin_id, context: 'RecurringBookingController:createRecurringBookingSeries' });

    const errors = [];
    if (!resource_id) errors.push("Erőforrás kiválasztása kötelező.");
    if (day_of_week === '' || day_of_week === null || day_of_week === undefined || isNaN(parseInt(day_of_week)) || parseInt(day_of_week) < 0 || parseInt(day_of_week) > 6) {
        errors.push("Érvénytelen hét napja.");
    }
    if (!slot_start_time || !/^[0-2][0-9]:[0-5][0-9](:[0-5][0-9])?$/.test(slot_start_time)) {
        errors.push("Idősáv kezdetének megadása kötelező (HH:MM vagy HH:MM:SS formátumban).");
    }
    if (!slot_end_time || !/^[0-2][0-9]:[0-5][0-9](:[0-5][0-9])?$/.test(slot_end_time)) {
        errors.push("Idősáv végének megadása kötelező (HH:MM vagy HH:MM:SS formátumban).");
    }
    if (slot_start_time && slot_end_time && slot_start_time >= slot_end_time) {
        errors.push("Az idősáv vége nem lehet korábbi vagy azonos a kezdetével.");
    }
    if (!series_start_date || !validator.isDate(series_start_date)) errors.push("Sorozat első napjának megadása kötelező és érvényes dátumnak kell lennie.");
    if (!series_end_date || !validator.isDate(series_end_date)) errors.push("Sorozat utolsó napjának megadása kötelező és érvényes dátumnak kell lennie.");
    if (series_start_date && series_end_date && new Date(series_start_date) > new Date(series_end_date)) {
        errors.push("A sorozat vége nem lehet korábbi a kezdeténél.");
    }
    if (!['weekly', 'biweekly'].includes(recurrence_frequency)) errors.push("Érvénytelen ismétlődési gyakoriság.");

    if (errors.length > 0) {
        errors.forEach(err => request.flash('error', err));
        let connection;
        try {
            connection = await pool.getConnection();
            const { users, resources } = await getFormData(connection);
            return response.status(400).render('admin/recurring_booking_form', {
                title: 'Új Ismétlődő Sorozat', 
                pageTitle: 'Új Ismétlődő Sorozat Létrehozása',
                series: null, users, resources,
                formData: request.body, 
                isEditMode: false,
                current: 'recurring_bookings'
            });
        } catch (dbError) { 
            logger.error("DB hiba az űrlap adatainak újratöltésekor validációs hiba után (createRecurringBookingSeries).", { errorMessage: dbError.message, context: 'RecurringBookingController:createRecurringBookingSeries' });
            return next(dbError); 
        }
        finally { if (connection) { try { await connection.release(); } catch (e) { logger.error("DB conn release error (createRecurringBookingSeries - validation fail).", { errorMessage: e.message, context: 'RecurringBookingController:createRecurringBookingSeries' }); } } }
    }

    let connection;
    try {
        connection = await pool.getConnection();
        // DEBUG: Logoljuk a beszúrás előtt a userId-t és a sessiont
        console.log('DEBUG: created_by_admin_id a beszúrás előtt:', created_by_admin_id, 'session:', request.session);
        const startDate = new Date(series_start_date);
        const endDate = new Date(series_end_date);
        const startHour = parseInt(slot_start_time.split(':')[0]);
        const startMinute = parseInt(slot_start_time.split(':')[1]);
        const endHour = parseInt(slot_end_time.split(':')[0]);
        const endMinute = parseInt(slot_end_time.split(':')[1]);
        let current = new Date(startDate);
        let conflictFound = false;
        while (current <= endDate) {
            if (current.getDay() === parseInt(day_of_week)) {
                let isThisWeek = true;
                if (recurrence_frequency === 'biweekly') {
                    const weekDiff = Math.floor((current - startDate) / (1000 * 60 * 60 * 24 * 7));
                    if (weekDiff % 2 !== 0) isThisWeek = false;
                }
                if (isThisWeek) {
                    const bookingStart = new Date(current);
                    bookingStart.setHours(startHour, startMinute, 0, 0);
                    const bookingEnd = new Date(current);
                    bookingEnd.setHours(endHour, endMinute, 0, 0);
                    const bookingStartStr = bookingStart.toISOString().slice(0, 19).replace('T', ' ');
                    const bookingEndStr = bookingEnd.toISOString().slice(0, 19).replace('T', ' ');
                    const [conflicts] = await connection.execute(
                        `SELECT id FROM bookings WHERE resource_id = ? AND status != 'cancelled' AND start_time < ? AND end_time > ? LIMIT 1`,
                        [resource_id, bookingEndStr, bookingStartStr]
                    );
                    if (conflicts.length > 0) {
                        conflictFound = true;
                        break;
                    }
                }
            }
            current.setDate(current.getDate() + 1);
        }
        if (conflictFound) {
            request.flash('error', 'A sorozat valamelyik példánya ütközik egy másik foglalással. Kérjük, válassz másik időpontot vagy pályát!');
            let connRender;
            try {
                connRender = await pool.getConnection();
                const { users, resources } = await getFormData(connRender);
                return response.status(400).render('admin/recurring_booking_form', {
                    title: 'Új Ismétlődő Sorozat',
                    pageTitle: 'Új Ismétlődő Sorozat Létrehozása',
                    series: null, users, resources,
                    formData: request.body,
                    isEditMode: false,
                    current: 'recurring_bookings'
                });
            } catch (dbError) {
                logger.error("DB hiba az űrlap adatainak újratöltésekor ütközés esetén (createRecurringBookingSeries).", { errorMessage: dbError.message, context: 'RecurringBookingController:createRecurringBookingSeries' });
                return next(dbError);
            } finally {
                if (connRender) { try { await connRender.release(); } catch (e) { logger.error("DB conn release error (createRecurringBookingSeries - conflict).", { errorMessage: e.message, context: 'RecurringBookingController:createRecurringBookingSeries' }); } }
            }
        }

        const sql = `
            INSERT INTO recurring_booking_series 
            (resource_id, user_id, title, day_of_week, slot_start_time, slot_end_time, 
            series_start_date, series_end_date, recurrence_frequency, notes, price, user_group, created_by_admin_id, status) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`;
        
        const params = [
            resource_id !== undefined ? resource_id : null,
            user_id !== undefined && user_id !== "" ? user_id : null,
            title !== undefined ? title : null,
            day_of_week !== undefined ? parseInt(day_of_week) : null,
            slot_start_time !== undefined ? slot_start_time : null,
            slot_end_time !== undefined ? slot_end_time : null,
            series_start_date !== undefined ? series_start_date : null,
            series_end_date !== undefined ? series_end_date : null,
            recurrence_frequency !== undefined ? recurrence_frequency : null,
            notes !== undefined ? notes : null,
            price !== undefined ? parseInt(price) : null,
            user_group !== undefined ? user_group : 'Mindenki',
            created_by_admin_id !== undefined ? created_by_admin_id : null
        ];
        
        const [result] = await connection.execute(sql, params);
        const newSeriesId = result.insertId;

        await auditLog({
            userId: created_by_admin_id,
            ip: request.ip,
            actionType: 'RECURRING_BOOKING_SERIES_CREATED',
            targetType: 'recurring_booking_series',
            targetId: newSeriesId,
            details: { title, resource_id, user_id }
        });

        // Automatikus foglalási alkalmak generálása
        const generatedInstances = await generateBookingInstancesForSeries(connection, newSeriesId, created_by_admin_id, false);
        
        // Összesített ár számítása és mentése a sorozat táblába
        if (generatedInstances && generatedInstances.length > 0) {
            const totalSeriesPrice = generatedInstances.reduce((sum, instance) => sum + (instance.price || 0), 0);
            await connection.execute(
                'UPDATE recurring_booking_series SET price = ? WHERE id = ?',
                [totalSeriesPrice, newSeriesId]
            );
        }
        
        logger.info(`Új ismétlődő foglalási sorozat sikeresen létrehozva (ID: ${newSeriesId}) és alkalmak legenerálva.`, { adminUserId: created_by_admin_id, context: 'RecurringBookingController:createRecurringBookingSeries' });
        request.flash('success', `Ismétlődő foglalási sorozat (ID: ${newSeriesId}) sikeresen létrehozva és foglalási alkalmak legenerálva.`);
        response.redirect('/admin/recurring-bookings'); 

    } catch (error) {
        logger.error("Hiba az ismétlődő foglalási sorozat létrehozásakor (DB).", { errorMessage: error.message, stack: error.stack, body: request.body, context: 'RecurringBookingController:createRecurringBookingSeries' });
        request.flash('error', 'Adatbázis hiba történt a sorozat mentésekor.');
        let connRender;
        try {
            connRender = await pool.getConnection();
            const { users, resources } = await getFormData(connRender);
            return response.status(500).render('admin/recurring_booking_form', {
                title: 'Új Ismétlődő Sorozat', 
                pageTitle: 'Új Ismétlődő Sorozat Létrehozása',
                series: null, users, resources,
                formData: request.body, 
                isEditMode: false,
                current: 'recurring_bookings'
            });
        } catch (dbError) { 
            logger.error("DB hiba az űrlap adatainak újratöltésekor hiba után (createRecurringBookingSeries).", { errorMessage: dbError.message, context: 'RecurringBookingController:createRecurringBookingSeries' });
            return next(dbError); 
        }
        finally { if (connRender) { try { await connRender.release(); } catch (e) { logger.error("DB conn release error (createRecurringBookingSeries - main catch).", { errorMessage: e.message, context: 'RecurringBookingController:createRecurringBookingSeries' }); } } }
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB conn release error (createRecurringBookingSeries - finally).", { errorMessage: e.message, context: 'RecurringBookingController:createRecurringBookingSeries' }); } }
    }
};

// GET /admin/recurring-bookings/edit/:id - Szerkesztő űrlap megjelenítése
exports.showEditRecurringBookingForm = async (request, response, next) => {
    const seriesId = request.params.id;
    logger.info(`Admin ismétlődő sorozat szerkesztő űrlap kérése. ID: ${seriesId}`, { seriesId, adminUserId: request.session.userId, context: 'RecurringBookingController:showEditRecurringBookingForm' });

    if (isNaN(parseInt(seriesId))) {
        request.flash('error', 'Érvénytelen sorozat azonosító.');
        return response.redirect('/admin/recurring-bookings');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const { users, resources } = await getFormData(connection);
        const [seriesRows] = await connection.execute('SELECT * FROM recurring_booking_series WHERE id = ?', [seriesId]);

        if (seriesRows.length === 0) {
            request.flash('error', 'A szerkesztendő ismétlődő sorozat nem található.');
            return response.redirect('/admin/recurring-bookings');
        }
        const seriesToEdit = seriesRows[0];
        
        seriesToEdit.series_start_date = seriesToEdit.series_start_date ? new Date(seriesToEdit.series_start_date).toISOString().split('T')[0] : '';
        seriesToEdit.series_end_date = seriesToEdit.series_end_date ? new Date(seriesToEdit.series_end_date).toISOString().split('T')[0] : '';
        
        response.render('admin/recurring_booking_form', {
            title: 'Ismétlődő Sorozat Szerkesztése',
            pageTitle: `Sorozat Szerkesztése (ID: ${seriesToEdit.id})`,
            series: seriesToEdit, 
            users,
            resources,
            formData: seriesToEdit, 
            isEditMode: true, // Jelzi, hogy ez a "edit" útvonal
            current: 'recurring_bookings'
        });
    } catch (error) {
        logger.error("Hiba az admin ismétlődő sorozat szerkesztő űrlap megjelenítésekor.", { seriesId, errorMessage: error.message, stack: error.stack, context: 'RecurringBookingController:showEditRecurringBookingForm' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB conn release error (showEditRecurringBookingForm).", { errorMessage: e.message, context: 'RecurringBookingController:showEditRecurringBookingForm' }); } }
    }
};

// POST /admin/recurring-bookings/edit/:id - Ismétlődő sorozat frissítése
exports.updateRecurringBookingSeries = async (request, response, next) => {
    const seriesId = request.params.id;
    const {
        resource_id, user_id, title, day_of_week, 
        slot_start_time, slot_end_time, series_start_date, series_end_date, 
        recurrence_frequency, notes, status, price, user_group 
    } = request.body;
    const adminUserId = request.session.userId;

    logger.info(`Admin ismétlődő foglalási sorozat frissítési kísérlet. ID: ${seriesId}`, { seriesId, body: request.body, adminUserId, context: 'RecurringBookingController:updateRecurringBookingSeries' });
    
    if (isNaN(parseInt(seriesId))) {
        request.flash('error', 'Érvénytelen sorozat azonosító.');
        return response.redirect('/admin/recurring-bookings');
    }

    const errors = [];
    if (!resource_id) errors.push("Erőforrás kiválasztása kötelező.");
    if (day_of_week === '' || day_of_week === null || day_of_week === undefined || isNaN(parseInt(day_of_week)) || parseInt(day_of_week) < 0 || parseInt(day_of_week) > 6) {
        errors.push("Érvénytelen hét napja.");
    }
    if (!slot_start_time || !/^[0-2][0-9]:[0-5][0-9](:[0-5][0-9])?$/.test(slot_start_time)) errors.push("Idősáv kezdetének megadása kötelező (HH:MM vagy HH:MM:SS formátumban).");
    if (!slot_end_time || !/^[0-2][0-9]:[0-5][0-9](:[0-5][0-9])?$/.test(slot_end_time)) errors.push("Idősáv végének megadása kötelező (HH:MM vagy HH:MM:SS formátumban).");
    if (slot_start_time && slot_end_time && slot_start_time >= slot_end_time) errors.push("Az idősáv vége nem lehet korábbi vagy azonos a kezdetével.");
    if (!series_start_date || !validator.isDate(series_start_date)) errors.push("Sorozat első napjának megadása kötelező és érvényes dátumnak kell lennie.");
    if (!series_end_date || !validator.isDate(series_end_date)) errors.push("Sorozat utolsó napjának megadása kötelező és érvényes dátumnak kell lennie.");
    if (series_start_date && series_end_date && new Date(series_start_date) > new Date(series_end_date)) errors.push("A sorozat vége nem lehet korábbi a kezdeténél.");
    if (!['weekly', 'biweekly'].includes(recurrence_frequency)) errors.push("Érvénytelen ismétlődési gyakoriság.");
    if (!['active', 'inactive', 'ended'].includes(status)) errors.push("Érvénytelen státusz.");


    if (errors.length > 0) {
        errors.forEach(err => request.flash('error', err));
        let connection;
        try {
            connection = await pool.getConnection();
            const { users, resources } = await getFormData(connection);
            // Fontos, hogy a 'series' objektumot is visszaadjuk, hogy az űrlap helyesen jelenjen meg szerkesztési módban
            const seriesDataForForm = { id: seriesId, ...request.body }; 
            // Dátumok formázása, ha a request.body-ban nem helyes formátumban vannak
            seriesDataForForm.series_start_date = series_start_date ? new Date(series_start_date).toISOString().split('T')[0] : '';
            seriesDataForForm.series_end_date = series_end_date ? new Date(series_end_date).toISOString().split('T')[0] : '';

            return response.status(400).render('admin/recurring_booking_form', {
                title: 'Ismétlődő Sorozat Szerkesztése', 
                pageTitle: `Sorozat Szerkesztése (ID: ${seriesId})`,
                series: seriesDataForForm, 
                users, resources,
                formData: request.body, 
                isEditMode: true,
                current: 'recurring_bookings'
            });
        } catch (dbError) { 
            logger.error("DB hiba az űrlap adatainak újratöltésekor validációs hiba után (updateRecurringBookingSeries).", { errorMessage: dbError.message, context: 'RecurringBookingController:updateRecurringBookingSeries' });
            return next(dbError); 
        }
        finally { if (connection) { try { await connection.release(); } catch (e) { logger.error("DB conn release error (updateRecurringBookingSeries - validation fail).", { errorMessage: e.message, context: 'RecurringBookingController:updateRecurringBookingSeries' }); } } }
    }

    let connection;
    try {
        connection = await pool.getConnection();
        // FIGYELEM: Ha a sorozat adatai (nap, idő, erőforrás, gyakoriság) megváltoznak,
        // az hatással lehet a már legenerált jövőbeli foglalási példányokra.
        // Egy komplexebb rendszerben itt logikát kellene implementálni, ami:
        // 1. Törli a jövőbeli, még nem teljesült, ehhez a sorozathoz tartozó foglalásokat.
        // 2. Vagy megpróbálja őket frissíteni (ami bonyolultabb).
        // 3. Vagy figyelmezteti az admint, hogy a módosítások után újra kell generálnia a példányokat.
        // Jelenleg csak a sorozat definícióját frissítjük.
        const sql = `
            UPDATE recurring_booking_series SET
                resource_id = ?, user_id = ?, title = ?, day_of_week = ?, 
                slot_start_time = ?, slot_end_time = ?, series_start_date = ?, series_end_date = ?, 
                recurrence_frequency = ?, notes = ?, status = ?, price = ?, user_group = ?, updated_at = NOW()
            WHERE id = ?`;
        
        const params = [
            resource_id, user_id || null, title || null, parseInt(day_of_week), 
            slot_start_time, slot_end_time, series_start_date, series_end_date, 
            recurrence_frequency, notes || null, status, price !== undefined ? parseInt(price) : null, user_group !== undefined ? user_group : 'Mindenki', seriesId
        ];
        
        const [result] = await connection.execute(sql, params);

        if (result.affectedRows === 0) {
            request.flash('error', 'A sorozat frissítése sikertelen (nem található).');
            return response.redirect('/admin/recurring-bookings');
        }

        await auditLog({
            userId: adminUserId,
            ip: request.ip,
            actionType: 'RECURRING_BOOKING_SERIES_UPDATED',
            targetType: 'recurring_booking_series',
            targetId: seriesId,
            details: { title, resource_id, user_id, status }
        });

        logger.info(`Ismétlődő foglalási sorozat (ID: ${seriesId}) sikeresen frissítve.`, { adminUserId, context: 'RecurringBookingController:updateRecurringBookingSeries' });
        request.flash('success', `Ismétlődő foglalási sorozat (ID: ${seriesId}) sikeresen frissítve. Figyelem: a jövőbeli foglalási példányok nem frissültek automatikusan.`);
        response.redirect('/admin/recurring-bookings');

    } catch (error) {
        logger.error("Hiba az ismétlődő foglalási sorozat frissítésekor (DB).", { seriesId, errorMessage: error.message, stack: error.stack, context: 'RecurringBookingController:updateRecurringBookingSeries' });
        request.flash('error', 'Adatbázis hiba történt a sorozat frissítésekor.');
        response.redirect(`/admin/recurring-bookings/edit/${seriesId}`);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB conn release error (updateRecurringBookingSeries).", { errorMessage: e.message, context: 'RecurringBookingController:updateRecurringBookingSeries' }); } }
    }
};

// POST /admin/recurring-bookings/delete/:id - Ismétlődő sorozat törlése
exports.deleteRecurringBookingSeries = async (request, response, next) => {
    const seriesId = request.params.id;
    const adminUserId = request.session.userId;
    logger.info(`Ismétlődő sorozat törlési kísérlet. ID: ${seriesId}`, { seriesId, adminUserId, context: 'RecurringBookingController:deleteRecurringBookingSeries' });

    if (isNaN(parseInt(seriesId))) {
        request.flash('error', 'Érvénytelen sorozat azonosító.');
        return response.redirect('/admin/recurring-bookings');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // 1. Töröljük a kapcsolódó foglalásokat
        await connection.execute(
            'DELETE FROM bookings WHERE recurring_booking_series_id = ?',
            [seriesId]
        );
        // 2. Töröljük magát az ismétlődő sorozatot
        const [deleteSeriesResult] = await connection.execute(
            'DELETE FROM recurring_booking_series WHERE id = ?',
            [seriesId]
        );

        if (deleteSeriesResult.affectedRows === 0) {
            await connection.rollback();
            request.flash('error', 'A törlendő sorozat nem található.');
            return response.redirect('/admin/recurring-bookings');
        }

        await connection.commit();
        await auditLog({
            userId: adminUserId,
            ip: request.ip,
            actionType: 'RECURRING_BOOKING_SERIES_DELETED',
            targetType: 'recurring_booking_series',
            targetId: seriesId
        });
        logger.info(`Ismétlődő foglalási sorozat (ID: ${seriesId}) sikeresen törölve.`, { adminUserId, context: 'RecurringBookingController:deleteRecurringBookingSeries' });
        request.flash('success', `Ismétlődő foglalási sorozat (ID: ${seriesId}) sikeresen törölve. A hozzá tartozó foglalások már nem kapcsolódnak a sorozathoz.`);
        response.redirect('/admin/recurring-bookings');

    } catch (error) {
        if (connection) { try { await connection.rollback(); } catch (rbError) { logger.error("Rollback hiba (deleteRecurringBookingSeries).", { errorMessage: rbError.message, context: 'RecurringBookingController:deleteRecurringBookingSeries' }); } }
        logger.error("Hiba az ismétlődő foglalási sorozat törlésekor.", { seriesId, errorMessage: error.message, stack: error.stack, context: 'RecurringBookingController:deleteRecurringBookingSeries' });
        request.flash('error', 'Hiba történt a sorozat törlésekor.');
        response.redirect('/admin/recurring-bookings');
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB conn release error (deleteRecurringBookingSeries).", { errorMessage: e.message, context: 'RecurringBookingController:deleteRecurringBookingSeries' }); } }
    }
};


// POST /admin/recurring-bookings/generate-instances/:seriesId - Foglalási példányok generálása
exports.handleGenerateBookingInstances = async (request, response, next) => {
    const seriesId = request.params.seriesId;
    const adminUserId = request.session.userId;
    // FONTOS: Az UTC eltolás meghatározása. Ez lehetne dinamikusabb,
    // pl. a szerver beállításából, vagy egy dátumkezelő könyvtár segítségével
    // az 'Europe/Budapest' időzónára vonatkozóan az adott dátumra.
    // Egyelőre konstansként használjuk, feltételezve a nyári időszámítást (CEST = UTC+2).
    // Ha a szerver UTC-n fut, és a célidőzóna Europe/Budapest (ami UTC+1 vagy UTC+2),
    // akkor az offsetet ennek megfelelően kell beállítani.
    // A `mysql2` driver `timezone: '+00:00'` beállítása mellett, ha a DATETIME mezők UTC-t tárolnak:
    const utcOffsetForBudapest = -2; // Órában. Ha 16:00 CEST-et akarunk (ami 14:00 UTC), akkor a 16:00-ból 2-t kell kivonni.
                                    // Vagy ha a new Date() a szerver helyi idejét veszi, ami UTC, akkor a 16:00-t kell UTC óraként beállítani, és az offsetet +2-ként értelmezni a helyi időből való konverziónál.
                                    // Próbáljuk meg a logikát úgy, hogy a `slot_start_time` a célzott HELYI idő, és ezt konvertáljuk UTC-re.
                                    // Ha 16:00 Budapest (CEST = UTC+2) a cél, akkor 14:00 UTC-t kell tárolni.
                                    // Tehát a helyi órából (16) ki kell vonni az offsetet (2), hogy megkapjuk az UTC órát (14).

    logger.info(`Foglalási példányok generálása kérés. Sorozat ID: ${seriesId}`, { seriesId, adminUserId, utcOffsetUsed: utcOffsetForBudapest, context: 'RecurringBookingController:handleGenerateBookingInstances' });

    if (isNaN(parseInt(seriesId))) {
        request.flash('error', 'Érvénytelen sorozat azonosító.');
        return response.redirect('/admin/recurring-bookings');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction(); 

        const [seriesRows] = await connection.execute('SELECT * FROM recurring_booking_series WHERE id = ? FOR UPDATE', [seriesId]);

        if (seriesRows.length === 0) {
            await connection.rollback();
            request.flash('error', 'A megadott ismétlődő sorozat nem található.');
            return response.redirect('/admin/recurring-bookings');
        }
        const series = seriesRows[0];

        if (series.status !== 'active') {
            await connection.rollback();
            request.flash('warning', `A(z) '${series.title || series.id}' sorozat jelenleg '${series.status}' státuszú, példányok nem generálhatók.`);
            return response.redirect('/admin/recurring-bookings');
        }
        
        // --- HIBA JAVÍTÁS: seriesEndDateObj deklarálása ---
        const seriesEndDateObj = new Date(series.series_end_date);
        seriesEndDateObj.setHours(23,59,59,999);
        const actualGenerationEndDate = seriesEndDateObj;

        // --- HIBA JAVÍTÁS: currentIterationDate deklarálása ---
        const seriesStartDateObj = new Date(series.series_start_date);
        seriesStartDateObj.setHours(0,0,0,0);
        
        // Első megfelelő nap megkeresése a sorozat kezdő dátumától
        let currentIterationDate = new Date(seriesStartDateObj);
        const targetDayOfWeek = parseInt(series.day_of_week);
        
        // Ha a kezdő dátum nem a megfelelő hét napjára esik, keressük meg az első megfelelő napot
        while (currentIterationDate.getDay() !== targetDayOfWeek && currentIterationDate <= actualGenerationEndDate) {
            currentIterationDate.setDate(currentIterationDate.getDate() + 1);
        }

        let generatedCount = 0;
        let skippedConflictCount = 0;
        let skippedExistingInstanceCount = 0;
        let instancesToInsert = [];

        const [startHourLocal, startMinuteLocal] = series.slot_start_time.split(':').map(Number);
        const [endHourLocal, endMinuteLocal] = series.slot_end_time.split(':').map(Number);
        
        // Ár lekérdezése a sorozat beállításai alapján
        const durationHours = (endHourLocal * 60 + endMinuteLocal - startHourLocal * 60 - startMinuteLocal) / 60;
        const [priceRows] = await connection.execute(
            `SELECT price, unit FROM prices 
             WHERE resource_id = ? AND user_group = ? 
             ORDER BY id DESC LIMIT 1`,
            [series.resource_id, series.user_group || 'Mindenki']
        );
        
        const pricePerUnit = priceRows.length > 0 ? priceRows[0].price : 0;
        const calculatedPrice = Math.round(pricePerUnit * durationHours);
        
        // Régi alkalmak törlése újragenerálás esetén
        const deletedCount = await deleteExistingBookingInstances(connection, seriesId);
        if (deletedCount > 0) {
            logger.info(`Újragenerálás: ${deletedCount} régi foglalási alkalom törölve sorozatból (ID: ${seriesId}).`);
        }

        while (currentIterationDate <= actualGenerationEndDate) {
            // Most már biztosan a megfelelő hét napján vagyunk
            let shouldGenerateThisOccurrence = true;
            if (series.recurrence_frequency === 'biweekly') {
                    const seriesWeekStartForCalc = new Date(seriesStartDateObj);
                seriesWeekStartForCalc.setDate(seriesStartDateObj.getDate() - seriesStartDateObj.getDay()); 
                seriesWeekStartForCalc.setHours(0,0,0,0);

                const currentIterWeekStart = new Date(currentIterationDate);
                currentIterWeekStart.setDate(currentIterationDate.getDate() - currentIterWeekStart.getDay());
                currentIterWeekStart.setHours(0,0,0,0);
                
                const diffMilliseconds = currentIterWeekStart.getTime() - seriesWeekStartForCalc.getTime();
                const diffWeeks = Math.floor(diffMilliseconds / (1000 * 60 * 60 * 24 * 7));

                if (diffWeeks % 2 !== 0) {
                    shouldGenerateThisOccurrence = false;
                }
            }

            if (shouldGenerateThisOccurrence) {
                // Létrehozzuk a Date objektumokat a HELYI idővel az adott napra
                const localBookingStartTime = new Date(currentIterationDate);
                localBookingStartTime.setHours(startHourLocal, startMinuteLocal, 0, 0);

                const localBookingEndTime = new Date(currentIterationDate);
                localBookingEndTime.setHours(endHourLocal, endMinuteLocal, 0, 0);
                
                // Konvertálás UTC-re az adatbázis számára
                // A toISOString() mindig UTC-t ad vissza (pl. "2025-06-05T14:00:00.000Z")
                // A slice és replace a MySQL DATETIME formátumhoz igazítja ("YYYY-MM-DD HH:MM:SS")
                const bookingStartTimeISO_UTC = localBookingStartTime.toISOString().slice(0, 19).replace('T', ' ');
                const bookingEndTimeISO_UTC = localBookingEndTime.toISOString().slice(0, 19).replace('T', ' ');

                    // Ütközés ellenőrzése
                const [conflictingBookings] = await connection.execute(
                    `SELECT id FROM bookings 
                     WHERE resource_id = ? AND status != 'cancelled' 
                     AND start_time < ? AND end_time > ? 
                     LIMIT 1`,
                    [series.resource_id, bookingEndTimeISO_UTC, bookingStartTimeISO_UTC]
                );
                
                if (conflictingBookings.length === 0) {
                    const paymentDeadline = new Date(localBookingStartTime.getTime() - (24 * 60 * 60 * 1000));
                    
                    instancesToInsert.push([
                        series.user_id || null, series.resource_id, 
                        bookingStartTimeISO_UTC, bookingEndTimeISO_UTC,
                        'confirmed', series.notes || `Ismétlődő: ${series.title || 'Sorozat'}`, 
                        'pending_payment', 
                        paymentDeadline.toISOString().slice(0, 19).replace('T', ' '),
                        calculatedPrice, // Kiszámított ár hozzáadása
                        null, null, null, null, 
                        adminUserId, null, 
                        new Date().toISOString().slice(0, 19).replace('T', ' '), 
                        new Date().toISOString().slice(0, 19).replace('T', ' '), 
                        null, null, 
                        seriesId 
                    ]);
                    generatedCount++;
                }
            }
            // Következő hét ugyanezen napjára lépés
            currentIterationDate.setDate(currentIterationDate.getDate() + 7);
        }

        if (instancesToInsert.length > 0) {
            const insertSql = `
                INSERT INTO bookings (
                    user_id, resource_id, start_time, end_time, status, notes, payment_status, payment_deadline,
                    final_price, payment_intent_id, payment_method, payment_gateway_response, paid_at,
                    created_by, updated_by, created_at, updated_at, 
                    upcoming_reminder_sent_at, payment_due_reminder_sent_at, recurring_booking_series_id
                ) VALUES ?`;
            await connection.query(insertSql, [instancesToInsert]);
            logger.info(`${instancesToInsert.length} foglalási példány sikeresen beszúrva a(z) ${seriesId} ID-jú sorozathoz.`, { context: 'RecurringBookingController:handleGenerateBookingInstances' });
            
            // Összesített ár frissítése a recurring_booking_series táblában
            const totalSeriesPrice = instancesToInsert.length * calculatedPrice;
            await connection.execute(
                'UPDATE recurring_booking_series SET price = ? WHERE id = ?',
                [totalSeriesPrice, seriesId]
            );
            logger.info(`Sorozat összesített ár frissítve: ${totalSeriesPrice} Ft (${instancesToInsert.length} alkalom × ${calculatedPrice} Ft)`, { context: 'RecurringBookingController:handleGenerateBookingInstances' });
        }
        
        await connection.commit();

        await auditLog({
            userId: adminUserId,
            ip: request.ip,
            actionType: 'RECURRING_INSTANCES_GENERATED',
            targetType: 'recurring_booking_series',
            targetId: seriesId,
            details: { generated: generatedCount, skipped_conflict: skippedConflictCount, skipped_existing: skippedExistingInstanceCount }
        });

        let message = `${generatedCount} foglalási példány sikeresen legenerálva a(z) ${series.title || `ID: ${seriesId}`} sorozathoz.`;
        if (skippedConflictCount > 0) message += ` ${skippedConflictCount} időpont kihagyva más foglalással való ütközés miatt.`;
        if (skippedExistingInstanceCount > 0) message += ` ${skippedExistingInstanceCount} már korábban legenerált példány kihagyva.`;
        if (generatedCount === 0 && skippedConflictCount === 0 && skippedExistingInstanceCount === 0) {
            message = `Nem generálódott új foglalási példány a(z) ${series.title || `ID: ${seriesId}`} sorozathoz (lehet, hogy már mind létezik, vagy nincs érvényes időpont az adott periódusban).`;
        }
        request.flash(generatedCount > 0 ? 'success' : 'info', message);
        response.redirect('/admin/recurring-bookings');

    } catch (error) {
        if (connection) { try { await connection.rollback(); } catch (rbError) { logger.error("Rollback hiba (handleGenerateBookingInstances).", { errorMessage: rbError.message, context: 'RecurringBookingController:handleGenerateBookingInstances' }); } }
        logger.error("Hiba a foglalási példányok generálása közben.", { seriesId, errorMessage: error.message, stack: error.stack, context: 'RecurringBookingController:handleGenerateBookingInstances' });
        request.flash('error', `Hiba történt a példányok generálása során: ${error.message}`);
        response.redirect('/admin/recurring-bookings');
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB conn release error (handleGenerateBookingInstances).", { errorMessage: e.message, context: 'RecurringBookingController:handleGenerateBookingInstances' }); } }
    }
};

