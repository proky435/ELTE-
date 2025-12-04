// controllers/admin/scheduleController.js
const pool = require('../../config/db');
const logger = require('../../config/logger');
const { PAGINATION } = require('../../config/constants');
const { body, validationResult, param } = require('express-validator');

// ===================================================================
// === OLDALAK MEGJELENÍTÉSÉÉRT FELELŐS FÜGGVÉNYEK (VÁLTOZATLAN) ===
// ===================================================================

// Napi menetrend oldal megjelenítése (táblázatos nézet)
exports.showDailySchedule = async (request, response, next) => {
    logger.info('Admin napi menetrend oldal kérése.', { adminUserId: request.session.userId, context: 'ScheduleController:showDailySchedule' });
    const { date, facilityId } = request.query;
    const viewDate = date ? new Date(date) : new Date(); 
    viewDate.setHours(0, 0, 0, 0); 

    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        const [users] = await connection.execute('SELECT id, username, fullname FROM users WHERE is_active = 1 ORDER BY fullname ASC, username ASC');
        
        let selectedFacilityId = facilityId;
        if (!selectedFacilityId && facilities.length > 0) {
            selectedFacilityId = facilities[0].id; 
        }

        // JAVÍTÁS: Lekérdezzük az erőforrásokat is, hogy a nézet tudja a nevüket és ID-jukat.
        let resources = [];
        if (selectedFacilityId) {
            const [resourceRows] = await connection.execute('SELECT id, name FROM resources WHERE facility_id = ? ORDER BY name ASC', [selectedFacilityId]);
            resources = resourceRows;
        }

        // Felhasználói szerepkörök lekérdezése
        let userRoles = [];
        if (request.user && request.user.id) {
            const [roleRows] = await connection.execute(
                'SELECT r.name FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = ?',
                [request.user.id]
            );
            userRoles = roleRows.map(row => row.name);
        }

        response.render('admin/booking_schedule', { 
            title: 'Napi Menetrend (Táblázat)',
            current: 'daily_schedule', 
            viewDate: viewDate.toISOString().split('T')[0], 
            facilities,
            users, 
            resources: resources,
            selectedFacilityId: selectedFacilityId ? parseInt(selectedFacilityId, 10) : null,
            userRoles: userRoles,
            username: request.user.username || request.user.fullname || 'Admin'
        });
    } catch (error) {
        logger.error("Hiba a napi menetrend oldal megjelenítésekor.", { errorMessage: error.message, stack: error.stack, context: 'ScheduleController:showDailySchedule' });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showDailySchedule).", { errorMessage: e.message, context: 'ScheduleController:showDailySchedule' }); } 
        }
    }
};


// Havi menetrend oldal megjelenítése (FullCalendar nézet)
exports.showMonthlyScheduleAdminPage = async (request, response, next) => {
    logger.info('Admin havi menetrend oldal kérése.', { adminUserId: request.session.userId, context: 'ScheduleController:showMonthlyScheduleAdminPage' });
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        const [users] = await connection.execute('SELECT id, username, fullname FROM users WHERE is_active = 1 ORDER BY fullname ASC, username ASC');
        
        let resources = [];
        if (facilities.length > 0) {
            const defaultFacilityId = facilities[0].id;
            const [resourceRows] = await connection.execute('SELECT id, name FROM resources WHERE facility_id = ? ORDER BY name ASC', [defaultFacilityId]);
            resources = resourceRows;
        }

        response.render('admin/admin_monthly_schedule', { 
            title: 'Havi Menetrend (Naptár)',
            current: 'monthly_schedule', 
            facilities, 
            users: users,
            resources: resources
        });
    } catch (error) {
        logger.error("Hiba a havi menetrend oldal megjelenítésekor.", { errorMessage: error.message, stack: error.stack, context: 'ScheduleController:showMonthlyScheduleAdminPage' });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showMonthlyScheduleAdminPage).", { errorMessage: e.message, context: 'ScheduleController:showMonthlyScheduleAdminPage' }); } 
        }
    }
};


