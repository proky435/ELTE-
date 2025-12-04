// index.js

//! === Module-ok Importálása ===
require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');
const passport = require('passport');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const csrf = require('csurf');
const flash = require('connect-flash');
const logger = require('./config/logger');
const { startReminderScheduler } = require('./services/schedulerService');
logger.info('Session Secret betöltve:', process.env.SESSION_SECRET ? 'IGEN (értékkel)' : 'NEM - HIÁNYZIK!');
const pool = require('./config/db');

//! === Express Alkalmazás Inicializálása ===
const app = express();

//! === EJS Sablonkezelő Beállítása (Módosított útvonal) ===
app.set('view engine', 'ejs');
// A 'publicHU/html' helyett a gyökérben lévő 'views' mappát használjuk
app.set('views', path.join(__dirname, 'views'));
if (process.env.NODE_ENV !== 'production') {
    app.disable('view cache');
    logger.info("EJS view cache kikapcsolva fejlesztői módban.");
}

//! === Konfigurációs Beállítások ===
const port = process.env.PORT || 3000;

//! === ALAPVETŐ MIDDLEWARE BEÁLLÍTÁSOK (FONTOS A SORREND!) ===

// HTTP Kérések Naplózása (Morgan + Winston)
if (process.env.NODE_ENV !== 'test') {
    app.use(require('morgan')(process.env.NODE_ENV === 'production' ? 'combined' : 'dev', { stream: logger.stream }));
}

// 1. Cookie Parser (Session előtt kell)
app.use(cookieParser(process.env.SESSION_SECRET));

// 2. Session Middleware
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    logger.error('CRITICAL ERROR: SESSION_SECRET must be set and at least 32 characters long in .env file!');
    process.exit(1);
}
const sessionConfig = {
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: process.env.NODE_ENV === 'production',
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 24 * 60 * 60 * 1000 // 24 óra
    },
    name: 'sessionId'
};
if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1); // Szükséges, ha proxy mögött fut (pl. Heroku, Nginx)
    sessionConfig.cookie.secure = true;
}
app.use(session(sessionConfig));

// 3. Passport Beállítása (A SESSION UTÁN KELL!)
require('./config/passport')(passport);
app.use(passport.initialize());
app.use(passport.session());

// 4. Connect-Flash Middleware (SESSION és PASSPORT UTÁN!)
app.use(flash());

// 5. Body Parsers (JSON és URL-encoded adatokhoz)
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 6. Helmet (Biztonsági HTTP fejlécek)
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            ...helmet.contentSecurityPolicy.getDefaultDirectives(),
            "default-src": ["'self'"],
            "script-src": ["'self'", "cdn.jsdelivr.net", "https://cdn.tiny.cloud", "'unsafe-inline'"],
            "script-src-elem": ["'self'", "cdn.jsdelivr.net", "https://cdn.tiny.cloud", "'unsafe-inline'"],
            "style-src": ["'self'", "'unsafe-inline'", "cdn.jsdelivr.net", "cdnjs.cloudflare.com", "fonts.googleapis.com", "https://cdn.tiny.cloud", "https://cdn.mathpix.com"],
            "img-src": ["'self'", "data:", "https://cdn.tiny.cloud", "blob:", "https://sp.tinymce.com"],
            "font-src": ["'self'", "cdnjs.cloudflare.com", "fonts.gstatic.com", "https://cdn.tiny.cloud", "https://cdn.mathpix.com", "data:", "https://cdn.jsdelivr.net"],
            "frame-src": ["'self'", "https://www.google.com/", "https://cdn.tiny.cloud", "blob:"],
            "connect-src": ["'self'", "https://cdn.tiny.cloud", "ws:"],
            "worker-src": ["'self'", "blob:"],
            "upgrade-insecure-requests": process.env.NODE_ENV === 'production' ? [] : null,
        },
    }
}));

