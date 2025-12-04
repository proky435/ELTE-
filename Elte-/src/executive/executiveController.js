// Fájl: src/executive/executiveController.js

const { addAbortSignal } = require('nodemailer/lib/xoauth2');
const pool = require('../../config/db');
const logger = require('../../config/logger');

exports.showDashboard = async (req, res, next) => {
    try {
        // 1. KPI: Bevétel a foglalásokból
        const [bookingRevenueResult] = await pool.query(`
            SELECT SUM(final_price) as total FROM bookings WHERE payment_status = 'paid'
        `);
        const bookingRevenue = bookingRevenueResult[0].total || 0;

        // 2. KPI: Bevétel a termékeladásokból
        const [productRevenueResult] = await pool.query(`
            SELECT SUM(total_price) as total FROM product_sales
        `);
        const productRevenue = productRevenueResult[0].total || 0;

        // 3. KPI: Összes foglalás
        const [bookingCountResult] = await pool.query(`
            SELECT COUNT(id) as total FROM bookings
        `);
        const totalBookings = bookingCountResult[0].total || 0;

        // 4. Riport: Bevételek és foglalások létesítményenként
        // JAVÍTVA: A hibás al-lekérdezés helyett egy egyszerű, helyes GROUP BY lekérdezést használunk.
        const [facilityStats] = await pool.query(`
            SELECT
                f.name AS facilityName,
                SUM(CASE WHEN b.payment_status = 'paid' THEN b.final_price ELSE 0 END) AS totalRevenue,
                COUNT(b.id) AS totalBookings
            FROM facilities f
            LEFT JOIN resources r ON f.id = r.facility_id
            LEFT JOIN bookings b ON r.id = b.resource_id
            GROUP BY f.name
            ORDER BY totalRevenue DESC
        `);

        // 5. Riport: Havi bevételi adatok diagramhoz
        const [monthlyRevenueData] = await pool.query(`
            SELECT
                DATE_FORMAT(paid_at, '%Y-%m') AS month,
                SUM(final_price) AS monthlyRevenue
            FROM bookings
            WHERE payment_status = 'paid' AND paid_at IS NOT NULL
            GROUP BY month
            ORDER BY month ASC
            LIMIT 12
        `);

        res.render('executive/dashboard', {
            title: 'Ügyvezetői Vezérlőpult',
            bookingRevenue,
            productRevenue,
            totalRevenue: bookingRevenue + productRevenue,
            totalBookings,
            facilityStats,
            monthlyRevenueData: JSON.stringify(monthlyRevenueData)
        });
    } catch (error) {
        logger.error(`Hiba az ügyvezetői vezérlőpult betöltésekor: ${error.message}`);
        next(error);
    }
};

// === ÚJ FUNKCIÓ ===
// Pénzügyi riportok oldal megjelenítése
exports.showFinancialsReport = async (req, res, next) => {
    try {
        const { startDate, endDate } = req.query;
        let whereClause = "WHERE b.payment_status = 'paid' AND b.paid_at IS NOT NULL";
        const params = [];

        if (startDate) {
            whereClause += " AND DATE(b.paid_at) >= ?";
            params.push(startDate);
        }
        if (endDate) {
            whereClause += " AND DATE(b.paid_at) <= ?";
            params.push(endDate);
        }

        const detailedReportQuery = `
            SELECT 
                b.id,
                b.paid_at as date,
                'Foglalás' as type,
                u.username,
                r.name as itemName,
                f.name as facilityName,
                b.final_price as amount
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            LEFT JOIN resources r ON b.resource_id = r.id
            LEFT JOIN facilities f ON r.facility_id = f.id
            ${whereClause}
            ORDER BY b.paid_at DESC
        `;
        
        const [transactions] = await pool.query(detailedReportQuery, params);
        
        const totalFilteredRevenue = transactions.reduce((sum, item) => sum + item.amount, 0);

        res.render('executive/financials', {
            title: 'Pénzügyi Riportok',
            transactions,
            filters: { startDate, endDate },
            totalFilteredRevenue
        });
    } catch (error) {
        logger.error(`Hiba a pénzügyi riportok betöltésekor: ${error.message}`);
        next(error);
    }
};