// Adatok lekérdezése a napi menetrend táblázathoz (AJAX hívás)
exports.getDailyScheduleData = async (request, response, next) => {
    const { date, facility_id } = request.query;
    logger.http(`[getDailyScheduleData] Kérés érkezett: date=${date}, facility_id=${facility_id}`, { adminUserId: request.session.userId });

    if (!date || !facility_id) {
        logger.warn('[getDailyScheduleData] Hiányzó paraméterek.', { date, facility_id });
        return response.status(400).json({ success: false, message: 'Hiányzó dátum vagy létesítmény azonosító.' });
    }

    let viewDateLocal;
    try {
        viewDateLocal = new Date(date + "T00:00:00"); 
        if (isNaN(viewDateLocal.getTime())) {
            throw new Error('Érvénytelen dátumformátum a query paraméterben.');
        }
    } catch (e) {
        logger.warn('[getDailyScheduleData] Érvénytelen dátum paraméter.', { date, error: e.message });
        return response.status(400).json({ success: false, message: 'Érvénytelen dátum paraméter.' });
    }
    
    const startDateUTC = new Date(Date.UTC(viewDateLocal.getFullYear(), viewDateLocal.getMonth(), viewDateLocal.getDate(), 0, 0, 0, 0));
    const endDateUTC = new Date(Date.UTC(viewDateLocal.getFullYear(), viewDateLocal.getMonth(), viewDateLocal.getDate(), 23, 59, 59, 999));

    let connection;
    try {
        connection = await pool.getConnection();
        const [resources] = await connection.execute(
            'SELECT id, name, type FROM resources WHERE facility_id = ? ORDER BY name ASC',
            [facility_id]
        );

        // TELJESÍTMÉNY OPTIMALIZÁLÁS: Hatékonyabb schedule inicializálás
        const schedule = {};
        const timeSlots = [];
        
        // Előre létrehozzuk az erőforrás template-et a duplikáció elkerülésére
        const resourceTemplate = {};
        resources.forEach(resource => {
            resourceTemplate[resource.id] = null;
        });
        
        // Optimalizált schedule inicializálás - Object.assign használatával
        for (let hour = 0; hour < 24; hour++) { 
            for (let minute = 0; minute < 60; minute += 30) {
                const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
                timeSlots.push(timeStr);
                // Shallow copy a template-ből - gyorsabb mint forEach
                schedule[timeStr] = Object.assign({}, resourceTemplate);
            }
        }

        const bookingsSql = `
            SELECT b.id as booking_id, b.resource_id, b.start_time, b.end_time, b.status, 
                   b.payment_status, b.payment_deadline, b.user_id, b.guest_name,
                   u.username, u.fullname,
                   r.name as resource_name, r.type as resource_type,
                   f.name as facility_name 
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE r.facility_id = ?
            AND b.status != 'cancelled'
            AND b.start_time < ? AND b.end_time > ?`;
        
        const [bookingRows] = await connection.execute(bookingsSql,
            [facility_id, endDateUTC.toISOString(), startDateUTC.toISOString()]
        );
        
        bookingRows.forEach(booking => {
            const bookingStartUTC = new Date(booking.start_time);
            const bookingStartLocal = new Date(bookingStartUTC.toLocaleString("en-US", {timeZone: "Europe/Budapest"}));

            if (bookingStartLocal.getFullYear() === viewDateLocal.getFullYear() &&
                bookingStartLocal.getMonth() === viewDateLocal.getMonth() &&
                bookingStartLocal.getDate() === viewDateLocal.getDate()) {
                
                const localHour = bookingStartLocal.getHours();
                const localMinute = bookingStartLocal.getMinutes() < 30 ? 0 : 30;
                const timeSlotKey = `${String(localHour).padStart(2, '0')}:${String(localMinute).padStart(2, '0')}`;

                if (schedule[timeSlotKey] && schedule[timeSlotKey].hasOwnProperty(booking.resource_id) && schedule[timeSlotKey][booking.resource_id] === null) {
                    schedule[timeSlotKey][booking.resource_id] = {
                        type: 'booking', 
                        id: booking.booking_id, 
                        user_id: booking.user_id,
                        guest_name: booking.guest_name,
                        username: booking.username,
                        fullname: booking.fullname,
                        status: booking.status,
                        payment_status: booking.payment_status,
                        payment_deadline: booking.payment_deadline,
                        start: booking.start_time, 
                        end: booking.end_time,
                        resource_name: booking.resource_name,
                        facility_name: booking.facility_name
                    };
                }
            }
        });

        const customEventsSql = `
            SELECT 
                ce.id as custom_event_id, ce.title, ce.description, ce.facility_id, 
                ce.start_time, ce.end_time, 
                ce.all_day, ce.background_color, ce.text_color, ce.is_public,
                GROUP_CONCAT(DISTINCT cer.resource_id) as resource_ids_str,
                GROUP_CONCAT(DISTINCT r.name SEPARATOR ', ') as resource_names_str
            FROM custom_events ce
            LEFT JOIN custom_event_resources cer ON ce.id = cer.event_id
            LEFT JOIN resources r ON cer.resource_id = r.id
            WHERE ce.facility_id = ?
            AND ce.start_time < ? AND ce.end_time > ?
            GROUP BY ce.id`;
        const [customEventRows] = await connection.execute(customEventsSql,
            [facility_id, endDateUTC.toISOString(), startDateUTC.toISOString()]
        );

        customEventRows.forEach(customEvent => {
            console.log('CUSTOM EVENT DEBUG:', customEvent);
            const eventStartInBudapest = new Date(new Date(customEvent.start_time).toLocaleString("en-US", {timeZone: "Europe/Budapest"}));
            const eventEndInBudapest = new Date(new Date(customEvent.end_time).toLocaleString("en-US", {timeZone: "Europe/Budapest"}));
            const resourceIdsArray = customEvent.resource_ids_str ? customEvent.resource_ids_str.split(',').map(id => parseInt(id, 10)) : [];

            const eventDataForSchedule = {
                type: 'custom_event', 
                id: customEvent.custom_event_id, 
                title: customEvent.title,
                description: customEvent.description,
                start: customEvent.start_time,
                end: customEvent.end_time,
                all_day: !!customEvent.all_day,
                background_color: customEvent.background_color,
                text_color: customEvent.text_color,
                is_public: !!customEvent.is_public, 
                facility_id: customEvent.facility_id,
                resource_ids: resourceIdsArray,
                resource_names: customEvent.resource_names_str
            };

            for (let d = new Date(eventStartInBudapest); d < eventEndInBudapest; d.setMinutes(d.getMinutes() + 30)) {
                if (
                    d.getFullYear() === viewDateLocal.getFullYear() &&
                    d.getMonth() === viewDateLocal.getMonth() &&
                    d.getDate() === viewDateLocal.getDate()
                ) {
                    const slotHour = d.getHours();
                    const slotMinute = d.getMinutes();
                    const timeSlotKey = `${String(slotHour).padStart(2, '0')}:${String(slotMinute).padStart(2, '0')}`;
                    if (resourceIdsArray.length > 0) { 
                        resourceIdsArray.forEach(resId => {
                            if (schedule[timeSlotKey] && schedule[timeSlotKey].hasOwnProperty(resId) && schedule[timeSlotKey][resId] === null) {
                                console.log('CUSTOM EVENT SLOT:', timeSlotKey, resId, eventDataForSchedule);
                                schedule[timeSlotKey][resId] = eventDataForSchedule;
                            }
                        });
                    } else { // Létesítményszintű esemény
                        resources.forEach(resource => {
                            if (schedule[timeSlotKey] && schedule[timeSlotKey].hasOwnProperty(resource.id) && schedule[timeSlotKey][resource.id] === null) {
                                console.log('CUSTOM EVENT SLOT:', timeSlotKey, resource.id, eventDataForSchedule);
                                schedule[timeSlotKey][resource.id] = eventDataForSchedule;
                            }
                        });
                    }
                }
            }
        });
        
        // DEBUG: Célzott logolás konkrét cellákra
        console.log('SCHEDULE 14:00, 38:', schedule['14:00'] ? schedule['14:00'][38] : undefined);
        console.log('SCHEDULE 14:00, 39:', schedule['14:00'] ? schedule['14:00'][39] : undefined);
        console.log('SCHEDULE 15:00, 38:', schedule['15:00'] ? schedule['15:00'][38] : undefined);
        console.log('SCHEDULE 15:00, 39:', schedule['15:00'] ? schedule['15:00'][39] : undefined);
        if (schedule['14:00'] && schedule['14:00'][38]) {
            console.log('CUSTOM EVENT 14:00, 38:', schedule['14:00'][38].type, schedule['14:00'][38].title);
        }
        if (schedule['14:00'] && schedule['14:00'][39]) {
            console.log('CUSTOM EVENT 14:00, 39:', schedule['14:00'][39].type, schedule['14:00'][39].title);
        }
        if (schedule['15:00'] && schedule['15:00'][38]) {
            console.log('CUSTOM EVENT 15:00, 38:', schedule['15:00'][38].type, schedule['15:00'][38].title);
        }
        if (schedule['15:00'] && schedule['15:00'][39]) {
            console.log('CUSTOM EVENT 15:00, 39:', schedule['15:00'][39].type, schedule['15:00'][39].title);
        }
        // DEBUG: Válasz előtt logoljuk a schedule-t
        console.log('SCHEDULE BEFORE RESPONSE:', schedule);
        response.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        response.setHeader('Pragma', 'no-cache');
        response.setHeader('Expires', '0');

        response.json({ success: true, resources, schedule: JSON.parse(JSON.stringify(schedule)), timeSlots });

    } catch (error) {
        logger.error("[getDailyScheduleData] Hiba a napi menetrend adatok lekérdezésekor (AJAX).", { errorMessage: error.message, stack: error.stack, query: request.query });
        response.status(500).json({ success: false, message: 'Szerverhiba a menetrend adatok lekérésekor.' });
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("[getDailyScheduleData] DB connection release error.", { errorMessage: e.message }); } 
        }
    }
};

