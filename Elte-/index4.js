// =======================================================
// Fájl: index.js (Javított és kommentezett verzió)
// Cél: A middleware-ek helyes sorrendjének biztosítása,
//      a globális CSRF védelem megszüntetése a tesztelhetőség érdekében.
// =======================================================

//! === 1. Modulok és Konfiguráció Importálása ===
require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');
const passport = require('passport');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const csrf = require('csurf');
const flash = require('connect-flash');
const morgan = require('morgan');
const logger = require('./config/logger');
const pool = require('./config/db');
const { startReminderScheduler } = require('./services/schedulerService');

logger.info('Session Secret betöltve:', process.env.SESSION_SECRET ? 'IGEN (értékkel)' : 'NEM - HIÁNYZIK!');

//! === 2. Express Alkalmazás Inicializálása ===
const app = express();

//! === 3. Nézet (View Engine) Beállítása ===
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
if (process.env.NODE_ENV !== 'production') {
    app.disable('view cache');
    logger.info("EJS view cache kikapcsolva fejlesztői módban.");
}

//! === 4. Alapvető Middleware-ek Beállítása (A sorrend kritikus!) ===

// --- A. Proxy és Naplózás ---
// FONTOS: Ha az alkalmazás proxy mögött fut (pl. Nginx, Heroku), ez a beállítás szükséges,
// hogy a rate limiter és más eszközök a valódi kliens IP címet lássák.
app.set('trust proxy', 1); 

// HTTP Kérések Naplózása (Morgan + Winston)
if (process.env.NODE_ENV !== 'test') {
    app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev', { stream: logger.stream }));
}

// --- B. Kérés Feldolgozók ---
// Statikus fájlok (CSS, JS, képek) kiszolgálása a 'public' mappából.
app.use(express.static(path.join(__dirname, 'public')));
// Body Parsers: JSON és URL-encoded adatok feldolgozása a kérések törzséből.



app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// --- C. Session és Autentikáció ---
// Cookie Parser: A sütik feldolgozásához szükséges. A session előtt kell lennie.
app.use(cookieParser(process.env.SESSION_SECRET));

// Session Middleware: Létrehozza és kezeli a felhasználói munkameneteket.
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    logger.error('KRITIKUS HIBA: A SESSION_SECRET változót be kell állítani a .env fájlban, és legalább 32 karakter hosszúnak kell lennie!');
    process.exit(1);
}
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: process.env.NODE_ENV === 'production', // HTTPS-en keresztül küldje csak
        httpOnly: true, // Kliensoldali JS ne férhessen hozzá
        sameSite: 'lax', // Véd a CSRF támadások egy része ellen
        maxAge: 24 * 60 * 60 * 1000 // 24 óra
    },
    name: 'sessionId' // Általánosabb session ID név
}));

// Passport Middleware: Az autentikáció kezeléséhez. A session után kell következnie.
require('./config/passport')(passport);
app.use(passport.initialize());
app.use(passport.session());

// --- D. Biztonság és Kiegészítő Funkciók ---
// Connect-Flash: Egyszer használatos üzenetek tárolására a session-ben.
app.use(flash());

// Helmet: Különböző HTTP fejlécek beállításával növeli az alkalmazás biztonságát.
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            ...helmet.contentSecurityPolicy.getDefaultDirectives(),
            "default-src": ["'self'"],
            "script-src": ["'self'", "cdn.jsdelivr.net", "https://cdn.tiny.cloud", "'unsafe-inline'"],
            "script-src-elem": ["'self'", "cdn.jsdelivr.net", "https://cdn.tiny.cloud", "'unsafe-inline'"],
            "style-src": ["'self'", "'unsafe-inline'", "cdn.jsdelivr.net", "cdnjs.cloudflare.com", "fonts.googleapis.com", "https://cdn.tiny.cloud", "https://cdn.mathpix.com"],
            "img-src": ["'self'", "data:", "https:", "blob:", "https://cdn.tiny.cloud", "https://sp.tinymce.com"],
            "font-src": ["'self'", "cdnjs.cloudflare.com", "fonts.gstatic.com", "https://cdn.tiny.cloud", "https://cdn.mathpix.com", "data:", "https://cdn.jsdelivr.net"],
            "frame-src": ["'self'", "https://www.google.com/", "https://cdn.tiny.cloud", "blob:"],
            "connect-src": ["'self'", "https://cdn.tiny.cloud", "ws:"],
            "worker-src": ["'self'", "blob:"],
            "upgrade-insecure-requests": process.env.NODE_ENV === 'production' ? [] : null,
        },
    }
}));

// === FONTOS VÁLTOZTATÁS: Globális CSRF védelem eltávolítva ===
// A globális `app.use(csrfProtection)` sort eltávolítottuk, mert megakadályozta
// a route-szintű middleware-ek (pl. rate limiter) helyes működését.
// A CSRF védelmet mostantól az egyes route fájlokban (pl. authRoutes.js) kell kezelni!


/////qqqqqqqqqqq
// =================================================================
// === BIZTONSÁGOS CSRF KEZELÉS FÁJLFELTÖLTÉSSEL ===
// =================================================================