// === ÚJ FUNKCIÓ ===
// Kihasználtsági riportok oldal megjelenítése
exports.showUtilizationReport = async (req, res, next) => {
    try {
        const { startDate, endDate, facilityId } = req.query;
        let whereClauses = ["b.status != 'cancelled'"];
        const params = [];

        if (startDate) {
            whereClauses.push("DATE(b.start_time) >= ?");
            params.push(startDate);
        }
        if (endDate) {
            whereClauses.push("DATE(b.start_time) <= ?");
            params.push(endDate);
        }
        if (facilityId) {
            whereClauses.push("f.id = ?");
            params.push(facilityId);
        }

        // BIZTONSÁGI FEJLESZTÉS: Explicit WHERE clause építés
        let utilizationQuery = `
            SELECT
                f.name AS facilityName,
                r.name AS resourceName,
                SUM(TIMESTAMPDIFF(MINUTE, b.start_time, b.end_time)) / 60 AS totalBookedHours,
                COUNT(b.id) AS numberOfBookings
            FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id`;
        
        if (whereClauses.length > 0) {
            utilizationQuery += ` WHERE ${whereClauses.join(' AND ')}`;
        }
        
        utilizationQuery += `
            GROUP BY f.name, r.name
            ORDER BY totalBookedHours DESC
        `;
        
        const [utilizationData] = await pool.query(utilizationQuery, params);
        const [facilities] = await pool.query('SELECT id, name FROM facilities ORDER BY name ASC');

        res.render('executive/utilization', {
            title: 'Kihasználtsági Riportok',
            utilizationData,
            facilities,
            filters: { startDate, endDate, facilityId }
        });
    } catch (error) {
        logger.error(`Hiba a kihasználtsági riportok betöltésekor: ${error.message}`);
        next(error);
    }
};

// Felhasználói riportok oldal megjelenítése
exports.showUserReports = async (req, res, next) => {
    try {
        // 1. KPI: Összes felhasználó
        const [totalUsersResult] = await pool.query("SELECT COUNT(id) as total FROM users");
        const totalUsers = totalUsersResult[0].total || 0;

        // 2. Riport: Felhasználók megoszlása csoportonként (diagramhoz)
        // JAVÍTVA: A COALESCE funkció a NULL értékeket "Nincs besorolva" címkével látja el.
        const [userGroupDistribution] = await pool.query(`
            SELECT COALESCE(user_group, 'Nincs besorolva') as user_group, COUNT(id) as count
            FROM users
            GROUP BY user_group
            ORDER BY count DESC
        `);

        // 3. Riport: Top 10 felhasználó foglalások száma alapján
        const [topUsersByBookings] = await pool.query(`
            SELECT u.username, u.fullname, u.email, COUNT(b.id) as bookingCount
            FROM users u
            JOIN bookings b ON u.id = b.user_id
            WHERE b.status != 'cancelled'
            GROUP BY u.id
            ORDER BY bookingCount DESC
            LIMIT 10
        `);
        
        // 4. Riport: Új regisztrációk az elmúlt 30 napban (diagramhoz)
        const [newRegistrations] = await pool.query(`
            SELECT DATE(created_at) as registrationDate, COUNT(id) as count
            FROM users
            WHERE created_at >= CURDATE() - INTERVAL 30 DAY
            GROUP BY DATE(created_at)
            ORDER BY registrationDate ASC
        `);

        res.render('executive/user_reports', {
            title: 'Felhasználói Riportok',
            totalUsers,
            userGroupDistribution: JSON.stringify(userGroupDistribution),
            topUsersByBookings,
            newRegistrations: JSON.stringify(newRegistrations)
        });
    } catch (error) {
        logger.error(`Hiba a felhasználói riportok betöltésekor: ${error.message}`);
        next(error);
    }
};

