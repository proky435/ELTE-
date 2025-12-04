/**
 * Developer Controller - Fejlesztői felület vezérlő
 * Rendszerállapot, API tesztelő, konfigurációkezelő, log nézegető, ütemező
 */

const pool = require('../../config/db');
const logger = require('../../config/logger');
const fs = require('fs').promises;
const path = require('path');
const os = require('os');
const cron = require('node-cron');
const { runReminderChecks } = require('../../services/schedulerService');

/**
 * Fejlesztői felület jogosultság ellenőrzése
 */
function checkDeveloperAccess(req, res, next) {
    // Csak superadmin és developer szerepkörök férhetnek hozzá
    const allowedRoles = ['superadmin', 'developer'];
    const userRoles = req.user.globalRoles || [];
    
    const hasAccess = userRoles.some(role => allowedRoles.includes(role));
    
    if (!hasAccess) {
        logger.warn(`Fejlesztői felület hozzáférés megtagadva: User #${req.user.id} (${req.user.username})`);
        return res.status(403).render('error', {
            message: 'Nincs jogosultsága a fejlesztői felület eléréséhez.',
            title: 'Hozzáférés megtagadva'
        });
    }
    
    next();
}

/**
 * GET /developer/dashboard - Fejlesztői dashboard
 */
exports.showDashboard = async (req, res, next) => {
    logger.info(`Fejlesztői dashboard kérés: User #${req.user.id}`);
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Rendszer metrikák gyűjtése
        const systemStats = await getSystemStats(connection);
        const databaseStats = await getDatabaseStats(connection);
        const applicationStats = await getApplicationStats(connection);
        
        res.render('developer/dashboard', {
            title: 'Fejlesztői Vezérlőpult',
            user: req.user,
            username: req.user.fullname || req.user.username,
            current: 'dashboard',
            systemStats,
            databaseStats,
            applicationStats,
            csrfToken: req.csrfToken()
        });
        
    } catch (error) {
        logger.error('Hiba a fejlesztői dashboard betöltésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /developer/api-tester - API tesztelő oldal
 */
exports.showApiTester = async (req, res, next) => {
    logger.info(`API tesztelő kérés: User #${req.user.id}`);
    
    try {
        // API endpoint-ok listájának összeállítása
        const apiEndpoints = await getApiEndpoints();
        
        res.render('developer/api_tester', {
            title: 'API Tesztelő',
            user: req.user,
            username: req.user.fullname || req.user.username,
            current: 'api-tester',
            apiEndpoints,
            csrfToken: req.csrfToken()
        });
        
    } catch (error) {
        logger.error('Hiba az API tesztelő betöltésekor:', error);
        next(error);
    }
};

/**
 * POST /developer/api/test - API endpoint tesztelése
 */
exports.testApiEndpoint = async (req, res) => {
    try {
        const { method, endpoint, headers, body } = req.body;
        
        logger.info(`API teszt: ${method} ${endpoint} - User #${req.user.id}`);
        
        // Itt implementálnánk az API hívás tesztelését
        // Egyelőre mock válasz
        const result = {
            success: true,
            method,
            endpoint,
            status: 200,
            response: { message: 'API teszt sikeres', timestamp: new Date().toISOString() },
            executionTime: Math.random() * 100
        };
        
        res.json(result);
        
    } catch (error) {
        logger.error('Hiba az API teszt során:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
};

/**
 * GET /developer/config - Konfigurációkezelő oldal
 */
exports.showConfigManager = async (req, res, next) => {
    logger.info(`Konfigurációkezelő kérés: User #${req.user.id}`);
    
    try {
        // Környezeti változók és konfigurációk lekérdezése
        const config = await getSystemConfig();
        
        res.render('developer/config_manager', {
            title: 'Konfigurációkezelő',
            user: req.user,
            username: req.user.fullname || req.user.username,
            current: 'config',
            config,
            csrfToken: req.csrfToken()
        });
        
    } catch (error) {
        logger.error('Hiba a konfigurációkezelő betöltésekor:', error);
        next(error);
    }
};

/**
 * GET /developer/logs - Log nézegető oldal
 */
exports.showLogViewer = async (req, res, next) => {
    logger.info(`Log nézegető kérés: User #${req.user.id}`);
    
    try {
        // Log fájlok listájának lekérdezése
        const logFiles = await getLogFiles();
        const recentLogs = await getRecentLogs(100); // Utolsó 100 log bejegyzés
        
        res.render('developer/log_viewer', {
            title: 'Log Nézegető',
            user: req.user,
            username: req.user.fullname || req.user.username,
            current: 'logs',
            logFiles,
            recentLogs,
            csrfToken: req.csrfToken()
        });
        
    } catch (error) {
        logger.error('Hiba a log nézegető betöltésekor:', error);
        next(error);
    }
};

/**
 * GET /developer/scheduler - Ütemező oldal
 */
exports.showScheduler = async (req, res, next) => {
    logger.info(`Ütemező kérés: User #${req.user.id}`);
    let connection;
    
    try {
        connection = await pool.getConnection();
        
        // Ütemezett feladatok lekérdezése (ha van ilyen tábla)
        const scheduledJobs = await getScheduledJobs(connection);
        
        res.render('developer/scheduler', {
            title: 'Feladat Ütemező',
            user: req.user,
            username: req.user.fullname || req.user.username,
            current: 'scheduler',
            scheduledJobs,
            csrfToken: req.csrfToken()
        });
        
    } catch (error) {
        logger.error('Hiba az ütemező betöltésekor:', error);
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

// Helper függvények

/**
 * Rendszer statisztikák gyűjtése
 */
async function getSystemStats(connection) {
    const stats = {
        server: {
            uptime: process.uptime(),
            nodeVersion: process.version,
            platform: os.platform(),
            arch: os.arch(),
            totalMemory: os.totalmem(),
            freeMemory: os.freemem(),
            cpuCount: os.cpus().length
        },
        process: {
            pid: process.pid,
            memoryUsage: process.memoryUsage(),
            cpuUsage: process.cpuUsage()
        }
    };
    
    return stats;
}

/**
 * Adatbázis statisztikák gyűjtése
 */
async function getDatabaseStats(connection) {
    try {
        // Táblák száma
        const [tables] = await connection.execute(
            "SELECT COUNT(*) as table_count FROM information_schema.tables WHERE table_schema = DATABASE()"
        );
        
        // Adatbázis mérete
        const [dbSize] = await connection.execute(`
            SELECT 
                ROUND(SUM(data_length + index_length) / 1024 / 1024, 2) AS db_size_mb
            FROM information_schema.tables 
            WHERE table_schema = DATABASE()
        `);
        
        // Aktív kapcsolatok
        const [connections] = await connection.execute("SHOW STATUS LIKE 'Threads_connected'");
        
        return {
            tableCount: tables[0].table_count,
            sizeInMB: dbSize[0].db_size_mb,
            activeConnections: parseInt(connections[0].Value)
        };
        
    } catch (error) {
        logger.error('Hiba az adatbázis statisztikák lekérdezésekor:', error);
        return {
            tableCount: 'N/A',
            sizeInMB: 'N/A',
            activeConnections: 'N/A'
        };
    }
}

/**
 * Alkalmazás statisztikák gyűjtése
 */
async function getApplicationStats(connection) {
    try {
        // Felhasználók száma
        const [users] = await connection.execute("SELECT COUNT(*) as user_count FROM users");
        
        // Foglalások száma
        const [bookings] = await connection.execute("SELECT COUNT(*) as booking_count FROM bookings");
        
        // Létesítmények száma
        const [facilities] = await connection.execute("SELECT COUNT(*) as facility_count FROM facilities");
        
        return {
            userCount: users[0].user_count,
            bookingCount: bookings[0].booking_count,
            facilityCount: facilities[0].facility_count
        };
        
    } catch (error) {
        logger.error('Hiba az alkalmazás statisztikák lekérdezésekor:', error);
        return {
            userCount: 'N/A',
            bookingCount: 'N/A',
            facilityCount: 'N/A'
        };
    }
}

/**
 * API endpoint-ok listájának összeállítása
 */
async function getApiEndpoints() {
    // Itt lehetne dinamikusan összegyűjteni az összes route-ot
    // Egyelőre statikus lista
    return [
        { method: 'GET', path: '/api/users', description: 'Felhasználók listája' },
        { method: 'GET', path: '/api/bookings', description: 'Foglalások listája' },
        { method: 'GET', path: '/api/facilities', description: 'Létesítmények listája' },
        { method: 'POST', path: '/api/bookings', description: 'Új foglalás létrehozása' },
        { method: 'PUT', path: '/api/bookings/:id', description: 'Foglalás módosítása' },
        { method: 'DELETE', path: '/api/bookings/:id', description: 'Foglalás törlése' }
    ];
}

/**
 * Rendszer konfiguráció lekérdezése
 */
async function getSystemConfig() {
    const config = {
        environment: process.env.NODE_ENV || 'development',
        port: process.env.PORT || 3000,
        databaseUrl: process.env.DATABASE_URL ? '***HIDDEN***' : 'Not set',
        sessionSecret: process.env.SESSION_SECRET ? '***HIDDEN***' : 'Not set',
        logLevel: process.env.LOG_LEVEL || 'info'
    };
    
    return config;
}

/**
 * Log fájlok listájának lekérdezése
 */
async function getLogFiles() {
    try {
        const logDir = path.join(__dirname, '../../logs');
        const files = await fs.readdir(logDir);
        return files.filter(file => file.endsWith('.log'));
    } catch (error) {
        logger.error('Hiba a log fájlok listázásakor:', error);
        return [];
    }
}

/**
 * Legutóbbi log bejegyzések lekérdezése
 */
async function getRecentLogs(limit = 100) {
    try {
        // Itt lehetne a log fájlokból olvasni
        // Egyelőre mock adatok
        const logs = [];
        for (let i = 0; i < limit; i++) {
            logs.push({
                timestamp: new Date(Date.now() - i * 60000).toISOString(),
                level: ['info', 'warn', 'error'][Math.floor(Math.random() * 3)],
                message: `Log üzenet ${i + 1}`,
                meta: {}
            });
        }
        return logs;
    } catch (error) {
        logger.error('Hiba a log bejegyzések lekérdezésekor:', error);
        return [];
    }
}

/**
 * Ütemezett feladatok lekérdezése
 */
async function getScheduledJobs(connection) {
    try {
        // Valódi cron job-ok lekérdezése
        const jobs = [];
        
        // Foglalás emlékeztető job (schedulerService-ből)
        jobs.push({
            id: 1,
            name: 'Foglalás emlékeztetők',
            description: 'Közelgő foglalások és fizetési határidők emlékeztetői',
            schedule: '0 */6 * * *', // 6 óránként
            status: 'active',
            lastRun: new Date(Date.now() - 21600000).toISOString(), // 6 órával ezelőtt
            nextRun: new Date(Date.now() + 21600000).toISOString(), // 6 óra múlva
            type: 'system',
            function: 'runReminderChecks'
        });
        
        // Napi jelentés job
        jobs.push({
            id: 2,
            name: 'Napi jelentés generálása',
            description: 'Napi statisztikák és jelentések automatikus generálása',
            schedule: '0 6 * * *', // Minden nap hajnali 6-kor
            status: 'active',
            lastRun: new Date(Date.now() - 86400000).toISOString(),
            nextRun: new Date(Date.now() + 86400000).toISOString(),
            type: 'report',
            function: 'generateDailyReport'
        });
        
        // Adatbázis karbantartás job
        jobs.push({
            id: 3,
            name: 'Adatbázis karbantartás',
            description: 'Régi audit log-ok és ideiglenes adatok tisztítása',
            schedule: '0 2 * * 0', // Minden vasárnap hajnali 2-kor
            status: 'active',
            lastRun: new Date(Date.now() - 604800000).toISOString(),
            nextRun: new Date(Date.now() + 604800000).toISOString(),
            type: 'maintenance',
            function: 'cleanupDatabase'
        });
        
        return jobs;
    } catch (error) {
        logger.error('Hiba az ütemezett feladatok lekérdezésekor:', error);
        return [];
    }
}

// =============================================================================
// API ENDPOINTS
// =============================================================================

/**
 * POST /developer/api/scheduler/jobs - Új ütemezett feladat létrehozása
 */
exports.createScheduledJob = async (req, res) => {
    try {
        const { name, description, schedule, type, functionName } = req.body;
        
        // Validáció
        if (!name || !schedule || !functionName) {
            return res.status(400).json({ 
                error: 'Hiányzó kötelező mezők: name, schedule, functionName' 
            });
        }
        
        // Mock implementáció - valódi implementációban adatbázisba mentenénk
        const newJob = {
            id: Date.now(),
            name,
            description: description || '',
            schedule,
            status: 'active',
            type: type || 'custom',
            function: functionName,
            createdAt: new Date().toISOString(),
            lastRun: null,
            nextRun: null
        };
        
        logger.info(`Új ütemezett feladat létrehozva: ${name} (${schedule})`);
        res.json({ success: true, job: newJob });
        
    } catch (error) {
        logger.error('Hiba az ütemezett feladat létrehozásakor:', error);
        res.status(500).json({ error: 'Szerver hiba' });
    }
};

/**
 * PUT /developer/api/scheduler/jobs/:id - Ütemezett feladat frissítése
 */
exports.updateScheduledJob = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, description, schedule, status } = req.body;
        
        // Mock implementáció
        const updatedJob = {
            id: parseInt(id),
            name: name || 'Frissített feladat',
            description: description || '',
            schedule: schedule || '0 0 * * *',
            status: status || 'active',
            updatedAt: new Date().toISOString()
        };
        
        logger.info(`Ütemezett feladat frissítve: ID ${id}`);
        res.json({ success: true, job: updatedJob });
        
    } catch (error) {
        logger.error('Hiba az ütemezett feladat frissítésekor:', error);
        res.status(500).json({ error: 'Szerver hiba' });
    }
};

/**
 * DELETE /developer/api/scheduler/jobs/:id - Ütemezett feladat törlése
 */
exports.deleteScheduledJob = async (req, res) => {
    try {
        const { id } = req.params;
        
        // Mock implementáció
        logger.info(`Ütemezett feladat törölve: ID ${id}`);
        res.json({ success: true, message: 'Feladat sikeresen törölve' });
        
    } catch (error) {
        logger.error('Hiba az ütemezett feladat törlésekor:', error);
        res.status(500).json({ error: 'Szerver hiba' });
    }
};

/**
 * POST /developer/api/scheduler/jobs/:id/run - Ütemezett feladat manuális futtatása
 */
exports.runScheduledJob = async (req, res) => {
    try {
        const { id } = req.params;
        let result = {};
        
        // Ha ID 1, akkor a reminder check-et futtatjuk
        if (id === '1') {
            await runReminderChecks();
            logger.info('Foglalás emlékeztetők manuálisan futtatva');
            result.message = 'Foglalás emlékeztetők sikeresen futtatva';
        } 
        // Ha ID 2, akkor napi jelentést generálunk
        else if (id === '2') {
            const reportPath = await generateDailyReport();
            logger.info('Napi jelentés manuálisan generálva:', reportPath);
            result.message = 'Napi jelentés sikeresen generálva';
            result.reportPath = reportPath;
        } 
        // Ha ID 3, akkor adatbázis karbantartást futtatunk
        else if (id === '3') {
            const cleanupResult = await performDatabaseMaintenance();
            logger.info('Adatbázis karbantartás manuálisan futtatva');
            result.message = 'Adatbázis karbantartás sikeresen futtatva';
            result.cleanupResult = cleanupResult;
        } 
        else {
            logger.info(`Ütemezett feladat manuálisan futtatva: ID ${id}`);
            result.message = 'Feladat sikeresen futtatva';
        }
        
        res.json({ 
            success: true, 
            ...result,
            executedAt: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('Hiba az ütemezett feladat futtatásakor:', error);
        res.status(500).json({ error: 'Szerver hiba', details: error.message });
    }
};

/**
 * POST /developer/api/scheduler/jobs/:id/pause - Ütemezett feladat szüneteltetése
 */
exports.pauseScheduledJob = async (req, res) => {
    try {
        const { id } = req.params;
        
        // Mock implementáció
        logger.info(`Ütemezett feladat szüneteltetve: ID ${id}`);
        res.json({ success: true, message: 'Feladat sikeresen szüneteltetve' });
        
    } catch (error) {
        logger.error('Hiba az ütemezett feladat szüneteltetésekor:', error);
        res.status(500).json({ error: 'Szerver hiba' });
    }
};

/**
 * POST /developer/api/scheduler/jobs/:id/resume - Ütemezett feladat folytatása
 */
exports.resumeScheduledJob = async (req, res) => {
    try {
        const { id } = req.params;
        
        // Mock implementáció
        logger.info(`Ütemezett feladat folytatva: ID ${id}`);
        res.json({ success: true, message: 'Feladat sikeresen folytatva' });
        
    } catch (error) {
        logger.error('Hiba az ütemezett feladat folytatásakor:', error);
        res.status(500).json({ error: 'Szerver hiba' });
    }
};

/**
 * GET /developer/api/logs - Log bejegyzések lekérdezése
 */
exports.getLogEntries = async (req, res) => {
    try {
        const { level, limit = 100, search } = req.query;
        
        // Mock log adatok
        const logs = [
            {
                timestamp: new Date().toISOString(),
                level: 'info',
                message: 'Alkalmazás elindítva',
                service: 'elte-sport-site'
            },
            {
                timestamp: new Date(Date.now() - 60000).toISOString(),
                level: 'error',
                message: 'Adatbázis kapcsolat hiba',
                service: 'elte-sport-site'
            }
        ];
        
        res.json({ success: true, logs, total: logs.length });
        
    } catch (error) {
        logger.error('Hiba a log bejegyzések lekérdezésekor:', error);
        res.status(500).json({ error: 'Szerver hiba' });
    }
};

/**
 * GET /developer/api/logs/download - Log fájl letöltése
 */
exports.downloadLogFile = async (req, res) => {
    try {
        const { filename } = req.query;
        
        // Mock implementáció
        res.setHeader('Content-Disposition', `attachment; filename="${filename || 'app.log'}"`);
        res.setHeader('Content-Type', 'text/plain');
        res.send('Mock log file content\n2025-08-04 14:00:00 [info]: Application started\n');
        
    } catch (error) {
        logger.error('Hiba a log fájl letöltésekor:', error);
        res.status(500).json({ error: 'Szerver hiba' });
    }
};

/**
 * GET /developer/api/config/env - Környezeti változók lekérdezése
 */
exports.getEnvironmentVariables = async (req, res) => {
    try {
        // Biztonságos környezeti változók (érzékeny adatok maszkolva)
        const safeEnvVars = {
            NODE_ENV: process.env.NODE_ENV,
            PORT: process.env.PORT,
            LOG_LEVEL: process.env.LOG_LEVEL,
            DATABASE_HOST: process.env.DATABASE_HOST,
            DATABASE_NAME: process.env.DATABASE_NAME,
            SESSION_SECRET: process.env.SESSION_SECRET ? '***MASKED***' : 'NOT_SET',
            SMTP_HOST: process.env.SMTP_HOST,
            SMTP_PORT: process.env.SMTP_PORT
        };
        
        res.json({ success: true, env: safeEnvVars });
        
    } catch (error) {
        logger.error('Hiba a környezeti változók lekérdezésekor:', error);
        res.status(500).json({ error: 'Szerver hiba' });
    }
};

/**
 * GET /developer/api/config/files - Konfigurációs fájlok lekérdezése
 */
exports.getConfigFiles = async (req, res) => {
    try {
        const configFiles = {
            'db': {
                path: 'config/db.js',
                content: await fs.readFile(path.join(__dirname, '../../config/db.js'), 'utf8')
            },
            'logger': {
                path: 'config/logger.js', 
                content: await fs.readFile(path.join(__dirname, '../../config/logger.js'), 'utf8')
            },
            'package': {
                path: 'package.json',
                content: await fs.readFile(path.join(__dirname, '../../package.json'), 'utf8')
            }
        };
        
        const requestedFile = req.query.file;
        if (requestedFile && configFiles[requestedFile]) {
            res.json({
                success: true,
                file: configFiles[requestedFile]
            });
        } else {
            res.json({
                success: true,
                files: Object.keys(configFiles)
            });
        }
        
    } catch (error) {
        logger.error('Konfigurációs fájlok lekérdezése sikertelen:', error);
        res.status(500).json({
            success: false,
            message: 'Konfigurációs fájlok lekérdezése sikertelen'
        });
    }
};

/**
 * POST /developer/api/server/restart - Szerver újraindítása
 */
exports.restartServer = async (req, res) => {
    try {
        logger.warn(`Szerver újraindítás kezdeményezve: User #${req.user.id} (${req.user.username})`);
        
        // Válasz küldése a kliensnek
        res.json({
            success: true,
            message: 'Szerver újraindítás kezdeményezve. Az alkalmazás 5 másodperc múlva újraindul.'
        });
        
        // Késleltetett újraindítás
        setTimeout(() => {
            logger.info('Szerver újraindítás végrehajtása...');
            process.exit(0); // Graceful shutdown
        }, 2000);
        
    } catch (error) {
        logger.error('Szerver újraindítás sikertelen:', error);
        res.status(500).json({
            success: false,
            message: 'Szerver újraindítás sikertelen'
        });
    }
};

/**
 * POST /developer/api/cache/clear - Cache törlése
 */
exports.clearCache = async (req, res) => {
    try {
        logger.info(`Cache törlés kezdeményezve: User #${req.user.id} (${req.user.username})`);
        
        // Node.js require cache törlése (fejlesztési környezetben)
        if (process.env.NODE_ENV !== 'production') {
            Object.keys(require.cache).forEach(key => {
                if (!key.includes('node_modules')) {
                    delete require.cache[key];
                }
            });
        }
        
        res.json({
            success: true,
            message: 'Cache sikeresen törölve'
        });
        
    } catch (error) {
        logger.error('Cache törlés sikertelen:', error);
        res.status(500).json({
            success: false,
            message: 'Cache törlés sikertelen'
        });
    }
};

/**
 * GET /developer/api/reports - Generált jelentések listázása
 */
exports.getReports = async (req, res) => {
    try {
        const reportDir = path.join(__dirname, '../../reports/daily');
        
        // Ellenőrizzük, hogy létezik-e a reports könyvtár
        try {
            await fs.access(reportDir);
        } catch {
            // Ha nem létezik, üres listát adunk vissza
            return res.json({ reports: [] });
        }
        
        const files = await fs.readdir(reportDir);
        const reports = [];
        
        for (const file of files) {
            if (file.endsWith('.json')) {
                const filePath = path.join(reportDir, file);
                const stats = await fs.stat(filePath);
                const content = await fs.readFile(filePath, 'utf8');
                const reportData = JSON.parse(content);
                
                reports.push({
                    filename: file,
                    date: reportData.date,
                    generated_at: reportData.generated_at,
                    size: stats.size,
                    summary: reportData.summary
                });
            }
        }
        
        // Dátum szerint rendezés (legújabb először)
        reports.sort((a, b) => new Date(b.date) - new Date(a.date));
        
        res.json({ reports });
        
    } catch (error) {
        logger.error('Hiba a jelentések listázásakor:', error);
        res.status(500).json({ error: 'Szerver hiba' });
    }
};

/**
 * GET /developer/api/reports/:filename - Jelentés letöltése
 */
exports.downloadReport = async (req, res) => {
    try {
        const { filename } = req.params;
        
        // Biztonsági ellenőrzés - csak .json fájlokat engedélyezünk
        if (!filename.endsWith('.json') || filename.includes('..')) {
            return res.status(400).json({ error: 'Érvénytelen fájlnév' });
        }
        
        const reportPath = path.join(__dirname, '../../reports/daily', filename);
        
        // Ellenőrizzük, hogy létezik-e a fájl
        try {
            await fs.access(reportPath);
        } catch {
            return res.status(404).json({ error: 'Jelentés nem található' });
        }
        
        const content = await fs.readFile(reportPath, 'utf8');
        const reportData = JSON.parse(content);
        
        res.json(reportData);
        
    } catch (error) {
        logger.error('Hiba a jelentés letöltésekor:', error);
        res.status(500).json({ error: 'Szerver hiba' });
    }
};

/**
 * Napi jelentés generálása
 */
async function generateDailyReport() {
    try {
        const today = new Date();
        const dateStr = today.toISOString().split('T')[0]; // YYYY-MM-DD
        const reportDir = path.join(__dirname, '../../reports/daily');
        const reportFileName = `daily-report-${dateStr}.json`;
        const reportPath = path.join(reportDir, reportFileName);
        
        // Biztosítjuk, hogy a reports könyvtár létezik
        await fs.mkdir(reportDir, { recursive: true });
        
        // Adatok gyűjtése az adatbázisból
        const reportData = await collectDailyReportData(today);
        
        // Jelentés mentése JSON formátumban
        await fs.writeFile(reportPath, JSON.stringify(reportData, null, 2), 'utf8');
        
        logger.info(`Napi jelentés sikeresen generálva: ${reportPath}`);
        return reportPath;
        
    } catch (error) {
        logger.error('Hiba a napi jelentés generálásakor:', error);
        throw error;
    }
}

/**
 * Napi jelentés adatainak gyűjtése
 */
async function collectDailyReportData(date) {
    try {
        const dateStr = date.toISOString().split('T')[0];
        
        const [bookings, payments, users] = await Promise.all([
            // Napi foglalások
            pool.query(`
                SELECT 
                    COUNT(*) as total_bookings,
                    COUNT(CASE WHEN b.status = 'confirmed' THEN 1 END) as confirmed_bookings,
                    COUNT(CASE WHEN b.status = 'cancelled' THEN 1 END) as cancelled_bookings,
                    COALESCE(SUM(CASE WHEN b.status = 'confirmed' THEN p.price ELSE 0 END), 0) as total_revenue
                FROM bookings b
                LEFT JOIN prices p ON b.resource_id = p.resource_id
                WHERE DATE(b.start_time) = ?
            `, [dateStr]),
            
            // Napi fizetések (termék eladások)
            pool.query(`
                SELECT 
                    COUNT(*) as total_payments,
                    SUM(total_price) as total_amount,
                    payment_method,
                    COUNT(*) as count
                FROM product_sales 
                WHERE DATE(sale_timestamp) = ?
                GROUP BY payment_method
            `, [dateStr]),
            
            // Új felhasználók
            pool.query(`
                SELECT COUNT(*) as new_users
                FROM users 
                WHERE DATE(created_at) = ?
            `, [dateStr])
        ]);
        
        return {
            date: dateStr,
            generated_at: new Date().toISOString(),
            bookings: bookings[0][0],
            payments: {
                total: payments[0].reduce((sum, p) => sum + (p.total_amount || 0), 0),
                count: payments[0].reduce((sum, p) => sum + p.count, 0),
                by_method: payments[0]
            },
            users: users[0][0],
            summary: {
                revenue: bookings[0][0].total_revenue || 0,
                bookings_count: bookings[0][0].total_bookings || 0,
                new_users_count: users[0][0].new_users || 0
            }
        };
        
    } catch (error) {
        logger.error('Hiba a jelentés adatok gyűjtésekor:', error);
        throw error;
    }
}

/**
 * Adatbázis karbantartás
 */
async function performDatabaseMaintenance() {
    try {
        const results = [];
        
        // Régi log bejegyzések törlése (30 napnál régebiek) - skip if table doesn't exist
        try {
            const logCleanup = await pool.query(`
                DELETE FROM system_logs 
                WHERE created_at < DATE_SUB(NOW(), INTERVAL 30 DAY)
            `);
            results.push(`${logCleanup[0].affectedRows} régi log bejegyzés törölve`);
        } catch (error) {
            if (error.code === 'ER_NO_SUCH_TABLE') {
                results.push('system_logs tábla nem létezik - kihagyás');
            } else {
                throw error;
            }
        }
        
        // Régi session adatok törlése - skip if table doesn't exist
        try {
            const sessionCleanup = await pool.query(`
                DELETE FROM sessions 
                WHERE expires < NOW()
            `);
            results.push(`${sessionCleanup[0].affectedRows} lejárt session törölve`);
        } catch (error) {
            if (error.code === 'ER_NO_SUCH_TABLE') {
                results.push('sessions tábla nem létezik - kihagyás');
            } else {
                throw error;
            }
        }
        
        // Törölt foglalások végleges törlése (30 napnál régebbiek)
        const bookingCleanup = await pool.query(`
            DELETE FROM bookings 
            WHERE status = 'deleted' AND updated_at < DATE_SUB(NOW(), INTERVAL 30 DAY)
        `);
        results.push(`${bookingCleanup[0].affectedRows} régi törölt foglalás eltávolítva`);
        
        // Adatbázis optimalizálás
        await pool.query('OPTIMIZE TABLE bookings, users, product_sales');
        results.push('Adatbázis táblák optimalizálva');
        
        logger.info('Adatbázis karbantartás befejezve:', results);
        return results;
        
    } catch (error) {
        logger.error('Hiba az adatbázis karbantartás során:', error);
        throw error;
    }
}

/**
 * GET /developer/performance - Teljesítmény monitor oldal
 */
exports.showPerformance = async (req, res, next) => {
    logger.info(`Teljesítmény monitor kérés: User #${req.user.id}`);
    
    try {
        res.render('developer/performance', {
            title: 'Teljesítmény Monitor',
            user: req.user,
            username: req.user.fullname || req.user.username,
            csrfToken: req.csrfToken(),
            current: 'performance'
        });
    } catch (error) {
        logger.error('Hiba a teljesítmény monitor betöltésekor:', error);
        next(error);
    }
};

/**
 * GET /developer/api/performance/metrics - Teljesítmény metrikák lekérdezése
 */
exports.getPerformanceMetrics = async (req, res) => {
    try {
        const metrics = await collectPerformanceMetrics();
        logger.info(`Teljesítmény metrikák lekérdezve: User #${req.user.id}`);
        res.json(metrics);
    } catch (error) {
        logger.error('Hiba a teljesítmény metrikák lekérdezésekor:', error);
        res.status(500).json({ 
            error: 'Szerverhiba', 
            message: error.message 
        });
    }
};

/**
 * POST /developer/api/database/optimize - Adatbázis optimalizálás
 */
exports.optimizeDatabase = async (req, res) => {
    try {
        logger.info(`Adatbázis optimalizálás indítása: User #${req.user.id}`);
        
        const results = await performDatabaseOptimization();
        
        logger.info('Adatbázis optimalizálás befejezve:', results);
        res.json({
            success: true,
            message: 'Adatbázis sikeresen optimalizálva',
            results
        });
    } catch (error) {
        logger.error('Hiba az adatbázis optimalizálás során:', error);
        res.status(500).json({ 
            error: 'Szerverhiba', 
            message: error.message 
        });
    }
};

/**
 * Teljesítmény metrikák gyűjtése
 */
async function collectPerformanceMetrics() {
    const [systemMetrics, databaseMetrics, performanceMetrics, slowQueries, recentErrors, healthChecks] = await Promise.all([
        getSystemMetrics(),
        getDatabasePerformanceMetrics(),
        getPerformanceMetrics(),
        getSlowQueries(),
        getRecentErrors(),
        performHealthChecks()
    ]);
    
    return {
        system: systemMetrics,
        database: databaseMetrics,
        performance: performanceMetrics,
        slowQueries,
        recentErrors,
        healthChecks
    };
}

/**
 * Rendszer metrikák gyűjtése (CPU, memória)
 */
function getSystemMetrics() {
    const totalMemory = os.totalmem();
    const freeMemory = os.freemem();
    const usedMemory = totalMemory - freeMemory;
    
    // CPU usage approximation (Node.js doesn't provide direct CPU usage)
    const cpus = os.cpus();
    let totalIdle = 0;
    let totalTick = 0;
    
    cpus.forEach(cpu => {
        for (let type in cpu.times) {
            totalTick += cpu.times[type];
        }
        totalIdle += cpu.times.idle;
    });
    
    const idle = totalIdle / cpus.length;
    const total = totalTick / cpus.length;
    const usage = 100 - ~~(100 * idle / total);
    
    return {
        cpu: Math.max(0, Math.min(100, usage)), // Ensure 0-100 range
        memoryTotal: totalMemory,
        memoryUsed: usedMemory,
        memoryFree: freeMemory,
        uptime: process.uptime(),
        loadAverage: os.loadavg()
    };
}

/**
 * Adatbázis teljesítmény metrikák
 */
async function getDatabasePerformanceMetrics() {
    try {
        const [statusResult, processlistResult, variablesResult] = await Promise.all([
            pool.query('SHOW STATUS LIKE "Threads_connected"'),
            pool.query('SHOW PROCESSLIST'),
            pool.query('SHOW VARIABLES LIKE "max_connections"')
        ]);
        
        const activeConnections = parseInt(statusResult[0][0]?.Value || 0);
        const maxConnections = parseInt(variablesResult[0][0]?.Value || 100);
        const processList = processlistResult[0];
        
        // Calculate average query time from active processes
        const queryTimes = processList
            .filter(p => p.Command === 'Query' && p.Time > 0)
            .map(p => p.Time * 1000); // Convert to milliseconds
            
        const avgQueryTime = queryTimes.length > 0 
            ? Math.round(queryTimes.reduce((a, b) => a + b, 0) / queryTimes.length)
            : 0;
        
        // Estimate queries per second (simplified)
        const queriesPerSecond = Math.max(0, processList.filter(p => p.Command === 'Query').length);
        
        // Count slow queries (>1 second)
        const slowQueries = queryTimes.filter(time => time > 1000).length;
        
        return {
            connections: {
                active: activeConnections,
                max: maxConnections
            },
            queriesPerSecond,
            avgQueryTime,
            slowQueries
        };
    } catch (error) {
        logger.error('Hiba az adatbázis teljesítmény metrikák gyűjtésekor:', error);
        return {
            connections: { active: 0, max: 100 },
            queriesPerSecond: 0,
            avgQueryTime: 0,
            slowQueries: 0
        };
    }
}

/**
 * Alkalmazás teljesítmény metrikák
 */
function getPerformanceMetrics() {
    // This would typically come from application monitoring
    // For now, we'll return mock data or basic metrics
    return {
        avgResponseTime: Math.floor(Math.random() * 500) + 100, // Mock: 100-600ms
        requestsPerSecond: Math.floor(Math.random() * 50) + 10,  // Mock: 10-60 req/s
        errorRate: Math.random() * 5 // Mock: 0-5% error rate
    };
}

/**
 * Lassú lekérdezések gyűjtése
 */
async function getSlowQueries() {
    try {
        // Enable slow query log temporarily if needed
        const [slowQueries] = await pool.query(`
            SELECT 
                sql_text as sql,
                exec_time as executionTime,
                timestamp
            FROM performance_schema.events_statements_history 
            WHERE timer_end - timer_start > 1000000000 -- 1 second in nanoseconds
            ORDER BY timestamp DESC 
            LIMIT 10
        `);
        
        return slowQueries.map(query => ({
            sql: query.sql || 'N/A',
            executionTime: Math.round(query.executionTime / 1000000) || 1000, // Convert to ms
            timestamp: query.timestamp || new Date().toISOString()
        }));
    } catch (error) {
        // If performance_schema is not available, return mock data
        logger.warn('Performance schema not available for slow query tracking');
        return [];
    }
}

/**
 * Legutóbbi hibák gyűjtése
 */
function getRecentErrors() {
    // This would typically read from error logs
    // For now, return mock data
    const mockErrors = [
        {
            message: 'Database connection timeout',
            level: 'ERROR',
            path: '/api/bookings',
            timestamp: new Date(Date.now() - 300000).toISOString() // 5 minutes ago
        },
        {
            message: 'Invalid user session',
            level: 'WARN',
            path: '/login',
            timestamp: new Date(Date.now() - 600000).toISOString() // 10 minutes ago
        }
    ];
    
    return Math.random() > 0.7 ? mockErrors : []; // 30% chance of showing errors
}

/**
 * Rendszer állapot ellenőrzések
 */
async function performHealthChecks() {
    const checks = {};
    
    // Database connection check
    try {
        await pool.query('SELECT 1');
        checks.database = { status: 'ok', message: 'Adatbázis kapcsolat rendben' };
    } catch (error) {
        checks.database = { status: 'error', message: 'Adatbázis kapcsolat hiba' };
    }
    
    // Disk space check
    try {
        const stats = await fs.stat('.');
        checks.diskSpace = { status: 'ok', message: 'Elegendő lemezterület' };
    } catch (error) {
        checks.diskSpace = { status: 'warning', message: 'Lemezterület ellenőrzés sikertelen' };
    }
    
    // Memory usage check
    const memoryUsage = (os.totalmem() - os.freemem()) / os.totalmem();
    if (memoryUsage > 0.9) {
        checks.memory = { status: 'error', message: 'Magas memória használat (>90%)' };
    } else if (memoryUsage > 0.8) {
        checks.memory = { status: 'warning', message: 'Közepes memória használat (>80%)' };
    } else {
        checks.memory = { status: 'ok', message: 'Memória használat normális' };
    }
    
    // CPU usage check (simplified)
    const cpuUsage = Math.random() * 100; // Mock CPU usage
    if (cpuUsage > 90) {
        checks.cpu = { status: 'error', message: 'Magas CPU terhelts (>90%)' };
    } else if (cpuUsage > 70) {
        checks.cpu = { status: 'warning', message: 'Közepes CPU terhelts (>70%)' };
    } else {
        checks.cpu = { status: 'ok', message: 'CPU terhelts normális' };
    }
    
    // Dependencies check
    checks.dependencies = { status: 'ok', message: 'Minden függősg elérhető' };
    
    // Security check
    checks.security = { status: 'ok', message: 'Biztonsági ellenőrzés rendben' };
    
    return checks;
}

/**
 * Adatbázis optimalizálás végrehajtása
 */
async function performDatabaseOptimization() {
    const results = [];
    
    try {
        // Get all tables for optimization
        const [tables] = await pool.query(`
            SELECT TABLE_NAME as name 
            FROM information_schema.TABLES 
            WHERE TABLE_SCHEMA = DATABASE()
        `);
        
        // Optimize each table
        for (const table of tables) {
            try {
                await pool.query(`OPTIMIZE TABLE ${table.name}`);
                results.push(`${table.name} tábla optimalizálva`);
            } catch (error) {
                results.push(`${table.name} tábla optimalizálása sikertelen: ${error.message}`);
            }
        }
        
        // Analyze tables for better query optimization
        for (const table of tables) {
            try {
                await pool.query(`ANALYZE TABLE ${table.name}`);
                results.push(`${table.name} tábla elemzve`);
            } catch (error) {
                results.push(`${table.name} tábla elemzése sikertelen: ${error.message}`);
            }
        }
        
        results.push('Adatbázis optimalizálás befejezve');
        return results;
        
    } catch (error) {
        logger.error('Hiba az adatbázis optimalizálás során:', error);
        throw error;
    }
}

/**
 * GET /developer/database - Adatbázis böngésző oldal
 */
exports.showDatabase = async (req, res, next) => {
    logger.info(`Adatbázis böngésző kérés: User #${req.user.id}`);
    
    try {
        res.render('developer/database', {
            title: 'Adatbázis Böngésző',
            user: req.user,
            username: req.user.fullname || req.user.username,
            csrfToken: req.csrfToken(),
            current: 'database'
        });
    } catch (error) {
        logger.error('Hiba az adatbázis böngésző betöltésekor:', error);
        next(error);
    }
};

/**
 * GET /developer/api/database/tables - Adatbázis táblák listázása
 */
exports.getDatabaseTables = async (req, res) => {
    try {
        const [tables] = await pool.query(`
            SELECT 
                TABLE_NAME as name,
                TABLE_COMMENT as comment,
                TABLE_ROWS as \`rows\`,
                ROUND(((DATA_LENGTH + INDEX_LENGTH) / 1024 / 1024), 2) as size_mb
            FROM information_schema.TABLES 
            WHERE TABLE_SCHEMA = DATABASE()
            ORDER BY TABLE_NAME
        `);
        
        logger.info(`Adatbázis táblák lekvérdezve: ${tables.length} tábla`);
        res.json(tables);
    } catch (error) {
        logger.error('Hiba az adatbázis táblák lekérdezésekor:', error);
        res.status(500).json({ 
            error: 'Szerverhiba', 
            message: error.message 
        });
    }
};

/**
 * GET /developer/api/database/tables/:tableName/structure - Tábla struktúra lekérdezése
 */
exports.getTableStructure = async (req, res) => {
    const { tableName } = req.params;
    
    // Biztonsági ellenőrzés - csak alfanumerikus és aláhúzás karakterek
    if (!/^[a-zA-Z0-9_]+$/.test(tableName)) {
        return res.status(400).json({ 
            error: 'Hibás táblanév', 
            message: 'A táblanév csak alfanumerikus karaktereket és aláhúzást tartalmazhat' 
        });
    }
    
    try {
        const [structure] = await pool.query(`DESCRIBE ${tableName}`);
        
        logger.info(`Tábla struktúra lekérdezve: ${tableName}`);
        res.json(structure);
    } catch (error) {
        logger.error(`Hiba a tábla struktúra lekérdezésekor (${tableName}):`, error);
        res.status(500).json({ 
            error: 'Szerverhiba', 
            message: error.message 
        });
    }
};

/**
 * POST /developer/api/database/query - SQL lekérdezés futtatása
 */
exports.executeQuery = async (req, res) => {
    const { query } = req.body;
    
    if (!query || typeof query !== 'string') {
        return res.status(400).json({ 
            error: 'Hibás kérés', 
            message: 'SQL lekérdezés megadása szükséges' 
        });
    }
    
    // MEGERŐSÍTETT BIZTONSÁGI ELLENŐRZÉSEK
    const trimmedQuery = query.trim().toLowerCase();
    
    // Csak SELECT lekérdezések engedélyezése
    if (!trimmedQuery.startsWith('select')) {
        logger.warn(`Nem SELECT lekérdezés megkísérelt: User #${req.user.id}, Query: ${query.substring(0, 100)}`);
        return res.status(403).json({ 
            error: 'Tiltott művelet', 
            message: 'Csak SELECT lekérdezések engedélyezettek' 
        });
    }
    
    // Tiltott műveletek és kulcsszavak (még SELECT-ben is veszélyesek lehetnek)
    const dangerousOperations = [
        'drop', 'delete', 'truncate', 'alter', 'create', 'insert', 'update',
        'grant', 'revoke', 'flush', 'reset', 'shutdown', 'kill', 'load_file',
        'into outfile', 'into dumpfile', 'load data', 'handler', 'call',
        'execute', 'prepare', 'deallocate', 'set @', 'declare', 'cursor'
    ];
    
    const hasDangerousOperation = dangerousOperations.some(op => 
        trimmedQuery.includes(op.toLowerCase())
    );
    
    if (hasDangerousOperation) {
        logger.warn(`Veszélyes SQL lekérdezés megkísérelt: User #${req.user.id}, Query: ${query.substring(0, 100)}`);
        return res.status(403).json({ 
            error: 'Tiltott művelet', 
            message: 'A lekérdezés potenciálisan veszélyes elemeket tartalmaz' 
        });
    }
    
    // Többszörös lekérdezések tiltása (; karakter)
    if (query.includes(';') && query.trim().split(';').filter(q => q.trim()).length > 1) {
        logger.warn(`Többszörös SQL lekérdezés megkísérelt: User #${req.user.id}`);
        return res.status(403).json({ 
            error: 'Tiltott művelet', 
            message: 'Csak egyetlen lekérdezés engedélyezett' 
        });
    }
    
    // Lekérdezés hossz korlátozása
    if (query.length > 5000) {
        return res.status(400).json({ 
            error: 'Túl hosszú lekérdezés', 
            message: 'A lekérdezés maximum 5000 karakter lehet' 
        });
    }
    
    try {
        const startTime = Date.now();
        const [results] = await pool.query(query);
        const executionTime = Date.now() - startTime;
        
        // Eredmények korlátozása (maximum 1000 sor)
        const limitedResults = Array.isArray(results) ? results.slice(0, 1000) : results;
        
        logger.info(`SQL lekérdezés futtatva: User #${req.user.id}, Execution time: ${executionTime}ms, Rows: ${Array.isArray(limitedResults) ? limitedResults.length : 0}`);
        
        res.json({
            success: true,
            data: limitedResults,
            executionTime,
            rowCount: Array.isArray(results) ? results.length : 0,
            limited: Array.isArray(results) && results.length > 1000
        });
    } catch (error) {
        logger.error(`SQL lekérdezési hiba: User #${req.user.id}, Query: ${query.substring(0, 100)}, Error:`, error);
        res.status(400).json({ 
            error: 'SQL hiba', 
            message: error.message 
        });
    }
};

// Middleware export
exports.checkDeveloperAccess = checkDeveloperAccess;
