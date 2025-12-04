// controllers/reception/receptionController.js
const pool = require('../../config/db');
const logger = require('../../config/logger');
const fs = require('fs');
const path = require('path');


/**
 * GET /reception - Megjeleníti a recepciós felület főoldalát (interaktív naptárral).
 * JAVÍTOTT FUNKCIÓ: Most már ez az oldal lesz a fő nézet, és lekérdezi a szükséges adatokat.
 */
exports.showReceptionDashboard = async (req, res, next) => {
    logger.info(`Recepciós dashboard kérés érkezett: User #${req.user.id}`);
    let connection;
    try {
        connection = await pool.getConnection();
        
        // A recepciós csak azokat a létesítményeket látja, amihez joga van
        const facilityIds = req.user.facilityRoles.map(fr => fr.facility_id);

        let facilities = [];
        if (facilityIds.length > 0) {
            const placeholders = facilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(
                `SELECT id, name FROM facilities WHERE id IN (${placeholders}) ORDER BY name ASC`,
                facilityIds
            );
            facilities = facilityRows;
        }

        // Lekérdezzük az összes felhasználót, hogy az admin/recepciós más nevében is foglalhasson.
        const [users] = await connection.execute('SELECT id, username, fullname FROM users WHERE is_active = 1 ORDER BY fullname ASC, username ASC');

        // Felhasználói szerepkörök lekérdezése
        let userRoles = [];
        if (req.user && req.user.id) {
            const [roleRows] = await connection.execute(
                'SELECT r.name FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = ?',
                [req.user.id]
            );
            userRoles = roleRows.map(row => row.name);
        }

        res.render('reception/reception_dashboard', {
            title: 'Recepciós - Napi Menetrend',
            user: req.user,
            current: '/reception',
            facilities: facilities,
            users: users, // Átadjuk a felhasználókat a nézetnek
            userRoles: userRoles,
            username: req.user.username || req.user.fullname || 'Reception',
            viewDate: new Date().toISOString().split('T')[0]
        });
    } catch (error) {
        logger.error("Hiba a recepciós felület megjelenítésekor.", { errorMessage: error.message });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /reception/schedule - Recepciós napi menetrend oldal
 */
exports.showSchedulePage = async (request, response, next) => {
    logger.info('Recepciós napi menetrend oldal kérése.', { userId: request.user.id });
    let connection;
    try {
        connection = await pool.getConnection();
        const facilityIds = request.user.facilityRoles.map(fr => fr.facility_id);

        let facilities = [];
        if (facilityIds.length > 0) {
            // JAVÍTÁS: Itt is a dinamikus placeholder-eket használjuk.
            const placeholders = facilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(
                `SELECT id, name FROM facilities WHERE id IN (${placeholders}) ORDER BY name ASC`,
                facilityIds
            );
            facilities = facilityRows;
        }

        response.render('reception/schedule', {
            title: 'Recepciós Napi Menetrend',
            facilities: facilities,
            selectedFacilityId: facilities.length > 0 ? facilities[0].id : null,
            viewDate: new Date().toISOString().split('T')[0]
        });
    } catch (error) {
        logger.error("Hiba a recepciós menetrend oldal megjelenítésekor.", { errorMessage: error.message, stack: error.stack });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /reception/api/schedule - API végpont a menetrend adatok lekéréséhez
 */
exports.getScheduleData = async (request, response, next) => {
    const { facility_id, date } = request.query;
    
    const hasAccess = request.user.facilityRoles.some(fr => fr.facility_id == facility_id);
    if (!hasAccess && !request.user.roles.includes('admin')) {
        return response.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
    }

    if (!date || !facility_id) {
        return response.status(400).json({ success: false, message: 'Hiányzó dátum vagy létesítmény azonosító.' });
    }

    const startDate = new Date(`${date}T00:00:00.000Z`);
    const endDate = new Date(`${date}T23:59:59.999Z`);

    let connection;
    try {
        connection = await pool.getConnection();
        const sql = `
            SELECT 
                b.id, b.start_time, b.end_time, b.status, b.payment_status, b.checked_in_at,
                r.name as resource_name,
                u.username, u.fullname
            FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            JOIN users u ON b.user_id = u.id
            WHERE r.facility_id = ? AND b.status = 'confirmed'
            AND b.start_time >= ? AND b.start_time < ?
            ORDER BY b.start_time ASC, r.name ASC
        `;
        const [bookings] = await connection.execute(sql, [facility_id, startDate, endDate]);
        response.json({ success: true, bookings });
    } catch (error) {
        logger.error("[API/Reception] Hiba a menetrend adatok lekérésekor.", { error: error.message });
        response.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /reception/api/check-in/:bookingId - Kezeli a vendég becsekkolását.
 */
exports.handleCheckIn = async (request, response, next) => {
    const { bookingId } = request.params;
    logger.info(`Becsekkolás kérés érkezett. Booking ID: ${bookingId}`, { userId: request.user.id });

    let connection;
    try {
        connection = await pool.getConnection();
        
        const [result] = await connection.execute(
            "UPDATE bookings SET checked_in_at = NOW() WHERE id = ? AND checked_in_at IS NULL",
            [bookingId]
        );
        if (result.affectedRows === 0) {
            return response.status(404).json({ success: false, message: 'A foglalás nem található, vagy már be lett csekkolva.' });
        }
        response.json({ success: true, message: 'A vendég sikeresen becsekkolva.' });
    } catch (error) {
        logger.error(`Hiba a foglalás (ID: ${bookingId}) becsekkolásakor.`, { error: error.message });
        response.status(500).json({ success: false, message: 'Szerverhiba történt a becsekkolás során.' });
    } finally {
        if (connection) connection.release();
    }
};



/**
 * GET /reception/products
 * Megjeleníti a termékkiadó (POS) oldalt.
 */
exports.showProductsPage = async (request, response, next) => {
    logger.info('Recepciós termékkiadó oldal kérése.', { userId: request.user.id });
    let connection;
    try {
        connection = await pool.getConnection();
        const facilityIds = request.user.facilityRoles.map(fr => fr.facility_id);

        let facilities = [];
        if (facilityIds && facilityIds.length > 0) {
            const placeholders = facilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(
                `SELECT id, name FROM facilities WHERE id IN (${placeholders}) ORDER BY name ASC`,
                facilityIds
            );
            facilities = facilityRows;
        } else {
            logger.warn(`A recepciós (ID: ${request.user.id}) megpróbálta elérni a termékkiadót, de nincs hozzárendelt létesítménye.`);
        }

        response.render('reception/products', {
            title: 'Recepció - Termékkiadás',
            facilities: facilities,
            current: 'products',
            user: request.user, // Átadjuk a user objektumot a partials-hoz
            csrfToken: request.csrfToken() // Átadjuk a CSRF tokent
        });
    } catch (error) {
        logger.error("Hiba a recepciós termékkiadó oldal megjelenítésekor.", { errorMessage: error.message });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};


/**
 * GET /reception/api/products
 * API végpont a termékek lekérdezéséhez, kategóriák szerint csoportosítva.
 */
exports.getProductsApi = async (request, response, next) => {
    const { facility_id } = request.query;
    if (!facility_id) {
        return response.status(400).json({ success: false, message: 'Létesítmény azonosító megadása kötelező.' });
    }
    
    try {
        const [products] = await pool.execute(
            'SELECT id, name, category, price, stock_quantity FROM products WHERE facility_id = ? AND is_active = 1 ORDER BY category, name ASC',
            [facility_id]
        );
        
        // Termékek csoportosítása kategória szerint
        const groupedProducts = products.reduce((acc, product) => {
            const category = product.category || 'Egyéb';
            if (!acc[category]) {
                acc[category] = [];
            }
            acc[category].push(product);
            return acc;
        }, {});

        response.json({ success: true, products: groupedProducts });
    } catch (error) {
        logger.error("Hiba a termékek API lekérdezésekor.", { error: error.message });
        response.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    }
};


/**
 * POST /reception/api/sell
 * Kezeli a termékek eladását.
 */
exports.handleProductSale = async (request, response, next) => {
    const { facility_id, items, payment_method } = request.body;
    const receptionistId = request.user.id;

    if (!facility_id || !Array.isArray(items) || items.length === 0) {
        return response.status(400).json({ success: false, message: 'Érvénytelen kérés.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        for (const item of items) {
            const [productRows] = await connection.execute('SELECT name, price, stock_quantity FROM products WHERE id = ? AND facility_id = ? FOR UPDATE', [item.id, facility_id]);
            
            if (productRows.length === 0) {
                throw new Error(`A(z) ${item.id} azonosítójú termék nem található a létesítményben.`);
            }
            const product = productRows[0];

            if (product.stock_quantity < item.quantity) {
                throw new Error(`Nincs elegendő készlet a(z) "${product.name}" termékből. Elérhető: ${product.stock_quantity} db.`);
            }

            const newStock = product.stock_quantity - item.quantity;
            await connection.execute('UPDATE products SET stock_quantity = ? WHERE id = ?', [newStock, item.id]);

            await connection.execute(
                'INSERT INTO product_sales (product_id, receptionist_id, quantity, unit_price, total_price, payment_method) VALUES (?, ?, ?, ?, ?, ?)',
                [item.id, receptionistId, item.quantity, product.price, item.quantity * product.price, payment_method || 'cash']
            );
        }

        await connection.commit();
        response.json({ success: true, message: 'Az eladás sikeresen rögzítve.' });

    } catch (error) {
        if (connection) await connection.rollback();
        logger.error("Hiba a termék eladásakor.", { error: error.message, saleData: request.body });
        response.status(500).json({ success: false, message: error.message });
    } finally {
        if (connection) connection.release();
    }
};


// ===================================================================
// === ÚJ FUNKCIÓK AZ ÜZENŐFALHOZ ===
// ===================================================================

/**
 * GET /reception/wall
 * Megjeleníti az üzenőfal oldalt.
 */
exports.showWallPage = async (request, response, next) => {
    logger.info('Recepciós üzenőfal oldal kérése.', { userId: request.user.id });
    response.render('reception/wall', {
        title: 'Recepció - Üzenőfal',
        user: request.user,
        current: 'wall',
        csrfToken: request.csrfToken()
    });
};

/**
 * GET /reception/api/messages
 * API végpont az üzenetek lekérdezéséhez.
 */
exports.getMessages = async (request, response, next) => {
    try {
        const [messages] = await pool.execute(`
            SELECT m.id, m.message, m.is_pinned, m.created_at, u.username, u.fullname
            FROM reception_messages m
            JOIN users u ON m.user_id = u.id
            ORDER BY m.is_pinned DESC, m.created_at DESC
            LIMIT 50
        `);
        response.json({ success: true, messages });
    } catch (error) {
        logger.error("Hiba az üzenőfal üzeneteinek lekérdezésekor.", { error: error.message });
        response.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    }
};

/**
 * POST /reception/api/messages
 * Új üzenet rögzítése az üzenőfalra.
 */
exports.postMessage = async (request, response, next) => {
    const { message } = request.body;
    const userId = request.user.id;

    if (!message || message.trim() === '') {
        return response.status(400).json({ success: false, message: 'Az üzenet nem lehet üres.' });
    }

    try {
        await pool.execute(
            'INSERT INTO reception_messages (user_id, message) VALUES (?, ?)',
            [userId, message.trim()]
        );
        response.status(201).json({ success: true, message: 'Üzenet sikeresen rögzítve.' });
    } catch (error) {
        logger.error("Hiba új üzenet rögzítésekor.", { error: error.message });
        response.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    }
};




// ===================================================================
// === NAPI ÖSSZESÍTŐ FUNKCIÓK (JAVÍTOTT VERZIÓ) ===
// ===================================================================

/**
 * GET /reception/summary
 * Megjeleníti a napi összesítő oldalt.
 */
exports.showSummaryPage = async (request, response, next) => {
    logger.info('Recepciós napi összesítő oldal kérése.', { userId: request.user.id });
    let connection;
    try {
        connection = await pool.getConnection();
        const facilityIds = request.user.facilityRoles.map(fr => fr.facility_id);

        let facilities = [];
        if (facilityIds && facilityIds.length > 0) {
            const placeholders = facilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(
                `SELECT id, name FROM facilities WHERE id IN (${placeholders}) ORDER BY name ASC`,
                facilityIds
            );
            facilities = facilityRows;
        }

        response.render('reception/summary', {
            title: 'Recepció - Napi Összesítő',
            facilities: facilities,
            current: 'summary',
            user: request.user,
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        logger.error("Hiba a recepciós összesítő oldal megjelenítésekor.", { errorMessage: error.message });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /reception/api/summary
 * API végpont a napi összesítő adatainak lekérdezéséhez.
 */
exports.getSummaryData = async (request, response, next) => {
    const { facility_id, date } = request.query;
    
    const hasAccess = request.user.facilityRoles.some(fr => fr.facility_id == facility_id);
    if (!hasAccess && !request.user.roles.includes('admin')) {
        return response.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
    }

    const startDate = new Date(`${date}T00:00:00.000Z`);
    const endDate = new Date(`${date}T23:59:59.999Z`);

    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Foglalási bevételek és adatok
        const [bookings] = await connection.execute(`
            SELECT b.id, b.start_time, b.end_time, b.user_id, u.fullname, r.name as resource_name,
                   (SELECT SUM(p.price) FROM prices p WHERE p.resource_id = b.resource_id) as calculated_price
            FROM bookings b
            JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id = ? AND b.paid_at >= ? AND b.paid_at <= ? AND b.status = 'confirmed'
        `, [facility_id, startDate, endDate]);

        const bookingRevenue = bookings.reduce((sum, booking) => sum + (booking.calculated_price || 0), 0);

        // 2. Termék eladási bevételek és adatok
        const [sales] = await connection.execute(`
            SELECT ps.quantity, ps.total_price, p.name as product_name
            FROM product_sales ps
            JOIN products p ON ps.product_id = p.id
            WHERE p.facility_id = ? AND ps.sale_timestamp >= ? AND ps.sale_timestamp <= ?
        `, [facility_id, startDate, endDate]);

        const productRevenue = sales.reduce((sum, sale) => sum + sale.total_price, 0);

        // 3. Becsekkolt vendégek száma
        // JAVÍTÁS: A lekérdezés most már helyesen, a 'resources' táblán keresztül szűr a létesítményre.
        const [checkIns] = await connection.execute(
            `SELECT COUNT(b.id) as checkin_count 
             FROM bookings b
             JOIN resources r ON b.resource_id = r.id
             WHERE r.facility_id = ? AND b.checked_in_at >= ? AND b.checked_in_at <= ?`,
            [facility_id, startDate, endDate]
        );

        response.json({
            success: true,
            summary: {
                bookingRevenue: bookingRevenue,
                productRevenue: productRevenue,
                totalRevenue: bookingRevenue + productRevenue,
                checkedInCount: checkIns[0].checkin_count || 0,
            },
            details: {
                paidBookings: bookings,
                productSales: sales
            }
        });

    } catch (error) {
        logger.error("Hiba a napi összesítő API adatok lekérésekor.", { error: error.message });
        response.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};



// ===================================================================
// === ÚJ FUNKCIÓK A LELTÁROZÁSHOZ ===
// ===================================================================

/**
 * GET /reception/inventory
 * Megjeleníti a leltározó oldalt.
 */
exports.showInventoryPage = async (request, response, next) => {
    logger.info('Recepciós leltározó oldal kérése.', { userId: request.user.id });
    let connection;
    try {
        connection = await pool.getConnection();
        const facilityIds = request.user.facilityRoles.map(fr => fr.facility_id);

        let facilities = [];
        if (facilityIds && facilityIds.length > 0) {
            const placeholders = facilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(
                `SELECT id, name FROM facilities WHERE id IN (${placeholders}) ORDER BY name ASC`,
                facilityIds
            );
            facilities = facilityRows;
        }

        response.render('reception/inventory', {
            title: 'Recepció - Leltár',
            facilities: facilities,
            current: 'inventory',
            user: request.user,
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        logger.error("Hiba a recepciós leltározó oldal megjelenítésekor.", { errorMessage: error.message });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /reception/api/inventory
 * Frissíti a termékek készletét a leltár alapján.
 */
exports.handleInventoryUpdate = async (request, response, next) => {
    const { facility_id, inventory } = request.body; // inventory: [{id, new_quantity}, ...]
    const receptionistId = request.user.id;

    if (!facility_id || !Array.isArray(inventory) || inventory.length === 0) {
        return response.status(400).json({ success: false, message: 'Érvénytelen kérés.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        for (const item of inventory) {
            const newQuantity = parseInt(item.new_quantity, 10);
            if (isNaN(newQuantity) || newQuantity < 0) {
                throw new Error(`Érvénytelen mennyiség a(z) ${item.id} azonosítójú terméknél.`);
            }

            const [productRows] = await connection.execute('SELECT stock_quantity FROM products WHERE id = ? AND facility_id = ? FOR UPDATE', [item.id, facility_id]);
            
            if (productRows.length === 0) {
                throw new Error(`A(z) ${item.id} azonosítójú termék nem található a létesítményben.`);
            }
            const oldQuantity = productRows[0].stock_quantity;

            // Csak akkor naplózunk és frissítünk, ha van változás
            if (oldQuantity !== newQuantity) {
                // Készlet frissítése
                await connection.execute('UPDATE products SET stock_quantity = ? WHERE id = ?', [newQuantity, item.id]);

                // Változás naplózása
                await connection.execute(
                    'INSERT INTO inventory_logs (product_id, user_id, facility_id, old_quantity, new_quantity, change_reason) VALUES (?, ?, ?, ?, ?, ?)',
                    [item.id, receptionistId, facility_id, oldQuantity, newQuantity, 'Leltár']
                );
            }
        }

        await connection.commit();
        response.json({ success: true, message: 'Leltár sikeresen rögzítve.' });

    } catch (error) {
        if (connection) await connection.rollback();
        logger.error("Hiba a leltár rögzítésekor.", { error: error.message, inventoryData: request.body });
        response.status(500).json({ success: false, message: error.message });
    } finally {
        if (connection) connection.release();
    }
};




/**
 * GET /reception/tabular-schedule - A táblázatos napi menetrend oldal megjelenítése
 */
exports.showTabularSchedulePage = async (request, response, next) => {
    logger.info('Recepciós táblázatos menetrend oldal kérése.', { userId: request.user.id });
    let connection;
    try {
        connection = await pool.getConnection();
        const facilityIds = request.user.facilityRoles.map(fr => fr.facility_id);

        let facilities = [];
        if (facilityIds.length > 0) {
            const placeholders = facilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(
                `SELECT id, name FROM facilities WHERE id IN (${placeholders}) ORDER BY name ASC`,
                facilityIds
            );
            facilities = facilityRows;
        }
        
        const [users] = await connection.execute('SELECT id, username, fullname FROM users WHERE is_active = 1 ORDER BY fullname ASC, username ASC');

        // Felhasználói szerepkörök lekérdezése
        let userRoles = [];
        if (request.user && request.user.id) {
            const [roleRows] = await connection.execute(
                'SELECT r.name FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = ?',
                [request.user.id]
            );
            userRoles = roleRows.map(row => row.name);
        }

        response.render('reception/tabular_schedule', {
            title: 'Táblázatos Menetrend',
            facilities: facilities,
            users: users,
            current: 'tabular_schedule',
            userRoles: userRoles,
            username: request.user.username || request.user.fullname || 'Reception',
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        logger.error("Hiba a táblázatos menetrend oldal megjelenítésekor.", { errorMessage: error.message });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /reception/api/tabular-schedule - API végpont a táblázatos nézethez
 * Ez a funkció a korábbi admin `getDailyScheduleData` logikáját használja, de recepciós jogosultsággal.
 */
exports.getTabularScheduleData = async (request, response, next) => {
    const { facility_id, date } = request.query;
    
    const hasAccess = request.user.facilityRoles.some(fr => fr.facility_id == facility_id);
    if (!hasAccess && !request.user.roles.includes('admin')) {
        return response.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
    }

    if (!date || !facility_id) {
        return response.status(400).json({ success: false, message: 'Hiányzó dátum vagy létesítmény azonosító.' });
    }

    const viewDateLocal = new Date(date + "T00:00:00");
    const startDateUTC = new Date(Date.UTC(viewDateLocal.getFullYear(), viewDateLocal.getMonth(), viewDateLocal.getDate(), 0, 0, 0, 0));
    const endDateUTC = new Date(Date.UTC(viewDateLocal.getFullYear(), viewDateLocal.getMonth(), viewDateLocal.getDate(), 23, 59, 59, 999));

    let connection;
    try {
        connection = await pool.getConnection();
        const [resources] = await connection.execute('SELECT id, name, type FROM resources WHERE facility_id = ? ORDER BY name ASC', [facility_id]);

        const schedule = {};
        const timeSlots = [];
        for (let hour = 7; hour <= 22; hour++) {
            timeSlots.push(`${String(hour).padStart(2, '0')}:00`);
            if (hour < 22) {
                timeSlots.push(`${String(hour).padStart(2, '0')}:30`);
            }
        }

        // TELJESÍTMÉNY OPTIMALIZÁLÁS: Hatékonyabb schedule inicializálás
        // Előre létrehozzuk az erőforrás template-et a duplikáció elkerülésére
        const resourceTemplate = {};
        resources.forEach(resource => {
            resourceTemplate[resource.id] = null;
        });
        
        // Optimalizált schedule inicializálás - Object.assign használatával
        timeSlots.forEach(timeSlot => {
            // Shallow copy a template-ből - gyorsabb mint nested forEach
            schedule[timeSlot] = Object.assign({}, resourceTemplate);
        });

        const bookingsSql = `
            SELECT b.id, b.resource_id, b.start_time, b.end_time, b.status, b.guest_name, b.payment_status,
                   u.username, u.fullname
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id = ? AND b.status != 'cancelled'
            AND b.start_time < ? AND b.end_time > ?`;
        
        const [bookingRows] = await connection.execute(bookingsSql, [facility_id, endDateUTC.toISOString(), startDateUTC.toISOString()]);
        
        bookingRows.forEach(booking => {
            const bookingStartLocal = new Date(new Date(booking.start_time).toLocaleString("en-US", {timeZone: "Europe/Budapest"}));
            const bookingEndLocal = new Date(new Date(booking.end_time).toLocaleString("en-US", {timeZone: "Europe/Budapest"}));

            let cursorTime = new Date(bookingStartLocal);
            while (cursorTime < bookingEndLocal) {
                const hour = cursorTime.getHours();
                const minute = cursorTime.getMinutes();
                if (hour >= 7 && hour < 22) {
                    const timeSlotKey = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
                    if (schedule[timeSlotKey] && schedule[timeSlotKey].hasOwnProperty(booking.resource_id) && schedule[timeSlotKey][booking.resource_id] === null) {
                         schedule[timeSlotKey][booking.resource_id] = { type: 'booking', ...booking };
                    }
                }
                cursorTime.setMinutes(cursorTime.getMinutes() + 30);
            }
        });

        // === Egyedi események beszúrása (custom_event) ===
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
                const hour = d.getHours();
                const minute = d.getMinutes();
                if (hour >= 7 && hour < 22) {
                    const timeSlotKey = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
                    if (resourceIdsArray.length > 0) { 
                        resourceIdsArray.forEach(resId => {
                            if (schedule[timeSlotKey] && schedule[timeSlotKey].hasOwnProperty(resId) && schedule[timeSlotKey][resId] === null) {
                                schedule[timeSlotKey][resId] = eventDataForSchedule;
                            }
                        });
                    } else { // Létesítményszintű esemény
                        resources.forEach(resource => {
                            if (schedule[timeSlotKey] && schedule[timeSlotKey].hasOwnProperty(resource.id) && schedule[timeSlotKey][resource.id] === null) {
                                schedule[timeSlotKey][resource.id] = eventDataForSchedule;
                            }
                        });
                    }
                }
            }
        });
        
        response.json({ success: true, resources, schedule, timeSlots });

    } catch (error) {
        logger.error("Hiba a recepciós táblázatos menetrend adatainak lekérésekor.", { errorMessage: error.message });
        response.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};


// GET /reception/id-validations - várólista
exports.listIdValidationsReception = async (req, res, next) => {
    try {
        const [rows] = await pool.execute(`
            SELECT v.*, u.username, u.fullname, u.email
            FROM user_group_validations v
            JOIN users u ON v.user_id = u.id
            WHERE v.status = 'pending'
            ORDER BY v.uploaded_at ASC
        `);
        const [checkedRows] = await pool.execute(`
            SELECT v.*, u.username, u.fullname, u.email
            FROM user_group_validations v
            JOIN users u ON v.user_id = u.id
            WHERE v.status IN ('approved', 'rejected')
            ORDER BY v.uploaded_at DESC
            LIMIT 20
        `);
        res.render('reception/id_validations', { validations: rows, checkedValidations: checkedRows });
    } catch (err) {
        next(err);
    }
};

// POST /reception/id-validations/:id/approve
exports.approveIdValidationReception = async (req, res, next) => {
    const validationId = req.params.id;
    try {
        const [rows] = await pool.execute('SELECT * FROM user_group_validations WHERE id = ?', [validationId]);
        if (!rows.length) {
            req.flash('error_msg', 'Nem található igazolvány rekord.');
            return res.redirect('/reception/id-validations');
        }
        const validation = rows[0];
        // --- KONVERZIÓ: csak helyes értékek kerülhetnek be ---
        const groupMap = {
            'diák': 'Diák',
            'diak': 'Diák',
            'alumnus': 'Alumnus',
            'alumni': 'Alumnus',
            'dolgozó': 'Dolgozó',
            'dolgozo': 'Dolgozó',
        };
        let groupType = validation.group_type;
        if (groupType) groupType = groupType.trim().toLowerCase();
        const normalizedGroup = groupMap[groupType] || 'Mindenki';
        const validUntil = new Date();
        validUntil.setMonth(validUntil.getMonth() + 6);
        await pool.execute('UPDATE users SET user_group = ?, group_valid_until = ? WHERE id = ?', [normalizedGroup, validUntil, validation.user_id]);
        await pool.execute(
            'UPDATE user_group_validations SET status = "approved", validated_by = ?, validated_at = NOW() WHERE id = ?', 
            [req.user.id, validationId]
        );
        if (validation.image_path && fs.existsSync(validation.image_path)) {
            fs.unlinkSync(validation.image_path);
        }
        req.flash('success_msg', 'Igazolvány jóváhagyva, csoport beállítva!');
        res.redirect('/reception/id-validations');
    } catch (err) {
        next(err);
    }
};

// POST /reception/id-validations/:id/reject
exports.rejectIdValidationReception = async (req, res, next) => {
    const validationId = req.params.id;
    try {
        const [rows] = await pool.execute('SELECT * FROM user_group_validations WHERE id = ?', [validationId]);
        if (!rows.length) {
            req.flash('error_msg', 'Nem található igazolvány rekord.');
            return res.redirect('/reception/id-validations');
        }
        const validation = rows[0];
        await pool.execute(
            'UPDATE user_group_validations SET status = "rejected", validated_by = ?, validated_at = NOW() WHERE id = ?', 
            [req.user.id, validationId]
        );
        if (validation.image_path && fs.existsSync(validation.image_path)) {
            fs.unlinkSync(validation.image_path);
        }
        req.flash('info_msg', 'Igazolvány elutasítva, kép törölve.');
        res.redirect('/reception/id-validations');
    } catch (err) {
        next(err);
    }
};

// ===================================================================
// === NAPI NAPLÓ ÉS MŰSZAKKEZELÉS ===
// ===================================================================

/**
 * GET /reception/daily-log - Napi napló és műszakátadás oldal
 */
exports.showDailyLogPage = async (req, res, next) => {
    logger.info(`Napi napló oldal kérés érkezett: User #${req.user.id}`);
    let connection;
    try {
        connection = await pool.getConnection();
        
        // A recepciós csak azokat a létesítményeket látja, amihez joga van
        const facilityIds = req.user.facilityRoles.map(fr => fr.facility_id);

        let facilities = [];
        if (facilityIds.length > 0) {
            const placeholders = facilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(
                `SELECT id, name FROM facilities WHERE id IN (${placeholders}) ORDER BY name ASC`,
                facilityIds
            );
            facilities = facilityRows;
        }

        res.render('reception/daily_log', {
            title: 'Recepció - Napi Napló',
            user: req.user,
            current: 'daily_log',
            facilities: facilities,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        logger.error('Hiba a napi napló oldal megjelenítésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /reception/api/shifts - Mai műszakok lekérdezése
 */
exports.getShifts = async (req, res, next) => {
    const { facility_id, date } = req.query;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const facilityIds = req.user.facilityRoles.map(fr => fr.facility_id);
        if (!facilityIds.includes(parseInt(facility_id))) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        const targetDate = date || new Date().toISOString().split('T')[0];
        
        const [shifts] = await connection.execute(
            `SELECT sh.*, u.fullname as user_name 
             FROM shift_handovers sh
             LEFT JOIN users u ON sh.user_id = u.id
             WHERE sh.facility_id = ? AND DATE(sh.created_at) = ?
             ORDER BY sh.created_at DESC`,
            [facility_id, targetDate]
        );
        
        res.json(shifts);
    } catch (error) {
        logger.error('Hiba a műszakok lekérdezésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /reception/api/shift-handover - Műszakátadás rögzítése
 */
exports.createShiftHandover = async (req, res, next) => {
    const { facility_id, shift_type, handover_type, handover_details, cash_amount, keys_handed, date } = req.body;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const facilityIds = req.user.facilityRoles.map(fr => fr.facility_id);
        if (!facilityIds.includes(parseInt(facility_id))) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        await connection.execute(
            `INSERT INTO shift_handovers (facility_id, user_id, shift_type, handover_type, handover_details, cash_amount, keys_handed, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
            [facility_id, req.user.id, shift_type, handover_type, handover_details || '', cash_amount || null, keys_handed]
        );
        
        res.json({ success: true, message: 'Műszakátadás sikeresen rögzítve.' });
    } catch (error) {
        logger.error('Hiba a műszakátadás rögzítésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt a műszakátadás rögzítésekor.' });
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /reception/api/staff-shifts - Manager műszakfigyelési adatok lekérdezése recepciós oldalon
 */
exports.getStaffShifts = async (req, res, next) => {
    const { facility_id, date } = req.query;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const facilityIds = req.user.facilityRoles.map(fr => fr.facility_id);
        if (!facilityIds.includes(parseInt(facility_id))) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        const targetDate = date || new Date().toISOString().split('T')[0];
        
        // Manager műszakadatok lekérdezése (staff_schedules + attendance)
        const [staffShifts] = await connection.execute(
            `SELECT ss.*, u.fullname, u.email,
                    sa.check_in_time, sa.check_out_time, sa.break_start_time, sa.break_end_time, sa.overtime_minutes,
                    sr.replacement_user_id, ru.fullname as replacement_name, sr.reason as replacement_reason
             FROM staff_schedules ss
             LEFT JOIN users u ON ss.user_id = u.id
             LEFT JOIN staff_attendance sa ON ss.id = sa.schedule_id
             LEFT JOIN shift_replacements sr ON ss.id = sr.original_schedule_id
             LEFT JOIN users ru ON sr.replacement_user_id = ru.id
             WHERE ss.facility_id = ? AND ss.schedule_date = ?
             ORDER BY ss.shift_start ASC`,
            [facility_id, targetDate]
        );
        
        // Recepciós műszakátadási adatok lekérdezése
        const [handovers] = await connection.execute(
            `SELECT sh.*, u.fullname as user_name 
             FROM shift_handovers sh
             LEFT JOIN users u ON sh.user_id = u.id
             WHERE sh.facility_id = ? AND DATE(sh.created_at) = ?
             ORDER BY sh.created_at DESC`,
            [facility_id, targetDate]
        );
        
        // Kombinált adatok visszaadása
        res.json({
            staffShifts,
            handovers,
            combined: true // Jelzi, hogy ez egy kombinált adatstruktúra
        });
    } catch (error) {
        logger.error('Hiba a műszakadatok lekérdezésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /reception/shift-management - Műszakkezelési oldal megjelenítése
 */
exports.showShiftManagementPage = async (req, res, next) => {
    try {
        // Felhasználó létesítményeinek lekérdezése
        const facilities = req.user.facilityRoles.map(fr => ({
            id: fr.facility_id,
            name: fr.facility_name
        }));
        
        res.render('reception/shift_management', {
            title: 'Műszakkezelés',
            user: req.user,
            facilities,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        logger.error('Hiba a műszakkezelési oldal megjelenítésekor:', error);
        res.status(500).render('error', { 
            message: 'Szerverhiba történt a műszakkezelési oldal betöltésekor.' 
        });
    }
};

/**
 * GET /reception/api/daily-events - Napi események lekérdezése
 */
exports.getDailyEvents = async (req, res, next) => {
    const { facility_id, date } = req.query;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const facilityIds = req.user.facilityRoles.map(fr => fr.facility_id);
        if (!facilityIds.includes(parseInt(facility_id))) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        const targetDate = date || new Date().toISOString().split('T')[0];
        
        const [events] = await connection.execute(
            `SELECT de.*, u.fullname as user_name 
             FROM daily_events de
             LEFT JOIN users u ON de.user_id = u.id
             WHERE de.facility_id = ? AND DATE(de.event_time) = ?
             ORDER BY de.event_time DESC`,
            [facility_id, targetDate]
        );
        
        res.json(events);
    } catch (error) {
        logger.error('Hiba a napi események lekérdezésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /reception/api/daily-events - Napi esemény hozzáadása
 */
exports.createDailyEvent = async (req, res, next) => {
    const { facility_id, event_type, event_time, description, priority } = req.body;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const facilityIds = req.user.facilityRoles.map(fr => fr.facility_id);
        if (!facilityIds.includes(parseInt(facility_id))) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        await connection.execute(
            `INSERT INTO daily_events (facility_id, user_id, event_type, event_time, description, priority, created_at)
             VALUES (?, ?, ?, ?, ?, ?, NOW())`,
            [facility_id, req.user.id, event_type, event_time, description, priority || 'medium']
        );
        
        res.json({ success: true, message: 'Esemény sikeresen hozzáadva.' });
    } catch (error) {
        logger.error('Hiba az esemény hozzáadásakor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt az esemény hozzáadásakor.' });
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /reception/api/log-entries - Napló bejegyzések lekérdezése
 */
exports.getLogEntries = async (req, res, next) => {
    const { facility_id, date } = req.query;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const facilityIds = req.user.facilityRoles.map(fr => fr.facility_id);
        if (!facilityIds.includes(parseInt(facility_id))) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        const targetDate = date || new Date().toISOString().split('T')[0];
        
        // Műszakátadások és események egyesítése
        const [entries] = await connection.execute(
            `(SELECT 'shift' as type, CONCAT('Műszakátadás: ', shift_type, ' - ', handover_type) as description, 
                     u.fullname as user_name, sh.created_at as created_at
              FROM shift_handovers sh
              LEFT JOIN users u ON sh.user_id = u.id
              WHERE sh.facility_id = ? AND DATE(sh.created_at) = ?)
             UNION ALL
             (SELECT 'event' as type, CONCAT(event_type, ': ', description) as description,
                     u.fullname as user_name, de.created_at as created_at
              FROM daily_events de
              LEFT JOIN users u ON de.user_id = u.id
              WHERE de.facility_id = ? AND DATE(de.event_time) = ?)
             ORDER BY created_at DESC
             LIMIT 50`,
            [facility_id, targetDate, facility_id, targetDate]
        );
        
        res.json(entries);
    } catch (error) {
        logger.error('Hiba a napló bejegyzések lekérdezésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};