// === ÚJ FUNKCIÓ ===
// Csúcsidő riport oldal megjelenítése
exports.showPeakHoursReport = async (req, res, next) => {
    try {
        const { facilityId } = req.query;
        let whereClauses = ["b.status != 'cancelled'"];
        const params = [];

        if (facilityId) {
            whereClauses.push("r.facility_id = ?");
            params.push(facilityId);
        }

        const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

        // DAYOFWEEK(): 1=Vasárnap, 2=Hétfő...
        // Módosítjuk, hogy a hétfő legyen az 1.
        const peakHoursQuery = `
            SELECT
                -- Hétfő=1, Kedd=2, Szerda=3, Csütörtök=4, Péntek=5, Szombat=6, Vasárnap=7
                CASE WHEN DAYOFWEEK(b.start_time) = 1 THEN 7 ELSE DAYOFWEEK(b.start_time) - 1 END as dayOfWeek,
                HOUR(b.start_time) as hourOfDay,
                COUNT(b.id) as bookingCount
            FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            ${whereSql}
            GROUP BY dayOfWeek, hourOfDay
            ORDER BY dayOfWeek, hourOfDay
        `;
        
        const [peakHoursData] = await pool.query(peakHoursQuery, params);
        const [facilities] = await pool.query('SELECT id, name FROM facilities ORDER BY name ASC');

        res.render('executive/peak_hours', {
            title: 'Csúcsidő Elemzés',
            peakHoursData: JSON.stringify(peakHoursData),
            facilities,
            filters: { facilityId }
        });
    } catch (error) {
        logger.error(`Hiba a csúcsidő riport betöltésekor: ${error.message}`);
        next(error);
    }
};


// === ÚJ FUNKCIÓ ===
// Bérlet riportok oldal megjelenítése
exports.showRecurringBookingsReport = async (req, res, next) => {
    try {
        const { facilityId } = req.query;
        let whereClauses = ["s.status = 'active'"];
        const params = [];

        if (facilityId) {
            whereClauses.push("r.facility_id = ?");
            params.push(facilityId);
        }

        const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

        // KPI-ok: Aktív bérletek száma és összértéke
        const kpiQuery = `
            SELECT
                COUNT(id) as totalActiveSeries,
                SUM(price) as totalSeriesValue
            FROM recurring_booking_series
            WHERE status = 'active'
        `;
        const [kpiResult] = await pool.query(kpiQuery);

        // Részletes lista a bérletekről
        const reportQuery = `
            SELECT
                s.id,
                s.title,
                s.series_start_date,
                s.series_end_date,
                s.price,
                u.username,
                u.fullname,
                r.name as resourceName,
                f.name as facilityName
            FROM recurring_booking_series s
            LEFT JOIN users u ON s.user_id = u.id
            JOIN resources r ON s.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            ${whereSql}
            ORDER BY f.name, r.name, s.series_start_date
        `;
        
        const [seriesList] = await pool.query(reportQuery, params);
        const [facilities] = await pool.query('SELECT id, name FROM facilities ORDER BY name ASC');

        res.render('executive/recurring_report', {
            title: 'Bérlet Kimutatások',
            totalActiveSeries: kpiResult[0].totalActiveSeries || 0,
            totalSeriesValue: kpiResult[0].totalSeriesValue || 0,
            seriesList,
            facilities,
            filters: { facilityId }
        });
    } catch (error) {
        logger.error(`Hiba a bérlet riportok betöltésekor: ${error.message}`);
        next(error);
    }
};