exports.listCustomEvents = async (request, response, next) => {
    logger.info('Admin egyedi események oldal kérése.', { adminUserId: request.session.userId, context: 'ScheduleController:listCustomEvents' });
    let connection;
    try {
        connection = await pool.getConnection();
        const sql = `SELECT ce.*, f.name as facility_name, 
                         GROUP_CONCAT(DISTINCT r.name SEPARATOR ', ') as resource_names
                         FROM custom_events ce
                         LEFT JOIN facilities f ON ce.facility_id = f.id
                         LEFT JOIN custom_event_resources cer ON ce.id = cer.event_id
                         LEFT JOIN resources r ON cer.resource_id = r.id
                         GROUP BY ce.id
                         ORDER BY ce.start_time DESC`;
        const [events] = await connection.execute(sql, []);
        
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        const [resources] = await connection.execute('SELECT id, name, facility_id FROM resources ORDER BY facility_id, name ASC', []);

        response.render('admin/custom_events_admin_page', {
            title: 'Egyedi Események Kezelése',
            current: 'custom_events',
            events,
            facilities,
            resources, 
            formData: {},
            errors: {}
        });
    } catch (error) {
        logger.error("Hiba az egyedi események listázásakor.", { errorMessage: error.message, stack: error.stack, context: 'ScheduleController:listCustomEvents' });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (listCustomEvents).", { errorMessage: e.message, context: 'ScheduleController:listCustomEvents' }); } 
        }
    }
};