// 7. CSRF Védelem Middleware (SESSION és BODY PARSEREK UTÁN!)
const csrfProtection = csrf({ cookie: true });
app.use((req, res, next) => {
    // A fájlfeltöltési útvonalat kihagyjuk a globális CSRF-ellenőrzésből,
    // mert ott a multer-nek kell először feldolgoznia a multipart/form-data-t.
    // A CSRF védelmet az adott útvonal definíciója kezeli a helyes sorrendben.
    if (req.path === '/profil/igazolvany-feltoltes' && req.method === 'POST') {
        return next();
    }
    // Minden más kérésre alkalmazzuk a globális védelmet.
    csrfProtection(req, res, next);
});

// 8. Globális Middleware (Lokális Változók Átadása a Nézeteknek)
app.use((req, res, next) => {
    // A req.csrfToken() függvényt a csrfProtection middleware adja hozzá,
    // ezért ezt a middleware-t a token generálása előtt kell futtatni.
    if (typeof req.csrfToken === 'function') {
        res.locals.csrfToken = req.csrfToken();
    }
    res.locals.success_msg = req.flash('success_msg');
    res.locals.error_msg = req.flash('error_msg');
    res.locals.error = req.flash('error'); // Passport hibákhoz
    res.locals.info_msg = req.flash('info');
    res.locals.warning_msg = req.flash('warning');
    res.locals.user = req.user || null;
    res.locals.loggedIn = req.isAuthenticated();
    res.locals.currentPath = req.path;
    next();
});

// 9. Static Files Middleware
app.use(express.static(path.join(__dirname, 'public')));

//! === ROUTEREK IMPORTÁLÁSA ===
const { hasRole } = require('./middleware/authMiddleware');

// Fő modulok betöltése az új 'src' mappából
const mainRoutes = require('./src/main/mainRoutes');
const authRoutes = require('./src/auth/authRoutes');
const apiRoutes = require('./src/api/apiRoutes');
const receptionRoutes = require('./src/reception/receptionRoutes');
const managerRoutes = require('./src/manager/officeManagerRoutes');
const executiveRoutes = require('./src/executive/executiveRoutes');
// =================

// Admin router összeállítása
const adminRouter = express.Router();
// Az összes admin útvonalhoz szükséges, hogy a felhasználó 'admin' szerepkörű legyen.
adminRouter.use(hasRole(['admin'])); 

logger.info('Admin útvonalak betöltése...');
console.log('Admin útvonalak betöltése...');
// Az adminRouter-hez csatoljuk a specifikus admin útvonalakat.
adminRouter.use('/', require('./src/dashboard/dashboardRoutes'));
adminRouter.use('/users', require('./src/users/userRoutes'));
adminRouter.use('/gallery', require('./src/gallery/galleryRoutes'));
adminRouter.use('/facilities', require('./src/facilities/facilityRoutes'));
adminRouter.use('/resources', require('./src/resources/resourceRoutes'));
adminRouter.use('/prices', require('./src/prices/priceRoutes'));
adminRouter.use('/bookings', require('./src/bookings/bookingRoutes'));
adminRouter.use('/news', require('./src/news/newsRoutes'));
adminRouter.use('/schedule', require('./src/schedule/scheduleRoutes'));
adminRouter.use('/recurring-bookings', require('./src/recurring-bookings/recurringBookingRoutes'));
adminRouter.use('/products', require('./src/products/productRoutes'));
adminRouter.use('/audit-logs', require('./src/audit-logs/auditLogRoutes'));
adminRouter.use('/settings', require('./src/settings/settingsRoutes'));

//! === FŐ ROUTEREK CSATLAKOZTATÁSA AZ ALKALMAZÁSHOZ ===
// A sorrend fontos: a specifikusabb útvonalak legyenek elöl.

// --- Publikus és autentikációs útvonalak ---
app.use('/', authRoutes);
console.log('Auth útvonalak csatlakoztatva.');
app.use('/', mainRoutes);
console.log('Fő útvonalak csatlakoztatva.');
app.use('/api', apiRoutes);
console.log('API útvonalak csatlakoztatva.');

// --- Recepciós útvonalak ---
app.use('/reception', hasRole(['admin', 'receptionist']), receptionRoutes);
console.log('Recepciós útvonalak csatlakoztatva.');