// === ÚJ FUNKCIÓ ===
// Termék és Készlet riportok oldal megjelenítése
exports.showProductReports = async (req, res, next) => {
    try {
        // Alacsony készlet küszöbérték
        const LOW_STOCK_THRESHOLD = 10;

        // KPI-ok: Termékeladási bevétel és eladott darabszám
        const [salesKpiResult] = await pool.query(`
            SELECT
                SUM(total_price) as totalProductRevenue,
                SUM(quantity) as totalItemsSold
            FROM product_sales
        `);

        // Riport: Legkeresettebb termékek
        const [topSellingProducts] = await pool.query(`
            SELECT
                p.name,
                f.name as facilityName,
                SUM(ps.quantity) as soldCount,
                SUM(ps.total_price) as totalRevenue
            FROM product_sales ps
            JOIN products p ON ps.product_id = p.id
            JOIN facilities f ON p.facility_id = f.id
            GROUP BY p.id, p.name, f.name
            ORDER BY soldCount DESC
            LIMIT 10
        `);

        // Riport: Alacsony készletű termékek
        const [lowStockProducts] = await pool.query(`
            SELECT
                p.name,
                p.stock_quantity,
                f.name as facilityName
            FROM products p
            JOIN facilities f ON p.facility_id = f.id
            WHERE p.is_active = 1 AND p.stock_quantity < ?
            ORDER BY p.stock_quantity ASC
        `, [LOW_STOCK_THRESHOLD]);

        res.render('executive/product_reports', {
            title: 'Termék és Készlet Riportok',
            totalProductRevenue: salesKpiResult[0].totalProductRevenue || 0,
            totalItemsSold: salesKpiResult[0].totalItemsSold || 0,
            topSellingProducts,
            lowStockProducts,
            lowStockThreshold: LOW_STOCK_THRESHOLD
        });
    } catch (error) {
        logger.error(`Hiba a termék riportok betöltésekor: ${error.message}`);
        next(error);
    }
};

// === ÚJ FUNKCIÓ ===
// Recepciós riportok oldal megjelenítése
exports.showReceptionistReport = async (req, res, next) => {
    try {
        const reportQuery = `
            SELECT
                u.id as receptionistId,
                u.username,
                u.fullname,
                (SELECT COUNT(b.id) FROM bookings b WHERE b.created_by = u.id) as bookingsCreated,
                (SELECT SUM(ps.total_price) FROM product_sales ps WHERE ps.receptionist_id = u.id) as productRevenue,
                (SELECT COUNT(ps.id) FROM product_sales ps WHERE ps.receptionist_id = u.id) as salesCount
            FROM users u
            JOIN user_roles ur ON u.id = ur.user_id
            JOIN roles r ON ur.role_id = r.id
            WHERE r.name = 'receptionist'
            GROUP BY u.id, u.username, u.fullname
            ORDER BY productRevenue DESC, bookingsCreated DESC;
        `;
        
        const [receptionistStats] = await pool.query(reportQuery);

        res.render('executive/reception_report', {
            title: 'Recepciós Teljesítmény',
            receptionistStats
        });
    } catch (error) {
        logger.error(`Hiba a recepciós riportok betöltésekor: ${error.message}`);
        next(error);
    }
};




// === ÚJ FUNKCIÓ ===
// Audit napló összefoglaló oldal megjelenítése
exports.showAuditLogSummary = async (req, res, next) => {
    try {
        // 1. Riport: Műveletek megoszlása típus szerint (diagramhoz)
        const [actionDistribution] = await pool.query(`
            SELECT action_type, COUNT(id) as count
            FROM audit_logs
            GROUP BY action_type
            ORDER BY count DESC
            LIMIT 10
        `);

        // 2. Riport: Legutóbbi 20 esemény
        const [recentLogs] = await pool.query(`
            SELECT 
                al.timestamp,
                al.action_type,
                al.details,
                u.username
            FROM audit_logs al
            LEFT JOIN users u ON al.user_id = u.id
            ORDER BY al.timestamp DESC
            LIMIT 20
        `);
        
        res.render('executive/audit_summary', {
            title: 'Audit Napló Összefoglaló',
            actionDistribution: JSON.stringify(actionDistribution),
            recentLogs
        });
    } catch (error) {
        logger.error(`Hiba az audit napló összefoglaló betöltésekor: ${error.message}`);
        next(error);
    }
};