// =====================================================================================
// === EGYSÉGESÍTETT VALIDÁCIÓ ÉS KEZELŐK (API ÉS FORM) ===
// =====================================================================================

// Segédfüggvény a validációs hibák egységes kezelésére
const handleValidationErrors = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        // API kérés esetén JSON választ adunk
        if (req.path.startsWith('/api/')) {
            return res.status(400).json({ success: false, message: "Érvénytelen adatok.", errors: errors.array() });
        }
        // Normál form post esetén re-renderelünk
        // Ezt a logikát a konkrét create/update funkciókban kezeljük, hogy a többi adatot is vissza tudjuk tölteni
        return next(errors); // Továbbadjuk a hibákat
    }
    next();
};

const customEventValidationRules = () => [
    body('title').notEmpty().withMessage('A cím megadása kötelező.').trim().isLength({ max: 255 }).withMessage('A cím maximum 255 karakter lehet.'),
    body('facility_id').notEmpty().withMessage('A létesítmény kiválasztása kötelező.').isInt({ min: 1 }).withMessage('Érvénytelen létesítmény azonosító.'),
    body('resource_ids').optional().isArray().withMessage('Az erőforrásoknak tömbnek kell lenniük.').customSanitizer(values => (Array.isArray(values) ? values.map(val => parseInt(val, 10)).filter(val => !isNaN(val) && val > 0) : [])),
    // JAVÍTÁS: A validáció a _local mezőkre vonatkozik
    body('start_time_local').notEmpty().withMessage('A kezdési időpont megadása kötelező.').isISO8601().withMessage('Érvénytelen kezdési dátumformátum.'),
    body('end_time_local').notEmpty().withMessage('A befejezési időpont megadása kötelező.').isISO8601().withMessage('Érvénytelen befejezési dátumformátum.')
        .custom((value, { req }) => {
            if (!(req.body.all_day === 'true' || req.body.all_day === true) && new Date(value) <= new Date(req.body.start_time_local)) {
                throw new Error('A befejezési időpontnak későbbinek kell lennie a kezdési időpontnál.');
            }
            return true;
        }),
    body('description').optional({ checkFalsy: true }).trim().isLength({ max: 1000 }).withMessage('A leírás maximum 1000 karakter lehet.'),
    body('all_day').optional(),
    body('is_public').optional(),
    body('background_color').optional({ checkFalsy: true }).isHexColor().withMessage('Érvénytelen háttérszín (HEX formátum szükséges).'),
    body('text_color').optional({ checkFalsy: true }).isHexColor().withMessage('Érvénytelen szövegszín (HEX formátum szükséges).')
];

