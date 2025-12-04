// controllers/admin/dashboardController.js
const pool = require('../../config/db'); // Adatbázis pool
const logger = require('../../config/logger'); // Winston logger importálása

// GET /admin - Dashboard megjelenítése statisztikákkal
exports.showDashboard = async (request, response, next) => {
    logger.info("Admin dashboard kérés érkezett.", { adminUserId: request.session.userId, context: 'AdminDashboardController:showDashboard' });
    let connection;
    try {
        connection = await pool.getConnection();
        // Statisztikák lekérdezése párhuzamosan
        const [
            userResults,
            facilityResults,
            resourceResults,
            newsResults,
            bookingResults,
            pendingPaymentBookingsResults // Új: Fizetésre váró foglalások száma
        ] = await Promise.all([
            connection.execute('SELECT COUNT(*) as count FROM users'),
            connection.execute('SELECT COUNT(*) as count FROM facilities'),
            connection.execute('SELECT COUNT(*) as count FROM resources'),
            connection.execute('SELECT COUNT(*) as count FROM news'),
            connection.execute("SELECT COUNT(*) as count FROM bookings WHERE status != 'cancelled'"), // Aktív (nem lemondott) foglalások
            connection.execute("SELECT COUNT(*) as count FROM bookings WHERE status = 'confirmed' AND payment_status = 'pending_payment'") // Fizetésre váró
        ]);

        // Eredmények kinyerése
        const stats = {
            userCount: userResults[0][0].count,
            facilityCount: facilityResults[0][0].count,
            resourceCount: resourceResults[0][0].count,
            newsCount: newsResults[0][0].count,
            activeBookingCount: bookingResults[0][0].count,
            pendingPaymentBookingCount: pendingPaymentBookingsResults[0][0].count // Új statisztika
        };
        logger.debug("Dashboard statisztikák lekérdezve.", { stats, context: 'AdminDashboardController:showDashboard' });

        response.render('admin/dashboard', {
            title: 'Vezérlőpult',
            username: request.user.username || request.user.fullname || 'Admin',
            current: 'dashboard',
            csrfToken: request.csrfToken ? request.csrfToken() : '',
            ...stats // Spread operátorral átadjuk a statisztikákat
        });

    } catch (error) {
        logger.error("Hiba a dashboard adatok lekérdezésekor.", { 
            errorMessage: error.message, 
            stack: error.stack, 
            context: 'AdminDashboardController:showDashboard' 
        });
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showDashboard).", { errorMessage: e.message, context: 'AdminDashboardController:showDashboard' }); } 
        }
    }
};
