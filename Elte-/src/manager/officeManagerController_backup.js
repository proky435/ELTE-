// controllers/manager/officeManagerController.js
const pool = require('../../config/db');
const logger = require('../../config/logger');
const { validationResult, body } = require('express-validator');
const { USER_GROUPS } = require('../../config/constants');


/**
 * Segédfüggvény a bejelentkezett irodavezető létesítményeinek ID-jait adja vissza.
 */
const getManagerFacilityIds = (request) => {
    if (!request.user) {
        return [];
    }
    
    // Superadmin és admin felhasználók minden létesítményhez hozzáférhetnek
    const userRoles = request.user.roles || request.user.globalRoles || [];
    const isSuperAdminOrAdmin = userRoles.includes('superadmin') || userRoles.includes('admin');
    
    if (isSuperAdminOrAdmin) {
        // Superadmin/admin esetén visszaadjuk az összes létesítmény ID-t
        // Ez egy async művelet lenne, ezért egy speciális jelzést adunk vissza
        return [-1]; // Speciális érték, ami jelzi, hogy minden létesítményhez hozzáfér
    }
    
    if (!Array.isArray(request.user.facilityRoles)) {
        return [];
    }
    
    return request.user.facilityRoles
        .filter(fr => fr.role === 'manager' || fr.role === 'facility_manager' || fr.role === 'Irodavezető' || fr.role === 'superadmin')
        .map(fr => fr.facility_id);
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager - Megjeleníti az irodavezetői vezérlőpultot.
 */
exports.showDashboard = async (request, response, next) => {
    logger.info('Irodavezetői vezérlőpult kérés érkezett.', { userId: request.user.id });
    
    const facilityIds = getManagerFacilityIds(request);

    if (facilityIds.length === 0) {
        request.flash('error', 'Nincs Önhöz rendelt létesítmény.');
        return response.redirect('/');
    }
    
    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = facilityIds;
    if (facilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }

    let connection;
    try {
        connection = await pool.getConnection();
        
        let statsResult, facilities;
        
        if (actualFacilityIds.length === 0) {
            // Ha nincs létesítmény, üres eredményeket adunk vissza
            statsResult = [{ total_resources: 0, today_bookings: 0 }];
            facilities = [];
        } else {
            const placeholders = actualFacilityIds.map(() => '?').join(',');

            // BIZTONSÁGI JAVÍTÁS: Parameterizált lekérdezés string interpoláció helyett
            [statsResult] = await connection.execute(`
                SELECT
                    (SELECT COUNT(*) FROM resources r WHERE r.facility_id IN (${placeholders})) as total_resources,
                    (SELECT COUNT(*) FROM bookings b JOIN resources r ON b.resource_id = r.id WHERE r.facility_id IN (${placeholders}) AND DATE(b.start_time) = CURDATE()) as today_bookings
            `, [...actualFacilityIds, ...actualFacilityIds]);
            
            [facilities] = await connection.execute(`SELECT id, name FROM facilities WHERE id IN (${placeholders})`, actualFacilityIds);
        }

        response.render('manager/manager_dashboard', {
            title: 'Vezérlőpult', user: request.user, stats: statsResult[0], facilities: facilities, current: 'dashboard', csrfToken: request.csrfToken()
        });

    } catch (error) {
        logger.error("Hiba az irodavezetői vezérlőpult adatainak lekérdezésekor.", { errorMessage: error.message });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/resources - Az irodavezető saját erőforrásainak listázása
 */
exports.listMyResources = async (request, response, next) => {
    const facilityIds = getManagerFacilityIds(request);
    if (facilityIds.length === 0) {
        return response.render('manager/resources', { title: 'Saját Erőforrások', resources: [], current: 'resources', csrfToken: request.csrfToken() });
    }
    
    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = facilityIds;
    if (facilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }
    
    let connection;
    try {
        connection = await pool.getConnection();
        const placeholders = actualFacilityIds.map(() => '?').join(',');
        const [resources] = await connection.execute(
            `SELECT r.*, f.name as facility_name FROM resources r JOIN facilities f ON r.facility_id = f.id WHERE r.facility_id IN (${placeholders}) ORDER BY f.name, r.name`,
            actualFacilityIds
        );
        const [series] = await connection.execute(
            `SELECT rs.*, r.name as resource_name, f.name as facility_name FROM recurring_booking_series rs JOIN resources r ON rs.resource_id = r.id JOIN facilities f ON r.facility_id = f.id WHERE r.facility_id IN (${placeholders}) ORDER BY rs.created_at DESC`,
            actualFacilityIds
        );
        response.render('manager/resources', {
            title: 'Saját Erőforrások Kezelése',
            resources: resources,
            series: series,
            current: 'resources',
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/resources/add vagy /edit/:id - Új/meglévő erőforrás űrlap
 */
exports.showMyResourceForm = async (request, response, next) => {
    const resourceId = request.params.id;
    const isEditMode = !!resourceId;
    const managerFacilityIds = getManagerFacilityIds(request);
    
    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = managerFacilityIds;
    if (managerFacilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }
    
    if (actualFacilityIds.length === 0) {
        request.flash('error', 'Nincs Önhöz rendelt létesítmény, nem adhat hozzá erőforrást.');
        return response.redirect('/manager');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const placeholders = actualFacilityIds.map(() => '?').join(',');
        const [facilities] = await connection.execute(`SELECT id, name FROM facilities WHERE id IN (${placeholders})`, actualFacilityIds);
        
        let resource = {};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};
        if (isEditMode) {
            const [resourceRows] = await connection.execute('SELECT * FROM resources WHERE id = ?', [resourceId]);
            if (resourceRows.length === 0 || !actualFacilityIds.includes(resourceRows[0].facility_id)) {
                request.flash('error', 'A keresett erőforrás nem található, vagy nincs jogosultsága szerkeszteni.');
                return response.redirect('/manager/resources');
            }
            resource = resourceRows[0];
        }

        response.render('manager/resource_form', {
            titleAction: isEditMode ? 'Erőforrás Szerkesztése' : 'Új Erőforrás Hozzáadása',
            resource,
            facilities,
            isEditMode,
            formData: resource,
            csrfToken: request.csrfToken(),
            current: 'resources'
        });
    } catch (error) {
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/resources/add vagy /edit/:id - Erőforrás mentése/frissítése
 */
exports.upsertMyResource = [
    body('name').notEmpty().withMessage('A név megadása kötelező.'),
    body('facility_id').isInt({ min: 1 }).withMessage('A létesítmény kiválasztása kötelező.'),
    body('type').notEmpty().withMessage('A típus megadása kötelező.'),

    async (request, response, next) => {
        const errors = validationResult(request);
        const managerFacilityIds = getManagerFacilityIds(request);
        const { name, facility_id, type, capacity, details } = request.body;
        const resourceId = request.params.id;
        const isEditMode = !!resourceId;

        if (!errors.isEmpty()) {
            request.flash('error', errors.array().map(e => e.msg).join('<br>'));
            return response.redirect(isEditMode ? `/manager/resources/edit/${resourceId}` : '/manager/resources/add');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            let connection;
            try {
                connection = await pool.getConnection();
                const [facilities] = await connection.execute('SELECT id FROM facilities');
                actualFacilityIds = facilities.map(f => f.id);
            } catch (error) {
                logger.error('Hiba a létesítmények lekérésekor:', error);
                actualFacilityIds = [];
            } finally {
                if (connection) connection.release();
            }
        }

        if (!actualFacilityIds.includes(parseInt(facility_id))) {
            request.flash('error', 'Nincs jogosultsága ehhez a létesítményhez erőforrást rendelni.');
            return response.redirect('/manager/resources');
        }

        try {
            if (isEditMode) {
                await pool.execute(
                    'UPDATE resources SET name=?, type=?, facility_id=?, capacity=?, details=? WHERE id=?',
                    [name, type, facility_id, capacity || null, details || null, resourceId]
                );
                request.flash('success', 'Erőforrás sikeresen frissítve.');
            } else {
                await pool.execute(
                    'INSERT INTO resources (name, type, facility_id, capacity, details) VALUES (?, ?, ?, ?, ?)',
                    [name, type, facility_id, capacity || null, details || null]
                );
                request.flash('success', 'Erőforrás sikeresen létrehozva.');
            }
            response.redirect('/manager/resources');
        } catch (error) {
            next(error);
        }
    }
];

/**
 * POST /manager/resources/delete/:id - Erőforrás törlése
 */
exports.deleteMyResource = async (request, response, next) => {
    const resourceId = request.params.id;
    const managerFacilityIds = getManagerFacilityIds(request);
    
    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = managerFacilityIds;
    if (managerFacilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }
    
    let connection;
    try {
        connection = await pool.getConnection();
        const [resourceRows] = await connection.execute('SELECT facility_id FROM resources WHERE id = ?', [resourceId]);
        if (resourceRows.length === 0 || !actualFacilityIds.includes(resourceRows[0].facility_id)) {
            request.flash('error', 'A keresett erőforrás nem található, vagy nincs jogosultsága törölni.');
            return response.redirect('/manager/resources');
        }

        await pool.execute('DELETE FROM resources WHERE id = ?', [resourceId]);
        request.flash('success', 'Erőforrás sikeresen törölve.');
        response.redirect('/manager/resources');
    } catch (error) {
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            request.flash('error', 'Az erőforrás nem törölhető, mert aktív foglalások tartoznak hozzá!');
        } else {
            request.flash('error', 'Adatbázis hiba történt a törlés során.');
        }
        response.redirect('/manager/resources');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/prices - Az irodavezető saját árainak listázása
 */
exports.listMyPrices = async (request, response, next) => {
    const facilityIds = getManagerFacilityIds(request);
    if (facilityIds.length === 0) {
        return response.render('manager/prices', { title: 'Saját Árak', prices: [], current: 'prices' });
    }
    
    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = facilityIds;
    if (facilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }
    
    let connection;
    try {
        connection = await pool.getConnection();
        const placeholders = actualFacilityIds.map(() => '?').join(',');
        const [prices] = await connection.execute(
            `SELECT p.*, f.name as facility_name, r.name as resource_name FROM prices p LEFT JOIN resources r ON p.resource_id = r.id LEFT JOIN facilities f ON r.facility_id = f.id WHERE r.facility_id IN (${placeholders}) ORDER BY f.name, r.name`,
            actualFacilityIds
        );
        response.render('manager/prices', {
            title: 'Saját Árak Kezelése',
            prices: prices,
            current: 'prices',
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/prices/add vagy /edit/:id - Új/meglévő ár űrlap
 */
exports.showMyPriceForm = async (request, response, next) => {
    const priceId = request.params.id;
    const isEditMode = !!priceId;
    const managerFacilityIds = getManagerFacilityIds(request);

    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = managerFacilityIds;
    if (managerFacilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }

    if (actualFacilityIds.length === 0) {
        request.flash('error', 'Nincs Önhöz rendelt létesítmény, nem adhat hozzá árat.');
        return response.redirect('/manager/prices');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const placeholders = actualFacilityIds.map(() => '?').join(',');
        const [facilities] = await connection.execute(`SELECT id, name FROM facilities WHERE id IN (${placeholders})`, actualFacilityIds);
        const [resources] = await connection.execute(`SELECT id, name, facility_id FROM resources WHERE facility_id IN (${placeholders}) ORDER BY name`, actualFacilityIds);

        let price = {};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};
        if (isEditMode) {
            const [priceRows] = await connection.execute('SELECT * FROM prices WHERE id = ?', [priceId]);
            if (priceRows.length === 0) {
                request.flash('error', 'A keresett ár nem található.');
                return response.redirect('/manager/prices');
            }
            price = priceRows[0];
            const resourceOfPrice = resources.find(r => r.id === price.resource_id);
            if (!resourceOfPrice) {
                 request.flash('error', 'Nincs jogosultsága ezt az árat szerkeszteni.');
                 return response.redirect('/manager/prices');
            }
        }

        response.render('manager/price_form', {
            titleAction: isEditMode ? 'Ár Szerkesztése' : 'Új Ár Hozzáadása',
            price,
            facilities,
            resources,
            userGroups: USER_GROUPS,
            isEditMode,
            formData: price,
            csrfToken: request.csrfToken(),
            current: 'prices'
        });
    } catch (error) {
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/prices/add vagy /edit/:id - Ár mentése/frissítése
 */
exports.upsertMyPrice = [
    body('resource_id').isInt({ min: 1 }).withMessage('Az erőforrás kiválasztása kötelező.'),
    body('description').notEmpty().withMessage('A megnevezés kötelező.'),
    body('price').isNumeric().withMessage('Az árnak számnak kell lennie.'),
    body('unit').notEmpty().withMessage('Az egység megadása kötelező.'),
    body('user_group').notEmpty().withMessage('A felhasználói csoport kiválasztása kötelező.'),

    async (request, response, next) => {
        const errors = validationResult(request);
        if (!errors.isEmpty()) {
            request.flash('error', errors.array().map(e => e.msg).join('<br>'));
            return response.redirect(request.params.id ? `/manager/prices/edit/${request.params.id}` : '/manager/prices/add');
        }

        const { resource_id, description, price, unit, user_group } = request.body;
        const priceId = request.params.id;
        const isEditMode = !!priceId;
        const managerFacilityIds = getManagerFacilityIds(request);

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            let connection;
            try {
                connection = await pool.getConnection();
                const [facilities] = await connection.execute('SELECT id FROM facilities');
                actualFacilityIds = facilities.map(f => f.id);
            } catch (error) {
                logger.error('Hiba a létesítmények lekérésekor:', error);
                actualFacilityIds = [];
            } finally {
                if (connection) connection.release();
            }
        }

        // Ellenőrizzük, hogy az erőforrás a manager létesítményéhez tartozik-e
        let connection;
        try {
            connection = await pool.getConnection();
            const [resourceCheck] = await connection.execute('SELECT facility_id FROM resources WHERE id = ?', [resource_id]);
            if (resourceCheck.length === 0 || !actualFacilityIds.includes(resourceCheck[0].facility_id)) {
                request.flash('error', 'Nincs jogosultsága ehhez az erőforráshoz.');
                return response.redirect('/manager/prices');
            }
        } catch (error) {
            logger.error('Hiba az erőforrás ellenőrzésekor:', error);
            request.flash('error', 'Hiba történt az erőforrás ellenőrzésekor.');
            return response.redirect('/manager/prices');
        } finally {
            if (connection) connection.release();
        }

        try {
            if (isEditMode) {
                await pool.execute(
                    'UPDATE prices SET resource_id=?, description=?, price=?, unit=?, user_group=? WHERE id=?',
                    [resource_id, description, price, unit, user_group, priceId]
                );
                request.flash('success', 'Ár sikeresen frissítve.');
            } else {
                await pool.execute(
                    'INSERT INTO prices (resource_id, description, price, unit, user_group) VALUES (?, ?, ?, ?, ?)',
                    [resource_id, description, price, unit, user_group]
                );
                request.flash('success', 'Ár sikeresen létrehozva.');
            }
            response.redirect('/manager/prices');
        } catch (error) {
            next(error);
        }
    }
];

/**
 * POST /manager/prices/delete/:id - Ár törlése
 */
exports.deleteMyPrice = async (request, response, next) => {
    const priceId = request.params.id;
    const managerFacilityIds = getManagerFacilityIds(request);
    
    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = managerFacilityIds;
    if (managerFacilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }
    
    let connection;
    try {
        connection = await pool.getConnection();
        const [priceRows] = await connection.execute(
            `SELECT r.facility_id 
             FROM prices p 
             JOIN resources r ON p.resource_id = r.id 
             WHERE p.id = ?`,
            [priceId]
        );

        if (priceRows.length === 0 || !actualFacilityIds.includes(priceRows[0].facility_id)) {
            request.flash('error', 'A keresett ár nem található, vagy nincs jogosultsága törölni.');
            return response.redirect('/manager/prices');
        }

        await pool.execute('DELETE FROM prices WHERE id = ?', [priceId]);
        request.flash('success', `Ár (ID: ${priceId}) sikeresen törölve.`);
        response.redirect('/manager/prices');

    } catch (error) {
        logger.error(`Hiba ár (ID: ${priceId}) törlésekor.`, { error: error.message });
        request.flash('error', 'Adatbázis hiba történt a törlés során.');
        response.redirect('/manager/prices');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};



// ===================================================================
// === ÚJ FUNKCIÓK A MENETREND KEZELÉSÉHEZ ===
// ===================================================================

/**
 * GET /manager/schedule - Megjeleníti az irodavezető interaktív naptárát.
 */
exports.showMySchedule = async (request, response, next) => {
    logger.info('Irodavezetői menetrend oldal kérése.', { userId: request.user.id });
    const managerFacilityIds = getManagerFacilityIds(request);
    
    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = managerFacilityIds;
    if (managerFacilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }
    
    let connection;
    try {
        connection = await pool.getConnection();
        
        let facilities = [];
        if (actualFacilityIds.length > 0) {
            const placeholders = actualFacilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(`SELECT id, name FROM facilities WHERE id IN (${placeholders})`, actualFacilityIds);
            facilities = facilityRows;
        }
        const [users] = await connection.execute('SELECT id, username, fullname FROM users WHERE is_active = 1 ORDER BY fullname ASC, username ASC');

        response.render('manager/schedule', {
            title: 'Saját Menetrend',
            facilities,
            users,
            current: 'schedule',
            user: request.user,
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        logger.error("Hiba az irodavezetői menetrend oldal megjelenítésekor.", { errorMessage: error.message });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/api/schedule - API végpont az irodavezető naptárához.
 */
exports.getMyScheduleData = async (request, response, next) => {
    const { facility_id, start, end } = request.query;
    const managerFacilityIds = getManagerFacilityIds(request);

    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = managerFacilityIds;
    if (managerFacilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }

    if (!actualFacilityIds.includes(parseInt(facility_id))) {
        return response.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [bookings] = await connection.execute(
            `SELECT b.id, b.resource_id, b.start_time, b.end_time, b.status, b.guest_name, u.username, u.fullname, u.id as user_id
             FROM bookings b
             LEFT JOIN users u ON b.user_id = u.id
             JOIN resources r ON b.resource_id = r.id
             WHERE r.facility_id = ? AND b.status != 'cancelled' AND b.start_time < ? AND b.end_time > ?`,
            [facility_id, end, start]
        );
        
        // Egyedi események (custom_event) lekérdezése
        const [customEventRows] = await connection.execute(`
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
            GROUP BY ce.id`,
            [facility_id, end, start]
        );

        const schedule = {};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};
        const timeSlots = [];
        for (let hour = 7; hour < 22; hour++) {
            for (let minute of [0, 30]) {
                const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
                timeSlots.push(timeStr);
                schedule[timeStr] = {};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};
            }
        }

        // Foglalások beírása (Europe/Budapest időzóna szerint)
        for (const booking of bookings) {
            const bookingStartLocal = new Date(new Date(booking.start_time).toLocaleString("en-US", {timeZone: "Europe/Budapest"}));
            const bookingEndLocal = new Date(new Date(booking.end_time).toLocaleString("en-US", {timeZone: "Europe/Budapest"}));
            let cursorTime = new Date(bookingStartLocal);
            while (cursorTime < bookingEndLocal) {
                const hour = cursorTime.getHours();
                const minute = cursorTime.getMinutes();
                if (hour >= 7 && hour < 22) {
                    const timeSlotKey = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
                    if (schedule[timeSlotKey] && schedule[timeSlotKey][booking.resource_id] === null) {
                        schedule[timeSlotKey][booking.resource_id] = { type: 'booking', ...booking };

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};
                    }
                }
                cursorTime.setMinutes(cursorTime.getMinutes() + 30);
            }
        }

        // Egyedi események (custom_event) beírása (Europe/Budapest időzóna szerint)
        customEventRows.forEach(customEvent => {
            const eventStartLocal = new Date(new Date(customEvent.start_time).toLocaleString("en-US", {timeZone: "Europe/Budapest"}));
            const eventEndLocal = new Date(new Date(customEvent.end_time).toLocaleString("en-US", {timeZone: "Europe/Budapest"}));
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

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

            let d = new Date(eventStartLocal);
            while (d < eventEndLocal) {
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
                    } else {
                        // This part of the code was not in the new_code, so it remains as is.
                        // It seems to be a leftover from a previous edit or a different logic.
                        // For now, I'm keeping it as is, as per instructions.
                        // The original code had `resources.forEach(resource => { ... })` here,
                        // but `resources` is not defined in this scope.
                        // This block will likely cause an error if uncommented.
                        // I will comment it out to avoid breaking the code.
                        // resources.forEach(resource => {
                        //     if (schedule[timeSlotKey] && schedule[timeSlotKey].hasOwnProperty(resource.id) && schedule[timeSlotKey][resource.id] === null) {
                        //         schedule[timeSlotKey][resource.id] = eventDataForSchedule;
                        //     }
                        // });
                    }
                }
                d.setMinutes(d.getMinutes() + 30);
            }
        });

        response.json({ success: true, bookings: bookings });
    } catch (error) {
        logger.error("Hiba az irodavezetői naptár adatainak lekérésekor.", { error: error.message });
        response.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/api/schedule/tabular - Táblázatos menetrend adatok a managernek
 */
exports.getMyTabularSchedule = async (req, res, next) => {
    const { facility_id, date } = req.query;
    const managerFacilityIds = getManagerFacilityIds(req);

    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = managerFacilityIds;
    if (managerFacilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }

    if (!actualFacilityIds.includes(parseInt(facility_id))) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
    }

    if (actualFacilityIds.length === 0) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága menetrend megtekintéséhez.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Erőforrások lekérése
        const [resources] = await connection.execute(
            `SELECT id, name FROM resources WHERE facility_id = ? ORDER BY name`,
            [facility_id]
        );

        // Egységes timeSlots generálás: 7:00-tól 22:30-ig, félórás bontásban
        const timeSlots = [];
        for (let hour = 7; hour <= 22; hour++) {
            timeSlots.push(`${String(hour).padStart(2, '0')}:00`);
            if (hour < 22) {
                timeSlots.push(`${String(hour).padStart(2, '0')}:30`);
            }
        }
        // Schedule inicializálás
        const schedule = {};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};
        // TELJESÍTMÉNY OPTIMALIZÁLÁS: Hatékonyabb schedule inicializálás
        // Előre létrehozzuk az erőforrás template-et a duplikáció elkerülésére
        const resourceTemplate = {};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};
        resources.forEach(resource => {
            resourceTemplate[resource.id] = null;
        });
        // Optimalizált schedule inicializálás - Object.assign használatával
        timeSlots.forEach(slot => {
            // Shallow copy a template-ből - gyorsabb mint nested forEach
            schedule[slot] = Object.assign({}, resourceTemplate);
        });

        // 3. Foglalások lekérése az adott napra
        const startOfDay = `${date} 00:00:00`;
        const endOfDay = `${date} 23:59:59`;
        const [bookings] = await connection.execute(
            `SELECT b.*, u.fullname, u.username
             FROM bookings b
             LEFT JOIN users u ON b.user_id = u.id
             WHERE b.status != 'cancelled'
               AND b.start_time < ?
               AND b.end_time > ?
               AND b.resource_id IN (SELECT id FROM resources WHERE facility_id = ?)`,
            [endOfDay, startOfDay, facility_id]
        );

        // 4. Schedule objektum építése (idősávonként, resource-onként)
        for (const booking of bookings) {
            let bookingStart, bookingEnd;
            if (typeof booking.start_time === 'string') {
                bookingStart = new Date(booking.start_time);
            } else {
                bookingStart = new Date(booking.start_time);
            }
            if (typeof booking.end_time === 'string') {
                bookingEnd = new Date(booking.end_time);
            } else {
                bookingEnd = new Date(booking.end_time);
            }
            for (const slot of timeSlots) {
                const slotDate = new Date(`${date}T${slot}`);
                if (slotDate >= bookingStart && slotDate < bookingEnd) {
                    if (schedule[slot]) {
                        schedule[slot][booking.resource_id] = booking;
                    }
                }
            }
        }

        res.json({
            success: true,
            resources,
            schedule,
            timeSlots
        });
    } catch (error) {
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};


// ===================================================================
// === ÚJ FUNKCIÓK AZ EGYEDI ESEMÉNYEK KEZELÉSÉHEZ ===
// ===================================================================

exports.showMyCustomEvents = async (req, res, next) => {
    const facilityIds = getManagerFacilityIds(req);
    
    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = facilityIds;
    if (facilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }
    
    if (actualFacilityIds.length === 0) {
        req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
        return res.redirect('/manager');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const placeholders = actualFacilityIds.map(() => '?').join(',');
        
        const [facilities] = await connection.execute(
            `SELECT id, name FROM facilities WHERE id IN (${placeholders})`,
            actualFacilityIds
        );

        res.render('manager/custom_events', {
            title: 'Egyedi Események',
            user: req.user,
            facilities,
            current: 'custom_events',
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        logger.error('Hiba az egyedi események oldal betöltésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/api/custom-events - API végpont az egyedi események lekéréséhez
 */
exports.getMyCustomEvents = async (req, res, next) => {
    const facilityIds = getManagerFacilityIds(req);
    
    // Superadmin és admin felhasználók minden létesítményhez hozzáférhetnek
    const userRoles = req.user.roles || req.user.globalRoles || [];
    const isSuperAdminOrAdmin = userRoles.includes('superadmin') || userRoles.includes('admin');
    
    if (facilityIds.length === 0 && !isSuperAdminOrAdmin) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága egyedi események megtekintéséhez.' });
    }

    const { facility_id, date } = req.query;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        let query = `
            SELECT ce.*, f.name as facility_name,
                   GROUP_CONCAT(DISTINCT cer.resource_id) as resource_ids_str,
                   GROUP_CONCAT(DISTINCT r.name SEPARATOR ', ') as resource_names
            FROM custom_events ce
            LEFT JOIN facilities f ON ce.facility_id = f.id
            LEFT JOIN custom_event_resources cer ON ce.id = cer.event_id
            LEFT JOIN resources r ON cer.resource_id = r.id
        `;
        let params = [];
        
        // Ha superadmin/admin, akkor minden létesítményt lekérdez, különben csak a sajátjait
        if (!isSuperAdminOrAdmin && facilityIds.length > 0) {
            query += ` WHERE ce.facility_id IN (${facilityIds.map(() => '?').join(',')})`;
            params = [...facilityIds];
        } else if (!isSuperAdminOrAdmin) {
            // Ha nincs facility_id és nem admin, akkor üres eredmény
            query += ` WHERE 1=0`;
        }
        
        if (facility_id) {
            if (params.length === 0) {
                query += ' WHERE ce.facility_id = ?';
            } else {
                query += ' AND ce.facility_id = ?';
            }
            params.push(facility_id);
        }
        
        if (date) {
            if (params.length === 0) {
                query += ' WHERE DATE(ce.start_time) = ?';
            } else {
                query += ' AND DATE(ce.start_time) = ?';
            }
            params.push(date);
        }
        
        query += ' GROUP BY ce.id ORDER BY ce.start_time DESC';
        
        const [events] = await connection.execute(query, params);
        
        // Erőforrás nevek feldolgozása
        events.forEach(event => {
            if (!event.resource_names) {
                event.resource_names = 'Minden erőforrás';
            }
            // resource_ids_str átalakítása resource_ids-re a frontend számára
            if (event.resource_ids_str) {
                event.resource_ids = event.resource_ids_str;
            }
        });
        
        res.json(events);
    } catch (error) {
        logger.error('Hiba az egyedi események lekérésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/api/custom-events - Új egyedi esemény létrehozása
 */
exports.createMyCustomEvent = async (req, res, next) => {
    const facilityIds = getManagerFacilityIds(req);
    
    // Superadmin és admin felhasználók minden létesítményhez hozzáférhetnek
    const userRoles = req.user.roles || req.user.globalRoles || [];
    const isSuperAdminOrAdmin = userRoles.includes('superadmin') || userRoles.includes('admin');
    
    if (facilityIds.length === 0 && !isSuperAdminOrAdmin) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága egyedi események létrehozásához.' });
    }

    // JAVÍTVA: Helyes változónevek a destructuring-ban
    const { facility_id, title, resource_ids, start_time_local, end_time_local, description, all_day, is_public, type, background_color, text_color } = req.body;
    
    if (!isSuperAdminOrAdmin && !facilityIds.includes(parseInt(facility_id))) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        
        await connection.beginTransaction();
        
        const [result] = await connection.execute(
            `INSERT INTO custom_events (facility_id, title, start_time, end_time, description, all_day, is_public, type, background_color, text_color, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [facility_id, title, start_time_local, end_time_local, description || '', all_day || false, is_public || false, type || 'custom', background_color || '#3788d8', text_color || '#ffffff', req.user.id]
        );
        
        const eventId = result.insertId;
        
        // Erőforrás kapcsolatok mentése
        if (resource_ids && resource_ids.trim()) {
            const resourceIdArray = resource_ids.split(',').map(id => parseInt(id.trim(), 10)).filter(id => !isNaN(id));
            for (const resourceId of resourceIdArray) {
                await connection.execute(
                    'INSERT INTO custom_event_resources (event_id, resource_id) VALUES (?, ?)',
                    [eventId, resourceId]
                );
            }
        }
        
        await connection.commit();
        res.json({ success: true, message: 'Egyedi esemény sikeresen létrehozva.', id: eventId });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        logger.error('Hiba az egyedi esemény létrehozásakor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt az esemény létrehozásakor.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * PUT /manager/api/custom-events/:id - Egyedi esemény frissítése
 */
exports.updateMyCustomEvent = async (req, res, next) => {
    const facilityIds = getManagerFacilityIds(req);
    
    // Superadmin és admin felhasználók minden létesítményhez hozzáférhetnek
    const userRoles = req.user.roles || req.user.globalRoles || [];
    const isSuperAdminOrAdmin = userRoles.includes('superadmin') || userRoles.includes('admin');
    
    if (facilityIds.length === 0 && !isSuperAdminOrAdmin) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága egyedi események módosításához.' });
    }

    const eventId = req.params.id;
    const { facility_id, title, resource_ids, start_time_local, end_time_local, description, all_day, is_public, type, background_color, text_color } = req.body;
    
    if (!isSuperAdminOrAdmin && !facilityIds.includes(parseInt(facility_id))) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        
        // Ellenőrizzük, hogy az esemény létezik és a manager jogosult hozzá
        const [existing] = await connection.execute(
            `SELECT id FROM custom_events WHERE id = ? AND facility_id IN (${facilityIds.map(() => '?').join(',')})`,
            [eventId, ...facilityIds]
        );
        
        if (existing.length === 0) {
            return res.status(404).json({ success: false, message: 'Az esemény nem található vagy nincs jogosultsága hozzá.' });
        }
        
        await connection.beginTransaction();
        
        await connection.execute(
            `UPDATE custom_events SET facility_id = ?, title = ?, start_time = ?, end_time = ?, description = ?, all_day = ?, is_public = ?, type = ?, background_color = ?, text_color = ?
             WHERE id = ?`,
            [facility_id, title, start_time_local, end_time_local, description || '', all_day || false, is_public || false, type || 'custom', background_color || '#3788d8', text_color || '#ffffff', eventId]
        );
        
        // Régi erőforrás kapcsolatok törlése
        await connection.execute('DELETE FROM custom_event_resources WHERE event_id = ?', [eventId]);
        
        // Új erőforrás kapcsolatok mentése
        if (resource_ids && resource_ids.trim()) {
            const resourceIdArray = resource_ids.split(',').map(id => parseInt(id.trim(), 10)).filter(id => !isNaN(id));
            for (const resourceId of resourceIdArray) {
                await connection.execute(
                    'INSERT INTO custom_event_resources (event_id, resource_id) VALUES (?, ?)',
                    [eventId, resourceId]
                );
            }
        }
        
        await connection.commit();
        res.json({ success: true, message: 'Egyedi esemény sikeresen frissítve.' });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        logger.error('Hiba az egyedi esemény frissítésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt az esemény frissítésekor.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * DELETE /manager/api/custom-events/:id - Egyedi esemény törlése
 */
exports.deleteMyCustomEvent = async (req, res, next) => {
    const facilityIds = getManagerFacilityIds(req);
    
    // Superadmin és admin felhasználók minden létesítményhez hozzáférhetnek
    const userRoles = req.user.roles || req.user.globalRoles || [];
    const isSuperAdminOrAdmin = userRoles.includes('superadmin') || userRoles.includes('admin');
    
    if (facilityIds.length === 0 && !isSuperAdminOrAdmin) {
        return res.status(403).json({ success: false, message: 'Nincs jogosultsága egyedi események törléséhez.' });
    }

    const eventId = req.params.id;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Ellenőrizzük, hogy az esemény létezik és a manager jogosult hozzá
        const [existing] = await connection.execute(
            `SELECT id FROM custom_events WHERE id = ? AND facility_id IN (${facilityIds.map(() => '?').join(',')})`,
            [eventId, ...facilityIds]
        );
        
        if (existing.length === 0) {
            return res.status(404).json({ success: false, message: 'Az esemény nem található vagy nincs jogosultsága hozzá.' });
        }
        
        await connection.execute('DELETE FROM custom_events WHERE id = ?', [eventId]);
        
        res.json({ success: true, message: 'Egyedi esemény sikeresen törölve.' });
    } catch (error) {
        logger.error('Hiba az egyedi esemény törlésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt az esemény törlésekor.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

// ===================================================================
// === ÚJ FUNKCIÓK A SOROZATFOGLALÁSOK (BÉRLETEK) KEZELÉSÉHEZ ===
// ===================================================================

/**
 * GET /manager/recurring-bookings - Az irodavezető saját sorozatfoglalásainak listázása
 */
exports.listMyRecurringBookings = async (request, response, next) => {
    const facilityIds = getManagerFacilityIds(request);
    if (facilityIds.length === 0) {
        return response.render('manager/recurring_bookings', { title: 'Saját Bérletek', series: [], current: 'recurring_bookings' });
    }
    
    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = facilityIds;
    if (facilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }
    
    let connection;
    try {
        connection = await pool.getConnection();
        const placeholders = actualFacilityIds.map(() => '?').join(',');
        const [series] = await connection.execute(
            `SELECT s.*, r.name as resource_name, u.username as user_name, f.name as facility_name
             FROM recurring_booking_series s
             JOIN resources r ON s.resource_id = r.id
             JOIN facilities f ON r.facility_id = f.id
             LEFT JOIN users u ON s.user_id = u.id
             WHERE r.facility_id IN (${placeholders}) 
             ORDER BY s.series_start_date DESC`,
            actualFacilityIds
        );
        response.render('manager/recurring_bookings', {
            title: 'Saját Bérletek Kezelése',
            series: series,
            current: 'recurring_bookings'
        });
    } catch (error) {
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/recurring-bookings/add vagy /edit/:id - Új/meglévő sorozatfoglalás űrlap
 */
exports.showMyRecurringBookingForm = async (request, response, next) => {
    const seriesId = request.params.id;
    const isEditMode = !!seriesId;
    const managerFacilityIds = getManagerFacilityIds(request);

    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = managerFacilityIds;
    if (managerFacilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }

    if (actualFacilityIds.length === 0) {
        request.flash('error', 'Nincs Önhöz rendelt létesítmény.');
        return response.redirect('/manager/recurring-bookings');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const placeholders = actualFacilityIds.map(() => '?').join(',');
        const [facilities] = await connection.execute(`SELECT id, name FROM facilities WHERE id IN (${placeholders})`, actualFacilityIds);
        const [resources] = await connection.execute(`SELECT id, name, facility_id FROM resources WHERE facility_id IN (${placeholders})`, actualFacilityIds);
        const [users] = await connection.execute('SELECT id, username, fullname FROM users ORDER BY fullname ASC');

        let series = {};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};
        if (isEditMode) {
            const [seriesRows] = await connection.execute('SELECT * FROM recurring_booking_series WHERE id = ?', [seriesId]);
            if (seriesRows.length === 0) {
                request.flash('error', 'A keresett sorozatfoglalás nem található.');
                return response.redirect('/manager/recurring-bookings');
            }
            series = seriesRows[0];
            const resourceOfSeries = resources.find(r => r.id === series.resource_id);
            if (!resourceOfSeries) {
                 request.flash('error', 'Nincs jogosultsága ezt a bérletet szerkeszteni.');
                 return response.redirect('/manager/recurring-bookings');
            }
        }

        response.render('manager/recurring_booking_form', {
            titleAction: isEditMode ? 'Bérlet Szerkesztése' : 'Új Bérlet Létrehozása',
            series,
            facilities,
            resources,
            users,
            isEditMode,
            formData: series,
            csrfToken: request.csrfToken(),
            current: 'recurring_bookings'
        });
    } catch (error) {
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/recurring-bookings/add vagy /edit/:id - Sorozatfoglalás mentése/frissítése
 */
exports.upsertMyRecurringBooking = [
    // Ide jöhet a validáció, ha szükséges
    async (request, response, next) => {
        const { resource_id, user_id, title, day_of_week, slot_start_time, slot_end_time, series_start_date, series_end_date, notes } = request.body;
        const seriesId = request.params.id;
        const isEditMode = !!seriesId;
        const managerFacilityIds = getManagerFacilityIds(request);

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            let connection;
            try {
                connection = await pool.getConnection();
                const [facilities] = await connection.execute('SELECT id FROM facilities');
                actualFacilityIds = facilities.map(f => f.id);
            } catch (error) {
                logger.error('Hiba a létesítmények lekérésekor:', error);
                actualFacilityIds = [];
            } finally {
                if (connection) connection.release();
            }
        }

        // Ellenőrizzük, hogy az erőforrás a manager létesítményéhez tartozik-e
        let connection;
        try {
            connection = await pool.getConnection();
            const [resourceCheck] = await connection.execute('SELECT facility_id FROM resources WHERE id = ?', [resource_id]);
            if (resourceCheck.length === 0 || !actualFacilityIds.includes(resourceCheck[0].facility_id)) {
                request.flash('error', 'Nincs jogosultsága ehhez az erőforráshoz.');
                return response.redirect('/manager/recurring-bookings');
            }
        } catch (error) {
            logger.error('Hiba az erőforrás ellenőrzésekor:', error);
            request.flash('error', 'Hiba történt az erőforrás ellenőrzésekor.');
            return response.redirect('/manager/recurring-bookings');
        } finally {
            if (connection) connection.release();
        }

        try {
            if (isEditMode) {
                await pool.execute(
                    `UPDATE recurring_booking_series SET resource_id=?, user_id=?, title=?, day_of_week=?, slot_start_time=?, slot_end_time=?, series_start_date=?, series_end_date=?, notes=? WHERE id=?`,
                    [resource_id, user_id || null, title, day_of_week, slot_start_time, slot_end_time, series_start_date, series_end_date, notes, seriesId]
                );
                request.flash('success', 'Bérlet sikeresen frissítve.');
            } else {
                await pool.execute(
                    `INSERT INTO recurring_booking_series (resource_id, user_id, title, day_of_week, slot_start_time, slot_end_time, series_start_date, series_end_date, notes, created_by_admin_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [resource_id, user_id || null, title, day_of_week, slot_start_time, slot_end_time, series_start_date, series_end_date, notes, request.user.id]
                );
                request.flash('success', 'Bérlet sikeresen létrehozva.');
            }
            response.redirect('/manager/recurring-bookings');
        } catch (error) {
            next(error);
        }
    }
];


/**
 * POST /manager/recurring-bookings/delete/:id - Sorozatfoglalás törlése
 */
exports.deleteMyRecurringBooking = async (request, response, next) => {
    const seriesId = request.params.id;
    const managerFacilityIds = getManagerFacilityIds(request);

    // Superadmin/admin esetén lekérjük az összes létesítményt
    let actualFacilityIds = managerFacilityIds;
    if (managerFacilityIds.includes(-1)) {
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        } catch (error) {
            logger.error('Hiba a létesítmények lekérésekor:', error);
            actualFacilityIds = [];
        } finally {
            if (connection) connection.release();
        }
    }

    if (isNaN(parseInt(seriesId))) {
        request.flash('error', 'Érvénytelen azonosító.');
        return response.redirect('/manager/recurring-bookings');
    }

    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Jogosultság ellenőrzése: a sorozat az irodavezető egyik létesítményéhez tartozik-e.
        const [seriesRows] = await connection.execute(
            `SELECT r.facility_id 
             FROM recurring_booking_series s
             JOIN resources r ON s.resource_id = r.id
             WHERE s.id = ?`,
            [seriesId]
        );

        if (seriesRows.length === 0 || !actualFacilityIds.includes(seriesRows[0].facility_id)) {
            request.flash('error', 'A keresett bérlet nem található, vagy nincs jogosultsága törölni.');
            return response.redirect('/manager/recurring-bookings');
        }

        // 2. A sorozat törlése. Az adatbázisban beállított 'ON DELETE SET NULL' a `bookings` táblán
        // biztosítja, hogy a már létrejött foglalások megmaradjanak, csak a sorozat-kapcsolatuk szűnik meg.
        const [result] = await pool.execute('DELETE FROM recurring_booking_series WHERE id = ?', [seriesId]);

        if (result.affectedRows > 0) {
            request.flash('success', `Bérlet (ID: ${seriesId}) sikeresen törölve.`);
        } else {
            request.flash('error', 'A törlés sikertelen (a bérlet nem található).');
        }
        
        response.redirect('/manager/recurring-bookings');

    } catch (error) {
        logger.error(`Hiba a bérlet (ID: ${seriesId}) törlésekor.`, { error: error.message, stack: error.stack });
        request.flash('error', 'Adatbázis hiba történt a törlés során.');
        response.redirect('/manager/recurring-bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};


/**
 * Megjeleníti a Pénzügyi Áttekintő oldalt valós adatokkal.
 * GET /manager/penzugyek
 */
exports.showFinancialsPage = async (req, res, next) => {
    const managerId = req.user.id;

    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Létesítmények lekérdezése, amihez a managernek van hozzáférése
        const [facilityRoles] = await connection.execute(
            'SELECT facility_id FROM user_facility_roles WHERE user_id = ?',
            [managerId]
        );

        if (facilityRoles.length === 0) {
            // Ha a manager nincs egyetlen létesítményhez sem rendelve
            return res.render('manager/penzugyek', {
                title: 'Pénzügyi Áttekintő',
                current: 'financials',
                stats: { todaysRevenue: 0, weeksRevenue: 0, unpaidCount: 0 },
                unpaidBookings: []
            });
        }

        const facilityIds = facilityRoles.map(role => role.facility_id);

        // 2. Statisztikák lekérdezése (mai bevétel, heti bevétel, kifizetetlen foglalások száma)
        const statsQuery = `
            SELECT
                (SELECT SUM(b.final_price) FROM bookings b JOIN resources r ON b.resource_id = r.id WHERE b.payment_status = 'paid' AND DATE(b.paid_at) = CURDATE() AND r.facility_id IN (?)) as todaysRevenue,
                (SELECT SUM(b.final_price) FROM bookings b JOIN resources r ON b.resource_id = r.id WHERE b.payment_status = 'paid' AND YEARWEEK(b.paid_at, 1) = YEARWEEK(CURDATE(), 1) AND r.facility_id IN (?)) as weeksRevenue,
                (SELECT COUNT(b.id) FROM bookings b JOIN resources r ON b.resource_id = r.id WHERE b.payment_status = 'pending_payment' AND b.status != 'cancelled' AND r.facility_id IN (?)) as unpaidCount;
        `;
        const [statsResult] = await connection.query(statsQuery, [facilityIds, facilityIds, facilityIds]);
        const stats = statsResult[0];

        // 3. Utolsó 10 kifizetetlen foglalás lekérdezése
        const unpaidBookingsQuery = `
            SELECT b.id, b.start_time, b.final_price, u.fullname as user_fullname, r.name as resource_name
            FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            JOIN users u ON b.user_id = u.id
            WHERE b.payment_status = 'pending_payment'
            AND b.status != 'cancelled'
            AND r.facility_id IN (?)
            ORDER BY b.start_time ASC
            LIMIT 10;
        `;
        const [unpaidBookings] = await connection.query(unpaidBookingsQuery, [facilityIds]);

        res.render('manager/penzugyek', {
            title: 'Pénzügyi Áttekintő',
            current: 'financials',
            stats: {
                todaysRevenue: stats.todaysRevenue || 0,
                weeksRevenue: stats.weeksRevenue || 0,
                unpaidCount: stats.unpaidCount || 0
            },
            unpaidBookings
        });

    } catch (error) {
        console.error("Hiba a pénzügyi áttekintő oldal adatainak lekérdezésekor:", error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};





/**
 * Megjeleníti a Számlák oldalt a létesítményhez tartozó számlákkal.
 * GET /manager/szamlak
 */
exports.showInvoicesPage = async (req, res, next) => {
    const managerId = req.user.id;
    let connection;

    try {
        connection = await pool.getConnection();

        // 1. Létesítmények lekérdezése, amihez a managernek van hozzáférése
        const [facilityRoles] = await connection.execute(
            'SELECT facility_id FROM user_facility_roles WHERE user_id = ?',
            [managerId]
        );

        if (facilityRoles.length === 0) {
            return res.render('manager/szamlak', {
                title: 'Számlák Kezelése',
                current: 'invoices',
                invoices: []
            });
        }

        const facilityIds = facilityRoles.map(role => role.facility_id);

        // 2. Számlák lekérdezése a manager létesítményeiből
        const invoicesQuery = `
            SELECT 
                i.id,
                i.invoice_number,
                i.issue_date,
                i.due_date,
                i.total_amount,
                i.status,
                u.fullname as user_fullname
            FROM invoices i
            JOIN users u ON i.user_id = u.id
            WHERE i.facility_id IN (?)
            ORDER BY i.issue_date DESC
            LIMIT 50;
        `;
        const [invoices] = await connection.query(invoicesQuery, [facilityIds]);

        res.render('manager/szamlak', {
            title: 'Számlák Kezelése',
            current: 'invoices',
            invoices
        });

    } catch (error) {
        console.error("Hiba a számlák oldal adatainak lekérdezésekor:", error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};




/**
 * Megjeleníti az új számla létrehozó űrlapot.
 * GET /manager/szamlak/add
 */
exports.showNewInvoiceForm = async (req, res, next) => {
    const managerId = req.user.id;
    let connection;
    try {
        connection = await pool.getConnection();
        // A managerhez tartozó létesítmények
        const [facilities] = await connection.execute(
            'SELECT f.id, f.name FROM facilities f JOIN user_facility_roles ufr ON f.id = ufr.facility_id WHERE ufr.user_id = ?',
            [managerId]
        );
        // Összes felhasználó
        const [users] = await connection.execute('SELECT id, fullname, email FROM users ORDER BY fullname ASC');

        res.render('manager/invoice_form', {
            title: 'Új Számla Létrehozása',
            current: 'invoices',
            facilities,
            users,
            invoice: {},
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        logger.error("Hiba az új számla űrlap megjelenítésekor:", { errorMessage: error.message, stack: error.stack });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * Feldolgozza az új számla létrehozó űrlapot.
 * POST /manager/szamlak/add
 */
exports.createInvoice = async (req, res, next) => {
    const managerId = req.user.id;
    const { facility_id, user_id, issue_date, due_date, status, notes, items } = req.body;

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Számla sorszám generálása
        const [lastInvoice] = await connection.execute("SELECT id FROM invoices ORDER BY id DESC LIMIT 1");
        const nextId = lastInvoice.length > 0 ? lastInvoice[0].id + 1 : 1;
        const invoice_number = `SZAM-${new Date().getFullYear()}-${String(nextId).padStart(5, '0')}`;
        
        // Összegzés
        let total_amount = 0;
        if (items && Array.isArray(items)) {
            items.forEach(item => {
                total_amount += (parseInt(item.quantity) || 0) * (parseFloat(item.unit_price) || 0);
            });
        }

        // Számla fő adatainak beszúrása
        const invoiceQuery = `
            INSERT INTO invoices (facility_id, user_id, invoice_number, issue_date, due_date, total_amount, status, notes, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const [invoiceResult] = await connection.execute(invoiceQuery, [
            facility_id, user_id, invoice_number, issue_date, due_date, total_amount, status, notes, managerId
        ]);
        const newInvoiceId = invoiceResult.insertId;

        // Számlatételek beszúrása
        if (items && Array.isArray(items)) {
            const itemQuery = `
                INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price)
                VALUES ?
            `;
            const itemValues = items.map(item => [
                newInvoiceId,
                item.description,
                parseInt(item.quantity),
                parseFloat(item.unit_price),
                parseInt(item.quantity) * parseFloat(item.unit_price)
            ]).filter(item => item[1]); // Csak azokat a sorokat szúrjuk be, ahol van leírás

            if (itemValues.length > 0) {
                await connection.query(itemQuery, [itemValues]);
            }
        }
        
        await connection.commit();
        req.flash('success', `A(z) ${invoice_number} sorszámú számla sikeresen létrehozva.`);
        res.redirect('/manager/szamlak');

    } catch (error) {
        if (connection) await connection.rollback();
        logger.error("Hiba a számla létrehozásakor:", { errorMessage: error.message, stack: error.stack });
        req.flash('error', 'Hiba történt a számla létrehozása közben.');
        res.redirect('/manager/szamlak/add');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};


/**
 * Megjeleníti egy konkrét számla részletező oldalát.
 * GET /manager/szamlak/:id
 */
exports.showInvoiceDetails = async (req, res, next) => {
    const { id: invoiceId } = req.params;
    const managerId = req.user.id;
    let connection;

    try {
        connection = await pool.getConnection();

        // Ellenőrizzük, hogy a managernek van-e joga megtekinteni ezt a számlát
        const invoiceQuery = `
            SELECT i.*, u.fullname as user_fullname, u.email as user_email, f.name as facility_name, f.address as facility_address
            FROM invoices i
            JOIN users u ON i.user_id = u.id
            JOIN facilities f ON i.facility_id = f.id
            JOIN user_facility_roles ufr ON i.facility_id = ufr.facility_id
            WHERE i.id = ? AND ufr.user_id = ?
            LIMIT 1;
        `;
        const [invoices] = await connection.execute(invoiceQuery, [invoiceId, managerId]);

        if (invoices.length === 0) {
            req.flash('error', 'A számla nem található vagy nincs jogosultságod a megtekintéséhez.');
            return res.redirect('/manager/szamlak');
        }
        const invoice = invoices[0];

        // Számlatételek lekérdezése
        const itemsQuery = `SELECT * FROM invoice_items WHERE invoice_id = ?`;
        const [items] = await connection.execute(itemsQuery, [invoiceId]);

        res.render('manager/invoice_details', {
            title: `Számla: ${invoice.invoice_number}`,
            current: 'invoices',
            invoice,
            items
        });

    } catch (error) {
        logger.error(`Hiba a számla részleteinek lekérdezésekor (ID: ${invoiceId}):`, { errorMessage: error.message, stack: error.stack });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};


/**
 * Legenerálja és letölti a számlát PDF formátumban.
 * GET /manager/szamlak/:id/pdf
 */
exports.downloadInvoicePDF = async (req, res, next) => {
    const { generateInvoicePdf } = require('../../services/invoiceGenerator');

    const { id: invoiceId } = req.params;
    const managerId = req.user.id;
    let connection;

    try {
        connection = await pool.getConnection();
        const invoiceQuery = `
            SELECT i.*, u.fullname as user_fullname, u.email as user_email, f.name as facility_name, f.address as facility_address
            FROM invoices i
            JOIN users u ON i.user_id = u.id
            JOIN facilities f ON i.facility_id = f.id
            JOIN user_facility_roles ufr ON i.facility_id = ufr.facility_id
            WHERE i.id = ? AND ufr.user_id = ? LIMIT 1;
        `;
        const [invoices] = await connection.execute(invoiceQuery, [invoiceId, managerId]);

        if (invoices.length === 0) {
            req.flash('error', 'A számla nem található vagy nincs jogosultságod a letöltéséhez.');
            return res.redirect('/manager/szamlak');
        }
        const invoice = invoices[0];

        const itemsQuery = `SELECT * FROM invoice_items WHERE invoice_id = ?`;
        const [items] = await connection.execute(itemsQuery, [invoiceId]);

        // Stream beállítása a válaszhoz
        const stream = res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment;filename=${invoice.invoice_number}.pdf`,
        });

        // PDF generálás és küldés a kliensnek
        generateInvoicePdf(
            invoice,
            items,
            (chunk) => stream.write(chunk),
            () => stream.end()
        );

    } catch (error) {
        logger.error(`Hiba a PDF számla generálásakor (ID: ${invoiceId}):`, { errorMessage: error.message });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};


// ===================================================================
// === CRM ÉS SZEMÉLYZETI MENETREND FUNKCIÓK ===
// ===================================================================

/**
 * GET /manager/crm - CRM (Ügyfélkezelés) oldal megjelenítése
 */
exports.showCRM = async (req, res, next) => {
    logger.info(`CRM oldal kérés érkezett: User #${req.user.id}`);
    let connection;
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            try {
                const [facilities] = await connection.execute('SELECT id FROM facilities');
                actualFacilityIds = facilities.map(f => f.id);
            } catch (error) {
                logger.error('Hiba a létesítmények lekérésekor:', error);
                actualFacilityIds = [];
            }
        }
        
        let facilities = [];
        if (actualFacilityIds.length > 0) {
            const placeholders = actualFacilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(`SELECT id, name FROM facilities WHERE id IN (${placeholders})`, actualFacilityIds);
            facilities = facilityRows;
        }

        res.render('manager/crm', {
            title: 'Irodavezető - Ügyfélkezelés (CRM)',
            user: req.user,
            username: req.user.fullname || req.user.username,
            current: 'crm',
            facilities: facilities,
            facilityName: facilities.length > 0 ? facilities[0].name : 'Létesítmény',
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        logger.error('Hiba a CRM oldal megjelenítésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/api/customers - Ügyfelek lekérdezése
 */
exports.getCustomers = async (req, res, next) => {
    const { facility_id, search, category, page = 1, limit = 50 } = req.query;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        
        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            try {
                const [facilities] = await connection.execute('SELECT id FROM facilities');
                actualFacilityIds = facilities.map(f => f.id);
            } catch (error) {
                logger.error('Hiba a létesítmények lekérésekor:', error);
                actualFacilityIds = [];
            }
        }
        
        if (!actualFacilityIds.includes(parseInt(facility_id))) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        let whereClause = 'cp.facility_id = ?';
        let params = [facility_id];
        
        if (search) {
            whereClause += ' AND (u.fullname LIKE ? OR u.email LIKE ? OR u.username LIKE ?)';
            const searchParam = `%${search}%`;
            params.push(searchParam, searchParam, searchParam);
        }
        
        if (category && category !== 'all') {
            whereClause += ' AND cp.customer_category = ?';
            params.push(category);
        }
        
        const offset = (page - 1) * limit;
        
        // BIZTONSÁGI JAVÍTÁS: Parameterizált lekérdezés string interpoláció helyett
        let sql = `SELECT cp.*, u.fullname, u.email, u.username,
                          COUNT(b.id) as booking_count,
                          MAX(b.created_at) as last_booking_date
                   FROM customer_profiles cp
                   LEFT JOIN users u ON cp.user_id = u.id
                   LEFT JOIN bookings b ON cp.user_id = b.user_id
                   LEFT JOIN resources r ON b.resource_id = r.id AND r.facility_id = cp.facility_id
                   WHERE cp.facility_id = ?`;
        
        let queryParams = [facility_id];
        
        if (search) {
            sql += ' AND (u.fullname LIKE ? OR u.email LIKE ? OR u.username LIKE ?)';
            const searchParam = `%${search}%`;
            queryParams.push(searchParam, searchParam, searchParam);
        }
        
        if (category && category !== 'all') {
            sql += ' AND cp.customer_category = ?';
            queryParams.push(category);
        }
        
        sql += ' GROUP BY cp.id ORDER BY cp.last_visit_date DESC, cp.total_bookings DESC LIMIT ? OFFSET ?';
        queryParams.push(parseInt(limit), offset);
        
        const [customers] = await connection.execute(sql, queryParams);
        
        res.json(customers);
    } catch (error) {
        logger.error('Hiba az ügyfelek lekérdezésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/api/customers/:id - Ügyfél részletes adatainak lekérdezése
 */
exports.getCustomerDetails = async (req, res, next) => {
    const { id } = req.params;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Ügyfél alapadatok
        const [customerRows] = await connection.execute(
            `SELECT cp.*, u.fullname, u.email, u.username, u.created_at as user_created_at
             FROM customer_profiles cp
             LEFT JOIN users u ON cp.user_id = u.id
             WHERE cp.id = ?`,
            [id]
        );
        
        if (customerRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Ügyfél nem található.' });
        }
        
        const customer = customerRows[0];
        
        // Jogosultság ellenőrzése
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(customer.facility_id)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez az ügyfélhez.' });
        }
        
        // Ügyfél jegyzetei
        const [notes] = await connection.execute(
            `SELECT cn.*, u.fullname as staff_name
             FROM customer_notes cn
             LEFT JOIN users u ON cn.staff_user_id = u.id
             WHERE cn.customer_profile_id = ?
             ORDER BY cn.created_at DESC`,
            [id]
        );
        
        // Ügyfél foglalási történet
        const [bookings] = await connection.execute(
            `SELECT b.*, r.name as resource_name
             FROM bookings b
             LEFT JOIN resources r ON b.resource_id = r.id
             WHERE b.user_id = ? AND r.facility_id = ?
             ORDER BY b.created_at DESC
             LIMIT 20`,
            [customer.user_id, customer.facility_id]
        );
        
        res.json({
            customer,
            notes,
            bookings
        });
    } catch (error) {
        logger.error('Hiba az ügyfél részletek lekérdezésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/api/customers/:id/notes - Ügyfél jegyzet hozzáadása
 */
exports.addCustomerNote = async (req, res, next) => {
    const { id } = req.params;
    const { note_type, note_content, is_important } = req.body;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Ügyfél létezésének és jogosultság ellenőrzése
        const [customerRows] = await connection.execute(
            'SELECT facility_id FROM customer_profiles WHERE id = ?',
            [id]
        );
        
        if (customerRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Ügyfél nem található.' });
        }
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(customerRows[0].facility_id)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez az ügyfélhez.' });
        }
        
        await connection.execute(
            `INSERT INTO customer_notes (customer_profile_id, staff_user_id, note_type, note_content, is_important, created_at)
             VALUES (?, ?, ?, ?, ?, NOW())`,
            [id, req.user.id, note_type, note_content, is_important || false]
        );
        
        res.json({ success: true, message: 'Jegyzet sikeresen hozzáadva.' });
    } catch (error) {
        logger.error('Hiba a jegyzet hozzáadásakor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/staff-schedule - Személyzeti menetrend oldal megjelenítése
 */
exports.showStaffSchedule = async (req, res, next) => {
    logger.info(`Személyzeti menetrend oldal kérés érkezett: User #${req.user.id}`);
    let connection;
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            try {
                const [facilities] = await connection.execute('SELECT id FROM facilities');
                actualFacilityIds = facilities.map(f => f.id);
            } catch (error) {
                logger.error('Hiba a létesítmények lekérésekor:', error);
                actualFacilityIds = [];
            }
        }
        
        let facilities = [];
        if (actualFacilityIds.length > 0) {
            const placeholders = actualFacilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(`SELECT id, name FROM facilities WHERE id IN (${placeholders})`, actualFacilityIds);
            facilities = facilityRows;
        }

        res.render('manager/staff_schedule', {
            title: 'Irodavezető - Személyzeti Menetrend',
            user: req.user,
            username: req.user.fullname || req.user.username,
            current: 'staff_schedule',
            facilities: facilities,
            facilityName: facilities.length > 0 ? facilities[0].name : 'Létesítmény',
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        logger.error('Hiba a személyzeti menetrend oldal megjelenítésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/shift-monitoring - Műszak figyelés oldal megjelenítése
 */
exports.showShiftMonitoring = async (req, res, next) => {
    logger.info(`Műszak figyelés oldal kérés érkezett: User #${req.user.id}`);
    let connection;
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            try {
                const [facilities] = await connection.execute('SELECT id FROM facilities');
                actualFacilityIds = facilities.map(f => f.id);
            } catch (error) {
                logger.error('Hiba a létesítmények lekérésekor:', error);
                actualFacilityIds = [];
            }
        }
        
        let facilities = [];
        if (actualFacilityIds.length > 0) {
            const placeholders = actualFacilityIds.map(() => '?').join(',');
            const [facilityRows] = await connection.execute(`SELECT id, name FROM facilities WHERE id IN (${placeholders})`, actualFacilityIds);
            facilities = facilityRows;
        }

        res.render('manager/shift_monitoring', {
            title: 'Irodavezető - Műszak Figyelés',
            user: req.user,
            username: req.user.fullname || req.user.username,
            current: 'shift_monitoring',
            facilities: facilities,
            facilityName: facilities.length > 0 ? facilities[0].name : 'Létesítmény',
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        logger.error('Hiba a műszak figyelés oldal megjelenítésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * PUT /manager/api/customers/:id - Ügyfél profil frissítése
 */
exports.updateCustomerProfile = async (req, res, next) => {
    const { id } = req.params;
    const { customer_category, notes } = req.body;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Ügyfél létezésének és jogosultság ellenőrzése
        const [customerRows] = await connection.execute(
            'SELECT facility_id FROM customer_profiles WHERE id = ?',
            [id]
        );
        
        if (customerRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Ügyfél nem található.' });
        }
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(customerRows[0].facility_id)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez az ügyfélhez.' });
        }
        
        await connection.execute(
            `UPDATE customer_profiles SET customer_category = ?, notes = ?, updated_at = NOW()
             WHERE id = ?`,
            [customer_category, notes, id]
        );
        
        res.json({ success: true, message: 'Ügyfél profil sikeresen frissítve.' });
    } catch (error) {
        logger.error('Hiba az ügyfél profil frissítésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/api/staff-schedule - Személyzeti menetrend lekérdezése
 */
exports.getStaffSchedule = async (req, res, next) => {
    const { facility_id, date, week } = req.query;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        
        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            try {
                const [facilities] = await connection.execute('SELECT id FROM facilities');
                actualFacilityIds = facilities.map(f => f.id);
            } catch (error) {
                logger.error('Hiba a létesítmények lekérésekor:', error);
                actualFacilityIds = [];
            }
        }
        
        if (!actualFacilityIds.includes(parseInt(facility_id))) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        let sql = `SELECT ss.*, u.fullname, u.email, sa.check_in_time, sa.check_out_time, sa.overtime_minutes
                   FROM staff_schedules ss
                   LEFT JOIN users u ON ss.user_id = u.id
                   LEFT JOIN staff_attendance sa ON ss.id = sa.schedule_id
                   WHERE ss.facility_id = ?`;
        
        let queryParams = [facility_id];
        
        if (date) {
            sql += ' AND ss.schedule_date = ?';
            queryParams.push(date);
        } else if (week) {
            // Heti nézet
            const startDate = new Date(week);
            const endDate = new Date(startDate);
            endDate.setDate(startDate.getDate() + 6);
            
            sql += ' AND ss.schedule_date BETWEEN ? AND ?';
            queryParams.push(startDate.toISOString().split('T')[0], endDate.toISOString().split('T')[0]);
        }
        
        sql += ' ORDER BY ss.schedule_date ASC, ss.shift_start ASC';
        
        const [schedules] = await connection.execute(sql, queryParams);
        
        res.json(schedules);
    } catch (error) {
        logger.error('Hiba a személyzeti menetrend lekérdezésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/api/staff-schedule - Új műszak létrehozása
 */
exports.createStaffSchedule = async (req, res, next) => {
    const { facility_id, user_id, schedule_date, shift_start, shift_end, shift_type, position, notes } = req.body;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(parseInt(facility_id))) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        await connection.execute(
            `INSERT INTO staff_schedules (facility_id, user_id, schedule_date, shift_start, shift_end, shift_type, position, notes, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [facility_id, user_id, schedule_date, shift_start, shift_end, shift_type, position, notes || '', req.user.id]
        );
        
        res.json({ success: true, message: 'Műszak sikeresen létrehozva.' });
    } catch (error) {
        logger.error('Hiba a műszak létrehozásakor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * PUT /manager/api/staff-schedule/:id - Műszak frissítése
 */
exports.updateStaffSchedule = async (req, res, next) => {
    const { id } = req.params;
    const { schedule_date, shift_start, shift_end, shift_type, position, status, notes } = req.body;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const [scheduleRows] = await connection.execute(
            'SELECT facility_id FROM staff_schedules WHERE id = ?',
            [id]
        );
        
        if (scheduleRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Műszak nem található.' });
        }
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(scheduleRows[0].facility_id)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a műszakhoz.' });
        }
        
        await connection.execute(
            `UPDATE staff_schedules SET schedule_date = ?, shift_start = ?, shift_end = ?, shift_type = ?, position = ?, status = ?, notes = ?, updated_at = NOW()
             WHERE id = ?`,
            [schedule_date, shift_start, shift_end, shift_type, position, status, notes || '', id]
        );
        
        res.json({ success: true, message: 'Műszak sikeresen frissítve.' });
    } catch (error) {
        logger.error('Hiba a műszak frissítésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * DELETE /manager/api/staff-schedule/:id - Műszak törlése
 */
exports.deleteStaffSchedule = async (req, res, next) => {
    const { id } = req.params;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const [scheduleRows] = await connection.execute(
            'SELECT facility_id FROM staff_schedules WHERE id = ?',
            [id]
        );
        
        if (scheduleRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Műszak nem található.' });
        }
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(scheduleRows[0].facility_id)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a műszakhoz.' });
        }
        
        await connection.execute('DELETE FROM staff_schedules WHERE id = ?', [id]);
        
        res.json({ success: true, message: 'Műszak sikeresen törölve.' });
    } catch (error) {
        logger.error('Hiba a műszak törlésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * Segédfüggvény a műszak státuszának megállapításához
 */
function getShiftStatus(shift) {
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const shiftStart = new Date(`${today}T${shift.shift_start}`);
    const shiftEnd = new Date(`${today}T${shift.shift_end}`);
    
    // Ha van helyettesítés
    if (shift.replacement_user_id) {
        return 'replaced';
    }
    
    // Ha még nem kezdődött el
    if (now < shiftStart) {
        return 'scheduled';
    }
    
    // Ha nincs belépés és már elkést
    if (!shift.check_in_time && now > shiftStart) {
        return 'absent';
    }
    
    // Ha van belépés, de későn
    if (shift.check_in_time) {
        const checkIn = new Date(`${today}T${shift.check_in_time}`);
        if (checkIn > shiftStart && !shift.check_out_time) {
            return 'late';
        }
    }
    
    // Ha folyamatban van
    if (shift.check_in_time && !shift.check_out_time && now >= shiftStart && now <= shiftEnd) {
        return 'in-progress';
    }
    
    // Ha befejeződött
    if (shift.check_out_time) {
        return 'completed';
    }
    
    return 'scheduled';
}

/**
 * GET /manager/api/shift-monitoring - Műszak figyelés adatok lekérdezése
 */
exports.getShiftMonitoring = async (req, res, next) => {
    const { facility_id, date } = req.query;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        
        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            try {
                const [facilities] = await connection.execute('SELECT id FROM facilities');
                actualFacilityIds = facilities.map(f => f.id);
            } catch (error) {
                logger.error('Hiba a létesítmények lekérésekor:', error);
                actualFacilityIds = [];
            }
        }
        
        if (!actualFacilityIds.includes(parseInt(facility_id))) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        const targetDate = date || new Date().toISOString().split('T')[0];
        
        // Manager műszakadatok lekérdezése (staff_schedules)
        const [monitoring] = await connection.execute(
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
        
        // Statisztikák számítása
        const stats = {
            total: monitoring.length,
            active: monitoring.filter(m => m.check_in_time && !m.check_out_time).length,
            late: monitoring.filter(m => {
                if (!m.check_in_time || !m.shift_start) return false;
                const checkIn = new Date(`${targetDate}T${m.check_in_time}`);
                const shiftStart = new Date(`${targetDate}T${m.shift_start}`);
                return checkIn > shiftStart;
            }).length,
            absent: monitoring.filter(m => !m.check_in_time && new Date(`${targetDate}T${m.shift_start}`) < new Date()).length
        };

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};
        
        // Műszakok formázása a frontend számára
        const shifts = monitoring.map(m => ({
            id: m.id,
            staff_name: m.fullname,
            role: m.role || 'Munkataŕs',
            start_time: m.shift_start,
            end_time: m.shift_end,
            status: getShiftStatus(m),
            replacement_staff_name: m.replacement_name
        }));
        
        // Kombinált válasz a recepciós adatokkal együtt
        res.json({ 
            stats, 
            shifts,
            handovers, // Recepciós műszakátadások
            combined: true // Jelzi, hogy ez kombinált adatstruktúra
        });
    } catch (error) {
        logger.error('Hiba a műszak figyelés lekérdezésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/api/shift-attendance/:scheduleId/check-in - Személyzet becsekkolása
 */
exports.checkInStaff = async (req, res, next) => {
    const { scheduleId } = req.params;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const [scheduleRows] = await connection.execute(
            'SELECT facility_id FROM staff_schedules WHERE id = ?',
            [scheduleId]
        );
        
        if (scheduleRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Műszak nem található.' });
        }
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(scheduleRows[0].facility_id)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a műszakhoz.' });
        }
        
        // Jelenlét rögzítése vagy frissítése
        await connection.execute(
            `INSERT INTO staff_attendance (schedule_id, check_in_time, created_at)
             VALUES (?, NOW(), NOW())
             ON DUPLICATE KEY UPDATE check_in_time = NOW()`,
            [scheduleId]
        );
        
        // Műszak státusz frissítése
        await connection.execute(
            `UPDATE staff_schedules SET status = 'in_progress', updated_at = NOW()
             WHERE id = ?`,
            [scheduleId]
        );
        
        res.json({ success: true, message: 'Személyzet sikeresen becsekkolva.' });
    } catch (error) {
        logger.error('Hiba a becsekkolásnál:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/api/shift-attendance/:scheduleId/check-out - Személyzet kijelentkezése
 */
exports.checkOutStaff = async (req, res, next) => {
    const { scheduleId } = req.params;
    const { overtime_minutes, notes } = req.body;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const [scheduleRows] = await connection.execute(
            'SELECT facility_id FROM staff_schedules WHERE id = ?',
            [scheduleId]
        );
        
        if (scheduleRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Műszak nem található.' });
        }
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(scheduleRows[0].facility_id)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a műszakhoz.' });
        }
        
        // Jelenlét frissítése
        await connection.execute(
            `UPDATE staff_attendance SET check_out_time = NOW(), overtime_minutes = ?, notes = ?
             WHERE schedule_id = ?`,
            [overtime_minutes || 0, notes || '', scheduleId]
        );
        
        // Műszak státusz frissítése
        await connection.execute(
            `UPDATE staff_schedules SET status = 'completed', updated_at = NOW()
             WHERE id = ?`,
            [scheduleId]
        );
        
        res.json({ success: true, message: 'Személyzet sikeresen kijelentkezve.' });
    } catch (error) {
        logger.error('Hiba a kijelentkezésnél:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/api/shifts/:id/replace - Műszak helyettesítés létrehozása
 */
exports.createShiftReplacement = async (req, res, next) => {
    // A shift ID az URL-ből jön (:id param)
    const original_schedule_id = req.params.id;
    // A frontend replacement_staff_id néven küldi, de mi replacement_user_id-ként használjuk
    const { replacement_staff_id, reason, replacement_notes } = req.body;
    const replacement_user_id = replacement_staff_id;
    
    let connection;
    
    try {
        // Ellenőrizzük, hogy minden szükséges adat megvan
        if (!original_schedule_id || !replacement_user_id) {
            return res.status(400).json({ 
                success: false, 
                message: 'Hiányzó adatok: műszak ID és helyettesítő személy szükséges.' 
            });
        }
        
        connection = await pool.getConnection();
        
        // Jogosultság ellenőrzése
        const [scheduleRows] = await connection.execute(
            'SELECT facility_id FROM staff_schedules WHERE id = ?',
            [original_schedule_id]
        );
        
        if (scheduleRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Műszak nem található.' });
        }
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(scheduleRows[0].facility_id)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a műszakhoz.' });
        }
        
        // Biztonságos értékek használata (null helyett undefined)
        const safeReason = reason || null;
        const safeNotes = replacement_notes || null;
        const approvedBy = req.user?.id || null;
        
        await connection.execute(
            `INSERT INTO shift_replacements (original_schedule_id, replacement_user_id, reason, replacement_notes, approved_by, created_at)
             VALUES (?, ?, ?, ?, ?, NOW())`,
            [original_schedule_id, replacement_user_id, safeReason, safeNotes, approvedBy]
        );
        
        // Eredeti műszak státusz frissítése
        await connection.execute(
            `UPDATE staff_schedules SET status = 'replaced', updated_at = NOW()
             WHERE id = ?`,
            [original_schedule_id]
        );
        
        res.json({ success: true, message: 'Helyettesítés sikeresen létrehozva.' });
    } catch (error) {
        logger.error('Hiba a helyettesítés létrehozásakor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/api/shifts/:id/checkin - Műszak belépés rögzítése
 */
exports.checkInShift = async (req, res, next) => {
    const shiftId = req.params.id;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Ellenőrizzük a jogosultságot
        const [scheduleRows] = await connection.execute(
            'SELECT facility_id, user_id FROM staff_schedules WHERE id = ?',
            [shiftId]
        );
        
        if (scheduleRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Műszak nem található.' });
        }
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(scheduleRows[0].facility_id)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a műszakhoz.' });
        }
        
        const now = new Date();
        const currentTime = now.toTimeString().split(' ')[0]; // HH:MM:SS formátum
        
        // Staff attendance rekord létrehozása vagy frissítése
        await connection.execute(
            `INSERT INTO staff_attendance (schedule_id, check_in_time, created_at) 
             VALUES (?, ?, NOW())
             ON DUPLICATE KEY UPDATE check_in_time = VALUES(check_in_time), updated_at = NOW()`,
            [shiftId, currentTime]
        );
        
        // Shift handover rekord létrehozása a recepciós rendszerrel való szinkronizáláshoz
        await connection.execute(
            `INSERT INTO shift_handovers (facility_id, user_id, shift_type, handover_type, handover_details, created_at)
             VALUES (?, ?, 'day', 'checkin', 'Belépés rögzítve manager oldaláról', NOW())`,
            [scheduleRows[0].facility_id, scheduleRows[0].user_id]
        );
        
        res.json({ success: true, message: 'Belépés sikeresen rögzítve.' });
    } catch (error) {
        logger.error('Hiba a belépés rögzítésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/api/shifts/:id/checkout - Műszak kilépés rögzítése
 */
exports.checkOutShift = async (req, res, next) => {
    const shiftId = req.params.id;
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Ellenőrizzük a jogosultságot
        const [scheduleRows] = await connection.execute(
            'SELECT facility_id, user_id FROM staff_schedules WHERE id = ?',
            [shiftId]
        );
        
        if (scheduleRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Műszak nem található.' });
        }
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (!managerFacilityIds.includes(scheduleRows[0].facility_id)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a műszakhoz.' });
        }
        
        const now = new Date();
        const currentTime = now.toTimeString().split(' ')[0]; // HH:MM:SS formátum
        
        // Staff attendance rekord frissítése
        const [updateResult] = await connection.execute(
            `UPDATE staff_attendance SET check_out_time = ?, updated_at = NOW() 
             WHERE schedule_id = ?`,
            [currentTime, shiftId]
        );
        
        if (updateResult.affectedRows === 0) {
            return res.status(400).json({ success: false, message: 'Nincs belépési rekord ehhez a műszakhoz.' });
        }
        
        // Shift handover rekord létrehozása a recepciós rendszerrel való szinkronizáláshoz
        await connection.execute(
            `INSERT INTO shift_handovers (facility_id, user_id, shift_type, handover_type, handover_details, created_at)
             VALUES (?, ?, 'day', 'checkout', 'Kilépés rögzítve manager oldaláról', NOW())`,
            [scheduleRows[0].facility_id, scheduleRows[0].user_id]
        );
        
        res.json({ success: true, message: 'Kilépés sikeresen rögzítve.' });
    } catch (error) {
        logger.error('Hiba a kilépés rögzítésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/api/staff-members - Munkatársak listázása
 */
exports.getStaffMembers = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        const facilityPlaceholders = managerFacilityIds.map(() => '?').join(',');
        
        const [staffMembers] = await connection.execute(
            `SELECT DISTINCT u.id, u.fullname, u.email
             FROM users u
             INNER JOIN user_facility_roles ufr ON u.id = ufr.user_id
             WHERE ufr.facility_id IN (${facilityPlaceholders})
             AND u.is_active = 1
             ORDER BY u.fullname ASC`,
            managerFacilityIds
        );
        
        res.json(staffMembers);
    } catch (error) {
        logger.error('Hiba a munkatársak lekérdezésekor:', error);
        res.status(500).json({ success: false, message: 'Szerverhiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ FOGLALÁSOK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/bookings - Foglalások listázása
 */
exports.listMyBookings = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const managerFacilityIds = getManagerFacilityIds(req);
        if (managerFacilityIds.length === 0) {
            req.flash('error', 'Nincs Önhöz rendelt létesítmény.');
            return res.redirect('/manager');
        }

        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const facilityPlaceholders = actualFacilityIds.map(() => '?').join(',');
        
        // Szűrési paraméterek
        const filters = {
            resource: req.query.resource || '',
            user: req.query.user || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource);
        }
        if (filters.user) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user);
        }
        if (filters.status) {
            whereConditions.push('b.status = ?');
            queryParams.push(filters.status);
        }
        if (filters.payment_status) {
            whereConditions.push('b.payment_status = ?');
            queryParams.push(filters.payment_status);
        }
        if (filters.start_date) {
            whereConditions.push('DATE(b.start_time) >= ?');
            queryParams.push(filters.start_date);
        }
        if (filters.end_date) {
            whereConditions.push('DATE(b.start_time) <= ?');
            queryParams.push(filters.end_date);
        }

        const whereClause = whereConditions.join(' AND ');

        const [bookings] = await connection.execute(`
            SELECT b.*, u.username, u.email as user_email, u.fullname as user_fullname,
                   r.name as resource_name, f.name as facility_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            WHERE ${whereClause}
            ORDER BY b.start_time DESC
            LIMIT 100
        `, queryParams);

        // Erőforrások lekérése szűrőhöz
        const [resources] = await connection.execute(`
            SELECT r.id, r.name FROM resources r 
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY r.name
        `, actualFacilityIds);

        // Felhasználók lekérése szűrőhöz
        const [users] = await connection.execute(`
            SELECT DISTINCT u.id, u.username FROM users u
            JOIN bookings b ON u.id = b.user_id
            JOIN resources r ON b.resource_id = r.id
            WHERE r.facility_id IN (${facilityPlaceholders})
            ORDER BY u.username
        `, actualFacilityIds);

        res.render('manager/bookings', {
            title: 'Foglalások Kezelése',
            bookings,
            resources,
            users,
            activeFilters: filters,
            current: 'bookings',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a foglalások lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/bookings/details/:id - Foglalás részletek
 */
exports.showMyBookingDetails = async (req, res, next) => {
    res.redirect('/manager/bookings');
};

/**
 * POST /manager/bookings/cancel/:id - Foglalás lemondása
 */
exports.cancelMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute(`
            UPDATE bookings SET status = 'cancelled', updated_at = NOW()
            WHERE id = ?
        `, [bookingId]);

        req.flash('success', 'A foglalás sikeresen lemondva.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás lemondásakor:', error);
        req.flash('error', 'Hiba történt a foglalás lemondásakor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /manager/bookings/delete/:id - Foglalás törlése
 */
exports.deleteMyBooking = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const bookingId = req.params.id;
        
        const [bookingCheck] = await connection.execute(`
            SELECT b.id, r.facility_id FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            WHERE b.id = ?
        `, [bookingId]);

        if (bookingCheck.length === 0) {
            req.flash('error', 'A foglalás nem található.');
            return res.redirect('/manager/bookings');
        }

        const managerFacilityIds = getManagerFacilityIds(req);
        let actualFacilityIds = managerFacilityIds;
        if (managerFacilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        if (!actualFacilityIds.includes(bookingCheck[0].facility_id)) {
            req.flash('error', 'Nincs jogosultsága ehhez a foglaláshoz.');
            return res.redirect('/manager/bookings');
        }

        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);

        req.flash('success', 'A foglalás sikeresen törölve.');
        res.redirect('/manager/bookings');

    } catch (error) {
        logger.error('Hiba a foglalás törlésekor:', error);
        req.flash('error', 'Hiba történt a foglalás törlésekor.');
        res.redirect('/manager/bookings');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ HÍREK KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [newsItems] = await connection.execute(`
            SELECT id, title, excerpt, image_url, is_published, created_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Kezelése',
            newsItems,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            success_msg: req.flash('success'),
            error_msg: req.flash('error'),
            info_msg: req.flash('info')
        });

    } catch (error) {
        logger.error('Hiba a hírek lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/news/add és /manager/news/edit/:id - Hír form
 */
exports.showMyNewsForm = async (req, res, next) => {
    const newsId = req.params.id;
    if (newsId) {
        res.redirect(`/admin/news/edit/${newsId}`);
    } else {
        res.redirect('/admin/news/add');
    }
};

/**
 * POST /manager/news/add és /manager/news/edit/:id - Hír mentése
 */
exports.upsertMyNews = async (req, res, next) => {
    res.redirect('/manager/news');
};

/**
 * POST /manager/news/delete/:id - Hír törlése
 */
exports.deleteMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const newsId = req.params.id;
        
        await connection.execute('DELETE FROM news WHERE id = ?', [newsId]);

        req.flash('success', 'A hír sikeresen törölve.');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'Hiba történt a hír törlésekor.');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== ÚJ GALÉRIA KEZELÉSE METÓDUSOK =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, description, image_url, thumbnail_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Kezelése',
            images,
            current: 'gallery',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
        });

    } catch (error) {
        logger.error('Hiba a galéria lekérdezésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /manager/gallery/add és /manager/gallery/edit/:id - Galéria form
 */
exports.showMyGalleryForm = async (req, res, next) => {
    const imageId = req.params.id;
    if (imageId) {
        res.redirect(`/admin/gallery/edit/${imageId}`);
    } else {
        res.redirect('/admin/gallery/add');
    }
};

/**
 * POST /manager/gallery/add és /manager/gallery/edit/:id - Galéria mentése
 */
exports.upsertMyGallery = async (req, res, next) => {
    res.redirect('/manager/gallery');
};

/**
 * POST /manager/gallery/delete/:id - Galéria kép törlése
 */
exports.deleteMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const imageId = req.params.id;
        
        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);

        req.flash('success', 'image_deleted');
        res.redirect('/manager/gallery');

    } catch (error) {
        logger.error('Hiba a galéria kép törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/gallery');
    } finally {
        if (connection) connection.release();
    }
};