exports.createCustomEventAdmin = [
    ...customEventValidationRules(),
    async (request, response, next) => {
        const errors = validationResult(request);
        const { title, facility_id, resource_ids, start_time_local, end_time_local, description, all_day, is_public, background_color, text_color } = request.body;
        const adminUserId = request.session.userId;
        
        if (!errors.isEmpty()) {
            return response.status(400).json({ success: false, message: 'Validációs hibák.', errors: errors.array() });
        }

        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            const startTimeUTC = new Date(start_time_local).toISOString();
            const endTimeUTC = new Date(end_time_local).toISOString();
            const isPublicValue = is_public === 'true' || is_public === true || is_public === 'on' ? 1 : 0; 
            const isAllDayValue = all_day === 'on' || all_day === true ? 1 : 0;
            
            const [eventResult] = await connection.execute(
                `INSERT INTO custom_events (title, facility_id, start_time, end_time, description, all_day, is_public, background_color, text_color, created_by, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [title, facility_id, startTimeUTC, endTimeUTC, description || null, isAllDayValue, isPublicValue, background_color || null, text_color || null, adminUserId]
            );
            const newEventId = eventResult.insertId;

            if (resource_ids && Array.isArray(resource_ids) && resource_ids.length > 0) {
                const resourceValues = resource_ids.map(resId => [newEventId, resId]);
                await connection.query('INSERT INTO custom_event_resources (event_id, resource_id) VALUES ?', [resourceValues]);
            }

            await connection.commit();
            request.flash('success', `Egyedi esemény (ID: ${newEventId}) sikeresen létrehozva.`);
            response.redirect('/admin/schedule/manage-custom-events');
        } catch (error) {
            if (connection) await connection.rollback();
            logger.error("Hiba az admin egyedi esemény létrehozásakor.", { errorMessage: error.message, stack: error.stack, context: 'ScheduleController:createCustomEventAdmin' });
            next(error);
        } finally {
            if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (createCustomEventAdmin).", { errorMessage: e.message, context: 'ScheduleController:createCustomEventAdmin' }); } }
        }
    }
];

exports.showEditCustomEventForm = async (request, response, next) => {
    const eventId = request.params.id;
    logger.info(`Admin egyedi esemény szerkesztő űrlap kérése (ID: ${eventId}).`, { adminUserId: request.session.userId, context: 'ScheduleController:showEditCustomEventForm' });
    let connection;
    try {
        connection = await pool.getConnection();
        const [eventRows] = await connection.execute('SELECT * FROM custom_events WHERE id = ?', [eventId]);
        if (eventRows.length === 0) {
            request.flash('error', 'A szerkesztendő egyedi esemény nem található.');
            return response.redirect('/admin/schedule/manage-custom-events');
        }
        const eventData = eventRows[0];
        
        const [linkedResources] = await connection.execute(
            'SELECT resource_id FROM custom_event_resources WHERE event_id = ?',
            [eventId]
        );
        eventData.resource_ids = linkedResources.map(lr => lr.resource_id); // Tömbként adjuk át

        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        // A modalhoz a létesítményhez tartozó összes erőforrást lekérdezzük, hogy a selectet feltölthessük
        const [allResourcesForFacility] = await connection.execute('SELECT id, name, facility_id FROM resources WHERE facility_id = ? ORDER BY name ASC', [eventData.facility_id]);
        
        const toLocalISOStringForInput = (dateStr) => { if (!dateStr) return '';
            const d = new Date(dateStr); 
            const localDate = new Date(d.valueOf() - d.getTimezoneOffset() * 60000);
            return localDate.toISOString().slice(0,16); };
        eventData.start_time_local = toLocalISOStringForInput(eventData.start_time);
        eventData.end_time_local = toLocalISOStringForInput(eventData.end_time);
        eventData.is_public = !!eventData.is_public; 

        response.render('admin/custom_event_edit_form', { 
            title: `Egyedi Esemény Szerkesztése (ID: ${eventData.id})`,
            current: 'custom_events',
            eventData, // Ez tartalmazza a resource_ids tömböt
            facilities,
            resources: allResourcesForFacility,
            errors: {}
        });
    } catch (error) {
        logger.error(`Hiba az admin egyedi esemény szerkesztő űrlap megjelenítésekor (ID: ${eventId}).`, { errorMessage: error.message, stack: error.stack, context: 'ScheduleController:showEditCustomEventForm' });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showEditCustomEventForm).", { errorMessage: e.message, context: 'ScheduleController:showEditCustomEventForm' }); } 
        }
    }
};



exports.updateCustomEventAdmin = [
    param('id').isInt({ min: 1 }),
    ...customEventValidationRules(),
    async (request, response, next) => {
        const errors = validationResult(request);
        const eventId = request.params.id;
        const { title, facility_id, resource_ids, start_time_local, end_time_local, description, all_day, is_public, background_color, text_color } = request.body;
        const adminUserId = request.session.userId; 
        
        if (!errors.isEmpty()) {
            logger.warn('Validációs hibák egyedi esemény frissítésekor (Admin).', { eventId, errors: errors.array(), body: request.body, context: 'ScheduleController:updateCustomEventAdmin' });
            let connection;
            try {
                connection = await pool.getConnection();
                const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
                // A modalhoz az esemény létesítményéhez tartozó erőforrásokat kellene lekérdezni,
                // vagy ha a facility_id is változott, akkor az újat.
                const currentFacilityIdForResources = facility_id || (await connection.execute('SELECT facility_id FROM custom_events WHERE id = ?', [eventId]))[0][0]?.facility_id;
                const [currentFacilityResources] = await connection.execute('SELECT id, name FROM resources WHERE facility_id = ? ORDER BY name ASC', [currentFacilityIdForResources]);
                
                const eventDataForForm = { ...request.body, id: eventId, resource_ids: resource_ids || [] }; 
                eventDataForForm.is_public = is_public === 'true' || is_public === true || is_public === 'on';

                return response.status(400).render('admin/custom_event_edit_form', {
                    title: `Egyedi Esemény Szerkesztése (ID: ${eventId})`, current: 'custom_events',
                    eventData: eventDataForForm, facilities, resources: currentFacilityResources, errors: errors.mapped()
                });
            } catch (dbError) { return next(dbError); }
            finally { 
                if (connection) { 
                    try { await connection.release(); } 
                    catch(e){ logger.error("DB connection release error in validation fail (updateCustomEventAdmin).", { errorMessage: e.message, context: 'ScheduleController:updateCustomEventAdmin' }); } 
                } 
            }
        }
        
        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            const startTimeUTC = new Date(start_time_local).toISOString();
            const endTimeUTC = new Date(end_time_local).toISOString();
            const isPublicValue = is_public === 'true' || is_public === true || is_public === 'on' ? 1 : 0;

            const sql = `UPDATE custom_events SET 
                            title = ?, facility_id = ?, start_time = ?, end_time = ?, description = ?, 
                            all_day = ?, is_public = ?, background_color = ?, text_color = ?, 
                            updated_at = NOW() 
                         WHERE id = ?`;
            const params = [
                title, facility_id, startTimeUTC, endTimeUTC, description || null, 
                all_day === 'on' || all_day === true ? 1 : 0, isPublicValue, background_color || null, text_color || null, 
                eventId
            ];
            const [updateResult] = await connection.execute(sql, params);

            if (updateResult.affectedRows === 0) {
                await connection.rollback();
                request.flash('error', 'Az egyedi esemény frissítése sikertelen (nem található).');
                return response.redirect('/admin/schedule/manage-custom-events');
            }
            
            await connection.execute('DELETE FROM custom_event_resources WHERE event_id = ?', [eventId]);
            if (resource_ids && Array.isArray(resource_ids) && resource_ids.length > 0) {
                const resourceValues = resource_ids.map(resId => [eventId, resId]);
                await connection.query('INSERT INTO custom_event_resources (event_id, resource_id) VALUES ?', [resourceValues]);
            }

            await connection.commit();
            logger.info(`Admin (ID: ${adminUserId}) frissítette az egyedi eseményt (ID: ${eventId}). Kapcsolt erőforrások: ${resource_ids ? resource_ids.join(', ') : 'Nincs'}`, { context: 'ScheduleController:updateCustomEventAdmin' });
            request.flash('success', `Egyedi esemény (ID: ${eventId}) sikeresen frissítve.`);
            response.redirect('/admin/schedule/manage-custom-events');
        } catch (error) {
            if (connection) await connection.rollback();
            logger.error(`Hiba az admin egyedi esemény frissítésekor (ID: ${eventId}).`, { errorMessage: error.message, stack: error.stack, context: 'ScheduleController:updateCustomEventAdmin' });
            next(error);
        } finally {
            if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (updateCustomEventAdmin).", { errorMessage: e.message }); } }
        }
    }
];



exports.deleteCustomEventAdmin = [
    param('id').isInt({ min: 1 }),
    async (request, response, next) => {
        // A FOREIGN KEY ON DELETE CASCADE miatt a custom_event_resources táblából automatikusan törlődnek a kapcsolódó sorok.
        // Ha nem lenne ON DELETE CASCADE, akkor itt kellene először a kapcsolótáblából törölni:
        // await connection.execute('DELETE FROM custom_event_resources WHERE event_id = ?', [eventId]);
        // Majd utána: await connection.execute('DELETE FROM custom_events WHERE id = ?', [eventId]);
        const eventId = request.params.id;
        const adminUserId = request.session.userId;
        logger.info(`Admin egyedi esemény törlési kísérlet (ID: ${eventId}).`, { adminUserId, context: 'ScheduleController:deleteCustomEventAdmin' });
        let connection;
        try {
            connection = await pool.getConnection();
            const [result] = await connection.execute('DELETE FROM custom_events WHERE id = ?', [eventId]);
            if (result.affectedRows === 0) {
                request.flash('error', 'Az egyedi esemény törlése sikertelen (nem található).');
            } else {
                logger.info(`Admin (ID: ${adminUserId}) törölte az egyedi eseményt (ID: ${eventId}).`, { context: 'ScheduleController:deleteCustomEventAdmin' });
                request.flash('success', `Egyedi esemény (ID: ${eventId}) sikeresen törölve.`);
            }
            response.redirect('/admin/schedule/manage-custom-events');
        } catch (error) {
            logger.error(`Hiba az admin egyedi esemény törlésekor (ID: ${eventId}).`, { errorMessage: error.message, stack: error.stack, context: 'ScheduleController:deleteCustomEventAdmin' });
            next(error);
        } finally {
            if (connection) { 
                try { await connection.release(); } 
                catch (e) { logger.error("DB connection release error (deleteCustomEventAdmin).", { errorMessage: e.message, context: 'ScheduleController:deleteCustomEventAdmin' }); } 
            }
        }
    }
];

// =====================================================================================
// === API VÉGPONTOK (JAVÍTOTT VALIDÁCIÓVAL ÉS ADATKEZELÉSSEL) ===
// =====================================================================================

exports.getCustomEvents = async (request, response, next) => {
    const { start, end, facility_id, resource_id } = request.query; 
    if (!start || !end) { return response.status(400).json({ success: false, message: 'Hiányzó start vagy end paraméter.' });}

    let sql = `
        SELECT 
            ce.id as custom_event_id, ce.title, ce.description, ce.start_time, ce.end_time, 
            ce.all_day, ce.background_color, ce.text_color, ce.is_public, 
            ce.facility_id, f.name as facility_name,
            GROUP_CONCAT(DISTINCT cer.resource_id) as resource_ids_str,
            GROUP_CONCAT(DISTINCT r.name SEPARATOR ', ') as resource_names_str
        FROM custom_events ce
        LEFT JOIN facilities f ON ce.facility_id = f.id
        LEFT JOIN custom_event_resources cer ON ce.id = cer.event_id
        LEFT JOIN resources r ON cer.resource_id = r.id
        WHERE ce.start_time < ? AND ce.end_time > ?
    `;
    const params = [end, start];

    if (facility_id) { sql += ' AND ce.facility_id = ?'; params.push(facility_id); }
    if (resource_id) { sql += ' AND (cer.resource_id = ? OR NOT EXISTS (SELECT 1 FROM custom_event_resources cer_check WHERE cer_check.event_id = ce.id))'; params.push(resource_id); }
    
    sql += ' GROUP BY ce.id ORDER BY ce.start_time ASC';

    let connection;
    try {
        connection = await pool.getConnection();
        const [eventRows] = await connection.execute(sql, params);
        
        const eventsForCalendar = eventRows.map(event => ({
            id: event.custom_event_id, 
            title: event.title,
            start: event.start_time,
            end: event.end_time,
            allDay: !!event.all_day, 
            backgroundColor: event.background_color || '#FF5722', 
            borderColor: event.background_color || '#FF5722', 
            textColor: event.text_color || '#FFFFFF',
            display: 'block',
            extendedProps: {
                type: 'custom_event', 
                description: event.description,
                facility_id: event.facility_id,
                facilityName: event.facility_name,
                resource_ids: event.resource_ids_str ? event.resource_ids_str.split(',').map(id => parseInt(id, 10)) : [],
                resource_names: event.resource_names_str || null,
                is_public: !!event.is_public
            }
        }));
        response.json(eventsForCalendar); 
    } catch (error) {
        logger.error("Hiba az egyedi események API lekérdezésekor.", { errorMessage: error.message, stack: error.stack, query: request.query, context: 'ScheduleController:getCustomEventsAPI' });
        response.status(500).json({ success: false, message: 'Szerverhiba az egyedi események lekérésekor.' });
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (getCustomEventsAPI).", { errorMessage: e.message, context: 'ScheduleController:getCustomEventsAPI' }); } 
        }
    }
};

exports.createCustomEvent = [
    ...customEventValidationRules(), // Egységes validáció használata
    handleValidationErrors,
    async (request, response, next) => {
        const { title, facility_id, resource_ids, start_time_local, end_time_local, description, all_day, is_public, background_color, text_color } = request.body;
        
        const startTimeUTC = new Date(start_time_local).toISOString();
        const endTimeUTC = new Date(end_time_local).toISOString();
        const isPublicValue = (is_public === true || is_public === 'true') ? 1 : 0;
        const isAllDayValue = (all_day === true || all_day === 'true') ? 1 : 0;
        const adminUserId = request.user.id; 

        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();
            
            const [eventResult] = await connection.execute(
                `INSERT INTO custom_events (title, facility_id, start_time, end_time, description, all_day, is_public, background_color, text_color, created_by, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [title, facility_id, startTimeUTC, endTimeUTC, description || null, isAllDayValue, isPublicValue, background_color || null, text_color || null, adminUserId]
            );
            const newEventId = eventResult.insertId;
            
            if (resource_ids && Array.isArray(resource_ids) && resource_ids.length > 0) {
                const resourceValues = resource_ids.map(resId => [newEventId, resId]);
                await connection.query('INSERT INTO custom_event_resources (event_id, resource_id) VALUES ?', [resourceValues]);
            }
            
            await connection.commit();
            response.status(201).json({ success: true, message: 'Egyedi esemény sikeresen létrehozva.', eventId: newEventId });
        } catch (error) { 
            if(connection) await connection.rollback(); 
            logger.error("Hiba az egyedi esemény API létrehozásakor.", { errorMessage: error.message, stack: error.stack });
            next(error); 
        } 
        finally { if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (createCustomEvent API).", { errorMessage: e.message, context: 'ScheduleController:createCustomEventAPI' }); }  } }
    }
];

exports.updateCustomEvent = [
    param('id').isInt({ min: 1 }),
    ...customEventValidationRules(), // Egységes validáció használata
    handleValidationErrors,
    async (request, response, next) => {
        const eventId = request.params.id;
        const { title, facility_id, resource_ids, start_time_local, end_time_local, description, all_day, is_public, background_color, text_color } = request.body;
        
        const startTimeUTC = new Date(start_time_local).toISOString();
        const endTimeUTC = new Date(end_time_local).toISOString();
        const isPublicValue = (is_public === 'true' || is_public === true) ? 1 : 0;
        const isAllDayValue = (all_day === 'true' || all_day === true) ? 1 : 0;
        
        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();
            
            const [updateResult] = await connection.execute(
                `UPDATE custom_events SET 
                    title = ?, facility_id = ?, start_time = ?, end_time = ?, description = ?, 
                    all_day = ?, is_public = ?, background_color = ?, text_color = ?, 
                    updated_at = NOW() 
                 WHERE id = ?`,
                [title, facility_id, startTimeUTC, endTimeUTC, description || null, isAllDayValue, isPublicValue, background_color || null, text_color || null, eventId]
            );

            if (updateResult.affectedRows === 0) { 
                await connection.rollback(); 
                return response.status(404).json({ success: false, message: 'Esemény nem található a frissítéshez.' });
            }

            await connection.execute('DELETE FROM custom_event_resources WHERE event_id = ?', [eventId]);
            if (resource_ids && Array.isArray(resource_ids) && resource_ids.length > 0) {
                const resourceValues = resource_ids.map(resId => [eventId, resId]);
                await connection.query('INSERT INTO custom_event_resources (event_id, resource_id) VALUES ?', [resourceValues]);
            }
            
            await connection.commit();
            response.json({ success: true, message: 'Egyedi esemény sikeresen frissítve.' });
        } catch (error) { 
            if(connection) await connection.rollback();
            logger.error(`Hiba az egyedi esemény (ID: ${eventId}) API frissítésekor.`, { errorMessage: error.message, stack: error.stack });
            next(error); 
        } 
        finally { if (connection) { try { await connection.release(); } catch (e) {  logger.error(`Hiba az egyedi esemény (ID: ${eventId}) API frissítésekor.`, { errorMessage: error.message, stack: error.stack }); } } }
    }
];