// --- Manager útvonalak ---
app.use('/manager', hasRole(['admin', 'facility_manager', 'Irodavezető']), managerRoutes);
console.log('Manager útvonalak csatlakoztatva.');

// --- Ügyvezetői útvonalak ---
app.use('/executive', hasRole(['admin', 'Ügyvezető']), executiveRoutes);
console.log('Ügyvezetői útvonalak csatlakoztatva.');

// Végül, a teljesen beállított adminRouter-t csatoljuk az app-hoz a '/admin' útvonalon.
app.use('/admin', adminRouter);
console.log('Admin router csatlakoztatva az /admin útvonalhoz.');

//! === HIBAKEZELÉS (Mindig a routerek UTÁN) ===

// CSRF Hiba Kezelése
app.use((err, req, res, next) => {
    if (err.code === 'EBADCSRFTOKEN') {
        logger.warn(`CSRF token hiba: ${req.method} ${req.originalUrl} (IP: ${req.ip})`);
        req.flash('error_msg', 'A biztonsági token érvénytelen vagy lejárt. Kérjük, próbálja újra.');
        if (req.xhr || req.path.startsWith('/api/')) {
            return res.status(403).json({ success: false, message: 'Invalid CSRF token.' });
        }
        return res.status(403).send('Hiba: Érvénytelen biztonsági token.');
    }
    next(err);
});

// 404 Hiba Kezelése
app.use((req, res, next) => {
    logger.warn(`404 - Nem található útvonal: ${req.method} ${req.originalUrl} (IP: ${req.ip})`);
    res.status(404).render('main/404', {
        title: 'Az oldal nem található',
        message: `A keresett erőforrás (${req.originalUrl}) nem található ezen a szerveren.`
    });
});

// Általános Hiba Kezelése (500) - Ez legyen az utolsó middleware
app.use((err, req, res, next) => {
    const statusCode = err.status || 500;
    const userMessage = (statusCode >= 500 && process.env.NODE_ENV === 'production')
        ? 'Sajnáljuk, váratlan szerverhiba történt. Kérjük, próbálja meg később!'
        : err.message;
    
    logger.error(`${statusCode} - ${err.message}`, {
        stack: err.stack,
        path: req.originalUrl,
        method: req.method,
        ip: req.ip,
        userId: req.user ? req.user.id : 'N/A'
    });

    if (res.headersSent) {
        return next(err);
    }
    
    res.status(statusCode).render('main/error', {
        title: statusCode >= 500 ? 'Szerverhiba' : 'Hiba',
        message: userMessage,
        errorDetails: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });
});

//! === SZERVER INDÍTÁSA ===
app.listen(port, '0.0.0.0', () => {
    logger.info('=========================================================');
    logger.info(`Szerver figyeli a ${port} portot.`);
    logger.info(`Aktuális környezet (NODE_ENV): ${process.env.NODE_ENV || 'development'}`);
    logger.info('Szerver sikeresen elindult! Ctrl+C a leállításhoz.');
    console.log(`Szerver figyeli a ${port} portot.`);
    console.log(`Aktuális környezet (NODE_ENV): ${process.env.NODE_ENV || 'development'}`);
    console.log('Szerver sikeresen elindult! Ctrl+C a leállításhoz.');
    
    try {
        startReminderScheduler();
    } catch (schedulerError) {
        logger.error("Hiba történt az emlékeztető ütemező indításakor:", schedulerError);
    }

// =======================================================================
    // === IDEIGLENES DIAGNOSZTIKAI KÓD A FELHASZNÁLÓI CSOPORTOK ELLENŐRZÉSÉRE ===
    // =======================================================================
    const checkUserGroups = async () => {
        try {
            const [users] = await pool.query("SELECT id, username, user_group FROM users ORDER BY id");
            console.log("\n--- Felhasználók és Csoportjaik ---");
            console.table(users);
            console.log("-------------------------------------\n");
        } catch (error) {
            logger.error("Hiba a felhasználói csoportok diagnosztikai lekérdezésekor:", error);
        }
    };
    checkUserGroups();
    // =======================================================================


});


