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
    
    const userRoles = request.user.roles || request.user.globalRoles || [];
    const isSuperAdminOrAdmin = userRoles.includes('superadmin') || userRoles.includes('admin');
    
    if (isSuperAdminOrAdmin) {
        return [-1]; // Speciális érték, ami jelzi, hogy minden létesítményhez hozzáfér
    }
    
    if (!Array.isArray(request.user.facilityRoles)) {
        return [];
    }
    
    return request.user.facilityRoles
        .filter(fr => fr.role === 'manager' || fr.role === 'facility_manager' || fr.role === 'Irodavezető' || fr.role === 'superadmin')
        .map(fr => fr.facility_id);
};

/**
 * GET /manager - Megjeleníti az irodavezetői vezérlőpultot.
 */
exports.showDashboard = async (request, response, next) => {
    logger.info('Irodavezetői vezérlőpult kérés érkezett.', { userId: request.user.id });
    
    const facilityIds = getManagerFacilityIds(request);
    if (facilityIds.length === 0) {
        logger.warn('Felhasználónak nincs hozzárendelt létesítménye.', { userId: request.user.id });
        return response.render('manager/dashboard', {
            title: 'Irodavezetői Vezérlőpult',
            current: 'dashboard',
            user: request.user,
            csrfToken: request.csrfToken(),
            stats: {},
            recentBookings: [],
            upcomingBookings: []
        });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        
        // Superadmin/admin esetén lekérjük az összes létesítményt
        let actualFacilityIds = facilityIds;
        if (facilityIds.includes(-1)) {
            const [facilities] = await connection.execute('SELECT id FROM facilities');
            actualFacilityIds = facilities.map(f => f.id);
        }

        const placeholders = actualFacilityIds.map(() => '?').join(',');
        
        // Statisztikák lekérése
        const [todayBookings] = await connection.execute(
            `SELECT COUNT(*) as count FROM bookings b 
             JOIN resources r ON b.resource_id = r.id 
             WHERE r.facility_id IN (${placeholders}) AND DATE(b.start_time) = CURDATE()`,
            actualFacilityIds
        );

        const [thisWeekBookings] = await connection.execute(
            `SELECT COUNT(*) as count FROM bookings b 
             JOIN resources r ON b.resource_id = r.id 
             WHERE r.facility_id IN (${placeholders}) AND YEARWEEK(b.start_time) = YEARWEEK(NOW())`,
            actualFacilityIds
        );

        const [thisMonthRevenue] = await connection.execute(
            `SELECT COALESCE(SUM(b.total_price), 0) as revenue FROM bookings b 
             JOIN resources r ON b.resource_id = r.id 
             WHERE r.facility_id IN (${placeholders}) AND YEAR(b.start_time) = YEAR(NOW()) AND MONTH(b.start_time) = MONTH(NOW())`,
            actualFacilityIds
        );

        const stats = {
            todayBookings: todayBookings[0].count,
            thisWeekBookings: thisWeekBookings[0].count,
            thisMonthRevenue: thisMonthRevenue[0].revenue
        };

        response.render('manager/dashboard', {
            title: 'Irodavezetői Vezérlőpult',
            current: 'dashboard',
            user: request.user,
            csrfToken: request.csrfToken(),
            stats
        });

    } catch (error) {
        logger.error('Hiba az irodavezetői vezérlőpult betöltésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// ===== BOOKING MANAGEMENT =====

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

        // Szűrők kezelése
        const filters = {
            resource_id: req.query.resource_id || '',
            user_id: req.query.user_id || '',
            status: req.query.status || '',
            payment_status: req.query.payment_status || '',
            start_date: req.query.start_date || '',
            end_date: req.query.end_date || ''
        };

        let whereConditions = [`r.facility_id IN (${facilityPlaceholders})`];
        let queryParams = [...actualFacilityIds];

        if (filters.resource_id) {
            whereConditions.push('b.resource_id = ?');
            queryParams.push(filters.resource_id);
        }
        if (filters.user_id) {
            whereConditions.push('b.user_id = ?');
            queryParams.push(filters.user_id);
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

        await connection.execute('UPDATE bookings SET status = ? WHERE id = ?', ['cancelled', bookingId]);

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

// ===== NEWS MANAGEMENT =====

/**
 * GET /manager/news - Hírek listázása
 */
exports.listMyNews = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [news] = await connection.execute(`
            SELECT id, title, content, image_url, is_published, created_at, updated_at
            FROM news
            ORDER BY created_at DESC
        `);

        res.render('manager/news', {
            title: 'Hírek Szerkesztése',
            news,
            current: 'news',
            user: req.user,
            csrfToken: req.csrfToken(),
            successMsg: req.flash('success')[0] || null,
            errorMsg: req.flash('error')[0] || null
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

        req.flash('success', 'news_deleted');
        res.redirect('/manager/news');

    } catch (error) {
        logger.error('Hiba a hír törlésekor:', error);
        req.flash('error', 'delete_failed');
        res.redirect('/manager/news');
    } finally {
        if (connection) connection.release();
    }
};

// ===== GALLERY MANAGEMENT =====

/**
 * GET /manager/gallery - Galéria listázása
 */
exports.listMyGallery = async (req, res, next) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        const [images] = await connection.execute(`
            SELECT id, title, image_url, category, uploaded_at
            FROM gallery_images
            ORDER BY uploaded_at DESC
        `);

        res.render('manager/gallery', {
            title: 'Galéria Szerkesztés',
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

// ===== EXISTING MANAGER FUNCTIONALITY =====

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
            `SELECT r.*, f.name as facility_name FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id WHERE r.facility_id IN (${placeholders}) ORDER BY f.name, r.name`,
            actualFacilityIds
        );
        response.render('manager/resources', {
            title: 'Saját Erőforrások Kezelése',
            resources: resources,
            current: 'resources',
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        next(error);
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

// Add other existing methods as needed...
// (showSchedulePage, showCrmPage, showStaffSchedulePage, etc.)