exports.deleteCustomEvent = [
    param('id').isInt({ min: 1 }).withMessage('Érvénytelen esemény azonosító.'),
    handleValidationErrors,
    async (request, response, next) => {
        const eventId = request.params.id;
        let connection;
        try {
            connection = await pool.getConnection();
            const [result] = await connection.execute('DELETE FROM custom_events WHERE id = ?', [eventId]);
            if (result.affectedRows === 0) {
                return response.status(404).json({ success: false, message: 'Esemény nem található.' });
            }
            response.json({ success: true, message: 'Egyedi esemény sikeresen törölve.' });
        } catch (error) {
            logger.error(`Hiba az egyedi esemény (ID: ${eventId}) API törlésekor.`, { errorMessage: error.message, stack: error.stack });
            next(error);
        } finally {
            if (connection) { 
                try { await connection.release(); } 
                catch(e) { logger.error("DB connection release error (deleteCustomEventAPI).", { errorMessage: e.message });} 
            }
        }
    }
];

exports.getMonthlyEventsData = async (request, response, next) => {
    const { start, end, facility_id, resource_id } = request.query;
    if (!start || !end) { return response.status(400).json({ success: false, message: 'Hiányzó start vagy end paraméter.' });
    }
    let connection;
    try {
        connection = await pool.getConnection();
        const eventsForCalendar = [];
        // Foglalások lekérdezése (SQL és feldolgozás változatlan)
        let bookingsSql = `
            SELECT b.id as booking_id, b.user_id, b.resource_id, b.start_time, b.end_time, 
                   b.status, b.payment_status,
                   u.username, u.fullname, 
                   r.name as resource_name,
                   f.id as facility_id_for_booking 
            FROM bookings b
            JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE b.status != 'cancelled'
            AND b.start_time < ? AND b.end_time > ?`;
        const bookingParams = [end, start];

        if (facility_id) {
            bookingsSql += ` AND r.facility_id = ?`;
            bookingParams.push(facility_id);
        }
        if (resource_id) {
            bookingsSql += ` AND b.resource_id = ?`;
            bookingParams.push(resource_id);
        }
        const [bookingRows] = await connection.execute(bookingsSql, bookingParams);
        bookingRows.forEach(b => {
            eventsForCalendar.push({
                id: b.booking_id, 
                title: `${b.fullname || b.username} (${b.resource_name})`,
                start: b.start_time,
                end: b.end_time,
                allDay: false, 
                extendedProps: {
                    type: 'booking',
                    status: b.status,
                    payment_status: b.payment_status,
                    user_id: b.user_id,
                    username: b.username,
                    fullname: b.fullname,
                    resource_id: b.resource_id,
                    resource_name: b.resource_name,
                    facility_id: b.facility_id_for_booking 
                }
            });
        });

        // Egyedi események lekérdezése
        let customEventsSql = `
            SELECT ce.id as custom_event_id, ce.title, ce.description, ce.start_time, ce.end_time, 
                   ce.all_day, ce.background_color, ce.text_color, ce.is_public, 
                   ce.facility_id, 
                   GROUP_CONCAT(DISTINCT cer.resource_id) as resource_ids_str,
                   GROUP_CONCAT(DISTINCT r.name SEPARATOR ', ') as resource_names_str
            FROM custom_events ce
            LEFT JOIN custom_event_resources cer ON ce.id = cer.event_id
            LEFT JOIN resources r ON cer.resource_id = r.id
            WHERE ce.start_time < ? AND ce.end_time > ?`;
        const customEventParams = [end, start];
        if (facility_id) { customEventsSql += ` AND ce.facility_id = ?`; customEventParams.push(facility_id); }
        // A resource_id szűrés bonyolultabb, ha egy esemény több pályához is tartozhat.
        // Most azokra szűrünk, amelyek VAGY ehhez a resource_id-hoz vannak kötve, VAGY létesítményszintűek.
        if (resource_id) { customEventsSql += ` AND (cer.resource_id = ? OR NOT EXISTS (SELECT 1 FROM custom_event_resources cer_check WHERE cer_check.event_id = ce.id))`; customEventParams.push(resource_id); }
        customEventsSql += ' GROUP BY ce.id';

        const [customEventRows] = await connection.execute(customEventsSql, customEventParams);
        customEventRows.forEach(ce => {
            eventsForCalendar.push({
                id: ce.custom_event_id, title: ce.title, start: ce.start_time, end: ce.end_time, allDay: !!ce.all_day,
                backgroundColor: ce.background_color, borderColor: ce.background_color, textColor: ce.text_color,
                extendedProps: {
                    type: 'custom_event', description: ce.description, facility_id: ce.facility_id,
                    resource_ids: ce.resource_ids_str ? ce.resource_ids_str.split(',').map(id => parseInt(id, 10)) : [],
                    resource_names: ce.resource_names_str || null,
                    is_public: !!ce.is_public 
                }
            });
        });
        response.json(eventsForCalendar);
    } catch (error) {
        logger.error("Hiba a havi menetrend adatok API lekérdezésekor.", { errorMessage: error.message, stack: error.stack, query: request.query, context: 'ScheduleController:getMonthlyEventsData' });
        response.status(500).json([]); 
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (getMonthlyEventsData).", { errorMessage: e.message, context: 'ScheduleController:getMonthlyEventsData' }); } 
        }
    }
};

console.log('[ScheduleController DEBUG] Module loaded.');