// =================================================================
// === VÉGLEGES CSRF KEZELÉS ===
// =================================================================

// 1. Hozd létre a CSRF védelmi middleware-t
const csrfProtection = csrf({ cookie: true });

// 2. Definiáld azokat az útvonalakat, ahol a CSRF védelmet KIHAGYJUK.
const csrfExcludedRoutes = ['/profil/igazolvany-feltoltes'];

// 3. Alkalmazd a CSRF védelmet egy feltétellel.
app.use((req, res, next) => {
    // Ha a kérés útvonala szerepel a kivételek listájában, kihagyjuk a CSRF-et.
    if (csrfExcludedRoutes.includes(req.path)) {
        return next();
    }
    // Minden más esetben futtasd le a normál, globális CSRF védelmet.
    csrfProtection(req, res, next);
});

// 4. JAVÍTÁS: Middleware, ami a CSRF tokent elérhetővé teszi minden nézet számára.
// Ez a blokk oldja meg a "csrfToken is not defined" hibát.
// Ennek a CSRF védelem UTÁN kell következnie.
app.use((req, res, next) => {
    // A 'csurf' middleware hozzáad egy `req.csrfToken()` függvényt a kéréshez.
    // Ellenőrizzük, hogy ez a függvény létezik-e (mert a kivételeknél nem fog).
    if (typeof req.csrfToken === 'function') {
        // Ha igen, meghívjuk, és az eredményét beletesszük a `res.locals`-ba.
        // Az itt elhelyezett változók minden EJS template számára elérhetőek lesznek.
        res.locals.csrfToken = req.csrfToken();
    }
    next();
});
// =================================================================





// --- E. Globális Változók a Nézetek Számára ---
// Ez a middleware minden kérésre lefut, és adatokat ad át a renderelt EJS sablonoknak.
app.use((req, res, next) => {
    res.locals.success_msg = req.flash('success_msg');
    res.locals.error_msg = req.flash('error_msg');
    res.locals.error = req.flash('error'); // Passport hibákhoz
    res.locals.info_msg = req.flash('info');
    res.locals.warning_msg = req.flash('warning');
    res.locals.user = req.user || null;
    res.locals.loggedIn = req.isAuthenticated();
    res.locals.currentPath = req.path;
    // A csrfToken-t mostantól a route-szintű csrfProtection middleware után kell átadni.
    // Az authRoutes.js-ben a GET útvonalak controllereiben kell ezt megtenni.
    next();
});

//! === 5. Útvonalak (Routerek) Importálása és Beállítása ===
const { hasRole } = require('./middleware/authMiddleware');

// Routerek importálása
const mainRoutes = require('./src/main/mainRoutes');
const authRoutes = require('./src/auth/authRoutes');
const apiRoutes = require('./src/api/apiRoutes');
const receptionRoutes = require('./src/reception/receptionRoutes');
const managerRoutes = require('./src/manager/officeManagerRoutes');
const executiveRoutes = require('./src/executive/executiveRoutes');

// Admin router összeállítása
const adminRouter = express.Router();
adminRouter.use(hasRole(['admin'])); // Az összes admin útvonalhoz szükséges az 'admin' szerepkör.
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

// Routerek csatlakoztatása az alkalmazáshoz
app.use('/', authRoutes);
app.use('/', mainRoutes);
app.use('/api', apiRoutes);
app.use('/reception', hasRole(['admin', 'receptionist']), receptionRoutes);
app.use('/manager', hasRole(['admin', 'facility_manager', 'Irodavezető']), managerRoutes);
app.use('/executive', hasRole(['admin', 'Ügyvezető']), executiveRoutes);
app.use('/admin', adminRouter); // Az admin router csatlakoztatása

//! === 6. Hibakezelő Middleware-ek (Mindig a routerek után, a fájl végén) ===




// 404 Hiba Kezelése (Ha egy kérés nem illeszkedik egyik fenti útvonalra sem)
app.use((req, res, next) => {
    logger.warn(`404 - Nem található útvonal: ${req.method} ${req.originalUrl} (IP: ${req.ip})`);
    res.status(404).render('main/404', {
        title: 'Az oldal nem található',
        message: `A keresett erőforrás (${req.originalUrl}) nem található ezen a szerveren.`
    });
});

// Általános (500-as) Hiba Kezelése - Ez legyen az utolsó middleware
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

//! === 7. Szerver Indítása ===
const port = process.env.PORT || 3000;
app.listen(port, '0.0.0.0', () => {
    logger.info('=========================================================');
    logger.info(`Szerver figyeli a ${port} portot.`);
    logger.info(`Aktuális környezet (NODE_ENV): ${process.env.NODE_ENV || 'development'}`);
    logger.info('Szerver sikeresen elindult! Ctrl+C a leállításhoz.');
    
    try {
        startReminderScheduler();
    } catch (schedulerError) {
        logger.error("Hiba történt az emlékeztető ütemező indításakor:", schedulerError);
    }

    // Diagnosztikai kód a felhasználói csoportok ellenőrzésére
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
});
