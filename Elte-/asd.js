// index.js (Teljes kód az authentikációs útvonalak kiszervezése UTÁN)

//! === Module-ok Importálása ===
require('dotenv').config(); // Környezeti változók betöltése .env fájlból (ha van)
console.log('Session Secret betöltve:', process.env.SESSION_SECRET ? 'IGEN (értékkel)' : 'NEM - HIÁNYZIK!'); // <<< ÚJ DEBUG SOR
const express = require('express');         // npm install express
// const multer = require("multer");      // Ha csak az admin galéria használja, mehet oda
const path = require('path');
const fs = require('fs');                // Ha nincs rá szükség, törölhető
const session = require('express-session');   // npm install express-session
// const mysql = require('mysql2/promise'); // <<< TÖRÖLVE (config/db.js-ben van)
const pool = require('./config/db');       // <<< Adatbázis pool importálása (de itt már nem használjuk közvetlenül)
const bcrypt = require('bcrypt');             // npm install bcrypt (Marad, ha máshol kell, pl. adminban)
const crypto = require('crypto');             // Beépített Node.js modul (Marad, ha máshol kell)
const nodemailer = require('nodemailer');     // npm install nodemailer (Marad, ha máshol kell)
const validator = require('validator');       // npm install validator (Marad, ha máshol kell)
const slugify = require('slugify');         // npm install slugify
const sanitizeHtml = require('sanitize-html'); // npm install sanitize-html
const helmet = require('helmet');             // npm install helmet
const cookieParser = require('cookie-parser');  // npm install cookie-parser
const csrf = require('csurf');              // npm install csurf
// const rateLimit = require('express-rate-limit'); // <<< TÖRÖLVE (middleware/rateLimitMiddleware.js-ben van)
const multer = require('multer'); // Visszatéve, mert az admin galéria használja

//! === Express Alkalmazás és Routerek Inicializálása ===
const app = express();
const router = express.Router(); // <<< FŐ ROUTER (ide kerülnek a még ki nem szervezett publikus és API útvonalak)
const adminRouter = express.Router(); // Külön router az admin útvonalakhoz

//! === EJS Sablonkezelő Beállítása ===
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'publicHU', 'html'));
app.disable('view cache'); // Fejlesztés alatt kikapcsolja a cache-t

//! === Konfigurációs Beállítások ===
const ip = process.env.HOST || '127.0.0.1';
const port = process.env.PORT || 3000;
// const saltRounds = 10; // <<< TÖRÖLVE (kontroller(ek)ben van/lesz)

// FONTOS: Az adatbázis beállítások most a config/db.js fájlban vannak!
// const dbConfig = { ... }; // <<< TÖRÖLVE
// const pool = mysql.createPool(dbConfig); // <<< TÖRÖLVE

const sanitizeOptions = {
    allowedTags: [ 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'p', 'a', 'ul', 'ol', 'nl', 'li', 'b', 'i', 'strong', 'em', 'strike', 'code', 'hr', 'br', 'div', 'table', 'thead', 'caption', 'tbody', 'tr', 'th', 'td', 'pre', 'img' ],
    allowedAttributes: {
      a: [ 'href', 'name', 'target' ],
      img: [ 'src', 'srcset', 'alt', 'title', 'width', 'height', 'style' ],
      p: ['class'], div: ['class'], span: ['class'], blockquote: ['class']
      // '*' : ['class'] // Minden engedélyezett tag-hez engedi a class-t
    },
};

// === Email Küldő Konfiguráció ===
// Ezt a részt is érdemes lehet kiszervezni egy config/mailer.js fájlba, ha aktívan használod
/*
const mailConfig = { ... };
const mailTransporter = process.env.MAIL_HOST ? nodemailer.createTransport(mailConfig) : null;
if (mailTransporter) { ... } else { ... }
*/

//! === ALAPVETŐ MIDDLEWARE BEÁLLÍTÁSOK (FONTOS A SORREND!) ===
// =============================================================

// 1. Rate Limiter Beállítások <<< TÖRÖLVE innen (a rate limiterek a middleware/rateLimitMiddleware.js-ben vannak definiálva és a routes/authRoutes.js-ben használva)

// 2. Cookie Parser (Titkos kulccsal)
app.use(cookieParser(process.env.SESSION_SECRET));

// 3. Session Middleware (GLOBÁLISAN, EGYSZER)
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: process.env.NODE_ENV === 'production',
        httpOnly: true,
        maxAge: 1000 * 60 * 60 // 1 óra
    }
}));
if (!process.env.SESSION_SECRET) {
    console.error('!!! HIBA: SESSION_SECRET nincs beállítva a .env fájlban! A session nem lesz biztonságos!');
}

// 4. Body Parsers (GLOBÁLISAN, EGYSZER)
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 5. Helmet (Biztonsági fejlécek)
app.use(helmet({
    hsts: process.env.NODE_ENV === 'production', // Csak production-ben legyen HSTS
    contentSecurityPolicy: {
        directives: {
            ...helmet.contentSecurityPolicy.getDefaultDirectives(),
            "upgrade-insecure-requests": process.env.NODE_ENV === 'production' ? [] : null, // Csak production-ben erőltesse a HTTPS-t
            "script-src": ["'self'", "cdn.jsdelivr.net"],
            "script-src-elem": ["'self'", "cdn.jsdelivr.net"],
             "style-src": [
                "'self'",
                "'unsafe-inline'", // Szükséges lehet a dinamikus stílusokhoz (pl. FullCalendar, Toastify)
                "cdn.jsdelivr.net",
                "cdnjs.cloudflare.com",
                "fonts.googleapis.com",
                "cdn.mathpix.com"
            ],
            "img-src": ["'self'", "data:", "/uploads/"], // /uploads/ hozzáadva a saját képekhez
             "font-src": [
                "'self'",
                "cdnjs.cloudflare.com", // Font Awesome
                "fonts.gstatic.com",    // Google Fonts
                "cdn.mathpix.com",
                "data:"                 // Beágyazott fontok (pl. Font Awesome)
            ],
            "script-src-attr": ["'unsafe-inline'"], // Inline event handler-ek (pl. onclick), ha szükségesek
            "frame-src": ["'self'", "https://www.google.com/"], // Google Maps iframe
            // ... egyéb CSP direktívák szükség szerint ...
        },
        crossOriginOpenerPolicy: false, // Szükséges lehet bizonyos böngésző funkciókhoz helyi fejlesztésnél
        crossOriginEmbedderPolicy: false // Szükséges lehet bizonyos böngésző funkciókhoz helyi fejlesztésnél
    }
}));

// TEMP DEBUG LOG: Session és Cookie állapot CSRF előtt (Maradhat fejlesztéshez)
/*
app.use((req, res, next) => {
    console.log('--- Request:', req.method, req.originalUrl, '---');
    console.log('SESSION before CSRF:', req.session);
    console.log('COOKIES before CSRF:', req.cookies);
    console.log('SIGNED COOKIES before CSRF:', req.signedCookies);
    console.log('BODY before CSRF:', req.body);
    next();
});
*/

// 6. CSRF Védelem Middleware (GLOBÁLISAN)
const csrfProtection = csrf({ cookie: true });
app.use(csrfProtection);

// Middleware, ami MINDEN kérésnél elérhetővé teszi a CSRF tokent a nézetek számára
// FONTOS: Ez a csrf() middleware UTÁN legyen!
app.use((req, res, next) => {
  res.locals.csrfToken = req.csrfToken(); // Elérhetővé tesszük a sablonoknak (pl. EJS)
  next();
});


// 7. Static Files Middleware
app.use(express.static(path.join(__dirname, 'publicHU')));


// === Multer Konfiguráció (Fájlfeltöltéshez) ===
// Ezt is ki lehetne szervezni, ha bonyolódik, vagy átvinni az admin routerhez, ha csak ott kell.
// Jelenleg itt marad.
const galleryStorage = multer.diskStorage({
    destination: function (req, file, cb) {
        const uploadPath = path.join(__dirname, 'publicHU', 'uploads', 'gallery');
        fs.mkdirSync(uploadPath, { recursive: true });
        cb(null, uploadPath);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const extension = path.extname(file.originalname);
        cb(null, slugify(path.basename(file.originalname, extension), { lower: true, strict: true }) + '-' + uniqueSuffix + extension);
    }
});

const imageFileFilter = (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
        cb(null, true);
    } else {
        cb(new Error('Csak képfájlok (JPEG, PNG, GIF, WEBP) tölthetők fel!'), false);
    }
};

const galleryUpload = multer({
    storage: galleryStorage,
    fileFilter: imageFileFilter,
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});
// === Multer Konfiguráció Vége ===


// === Üzleti Órák és Ellenőrző Függvény ===
// Ezt is ki lehetne szervezni (pl. utils/businessHours.js)
const BUSINESS_HOURS = [
    { daysOfWeek: [1, 2, 3, 4, 5], startTime: '07:00', endTime: '21:30' }, // H-P
    { daysOfWeek: [6, 0], startTime: '08:00', endTime: '20:00' }  // Szo-V
];

function isWithinBusinessHours(startTime, endTime, businessHoursConfig) {
    if (!(startTime instanceof Date) || !(endTime instanceof Date) || isNaN(startTime) || isNaN(endTime)) { return false; }
    const startDay = startTime.getDay();
    const startMinutes = startTime.getHours() * 60 + startTime.getMinutes();
    const endMinutes = endTime.getHours() * 60 + endTime.getMinutes();
    const endDay = (endMinutes < startMinutes) ? (startDay + 1) % 7 : startDay;
    if (startDay !== endDay) { console.warn("Több napos foglalás üzleti óra ellenőrzése nincs implementálva."); }
    const applicableRule = businessHoursConfig.find(rule => rule.daysOfWeek.includes(startDay));
    if (!applicableRule) { return false; }
    const businessStartMinutes = parseInt(applicableRule.startTime.split(':')[0]) * 60 + parseInt(applicableRule.startTime.split(':')[1]);
    const businessEndMinutes = parseInt(applicableRule.endTime.split(':')[0]) * 60 + parseInt(applicableRule.endTime.split(':')[1]);
    return startMinutes >= businessStartMinutes && endMinutes <= businessEndMinutes && startMinutes < endMinutes;
}
// === Üzleti Órák Vége ===


// === Authentikációs Middleware-ek ===
// Ezeket is ki lehetne szervezni (pl. middleware/authMiddleware.js)
function ensureAuthenticated(req, res, next) {
    if (req.session && req.session.userId) {
        req.user = { id: req.session.userId, username: req.session.username, is_admin: req.session.isAdmin };
        return next();
    }
    // API kérésnél JSON választ adunk, egyébként átirányíthatnánk
    if (req.originalUrl.startsWith('/api/')) {
        return res.status(401).json({ success: false, message: 'A művelethez bejelentkezés szükséges.' });
    }
    // Itt lehetne redirect a bejelentkezésre, ha nem API kérés
    res.redirect('/bejelentkezes?message=login_required');
    // res.status(401).send('A művelethez bejelentkezés szükséges. <a href="/bejelentkezes">Bejelentkezés</a>');
}

async function isAdmin(req, res, next) {
    if (!req.session || !req.session.userId) {
        return res.redirect('/bejelentkezes?returnTo=' + encodeURIComponent(req.originalUrl));
    }
    if (req.session.isAdmin === true) {
        return next();
    }
    // Ha sessionben nincs, vagy false, DB ellenőrzés (biztonság kedvéért)
    let connection;
    try {
        connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT is_admin FROM users WHERE id = ? LIMIT 1', [req.session.userId]);
        if (users.length > 0 && users[0].is_admin) {
            req.session.isAdmin = true; // Frissítjük a sessiont is
            next();
        } else {
            req.session.isAdmin = false;
            res.status(403).render('admin/error', { title: 'Hozzáférés Megtagadva', message: 'Nincs adminisztrátori jogosultsága.' });
        }
    } catch (error) {
        console.error("Hiba az admin jogosultság DB ellenőrzésekor:", error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { } }
    }
}
// === Authentikációs Middleware-ek Vége ===


//! === ADMIN ROUTER BEÁLLÍTÁSA ÉS ÚTVONALAI ===
// ============================================
// Az isAdmin middleware alkalmazása MINDEN /admin/... útvonalra az adminRouter-en belül
adminRouter.use(isAdmin); // Ez így jó, minden admin útvonal védett lesz

// --- Admin Dashboard (Adatokkal kiegészítve) ---
adminRouter.get('/', async (request, response, next) => { // Legyen async, kell next is
    console.log("Admin dashboard kérés érkezett.");
    let connection;
    try {
        connection = await pool.getConnection();

        // === Statisztikák lekérdezése PÁRHUZAMOSAN ===
        const [userResults, facilityResults, resourceResults, newsResults, bookingResults] = await Promise.all([
            connection.execute('SELECT COUNT(*) as count FROM users'),
            connection.execute('SELECT COUNT(*) as count FROM facilities'),
            connection.execute('SELECT COUNT(*) as count FROM resources'),
            connection.execute('SELECT COUNT(*) as count FROM news'),
            // Aktív (nem lemondott) foglalások számát kérdezzük le
            connection.execute("SELECT COUNT(*) as count FROM bookings WHERE status != 'cancelled'")
        ]);
        // === Lekérdezések vége ===

        // Eredmények kinyerése
        const userCount = userResults[0][0].count;
        const facilityCount = facilityResults[0][0].count;
        const resourceCount = resourceResults[0][0].count;
        const newsCount = newsResults[0][0].count;
        const activeBookingCount = bookingResults[0][0].count;

        console.log("Dashboard statisztikák:", { userCount, facilityCount, resourceCount, newsCount, activeBookingCount });

        response.render('admin/dashboard', {
            title: 'Vezérlőpult',
            username: request.session.username,
            current: 'dashboard',
            loggedIn: true,
            isAdmin: true,
            csrfToken: request.csrfToken(), // Konzisztencia miatt átadjuk
            // === ÚJ: Statisztikai adatok átadása ===
            userCount: userCount,
            facilityCount: facilityCount,
            resourceCount: resourceCount,
            newsCount: newsCount,
            activeBookingCount: activeBookingCount
            // ======================================
        });

    } catch (error) {
        console.error("Hiba a dashboard adatok lekérdezésekor:", error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) {} }
    }
});

// --- Admin Galéria Kezelés ---
adminRouter.get('/gallery', async (request, response, next) => {
    console.log('Admin galéria listázása kérés érkezett.');
    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a képeket, legfrissebb elöl
        const [images] = await connection.execute(
            'SELECT id, image_url, thumbnail_url, title, category, uploaded_at FROM gallery_images ORDER BY uploaded_at DESC'
        );

        response.render('admin/gallery', { // Az új EJS sablon neve
            title: 'Galéria Kezelése',
            images: images, // Átadjuk a képek listáját
            successMsg: request.query.success,
            errorMsg: request.query.error,
            username: request.session.username,
            current: 'gallery', // Navigációhoz
            loggedIn: true, isAdmin: true,
            csrfToken: request.csrfToken() // Kell a törlés formhoz
        });

    } catch (error) {
        console.error("Hiba a galéria képek lekérdezésekor:", error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) {} }
    }
});
// GET /admin/gallery/add - Új kép feltöltő űrlap megjelenítése
adminRouter.get('/gallery/add', (request, response) => {
    console.log('GET /admin/gallery/add kérés');
    response.render('admin/gallery_form', { // Az új űrlap EJS neve
        titleAction: 'Új Kép Feltöltése',
        image: null, // Nincs meglévő kép adat
        formData: {},
        error: null,
        username: request.session.username,
        current: 'gallery',
        csrfToken: request.csrfToken() // Kell az űrlaphoz!
    });
});

// POST /admin/gallery/add - Új kép feltöltése és mentése (AJAX-hoz igazítva)
adminRouter.post('/gallery/add',
                          // <<< 1. CSRF (fejlécet ellenőriz)
    galleryUpload.single('galleryImage'), // <<< 2. Multer
    async (request, response, next) => {
        console.log('POST /admin/gallery/add AJAX kérés érkezett.');
        console.log('File:', request.file);
        console.log('Body:', request.body);

        const { title, category } = request.body;

        // Fájl meglétének ellenőrzése (multer hiba vagy nem választott)
        if (!request.file) {
            console.log("Hiba: Nincs feltöltött (vagy elfogadott) képfájl.");
            return response.status(400).json({ success: false, message: request.fileValidationError || 'Képfájl kiválasztása kötelező vagy a fájltípus nem támogatott!' });
        }
        // TODO: Title/Category validáció, ha kell

        const imageUrl = '/uploads/gallery/' + request.file.filename;
        const thumbnailUrl = null; // TODO később

        let connection;
        try {
            connection = await pool.getConnection();
            const sql = 'INSERT INTO gallery_images (image_url, thumbnail_url, title, category, uploaded_at) VALUES (?, ?, ?, ?, NOW())';
            const params = [imageUrl, thumbnailUrl, title || null, category || null];
            const [result] = await connection.execute(sql, params);

            console.log('Új kép sikeresen mentve az adatbázisba, ID:', result.insertId);
            // === JAVÍTÁS: JSON válasz küldése ===
            response.status(201).json({ success: true, message: 'Kép sikeresen feltöltve!' });
            // Nem redirectelünk szerver oldalról

        } catch (error) {
            console.error("!!! Hiba történt a kép adatainak adatbázisba mentésekor:", error);
            // Fájl törlése hiba esetén
            if (request.file && request.file.path) {
                console.log(`Hiba történt, a feltöltött fájl (${request.file.path}) törlése...`);
                fs.unlink(request.file.path, (unlinkErr) => {
                    if (unlinkErr) console.error("!!! Hiba a feltöltött fájl törlésekor:", unlinkErr);
                    else console.log("Árván maradt fájl sikeresen törölve.");
                });
            }
            // === JAVÍTÁS: JSON hiba válasz küldése ===
            // next(error); // Globális HTML hibaoldal helyett JSON-t küldünk
             if (!response.headersSent) {
                 response.status(500).json({ success: false, message: 'Adatbázis hiba történt a mentés során.' });
             }
        } finally {
             if (connection && !response.headersSent) { try { await connection.release(); } catch (e) {} }
        }
});


// POST /admin/gallery/delete/:id - Kép törlése
adminRouter.post('/gallery/delete/:id', async (request, response, next) => {
    // CSRF védelemnek már le kellett futnia (globális)
    const imageId = request.params.id;
    const adminUserId = request.session.userId;
    console.log(`POST /admin/gallery/delete/${imageId} kérés, Admin: ${adminUserId}`);

    if (isNaN(parseInt(imageId))) {
        return response.status(400).redirect('/admin/gallery?error=invalid_id');
    }

    let connection;
    let imagePath = null; // Itt tároljuk a törlendő kép elérési útját

    try {
        connection = await pool.getConnection();

        // 1. Lekérdezzük a kép elérési útját törlés előtt
        const [images] = await connection.execute(
            'SELECT image_url FROM gallery_images WHERE id = ? LIMIT 1',
            [imageId]
        );

        if (images.length === 0) {
            // Ha nincs ilyen kép, hiba
             return response.status(404).redirect('/admin/gallery?error=not_found');
        }
        imagePath = images[0].image_url; // Pl. /uploads/gallery/kep-neve.jpg

        // 2. Kép rekord törlése az adatbázisból
        console.log(`Kép rekord (ID: ${imageId}) törlése az adatbázisból...`);
        const [result] = await connection.execute(
            'DELETE FROM gallery_images WHERE id = ?',
            [imageId]
        );

        if (result.affectedRows === 0) {
            // Elvileg ide nem futhat be, ha fent megtaláltuk
            console.log(`Nem található törlendő kép rekord (ID: ${imageId}).`);
            return response.status(404).redirect('/admin/gallery?error=not_found');
        }

        console.log(`Kép rekord (ID: ${imageId}) sikeresen törölve az adatbázisból.`);

        // 3. Képfájl törlése a szerverről (HA létezik az útvonal)
        if (imagePath) {
            // Az URL-ből relatív szerver oldali útvonalat kell csinálni
            // Feltételezzük, hogy az imagePath '/uploads/gallery/...' formátumú
            const fullPath = path.join(__dirname, 'publicHU', imagePath);
            console.log(`Képfájl törlésének megkísérlése: ${fullPath}`);

            // fs.unlink aszinkron, de itt várhatunk rá, vagy logolhatjuk a hibát callbackben
            fs.unlink(fullPath, (err) => {
                if (err) {
                    // Nem feltétlenül nagy hiba, ha a fájl már nem létezik, de logoljuk
                    console.error(`Hiba a(z) ${fullPath} képfájl törlésekor (lehet, hogy nem létezett):`, err.code === 'ENOENT' ? '(Fájl nem található)' : err);
                } else {
                    console.log(`Képfájl (${fullPath}) sikeresen törölve.`);
                }
            });
            // Nem várjuk meg a fájltörlést, a redirect mehet közben
        }

        // 4. Sikeres átirányítás
        response.redirect('/admin/gallery?success=image_deleted');

    } catch (error) {
        console.error(`Hiba a(z) ${imageId} ID-jú kép törlésekor:`, error);
        next(error); // Globális hibakezelőre bízzuk
    } finally {
        if (connection && !response.headersSent) { try { await connection.release(); } catch (e) {} }
    }
});

// GET /admin/gallery/edit/:id - Kép szerkesztő űrlap megjelenítése
adminRouter.get('/gallery/edit/:id', async (request, response, next) => {
    const imageId = request.params.id;
    console.log(`GET /admin/gallery/edit/${imageId} kérés`);

    if (isNaN(parseInt(imageId))) { return next(); } // 404

    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a képet ID alapján
        const [images] = await connection.execute(
            'SELECT * FROM gallery_images WHERE id = ? LIMIT 1',
            [imageId]
        );

        if (images.length === 0) { return next(); } // 404, ha nincs ilyen kép
        const imageToEdit = images[0];

        // TODO: Lekérdezhetnénk a kategóriákat is a datalisthez

        response.render('admin/gallery_form', {
            titleAction: `Kép Szerkesztése (ID: ${imageToEdit.id})`,
            image: imageToEdit, // <<< Átadjuk a kép adatait
            formData: {},       // Kezdetben a kép adatait használjuk
            error: null,
            username: request.session.username,
            current: 'gallery',
            csrfToken: request.csrfToken()
        });

    } catch (error) {
        console.error(`Hiba a(z) ${imageId} ID-jú kép lekérdezésekor szerkesztéshez:`, error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) {} }
    }
});

// POST /admin/gallery/edit/:id - Kép adatainak (cím, kategória) frissítése
adminRouter.post('/gallery/edit/:id',  async (request, response, next) => {
    // Globális CSRF middleware ellenőrizte a tokent
    const imageId = request.params.id;
    const formData = request.body;
    const { title, category } = formData; // Csak ezeket a mezőket várjuk

    console.log(`POST /admin/gallery/edit/${imageId} kérés:`, { title, category });

    if (isNaN(parseInt(imageId))) { return response.status(400).send("Érvénytelen Kép ID."); }

    // --- Validálás (Egyszerűsített) ---
    const errors = [];
    // Itt lehetne validálni a title/category hosszát, formátumát, ha szükséges
    // Példa: if (title && title.length > 150) { errors.push("A cím túl hosszú (max 150 karakter)."); }

    if (errors.length > 0) {
        console.log("Validálási hiba kép szerkesztésekor:", errors[0]);
        // Hiba esetén újrarenderelés az adatokkal és ÚJ CSRF tokennel
        let connection; let imageToEdit = null;
        try {
            connection = await pool.getConnection();
            const [images] = await connection.execute('SELECT * FROM gallery_images WHERE id = ? LIMIT 1', [imageId]);
            if (images.length > 0) imageToEdit = images[0]; else return next(); // 404
             // TODO: Kategória lista lekérdezése a datalisthez itt is
            return response.status(400).render('admin/gallery_form', {
                 titleAction: `Kép Szerkesztése (ID: ${imageToEdit.id})`,
                 image: imageToEdit, formData: formData, error: errors[0],
                 username: request.session.username, current: 'gallery',
                 csrfToken: request.csrfToken() // <<< ÚJ TOKEN!
            });
        } catch (dbError) { return next(dbError); }
        finally { if (connection) { try { await connection.release(); } catch(e){} } }
    }
    // --- Validálás vége ---

    let connection;
    try {
        connection = await pool.getConnection();
         // Adatbázis frissítése (csak title és category)
        const sql = `UPDATE gallery_images SET
                        title = ?, category = ?
                     WHERE id = ?`; // <<< updated_at = NOW() RÉSZ TÖRÖLVE!
        const params = [ title || null, category || null, imageId ];
        const [result] = await connection.execute(sql, params);

        if (result.affectedRows === 0) {
            return response.status(404).redirect('/admin/gallery?error=not_found');
        }

        console.log(`Kép (ID: ${imageId}) sikeresen frissítve.`);
        response.redirect('/admin/gallery?success=image_updated');

    } catch (error) {
        console.error(`Hiba a(z) ${imageId} ID-jú kép frissítésekor:`, error);
        next(error);
    } finally {
        if (connection && !response.headersSent) { try { await connection.release(); } catch (e) {} }
    }
});
// --- Admin Ár Kezelés ---
// GET /admin/prices - Árak listázása (SZŰRŐKKEL)
adminRouter.get('/prices', async (request, response, next) => {
    console.log('Admin árak listázása kérés érkezett, szűrők:', request.query);
    const { facility, resource, user_group } = request.query; // Szűrő paraméterek kiolvasása

    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Lekérdezzük a létesítményeket és erőforrásokat a szűrő dropdownokhoz
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        const [resourcesForFilter] = await connection.execute(
            `SELECT r.id, r.name, f.name as facility_name
             FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id
             ORDER BY f.name ASC, r.name ASC`
        );

        // 2. Összeállítjuk az árak lekérdezését a szűrőkkel
        let pricesSql = `SELECT
                p.id, p.description, p.price, p.unit, p.user_group,
                r.name as resource_name,
                f.name as facility_name, f.id as facility_id, r.id as resource_id
             FROM prices p
             LEFT JOIN resources r ON p.resource_id = r.id
             LEFT JOIN facilities f ON r.facility_id = f.id
             WHERE 1=1 `; // Kezdő WHERE feltétel
        const pricesParams = [];

        if (facility && facility !== '') {
            pricesSql += ` AND f.id = ?`;
            pricesParams.push(facility);
        }
        if (resource && resource !== '') {
            pricesSql += ` AND r.id = ?`;
            pricesParams.push(resource);
        }
        if (user_group && user_group !== '') {
            pricesSql += ` AND p.user_group = ?`;
            pricesParams.push(user_group);
        }

        pricesSql += ` ORDER BY f.name ASC, r.name ASC, p.user_group ASC, p.description ASC`;
        // pricesSql += ` LIMIT 100`; // Limitálás

        console.log("Árak SQL:", connection.format(pricesSql, pricesParams));
        const [prices] = await connection.execute(pricesSql, pricesParams);

        // Aktív szűrők objektum az EJS-nek
        const activeFilters = { facility, resource, user_group };

        response.render('admin/prices', {
            title: 'Árak Kezelése',
            prices: prices,
            facilities: facilities,           // <<< Átadjuk a létesítményeket a szűrőhöz
            resources: resourcesForFilter, // <<< Átadjuk az erőforrásokat a szűrőhöz
            activeFilters: activeFilters,   // <<< Átadjuk az aktív szűrőket
            successMsg: request.query.success,
            errorMsg: request.query.error,
            username: request.session.username,
            current: 'prices',
            loggedIn: true, isAdmin: true,
            csrfToken: request.csrfToken()
        });

    } catch (error) {
        console.error("Hiba az árak lekérdezésekor/szűrésekor az admin felülethez:", error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) {} }
    }
});
// GET /admin/prices/add - Új ár űrlap megjelenítése
adminRouter.get('/prices/add', async (request, response, next) => {
    console.log('GET /admin/prices/add kérés');
    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük az ÖSSZES erőforrást a <select> dropdownhoz, létesítmény szerint csoportosítva
        const [resources] = await connection.execute(
            `SELECT r.id, r.name, f.name as facility_name
             FROM resources r
             LEFT JOIN facilities f ON r.facility_id = f.id
             ORDER BY f.name ASC, r.name ASC`
        );

        // Felhasználói csoportok (egyelőre fixen)
        const userGroups = ['Mindenki', 'ELTE', 'Diák', 'Külsős', 'Alumnus']; // Vagy ahogy definiáltad

        response.render('admin/price_form', {
            titleAction: 'Új Ár Rögzítése',
            price: null,        // Nincs adat, mert újat hozunk létre
            resources: resources, // <<< Átadjuk az erőforrások listáját
            userGroups: userGroups, // <<< Átadjuk a csoportokat
            formData: {},
            error: null,
            username: request.session.username,
            current: 'prices',
            csrfToken: request.csrfToken()
        });

    } catch (error) {
        console.error("Hiba az új ár űrlap lekérdezésekor:", error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch(e){} }
    }
});

// POST /admin/prices/add - Új ár mentése
adminRouter.post('/prices/add',  async (request, response, next) => {
    const formData = request.body;
    const { resource_id, description, price, unit, user_group } = formData;
    console.log('POST /admin/prices/add kérés:', formData);

    // === Validálás ===
    const errors = [];
    if (!resource_id || resource_id === '') { errors.push("Az erőforrás kiválasztása kötelező!"); }
    if (!price || isNaN(parseInt(price)) || parseInt(price) < 0) { errors.push("Az ár megadása kötelező (pozitív szám)."); }
    if (!unit || unit.trim() === '') { errors.push("Az egység megadása kötelező!"); }
    if (!user_group || user_group === '') { errors.push("A felhasználói csoport kiválasztása kötelező!"); }
    // TODO: Validálni, hogy resource_id létezik-e a resources táblában?

    if (errors.length > 0) {
        console.log("Validálási hiba új árnál:", errors[0]);
        // Hiba esetén újrarenderelés a szükséges adatokkal
        let connection;
        try {
            connection = await pool.getConnection();
            const [resources] = await connection.execute(  `SELECT r.id, r.name, f.name as facility_name
                FROM resources r
                LEFT JOIN facilities f ON r.facility_id = f.id
                ORDER BY f.name ASC, r.name ASC`);
            const userGroups = ['Mindenki', 'ELTE', 'Diák', 'Külsős', 'Alumnus'];
            return response.status(400).render('admin/price_form', {
                titleAction: 'Új Ár Rögzítése', price: null, resources: resources, userGroups: userGroups,
                formData: formData, error: errors[0], username: request.session.username,
                current: 'prices', csrfToken: request.csrfToken()
            });
        } catch (dbError) { return next(dbError); }
        finally { if (connection) { try { await connection.release(); } catch(e){} } }
    }
    // === Validálás vége ===

    let connection;
    try {
        connection = await pool.getConnection();
        // Beszúrás az adatbázisba
        const sql = 'INSERT INTO prices (resource_id, description, price, unit, user_group, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())';
        const params = [ resource_id, description || null, parseInt(price), unit.trim(), user_group ];
        const [result] = await connection.execute(sql, params);

        console.log('Új ár sikeresen létrehozva, ID:', result.insertId);
        response.redirect('/admin/prices?success=added');

    } catch (error) {
        console.error("Hiba új ár mentésekor:", error);
        // Kezelhetnénk FK hibát itt is, ha a resource_id ellenőrzést beépítjük fentebb
        next(error);
    } finally {
        if (connection && !response.headersSent) { try { await connection.release(); } catch (e) {} }
    }
});

// GET /admin/prices/edit/:id - Ár szerkesztő űrlap megjelenítése
adminRouter.get('/prices/edit/:id', async (request, response, next) => {
    const priceId = request.params.id;
    console.log(`GET /admin/prices/edit/${priceId} kérés`);

    if (isNaN(parseInt(priceId))) { return next(); } // Érvénytelen ID -> 404

    let connection;
    try {
        connection = await pool.getConnection();
        // 1. Lekérdezzük a szerkesztendő árat
        const [prices] = await connection.execute(
            'SELECT * FROM prices WHERE id = ? LIMIT 1',
            [priceId]
        );

        if (prices.length === 0) { return next(); } // 404, ha nincs ilyen ár
        const priceToEdit = prices[0];

        // 2. Lekérdezzük az ÖSSZES erőforrást a dropdownhoz (létesítménnyel együtt)
        const [resources] = await connection.execute(
            `SELECT r.id, r.name, f.name as facility_name
             FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id
             ORDER BY f.name ASC, r.name ASC`
        );

        // 3. Felhasználói csoportok (fix)
        const userGroups = ['Mindenki', 'ELTE', 'Diák', 'Külsős', 'Alumnus'];

        // Rendereljük ugyanazt a formot, mint a hozzáadásnál
        response.render('admin/price_form', {
            titleAction: `Ár Szerkesztése (ID: ${priceToEdit.id})`,
            price: priceToEdit,     // <<< Átadjuk az ár adatait
            resources: resources,   // <<< Átadjuk az erőforrás listát
            userGroups: userGroups, // <<< Átadjuk a csoportokat
            formData: {},           // Kezdetben a price adatait használjuk
            error: null,
            username: request.session.username,
            current: 'prices',
            csrfToken: request.csrfToken()
        });

    } catch (error) {
        console.error(`Hiba a(z) ${priceId} ID-jú ár lekérdezésekor szerkesztéshez:`, error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) {} }
    }
});

// POST /admin/prices/edit/:id - Ár frissítése
adminRouter.post('/prices/edit/:id',  async (request, response, next) => {
    const priceId = request.params.id;
    const formData = request.body;
    const { resource_id, description, price, unit, user_group } = formData;
    console.log(`POST /admin/prices/edit/${priceId} kérés:`, formData);

    if (isNaN(parseInt(priceId))) { return response.status(400).send("Érvénytelen Ár ID."); }

    // === Validálás ===
    const errors = [];
    if (!resource_id || resource_id === '') { errors.push("Az erőforrás kiválasztása kötelező!"); }
    if (!price || isNaN(parseInt(price)) || parseInt(price) < 0) { errors.push("Az ár megadása kötelező (pozitív szám)."); }
    if (!unit || unit.trim() === '') { errors.push("Az egység megadása kötelező!"); }
    if (!user_group || user_group === '') { errors.push("A felhasználói csoport kiválasztása kötelező!"); }
    // TODO: Validálni, hogy resource_id létezik-e?

    if (errors.length > 0) {
        console.log("Validálási hiba ár szerkesztésekor:", errors[0]);
        // Hiba esetén újrarenderelés a szükséges adatokkal
        let connection;
        try {
            connection = await pool.getConnection();
            // Újra le kell kérni az adatokat a rendereléshez!
            const [prices] = await connection.execute('SELECT * FROM prices WHERE id = ? LIMIT 1', [priceId]);
            const [resources] = await connection.execute(
                `SELECT r.id, r.name, f.name as facility_name
                 FROM resources r
                 LEFT JOIN facilities f ON r.facility_id = f.id
                 ORDER BY f.name ASC, r.name ASC`
            );
            const userGroups = ['Mindenki', 'ELTE', 'Diák', 'Külsős', 'Alumnus'];

            if (prices.length === 0) { return next(); } // Közben törölték? -> 404

            return response.status(400).render('admin/price_form', {
                titleAction: `Ár Szerkesztése (ID: ${prices[0].id})`,
                price: prices[0],       // Eredeti adat
                resources: resources,
                userGroups: userGroups,
                formData: formData,     // Hibás adat
                error: errors[0],
                username: request.session.username,
                current: 'prices',
                csrfToken: request.csrfToken() // ÚJ TOKEN!
            });
        } catch (dbError) { return next(dbError); }
        finally { if (connection) { try { await connection.release(); } catch(e){} } }
    }
    // === Validálás vége ===

    let connection;
    try {
        connection = await pool.getConnection();
        // Adatbázis frissítése
        const sql = `UPDATE prices SET
                        resource_id = ?, description = ?, price = ?, unit = ?, user_group = ?, updated_at = NOW()
                     WHERE id = ?`;
        const params = [ resource_id, description || null, parseInt(price), unit.trim(), user_group, priceId ];
        const [result] = await connection.execute(sql, params);

        if (result.affectedRows === 0) {
             return response.status(404).redirect('/admin/prices?error=not_found');
        }

        console.log(`Ár (ID: ${priceId}) sikeresen frissítve.`);
        response.redirect('/admin/prices?success=updated');

    } catch (error) {
        console.error(`Hiba a(z) ${priceId} ID-jú ár frissítésekor:`, error);
        next(error);
    } finally {
        if (connection && !response.headersSent) { try { await connection.release(); } catch (e) {} }
    }
});

// index.js - adminRouter

// --- Ár Törlése (POST) ---
adminRouter.post('/prices/delete/:id',  async (request, response, next) => {
    const priceId = request.params.id;
    const adminUserId = request.session.userId; // Logoláshoz
    console.log(`POST /admin/prices/delete/${priceId} kérés, Admin: ${adminUserId}`);

    if (isNaN(parseInt(priceId))) {
        return response.status(400).redirect('/admin/prices?error=invalid_id');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        console.log(`Ár (ID: ${priceId}) törlése...`);
        const [result] = await connection.execute(
            'DELETE FROM prices WHERE id = ?',
            [priceId]
        );

        if (result.affectedRows > 0) {
            console.log(`Ár (ID: ${priceId}) sikeresen törölve.`);
            response.redirect('/admin/prices?success=deleted');
        } else {
            console.log(`Nem található törlendő ár (ID: ${priceId}).`);
            response.status(404).redirect('/admin/prices?error=not_found');
        }

    } catch (error) {
        console.error(`Hiba a(z) ${priceId} ID-jú ár törlésekor:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection && !response.headersSent) { try { await connection.release(); } catch (e) {} }
    }
});is
// --- Admin Felhasználó Kezelés ---
adminRouter.get('/users', async (request, response, next) => { // csrfProtection hozzáadva, next hozzáadva
    console.log('Admin felhasználók listázása kérés érkezett.');
    let connection;
    try {
        connection = await pool.getConnection();
        const [users] = await connection.execute(
            'SELECT id, username, fullname, email, is_admin, created_at FROM users ORDER BY id ASC'
        );
        // Itt jobb a finally-ban felszabadítani
        // connection.release();
        response.render('admin/users', {
            users: users,
            errorMsg: request.query.error,   // Átnevezve error-ról
            successMsg: request.query.success, // Átnevezve success-ról
            loggedInUserId: request.session.userId, // Öntörlés ellenőrzéshez
            username: request.session.username,     // Partialhoz
            current: 'users',                       // Partialhoz
            csrfToken: request.csrfToken()          // <<< CSRF Token átadása az EJS-nek!
        });
    } catch (error) {
        console.error("Hiba a felhasználók lekérdezésekor az admin felülethez:", error);
        // if (connection) connection.release(); // Finally kezeli
        next(error); // Globális hibakezelő
    } finally {
         if (connection) { try { await connection.release(); } catch(e) {} }
    }
});
// --- Felhasználó Hozzáadása Oldal (GET) ---
adminRouter.get('/users/add', (request, response) => {
    console.log('GET /admin/users/add kérés');
    response.render('admin/user_add', { 
        error: null, 
        formData: {}, 
        csrfToken: request.csrfToken(),
        loggedIn: true, // Vagy !!request.session.userId
        isAdmin: true   // Vagy !!request.session.isAdmin
});
});
// === POST /admin/users/add (VALIDÁLÁSSAL) ===
adminRouter.post('/users/add', async (request, response, next) => { // csrfProtection hozzáadva, next hozzáadva
    const { username, fullname, email, password, password_confirm, is_admin } = request.body;
    const isAdminFlag = is_admin === '1' ? 1 : 0;
    console.log('POST /admin/users/add kérés:', { username, fullname, email, isAdminFlag });

    // Validálás...
    const errors = [];
    if (!username || !email || !password || !password_confirm) { errors.push('Minden csillaggal jelölt mező kitöltése kötelező!'); }
    if (email && !validator.isEmail(email)) { errors.push('Érvénytelen email cím formátum!'); }
    const usernameRegex = /^[a-zA-Z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ_-]{3,50}$/;
    if (username && !usernameRegex.test(username)) { errors.push('A felhasználónév csak betűket (ékezetes is), számokat, _ és - jelet tartalmazhat (3-50 karakter)!'); }
    if (password !== password_confirm) { errors.push('A két jelszó nem egyezik!'); }
    if (password && password.length < 8) { errors.push('A jelszónak legalább 8 karakternek kell lennie!'); }

    if (errors.length > 0) {
        console.log("Validálási hiba user hozzáadásakor:", errors[0]);
        // Hiba esetén renderelés ÚJ CSRF TOKENNEL!
        return response.status(400).render('admin/user_add', {
             error: errors[0],
             formData: request.body,
             csrfToken: request.csrfToken(), // <<< ÚJ TOKEN KELL!
             // Szükséges lehet a partials-okhoz is:
             username: request.session.username,
             current: 'users' // Vagy add_user
        });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        // Duplikáció Ellenőrzés...
        const [existingUsers] = await connection.execute('SELECT id FROM users WHERE username = ? OR email = ? LIMIT 1', [username, email]);
        if (existingUsers.length > 0) {
             // Hiba esetén renderelés ÚJ CSRF TOKENNEL!
             try{ await connection.release(); } catch(e){} // Itt releaselünk, mert renderelünk
             return response.status(409).render('admin/user_add', {
                 error: 'A megadott felhasználónév vagy email cím már foglalt!',
                 formData: request.body,
                 csrfToken: request.csrfToken(), // <<< ÚJ TOKEN KELL!
                 username: request.session.username,
                 current: 'users'
             });
        }
        // Jelszó Hash...
        const hashedPassword = await bcrypt.hash(password, saltRounds);
        // Beszúrás...
        await connection.execute('INSERT INTO users (username, fullname, email, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, ?, NOW())', [username, fullname || null, email, hashedPassword, isAdminFlag]);
        // Sikeres átirányítás
        response.redirect('/admin/users?success=added');
    } catch (error) {
        console.error("Hiba user hozzáadásakor:", error);
        next(error); // Globális kezelő
    } finally {
        if (connection && !response.headersSent) { try { await connection.release(); } catch(e){} }
    }
}); // CSRF globális
// --- Felhasználó Szerkesztő Oldal (GET) ---
adminRouter.get('/users/edit/:id',  async (request, response, next) => { // csrfProtection és next hozzáadva
    const userId = request.params.id;
    console.log(`Szerkesztő oldal kérése a ${userId} ID-jú felhasználóhoz.`);
    let connection;
    try {
        connection = await pool.getConnection();
        const [users] = await connection.execute(
            'SELECT id, username, fullname, email, is_admin FROM users WHERE id = ? LIMIT 1',
            [userId] // Átadjuk a userId változót paraméterként
        );
        // connection.release(); // Finally kezeli

        if (users.length === 0) { return next(); } // 404

        response.render('admin/user_edit', {
            user: users[0],
            error: null, // Kezdetben nincs hiba
            formData: {}, // Kezdetben üres, a POST hiba adhatja át
            titleAction: `Felhasználó Szerkesztése: ${users[0].username}`, // Jobb átadni innen
            username: request.session.username, // Partialhoz
            current: 'users',                   // Partialhoz
            csrfToken: request.csrfToken()      // <<< CSRF Token átadása az EJS-nek!
        });
    } catch (error) {
        console.error(`Hiba a(z) ${userId} ID-jú felhasználó lekérdezésekor:`, error);
        // if (connection) connection.release(); // Finally kezeli
        next(error); // Globális hibakezelő
    } finally {
         if (connection) { try { await connection.release(); } catch(e) {} }
    }
});

// --- Felhasználó Frissítése (POST) ---
// === POST /admin/users/update/:id (VALIDÁLÁSSAL) ===
adminRouter.post('/users/update/:id',  async (request, response, next) => { // csrfProtection és next hozzáadva
    const userId = request.params.id;
    const formData = request.body; // Használjuk a formData-t a re-rendereléshez
    const { username, fullname, email, is_admin } = formData;
    const isAdminFlag = is_admin === '1' ? 1 : 0;
    console.log(`Felhasználó frissítése (ID: ${userId}), adatok:`, { username, fullname, email, isAdminFlag });

    // Validálás...
    const errors = [];
    if (!username || !email) { errors.push('A felhasználónév és email megadása kötelező.'); }
    if (email && !validator.isEmail(email)) { errors.push('Érvénytelen email cím formátum.'); }
    const usernameRegex = /^[a-zA-Z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ_-]{3,50}$/;
    if (username && !usernameRegex.test(username)) { errors.push('Érvénytelen felhasználónév formátum/hossz.'); }

    if (errors.length > 0) {
        console.log("Validálási hiba user szerkesztéskor:", errors[0]);
        // Hiba esetén újrarendereljük az űrlapot
        let connection; let userToEdit = null;
        try {
            connection = await pool.getConnection();
            const [users] = await connection.execute('SELECT id, username, fullname, email, is_admin FROM users WHERE id = ? LIMIT 1', [userId]);
            if (users.length > 0) userToEdit = users[0]; else return next(); // 404 ha nincs user
            return response.status(400).render('admin/user_edit', {
                 user: userToEdit, error: errors[0], formData: formData, titleAction: `Felhasználó Szerkesztése: ${userToEdit.username}`,
                 username: request.session.username, current: 'users', csrfToken: request.csrfToken() // ÚJ TOKEN!
            });
        } catch (dbError) { return next(dbError); }
        finally { if (connection) { try { await connection.release(); } catch(e){} } }
    }
    // Validálás vége

    let connection;
    try {
        connection = await pool.getConnection();
        // --- Duplikáció Ellenőrzés (Módosított: csak MÁSIK userrel ütközhet) ---
        const [existingUsers] = await connection.execute(
            'SELECT id FROM users WHERE (username = ? OR email = ?) AND id != ? LIMIT 1', // Kizárjuk saját magát
            [username, email, userId]
        );
        if (existingUsers.length > 0) {
             connection.release();
             // Ideálisabb lenne vissza renderelni az edit oldalt hibaüzenettel
             return response.status(409).send('A megadott felhasználónév vagy email cím már foglalt egy másik felhasználó által!');
        }

        // Frissítés az Adatbázisban
        await connection.execute(
            'UPDATE users SET username = ?, fullname = ?, email = ?, is_admin = ? WHERE id = ?',
            [username, fullname || null, email, isAdminFlag, userId]
        );
        connection.release();
        response.redirect('/admin/users?success=updated');
    } catch (error) {
        console.error(`Hiba a(z) ${userId} user frissítésekor:`, error); if (connection) connection.release();
        response.status(500).render('admin/error', { title: 'Hiba', message: 'Hiba történt a felhasználó frissítésekor.', error: error });
    }
});

// --- Felhasználó Törlése (POST) ---
adminRouter.post('/users/delete/:id',  async (request, response, next) => { // csrfProtection és next hozzáadva
    const userIdToDelete = request.params.id;
    const loggedInUserId = request.session.userId;

    console.log(`Törlési kérés a ${userIdToDelete} ID-jú felhasználóra, admin: ${loggedInUserId}`);

    // Admin ne törölhesse saját magát
    if (parseInt(userIdToDelete, 10) === loggedInUserId) {
        console.log('Admin önmaga törlését próbálta megakadályozni.');
        return response.redirect('/admin/users?error=delete_self');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        // Töröljük a felhasználót
        // FIGYELEM: Ha vannak FOREIGN KEY constraint-ek (pl. ON DELETE CASCADE),
        // azok hatással lehetnek más táblákra (pl. bookings, password_resets)!
        const [result] = await connection.execute(
            'DELETE FROM users WHERE id = ?',
            [userIdToDelete]
        );
        connection.release();

        if (result.affectedRows > 0) {
            console.log(`Felhasználó (ID: ${userIdToDelete}) sikeresen törölve.`);
            response.redirect('/admin/users?success=deleted');
        } else {
            console.log(`Nem található törlendő felhasználó (ID: ${userIdToDelete}).`);
            response.redirect('/admin/users?error=not_found');
        }

    } catch (error) {
        console.error(`Hiba a(z) ${userIdToDelete} ID-jú felhasználó törlésekor:`, error);
        if (connection) connection.release();
        // Speciális hibakezelés FOREIGN KEY megsértés esetén (ha pl. nem CASCADE van beállítva)
        if (error.code === 'ER_ROW_IS_REFERENCED_2') { // MySQL error code for foreign key constraint
             return response.redirect('/admin/users?error=fk_constraint');
        }
        response.redirect('/admin/users?error=db_error');
    }
});

// --- Felhasználó Hozzáadása Oldal (GET) ---
adminRouter.get('/users/add', (request, response) => {
    console.log('GET /admin/users/add kérés');
    response.render('admin/user_add', { 
        error: null, 
        formData: {}, 
        csrfToken: request.csrfToken(),
        loggedIn: true, // Vagy !!request.session.userId
        isAdmin: true   // Vagy !!request.session.isAdmin
});
});

// === POST /admin/users/add (VALIDÁLÁSSAL) ===
adminRouter.post('/users/add',  async (request, response, next) => { // csrfProtection hozzáadva, next hozzáadva
    const { username, fullname, email, password, password_confirm, is_admin } = request.body;
    const isAdminFlag = is_admin === '1' ? 1 : 0;
    console.log('POST /admin/users/add kérés:', { username, fullname, email, isAdminFlag });

    // Validálás...
    const errors = [];
    if (!username || !email || !password || !password_confirm) { errors.push('Minden csillaggal jelölt mező kitöltése kötelező!'); }
    if (email && !validator.isEmail(email)) { errors.push('Érvénytelen email cím formátum!'); }
    const usernameRegex = /^[a-zA-Z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ_-]{3,50}$/;
    if (username && !usernameRegex.test(username)) { errors.push('A felhasználónév csak betűket (ékezetes is), számokat, _ és - jelet tartalmazhat (3-50 karakter)!'); }
    if (password !== password_confirm) { errors.push('A két jelszó nem egyezik!'); }
    if (password && password.length < 8) { errors.push('A jelszónak legalább 8 karakternek kell lennie!'); }

    if (errors.length > 0) {
        console.log("Validálási hiba user hozzáadásakor:", errors[0]);
        // Hiba esetén renderelés ÚJ CSRF TOKENNEL!
        return response.status(400).render('admin/user_add', {
             error: errors[0],
             formData: request.body,
             csrfToken: request.csrfToken(), // <<< ÚJ TOKEN KELL!
             // Szükséges lehet a partials-okhoz is:
             username: request.session.username,
             current: 'users' // Vagy add_user
        });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        // Duplikáció Ellenőrzés...
        const [existingUsers] = await connection.execute('SELECT id FROM users WHERE username = ? OR email = ? LIMIT 1', [username, email]);
        if (existingUsers.length > 0) {
             // Hiba esetén renderelés ÚJ CSRF TOKENNEL!
             try{ await connection.release(); } catch(e){} // Itt releaselünk, mert renderelünk
             return response.status(409).render('admin/user_add', {
                 error: 'A megadott felhasználónév vagy email cím már foglalt!',
                 formData: request.body,
                 csrfToken: request.csrfToken(), // <<< ÚJ TOKEN KELL!
                 username: request.session.username,
                 current: 'users'
             });
        }
        // Jelszó Hash...
        const hashedPassword = await bcrypt.hash(password, saltRounds);
        // Beszúrás...
        await connection.execute('INSERT INTO users (username, fullname, email, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, ?, NOW())', [username, fullname || null, email, hashedPassword, isAdminFlag]);
        // Sikeres átirányítás
        response.redirect('/admin/users?success=added');
    } catch (error) {
        console.error("Hiba user hozzáadásakor:", error);
        next(error); // Globális kezelő
    } finally {
        if (connection && !response.headersSent) { try { await connection.release(); } catch(e){} }
    }
});

// --- Admin Foglalás Kezelés ---
// GET /admin/bookings - Foglalások listázása (BŐVÍTETT SZŰRŐKKEL)
adminRouter.get('/bookings', async (request, response, next) => {
    console.log('Admin foglalások listázása kérés érkezett, szűrők:', request.query);
    // Szűrő paraméterek kiolvasása
    const { facility, resource, user, status, start_date, end_date } = request.query;

    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Adatok lekérdezése a SZŰRŐKHÖZ
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        const [resources] = await connection.execute(
            `SELECT r.id, r.name, f.name as facility_name FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id ORDER BY f.name ASC, r.name ASC`
        );
        const [users] = await connection.execute('SELECT id, username FROM users ORDER BY username ASC');

        // 2. Foglalások lekérdezése a SZŰRŐK ALAPJÁN
        let bookingsSql = `SELECT
                b.id, b.start_time, b.end_time, b.status, b.created_at,
                u.username, u.email as user_email,
                r.name as resource_name, r.id as resource_id,
                f.name as facility_name, f.id as facility_id
             FROM bookings b
             LEFT JOIN users u ON b.user_id = u.id
             LEFT JOIN resources r ON b.resource_id = r.id
             LEFT JOIN facilities f ON r.facility_id = f.id
             WHERE 1=1 `; // Kezdő WHERE
        const bookingsParams = [];

        if (facility && facility !== '') { bookingsSql += ` AND f.id = ?`; bookingsParams.push(facility); }
        if (resource && resource !== '') { bookingsSql += ` AND r.id = ?`; bookingsParams.push(resource); }
        if (user && user !== '') { bookingsSql += ` AND u.id = ?`; bookingsParams.push(user); }
        if (status && status !== '') { bookingsSql += ` AND b.status = ?`; bookingsParams.push(status); }
        // Dátumtartomány szűrés: Olyan foglalások kellenek, amelyek legalább részben belelógnak a tartományba
        // Feltétel: booking_start <= filter_end AND booking_end >= filter_start
        if (start_date && start_date !== '') {
            bookingsSql += ` AND DATE(b.end_time) >= ?`; // A foglalás vége nagyobb vagy egyenlő, mint a szűrő kezdete
            bookingsParams.push(start_date);
        }
        if (end_date && end_date !== '') {
            bookingsSql += ` AND DATE(b.start_time) <= ?`; // A foglalás kezdete kisebb vagy egyenlő, mint a szűrő vége
            bookingsParams.push(end_date);
        }

        bookingsSql += ` ORDER BY b.start_time DESC `; // Rendezés és limit opcionalis LIMIT 100

        console.log("Szűrt Foglalások SQL:", connection.format(bookingsSql, bookingsParams));
        const [filteredBookings] = await connection.execute(bookingsSql, bookingsParams);

        // Aktív szűrők objektum az EJS-nek
        const activeFilters = { facility, resource, user, status, start_date, end_date };

        response.render('admin/bookings', {
            title: 'Foglalások Kezelése',
            bookings: filteredBookings, // <<< A szűrt lista
            facilities: facilities,     // <<< Szűrőhöz
            resources: resources,       // <<< Szűrőhöz
            users: users,               // <<< Szűrőhöz
            activeFilters: activeFilters, // <<< Aktív szűrők
            successMsg: request.query.success,
            errorMsg: request.query.error,
            username: request.session.username,
            current: 'bookings',
            loggedIn: true, isAdmin: true,
            csrfToken: request.csrfToken(),
            loggedInUserId: request.session.userId
        });

    } catch (error) {
        console.error("Hiba a foglalások lekérdezésekor/szűrésekor az admin felülethez:", error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) {} }
    }
});
// === ÚJ: Foglalás Lemondása (POST) ===
adminRouter.post('/bookings/cancel/:id', async (request, response, next) => { // next itt van, de nem feltétlen használjuk a redirect miatt
    const bookingId = request.params.id;
    const adminUserId = request.session.userId;
    console.log(`Foglalás lemondása kérés (Admin: ${adminUserId}), Booking ID: ${bookingId}`);

    let connection; // Definiálás kívül, hogy a finally is elérje
    try {
        connection = await pool.getConnection();
        // Frissítjük a státuszt 'cancelled'-re
        const [result] = await connection.execute(
            "UPDATE bookings SET status = 'cancelled' WHERE id = ?",
            [bookingId]
        );
        // !!! A connection.release() innen KI LETT VÉVE !!!

        if (result.affectedRows > 0) {
            console.log(`Foglalás (ID: ${bookingId}) sikeresen lemondva.`);
            // Sikeres lemondás után visszairányítás a listára üzenettel
            response.redirect('/admin/bookings?success=cancelled');
        } else {
            // Nem található ilyen ID-jú foglalás (vagy már le volt mondva?)
            console.log(`Nem található lemondandó foglalás (ID: ${bookingId}).`);
            // A finally felszabadítja a kapcsolatot a redirect előtt
            response.status(404).redirect('/admin/bookings?error=cancel_not_found');
        }

    } catch (error) {
        console.error(`Hiba a(z) ${bookingId} ID-jú foglalás lemondásakor:`, error);
        // !!! A connection.release() innen KI LETT VÉVE !!!

        // Hibakezelés: Visszairányítás hibaüzenettel
        // A finally felszabadítja a kapcsolatot
        if (!response.headersSent) { // Csak akkor küldjünk, ha még nem ment válasz
             response.status(500).redirect('/admin/bookings?error=cancel_db_error');
        } else {
             next(error); // Ha már ment válasz, adjuk tovább (bár itt már nem sokat ér)
        }
    } finally {
        // === JAVÍTÁS: Kapcsolat felszabadítása MINDIG itt ===
        if (connection) { // Csak akkor próbáljuk meg, ha létrejött a kapcsolat
            try {
                await connection.release();
                console.log("DB kapcsolat felszabadítva (admin booking cancel finally)");
            } catch (releaseError) {
                // Ha a felszabadítás sikertelen, azt is logoljuk
                console.error("Hiba a kapcsolat felszabadításakor (admin booking cancel finally):", releaseError);
            }
        }
        // === JAVÍTÁS VÉGE ===
    }
});
adm// POST /admin/bookings/delete/:id - Foglalás VÉGLEGES Törlése (Admin)
adminRouter.post('/bookings/delete/:id', async (request, response, next) => { // CSRF védelem globális
    const bookingId = request.params.id;
    const adminUserId = request.session.userId; // Logoláshoz vagy ellenőrzéshez
    console.log(`Foglalás VÉGLEGES törlése kérés (Admin: ${adminUserId}), Booking ID: ${bookingId}`);

    // ID validálása
    if (isNaN(parseInt(bookingId))) {
        // Ha érvénytelen az ID, ne is próbálkozzunk DB művelettel
        console.log("Érvénytelen foglalás ID a törléshez:", bookingId);
        return response.status(400).redirect('/admin/bookings?error=invalid_id');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        // Itt nem szükséges tranzakció, mert csak egy DELETE művelet van.
        // Ha több kapcsolódó dolgot is törölnénk, akkor kellene.
        const [result] = await connection.execute(
            "DELETE FROM bookings WHERE id = ?",
            [bookingId]
        );

        if (result.affectedRows > 0) {
            console.log(`Foglalás (ID: ${bookingId}) sikeresen VÉGLEG törölve (Admin).`);
            // Sikeres törlés után visszairányítás a listára üzenettel
            response.redirect('/admin/bookings?success=hard_deleted'); // Másik success üzenet kód
        } else {
            // Nem található ilyen ID-jú foglalás (lehet, hogy közben már törölték)
            console.log(`Nem található törlendő foglalás (ID: ${bookingId}).`);
            response.status(404).redirect('/admin/bookings?error=delete_not_found');
        }

    } catch (error) {
        console.error(`Hiba a(z) ${bookingId} ID-jú foglalás VÉGLEGES törlésekor (Admin):`, error);
        // Hiba esetén a globális hibakezelőre bízzuk a válaszadást
        next(error);
    } finally {
        // A kapcsolatot mindenképpen fel kell szabadítani
        if (connection) {
            try { await connection.release(); } catch (e) { console.error("Hiba a DB kapcsolat release-nél (admin booking delete):", e); }
        }
    }
});

// GET /admin/bookings/details/:id - Foglalás Részletező Oldal (Admin)
adminRouter.get('/bookings/details/:id', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    const bookingId = request.params.id;
    console.log(`Részletek kérése a ${bookingId} ID-jú foglaláshoz (Admin).`);

    // ID validálása
    if (isNaN(parseInt(bookingId))) {
        console.log("Érvénytelen foglalás ID a részletekhez:", bookingId);
        // Nem találtunk ilyen ID-t, továbbítjuk a 404 kezelőnek
        return next();
    }

    let connection;
    try {
        connection = await pool.getConnection();
        // Összetett lekérdezés JOIN-okkal a kapcsolódó adatokhoz
        const [bookings] = await connection.execute(
            `SELECT
                b.id as booking_id, b.start_time, b.end_time, b.status, b.notes as booking_notes, b.created_at as booking_created_at,
                u.id as user_id, u.username, u.fullname as user_fullname, u.email as user_email,
                r.id as resource_id, r.name as resource_name, r.type as resource_type,
                f.id as facility_id, f.name as facility_name, f.address as facility_address
             FROM bookings b
             LEFT JOIN users u ON b.user_id = u.id
             LEFT JOIN resources r ON b.resource_id = r.id
             LEFT JOIN facilities f ON r.facility_id = f.id
             WHERE b.id = ?
             LIMIT 1`,
            [bookingId]
        );

        if (bookings.length === 0) {
            // Nem található a foglalás, továbbítjuk a 404 kezelőnek
            console.log(`Nem található foglalás (ID: ${bookingId}) a részletekhez (Admin).`);
            return next();
        }

        // Rendereljük az admin/booking_details.ejs sablont, átadva a booking adatokat
        response.render('admin/booking_details', {
            booking: bookings[0],
            username: request.session.username, // Partialhoz
            current: 'bookings',               // Partialhoz
            // csrfToken már a res.locals-ban van, elérhető a sablonban
        });

    } catch (error) {
        console.error(`Hiba a(z) ${bookingId} ID-jú foglalás részleteinek lekérdezésekor (Admin):`, error);
        // Hiba esetén a globális hibakezelőre bízzuk
        next(error);
    } finally {
        // Kapcsolat felszabadítása
        if (connection) {
            try { await connection.release(); } catch (e) { console.error("Hiba a DB kapcsolat release-nél (admin booking details):", e); }
        }
    }
});

// --- Admin Létesítmény Kezelés ---

// GET /admin/facilities - Létesítmények listázása
adminRouter.get('/facilities', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    console.log('Admin létesítmények listázása kérés érkezett.');
    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a létesítmények alapvető adatait név szerint rendezve
        const [facilities] = await connection.execute(
            'SELECT id, name, slug, address FROM facilities ORDER BY name ASC'
        );

        response.render('admin/facilities', {
            title: 'Létesítmények Kezelése',
            facilities: facilities,
            successMsg: request.query.success,
            errorMsg: request.query.error,
            username: request.session.username, // Partialhoz
            current: 'facilities',            // Partialhoz
            loggedIn: true, isAdmin: true,    // Admin oldalon ezek true-k
            // csrfToken már a res.locals-ban van
        });

    } catch (error) {
        console.error("Hiba az admin létesítmények lekérdezésekor:", error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch(e) { console.error("DB connection release error /admin/facilities:", e);} }
    }
});
// GET /admin/facilities/add - Új létesítmény űrlap megjelenítése
adminRouter.get('/facilities/add', (request, response) => { // csrfProtection eltávolítva GET-ről
    console.log('GET /admin/facilities/add kérés');
    response.render('admin/facility_form', {
        titleAction: 'Új Létesítmény Hozzáadása', // Dinamikus cím
        facility: null,                     // Nincs meglévő adat
        formData: {},                       // Üres űrlapadatok
        error: null,                        // Nincs kezdeti hiba
        username: request.session.username, // Partialhoz
        current: 'facilities',              // Partialhoz
        loggedIn: true, isAdmin: true,
        // csrfToken már a res.locals-ban van
    });
});
// POST /admin/facilities/add - Új létesítmény mentése
adminRouter.post('/facilities/add', async (request, response, next) => { // CSRF védelem globális
    const { name, slug, address, description, image_url } = request.body;
    console.log('POST /admin/facilities/add kérés:', { name, slug });

    // === Validálás ===
    const errors = [];
    if (!name || name.trim() === '') {
        errors.push("A létesítmény nevének megadása kötelező!");
    }
    // Slug generálása, ha üres, vagy validálása, ha megadták
    let finalSlug = slug ? slug.trim() : '';
    if (finalSlug === '' && name) { // Csak akkor generáljunk névbol, ha van név
        finalSlug = slugify(name, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g });
        console.log(`Generált slug: ${finalSlug}`);
    }
    const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    // A slug lehet üres is? Vagy kötelező? Ha kötelező, akkor:
     if (!finalSlug || !slugRegex.test(finalSlug)) {
         errors.push('Az URL slug megadása kötelező, csak kisbetűket, számokat és kötőjelet tartalmazhat, és nem kezdődhet/végződhet kötőjellel.');
     }
     // TODO: További validálások (pl. max hossz, cím formátum stb.)

    if (errors.length > 0) {
        console.log("Validálási hiba (új létesítmény):", errors[0]);
        // Hiba esetén újrarendereljük az űrlapot a hibával és a bevitt adatokkal
        return response.status(400).render('admin/facility_form', {
            titleAction: 'Új Létesítmény Hozzáadása',
            facility: null,
            formData: request.body, // Visszaadjuk a bevitt adatokat
            error: errors[0],       // Első hibaüzenet
            username: request.session.username, current: 'facilities',
            loggedIn: true, isAdmin: true,
            // csrfToken már a res.locals-ban van
        });
    }
    // === Validálás vége ===

    let connection;
    try {
        connection = await pool.getConnection();

        // Slug egyediség ellenőrzése
        const [existingSlug] = await connection.execute('SELECT id FROM facilities WHERE slug = ? LIMIT 1', [finalSlug]);
        if (existingSlug.length > 0) {
            console.log("Slug ütközés (új létesítmény):", finalSlug);
            // Hiba: Slug már létezik - újrarenderelés
            return response.status(409).render('admin/facility_form', {
                 titleAction: 'Új Létesítmény Hozzáadása', facility: null, formData: request.body,
                 error: 'Ez az URL slug már foglalt. Kérjük, adjon meg másikat!',
                 username: request.session.username, current: 'facilities',
                 loggedIn: true, isAdmin: true,
                 // csrfToken már a res.locals-ban van
             });
        }

        // Beszúrás az adatbázisba
        console.log('Létesítmény beszúrása az adatbázisba...');
        const [result] = await connection.execute(
            'INSERT INTO facilities (name, slug, address, description, image_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())',
            [ name.trim(), finalSlug, address || null, description || null, image_url || null ]
        );

        console.log('Új létesítmény sikeresen létrehozva, ID:', result.insertId);
        // Sikeres mentés után visszairányítás a listára üzenettel
        response.redirect('/admin/facilities?success=added');

    } catch (error) {
        console.error("Hiba új létesítmény mentésekor:", error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error POST /admin/facilities/add:", e);} }
    }
});
// GET /admin/facilities/edit/:id - Szerkesztő űrlap megjelenítése
adminRouter.get('/facilities/edit/:id', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    const facilityId = request.params.id;
    console.log(`GET /admin/facilities/edit/${facilityId} kérés`);

    if (isNaN(parseInt(facilityId))) {
        console.log("Érvénytelen létesítmény ID (nem szám) szerkesztéshez.");
        return next(); // 404-re küldjük
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute(
            'SELECT * FROM facilities WHERE id = ? LIMIT 1', // Kérjünk le minden adatot
            [facilityId]
        );

        if (facilities.length === 0) {
            console.log(`Szerkesztendő létesítmény nem található: ${facilityId}`);
            return next(); // 404 kezelőre bízzuk
        }
        const facilityToEdit = facilities[0];

        response.render('admin/facility_form', {
            titleAction: `Létesítmény Szerkesztése: ${facilityToEdit.name}`,
            facility: facilityToEdit,         // <<< A teljes létesítmény objektum
            formData: {},                     // Kezdetben üres (a POST hiba esetén tölti fel)
            error: null,                      // Nincs kezdeti hiba
            username: request.session.username, current: 'facilities',
            loggedIn: true, isAdmin: true,
            // csrfToken már a res.locals-ban van
        });

    } catch (error) {
        console.error(`Hiba a(z) ${facilityId} ID-jú létesítmény lekérdezésekor szerkesztéshez:`, error);
        next(error); // Globális hibakezelőre bízzuk
    } finally {
        if (connection) {
            try { await connection.release(); } catch (e) { console.error("DB connection release error GET /admin/facilities/edit:", e);}
        }
    }
});
// POST /admin/facilities/edit/:id - Létesítmény frissítése (BŐVÍTETT MEZŐKKEL)
adminRouter.post('/facilities/edit/:id', async (request, response, next) => { // CSRF védelem globális
    const facilityId = request.params.id;
    const formData = request.body; // Elmentjük a teljes form adatot
    // Kinyerjük az ÖSSZES mezőt
    const { name, slug, address, description, image_url,
            opening_hours, parking_info, phone, contact_person,
            contact_email, reception_phone, transport_info,
            parking_details, map_embed_url, house_rules_url,
            events_info, services_info, courses_info, price_notes
          } = formData;
    console.log(`POST /admin/facilities/edit/${facilityId} kérés:`, { name, slug });

    if (isNaN(parseInt(facilityId))) {
        return response.status(400).send("Érvénytelen Létesítmény ID.");
    }

    // === Validálás ===
    const errors = [];
    if (!name || name.trim() === '') { errors.push("A létesítmény nevének megadása kötelező!"); }
    let finalSlug = slug ? slug.trim() : '';
    if (finalSlug === '' && name) { finalSlug = slugify(name, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g }); }
    const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    if (!finalSlug || !slugRegex.test(finalSlug)) { errors.push('Az URL slug megadása kötelező és formátuma érvénytelen.'); }
    if (contact_email && !validator.isEmail(contact_email)) { errors.push('A kontakt email formátuma érvénytelen.'); }
    // TODO: További validálások (URL-ek formátuma, telefonszámok?)

    if (errors.length > 0) {
        console.log("Validálási hiba szerkesztéskor (létesítmény):", errors[0]);
        let connection; let facilityToEdit = null;
        try {
            // Hiba esetén újra kell renderelni a formot, ehhez kellenek az eredeti adatok
            connection = await pool.getConnection();
            const [facilitiesData] = await connection.execute('SELECT * FROM facilities WHERE id = ? LIMIT 1', [facilityId]);
            if (facilitiesData.length > 0) facilityToEdit = facilitiesData[0]; else return next(); // 404 ha nincs meg

            return response.status(400).render('admin/facility_form', {
                 titleAction: `Létesítmény Szerkesztése: ${facilityToEdit ? facilityToEdit.name : '??'}`,
                 facility: facilityToEdit, // Eredeti adatok kellenek
                 formData: formData,       // A felhasználó által (hibásan) beküldött adatok
                 error: errors[0],
                 username: request.session.username, current: 'facilities',
                 loggedIn: true, isAdmin: true,
                 // csrfToken már a res.locals-ban van
             });
        } catch (dbError) { return next(dbError); }
        finally { if (connection) { try { await connection.release(); } catch(e){} } }
    }
    // === Validálás vége ===

    let connection;
    try {
        connection = await pool.getConnection();

        // Slug egyediség ellenőrzése (kivéve saját magát!)
        const [existingSlug] = await connection.execute( 'SELECT id FROM facilities WHERE slug = ? AND id != ? LIMIT 1',
            [finalSlug, facilityId] );
        if (existingSlug.length > 0) {
             console.log("Slug ütközés szerkesztéskor (létesítmény).");
             // Itt is újra kellene renderelni, mint a validációs hibánál!
             let facilityDataForRender = null;
             const [facilitiesAgain] = await connection.execute('SELECT * FROM facilities WHERE id = ? LIMIT 1', [facilityId]);
             if (facilitiesAgain.length > 0) facilityDataForRender = facilitiesAgain[0]; else return next(); // 404

             return response.status(409).render('admin/facility_form', {
                  titleAction: `Létesítmény Szerkesztése: ${facilityDataForRender ? facilityDataForRender.name : '??'}`,
                  facility: facilityDataForRender, formData: formData,
                  error: 'Ez az URL slug már foglalt egy másik létesítménynél!',
                  username: request.session.username, current: 'facilities',
                  loggedIn: true, isAdmin: true,
                  // csrfToken már a res.locals-ban van
              });
        }

        // Adatbázis frissítése az ÖSSZES mezővel
        console.log(`Létesítmény (ID: ${facilityId}) frissítése az adatbázisban...`);
        const sql = `UPDATE facilities SET
            name = ?, slug = ?, address = ?, description = ?, image_url = ?,
            opening_hours = ?, parking_info = ?, phone = ?, contact_person = ?,
            contact_email = ?, reception_phone = ?, transport_info = ?,
            parking_details = ?, map_embed_url = ?, house_rules_url = ?,
            events_info = ?, services_info = ?, courses_info = ?,
            price_notes = ?,
            updated_at = NOW()
            WHERE id = ?`;
        const params = [
            name.trim(), finalSlug, address || null, description || null, image_url || null,
            opening_hours || null, parking_info || null, phone || null, contact_person || null,
            contact_email || null, reception_phone || null, transport_info || null,
            parking_details || null, map_embed_url || null, house_rules_url || null,
            events_info || null, services_info || null, courses_info || null,
            price_notes || null,
            facilityId
        ];

        const [result] = await connection.execute(sql, params);

        if (result.affectedRows === 0) {
            // Nem valószínű, ha a GET lekérdezés sikeres volt, de kezeljük le
            console.log(`Nem található frissítendő létesítmény (affectedRows=0): ${facilityId}`);
            return response.status(404).redirect('/admin/facilities?error=not_found');
        }
        // Ha changedRows === 0, az azt jelenti, hogy nem változott adat, de a kérés sikeres volt.
        console.log(`Létesítmény (ID: ${facilityId}) sikeresen frissítve. Changed Rows: ${result.changedRows}`);
        response.redirect('/admin/facilities?success=updated');

    } catch (error) {
        console.error(`Hiba a(z) ${facilityId} ID-jú létesítmény frissítésekor:`, error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error POST /admin/facilities/edit:", e);} }
    }
});
// POST /admin/facilities/delete/:id - Létesítmény Törlése (TRANZAKCIÓVAL)
adminRouter.post('/facilities/delete/:id', async (request, response, next) => { // CSRF védelem globális
    const facilityId = request.params.id;
    const adminUserId = request.session.userId;
    console.log(`POST /admin/facilities/delete/${facilityId} kérés (Tranzakcióval), Admin: ${adminUserId}`);

    if (isNaN(parseInt(facilityId))) {
        return response.status(400).redirect('/admin/facilities?error=invalid_id');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction(); // <<< TRANZAKCIÓ INDÍTÁSA
        console.log(`Tranzakció indítva (facility delete ID: ${facilityId})`);

        try {
            // 1. Függőségek ellenőrzése (Erőforrások)
            // Zároljuk a sorokat? Nem feltétlen kell itt, de lehetne `FOR UPDATE`.
            const [resources] = await connection.execute(
                'SELECT id FROM resources WHERE facility_id = ? LIMIT 1',
                [facilityId]
            );

            if (resources.length > 0) {
                // Hiba: Nem törölhető, mert erőforrás kapcsolódik hozzá
                console.log(`Létesítmény (ID: ${facilityId}) nem törölhető (függő erőforrások). Rollback...`);
                await connection.rollback(); // <<< ROLLBACK
                return response.redirect('/admin/facilities?error=delete_failed_resources');
            }
            // TODO: Ellenőrizhetnénk foglalásokat is? Bár ha erőforrás nincs, foglalás sem lehet az adott létesítményhez (elvileg).
            // Ellenőrizhetnénk pl. a prices táblát is, ha nincs ON DELETE CASCADE az erőforrásokon.

            // 2. Ha nincs függőség, végrehajtjuk a törlést
            console.log(`Létesítmény (ID: ${facilityId}) törlése...`);
            const [result] = await connection.execute(
                'DELETE FROM facilities WHERE id = ?',
                [facilityId]
            );

            if (result.affectedRows === 0) {
                // Nem található ilyen ID-jú létesítmény
                console.log(`Nem található törlendő létesítmény (ID: ${facilityId}). Rollback...`);
                 await connection.rollback(); // <<< ROLLBACK
                 // Fontos a rollback itt is, ha elkezdtük a tranzakciót!
                 return response.status(404).redirect('/admin/facilities?error=not_found');
            }

            // 3. Sikeres törlés, tranzakció véglegesítése
            await connection.commit(); // <<< COMMIT
            console.log(`Létesítmény (ID: ${facilityId}) sikeresen törölve. Commit kész.`);
            response.redirect('/admin/facilities?success=deleted');

        } catch (transactionError) {
            // === HIBA A TRANZAKCIÓN BELÜL: ROLLBACK ===
            console.error(`!!! Hiba a létesítmény törlési tranzakción belül (ID: ${facilityId}):`, transactionError);
            // Fontos ellenőrizni, hogy a rollback sikeres-e, bár ritkán dob hibát
            try {
                 await connection.rollback();
                 console.log('Tranzakció visszavonva (rollback) hiba miatt.');
            } catch (rollbackError) {
                 console.error("!!! KRITIKUS HIBA: Rollback sikertelen!:", rollbackError);
                 // Itt lehet, hogy manuális beavatkozás kell az adatbázisban
            }
            throw transactionError; // Hiba továbbdobása a külső catch-nek
        }

    } catch (error) {
        // Külső catch: Elkapja a getConnection hibát vagy a tranzakcióból továbbdobott hibát
        console.error(`!!! Külső hiba a(z) ${facilityId} ID-jú létesítmény törlésekor:`, error);
        // Itt már nem kell rollback, mert vagy nem indult el a tranzakció, vagy a belső catch kezelte
        next(error); // Globális hibakezelőre bízzuk
    } finally {
        if (connection) {
             try { await connection.release(); console.log("DB kapcsolat felszabadítva (facility delete finally)."); }
             catch (e) { console.error("DB connection release error POST /admin/facilities/delete:", e); }
        }
    }
});

// --- Admin Erőforrás Kezelés ---

// GET /admin/resources - Erőforrások listázása (SZŰRŐKKEL)
adminRouter.get('/resources', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    console.log('Admin erőforrások listázása kérés érkezett, szűrők:', request.query);
    const { facility, type } = request.query; // Szűrő query paraméterek

    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Adatok lekérdezése a SZŰRŐKHÖZ
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        // DISTINCT típusok lekérdezése a szűrőhöz
        const [resourceTypesResult] = await connection.execute(
            "SELECT DISTINCT type FROM resources WHERE type IS NOT NULL AND type != '' ORDER BY type ASC"
        );
        const resourceTypes = resourceTypesResult.map(row => row.type);

        // 2. Erőforrások lekérdezése a SZŰRŐK ALAPJÁN
        let resourcesSql = `SELECT
                r.id, r.name, r.type, r.capacity,
                f.name as facility_name, f.id as facility_id
            FROM resources r
            LEFT JOIN facilities f ON r.facility_id = f.id
            WHERE 1=1 `;
        const resourcesParams = [];

        if (facility && facility !== '') {
            resourcesSql += ` AND f.id = ?`;
            resourcesParams.push(facility);
        }
        if (type && type !== '') {
            resourcesSql += ` AND r.type = ?`;
            resourcesParams.push(type);
        }
        resourcesSql += ` ORDER BY f.name ASC, r.name ASC`;

        console.log("Szűrt Erőforrások SQL:", pool.format(resourcesSql, resourcesParams)); // pool.format jobb debuggoláshoz
        const [filteredResources] = await connection.execute(resourcesSql, resourcesParams);

        // Aktív szűrők objektum az EJS-nek
        const activeFilters = { facility, type };

        response.render('admin/resources', {
            title: 'Erőforrások Kezelése',
            resources: filteredResources,     // A szűrt lista
            facilities: facilities,         // Lista a Létesítmény szűrőhöz
            resourceTypes: resourceTypes,     // Lista a Típus szűrőhöz
            activeFilters: activeFilters,     // Aktív szűrőértékek
            successMsg: request.query.success,
            errorMsg: request.query.error,
            username: request.session.username, current: 'resources',
            loggedIn: true, isAdmin: true,
            // csrfToken már a res.locals-ban van
        });

    } catch (error) {
        console.error("Hiba az erőforrások lekérdezésekor/szűrésekor az admin felülethez:", error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error GET /admin/resources:", e);} }
    }
});
// GET /admin/resources/add - Új erőforrás űrlap megjelenítése
adminRouter.get('/resources/add', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    console.log('GET /admin/resources/add kérés');
    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük az összes létesítményt a <select> dropdownhoz
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');

        response.render('admin/resource_form', {
            titleAction: 'Új Erőforrás Hozzáadása',
            resource: null,             // Nincs adat, mert újat hozunk létre
            facilities: facilities,     // <<< Átadjuk a létesítmények listáját
            formData: {},
            error: null,
            username: request.session.username, current: 'resources',
            // csrfToken már a res.locals-ban van
        });

    } catch (error) {
        console.error("Hiba az új erőforrás űrlap lekérdezésekor:", error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch(e){ console.error("DB connection release error GET /admin/resources/add:", e);} }
    }
}); 
// POST /admin/resources/add - Új erőforrás mentése
adminRouter.post('/resources/add', async (request, response, next) => { // CSRF védelem globális
    const formData = request.body;
    const { name, type, facility_id, capacity, details, image_url } = formData;
    console.log('POST /admin/resources/add kérés:', { name, type, facility_id });

    // === Validálás ===
    const errors = [];
    if (!name || name.trim() === '') { errors.push("Az erőforrás nevének megadása kötelező!"); }
    if (!type || type.trim() === '') { errors.push("Az erőforrás típusának (sportág) megadása kötelező!"); }
    if (!facility_id || facility_id === '') { errors.push("A létesítmény kiválasztása kötelező!"); }
    // Kapacitás validálása (lehet üres, de ha van, szám legyen)
    let capacityInt = capacity ? parseInt(capacity, 10) : null; // null, ha üres
     if (capacity && (isNaN(capacityInt) || capacityInt < 0)) {
         errors.push("A kapacitásnak egy nem negatív számnak kell lennie (vagy hagyd üresen).");
         capacityInt = null; // Hiba esetén is nullázzuk
     }

    if (errors.length > 0) {
        console.log("Validálási hiba új erőforrásnál:", errors[0]);
        // Hiba esetén újrarendereljük az űrlapot
        let connection;
        try {
            connection = await pool.getConnection();
            const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC'); // Újra kell a lista
            return response.status(400).render('admin/resource_form', {
                titleAction: 'Új Erőforrás Hozzáadása',
                resource: null,
                facilities: facilities,
                formData: formData,        // Visszaadjuk a bevitt adatokat
                error: errors[0],          // Hibaüzenet
                username: request.session.username, current: 'resources',
                // csrfToken már a res.locals-ban van
            });
        } catch (dbError) {
            console.error("Hiba a létesítmények újralekérésekor hiba esetén:", dbError);
            return next(dbError);
        } finally {
             if (connection) { try { await connection.release(); } catch(e){} }
        }
    }
    // === Validálás vége ===

    let connection;
    try {
        connection = await pool.getConnection();

        // Beszúrás az adatbázisba
        console.log('Erőforrás beszúrása az adatbázisba...');
        const [result] = await connection.execute(
            'INSERT INTO resources (name, type, facility_id, capacity, details, image_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())',
            [ name.trim(), type.trim(), facility_id, capacityInt, details || null, image_url || null ]
        );

        console.log('Új erőforrás sikeresen létrehozva, ID:', result.insertId);
        response.redirect('/admin/resources?success=added');

    } catch (error) {
        console.error("Hiba új erőforrás mentésekor:", error);
        // Ellenőrizzük, hogy külső kulcs megsértése történt-e (pl. nem létező facility_id)
        if (error.code === 'ER_NO_REFERENCED_ROW' || error.code === 'ER_NO_REFERENCED_ROW_2') {
             console.log("Specifikus hiba: Külső kulcs megsértése (valószínűleg facility_id).");
             // Újrarenderelés specifikus hibaüzenettel
             let facilitiesConnection;
             try {
                 facilitiesConnection = await pool.getConnection();
                 const [facilities] = await facilitiesConnection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
                 return response.status(400).render('admin/resource_form', {
                      titleAction: 'Új Erőforrás Hozzáadása', resource: null, facilities: facilities,
                      formData: formData, error: 'Hiba: A kiválasztott létesítmény nem létezik!',
                      username: request.session.username, current: 'resources',
                      // csrfToken már a res.locals-ban van
                  });
             } catch (fetchError) { next(fetchError); } // Ha a létesítmények lekérése is hibát dob
             finally { if (facilitiesConnection) { try { await facilitiesConnection.release(); } catch(e){} } }
        } else {
             // Ha más típusú hiba történt, továbbadjuk a globális hibakezelőnek
             next(error);
        }
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error POST /admin/resources/add:", e);} }
    }
});
// GET /admin/resources/edit/:id - Erőforrás szerkesztő űrlap megjelenítése
adminRouter.get('/resources/edit/:id', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    const resourceId = request.params.id;
    console.log(`GET /admin/resources/edit/${resourceId} kérés`);

    if (isNaN(parseInt(resourceId))) { return next(); } // Érvénytelen ID -> 404

    let connection;
    try {
        connection = await pool.getConnection();
        // 1. Lekérdezzük a szerkesztendő erőforrást
        const [resources] = await connection.execute(
            'SELECT * FROM resources WHERE id = ? LIMIT 1', // SELECT * itt is jó
            [resourceId]
        );

        if (resources.length === 0) { return next(); } // 404, ha nincs ilyen erőforrás
        const resourceToEdit = resources[0];

        // 2. Lekérdezzük az ÖSSZES létesítményt a dropdownhoz
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');

        response.render('admin/resource_form', {
            titleAction: `Erőforrás Szerkesztése: ${resourceToEdit.name}`,
            resource: resourceToEdit,   // <<< Átadjuk az erőforrás adatait
            facilities: facilities,   // <<< Átadjuk a létesítmény listát
            formData: {},               // Kezdetben a resource adatait használjuk
            error: null,
            username: request.session.username, current: 'resources',
            // csrfToken már a res.locals-ban van
        });

    } catch (error) {
        console.error(`Hiba a(z) ${resourceId} ID-jú erőforrás lekérdezésekor szerkesztéshez:`, error);
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error GET /admin/resources/edit:", e);} }
    }
});
// POST /admin/resources/edit/:id - Erőforrás frissítése
adminRouter.post('/resources/edit/:id', async (request, response, next) => { // CSRF védelem globális
    const resourceId = request.params.id;
    const formData = request.body; // Elmentjük a teljes form adatot
    const { name, type, facility_id, capacity, details, image_url } = formData;
    console.log(`POST /admin/resources/edit/${resourceId} kérés:`, { name, type, facility_id });

    if (isNaN(parseInt(resourceId))) { return response.status(400).send("Érvénytelen Erőforrás ID."); }

    // === Validálás ===
    const errors = [];
    if (!name || name.trim() === '') { errors.push("Az erőforrás nevének megadása kötelező!"); }
    if (!type || type.trim() === '') { errors.push("Az erőforrás típusának (sportág) megadása kötelező!"); }
    if (!facility_id || facility_id === '') { errors.push("A létesítmény kiválasztása kötelező!"); }
    let capacityInt = capacity ? parseInt(capacity, 10) : null;
     if (capacity && (isNaN(capacityInt) || capacityInt < 0)) {
         errors.push("A kapacitásnak egy nem negatív számnak kell lennie (vagy hagyd üresen).");
         capacityInt = null;
     }

    if (errors.length > 0) {
        console.log("Validálási hiba erőforrás szerkesztésekor:", errors[0]);
        // Hiba esetén újrarendereljük az űrlapot
        let connection;
        try {
            connection = await pool.getConnection();
            // Újra le kell kérni az adatokat a rendereléshez!
            const [resources] = await connection.execute('SELECT * FROM resources WHERE id = ? LIMIT 1', [resourceId]);
            const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
            if (resources.length === 0) { return next(); } // Közben törölték? -> 404

            return response.status(400).render('admin/resource_form', {
                 titleAction: `Erőforrás Szerkesztése: ${resources[0].name}`,
                 resource: resources[0], // Eredeti adatok kellenek
                 facilities: facilities,
                 formData: formData,     // A hibás, beküldött adatok
                 error: errors[0],
                 username: request.session.username, current: 'resources',
                 // csrfToken már a res.locals-ban van
             });
        } catch (dbError) {
            console.error("Hiba az adatok újralekérésekor szerkesztési hiba esetén:", dbError);
            return next(dbError);
        } finally {
             if (connection) { try { await connection.release(); } catch(e){} }
        }
    }
    // === Validálás vége ===

    let connection;
    try {
        connection = await pool.getConnection();
        // Adatbázis frissítése
        console.log(`Erőforrás (ID: ${resourceId}) frissítése az adatbázisban...`);
        const [result] = await connection.execute(
            `UPDATE resources SET
                name = ?, type = ?, facility_id = ?, capacity = ?, details = ?, image_url = ?, updated_at = NOW()
             WHERE id = ?`,
            [ name.trim(), type.trim(), facility_id, capacityInt, details || null, image_url || null, resourceId ]
        );

        if (result.affectedRows === 0) {
             console.log(`Nem található frissítendő erőforrás: ${resourceId}`);
             return response.status(404).redirect('/admin/resources?error=not_found');
        }
         // Ha changedRows === 0, akkor is sikeres volt, csak nem változott semmi
         console.log(`Erőforrás (ID: ${resourceId}) sikeresen frissítve. Changed rows: ${result.changedRows}`);
        response.redirect('/admin/resources?success=updated');

    } catch (error) {
        console.error(`Hiba a(z) ${resourceId} ID-jú erőforrás frissítésekor:`, error);

        // Ellenőrizzük, hogy külső kulcs megsértése történt-e
        if (error.code === 'ER_NO_REFERENCED_ROW' || error.code === 'ER_NO_REFERENCED_ROW_2') {
            console.log("FK hiba erőforrás szerkesztéskor (valószínűleg facility_id).");
            // Hiba esetén újrarendereljük az űrlapot specifikus hibaüzenettel
            let connectionRender; // Új kapcsolat a rendereléshez szükséges adatok lekéréséhez
            try {
                connectionRender = await pool.getConnection();
                // Le kell kérni az eredeti erőforrás adatait és a létesítmény listát
                const [resources] = await connectionRender.execute('SELECT * FROM resources WHERE id = ? LIMIT 1', [resourceId]);
                const [facilities] = await connectionRender.execute('SELECT id, name FROM facilities ORDER BY name ASC');

                if (resources.length === 0) {
                    // Ha az eredeti erőforrás időközben eltűnt, akkor 404
                    return next();
                }

                // Most már renderelhetünk hibaüzenettel
                return response.status(400).render('admin/resource_form', { // 400 Bad Request, mert a küldött adat (facility_id) volt rossz
                    titleAction: `Erőforrás Szerkesztése: ${resources[0].name}`,
                    resource: resources[0], // Eredeti adat
                    facilities: facilities, // Újra lekérdezett lista
                    formData: formData,     // Eredeti, hibás űrlap adatok
                    error: 'Hiba: A kiválasztott létesítmény nem létezik vagy érvénytelen.', // Specifikus hibaüzenet
                    username: request.session.username, current: 'resources',
                    // csrfToken már a res.locals-ban van
                });
            } catch (renderError) {
                // Ha a rendereléshez szükséges adatok lekérése is hibát dob
                console.error("Hiba az adatok újralekérésekor FK hiba után:", renderError);
                return next(renderError); // Továbbadjuk a globális hibakezelőnek
            } finally {
                if (connectionRender) { try { await connectionRender.release(); } catch(e){} }
            }
        } else {
            // Ha más típusú adatbázis hiba történt, továbbadjuk a globális hibakezelőnek
            next(error);
        }
    } finally { // <--- Ez a finally a fő try-catch blokkhoz tartozik
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error POST /admin/resources/edit:", e); } }
    }
});
// POST /admin/resources/delete/:id - Erőforrás Törlése (TRANZAKCIÓVAL)
adminRouter.post('/resources/delete/:id', async (request, response, next) => { // CSRF védelem globális
    const resourceId = request.params.id;
    const adminUserId = request.session.userId;
    console.log(`POST /admin/resources/delete/${resourceId} kérés (Tranzakcióval), Admin: ${adminUserId}`);

    if (isNaN(parseInt(resourceId))) {
        return response.status(400).redirect('/admin/resources?error=invalid_id');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction(); // <<< TRANZAKCIÓ INDÍTÁSA
        console.log(`Tranzakció indítva (resource delete ID: ${resourceId})`);

        try {
            // 1. Függőségek ellenőrzése (Aktív/Jövőbeli Foglalások)
            console.log(`Függő foglalások keresése: ${resourceId}`);
            const [bookings] = await connection.execute(
                `SELECT id FROM bookings
                 WHERE resource_id = ?
                   AND status != 'cancelled'
                   AND end_time > NOW()
                 LIMIT 1 FOR UPDATE`, // Zároljuk a releváns foglalásokat (gap lock)
                [resourceId]
            );

            if (bookings.length > 0) {
                console.log(`Erőforrás (ID: ${resourceId}) nem törölhető (aktív/jövőbeli foglalás: ID ${bookings[0].id}). Rollback...`);
                await connection.rollback(); // <<< ROLLBACK
                return response.redirect('/admin/resources?error=delete_failed_bookings');
            }

            // 2. Ha nincs aktív foglalás függőség, töröljük az erőforrást
            // Itt feltételezzük, hogy a 'prices' táblában az FK-nál ON DELETE CASCADE van,
            // ami automatikusan törli a kapcsolódó árakat. Ha nem, akkor itt kellene törölni őket:
            // await connection.execute('DELETE FROM prices WHERE resource_id = ?', [resourceId]);
            console.log(`Erőforrás (ID: ${resourceId}) törlése...`);
            const [result] = await connection.execute(
                'DELETE FROM resources WHERE id = ?',
                [resourceId]
            );

            if (result.affectedRows === 0) {
                console.log(`Nem található törlendő erőforrás (ID: ${resourceId}). Rollback...`);
                 await connection.rollback(); // <<< ROLLBACK
                 return response.status(404).redirect('/admin/resources?error=not_found');
            }

            // 3. Sikeres törlés, tranzakció véglegesítése
            await connection.commit(); // <<< COMMIT
            console.log(`Erőforrás (ID: ${resourceId}) sikeresen törölve. Commit kész.`);
            response.redirect('/admin/resources?success=deleted');

        } catch (transactionError) {
            // === HIBA A TRANZAKCIÓN BELÜL: ROLLBACK ===
            console.error(`!!! Hiba az erőforrás törlési tranzakción belül (ID: ${resourceId}):`, transactionError);
            try {
                 await connection.rollback();
                 console.log('Tranzakció visszavonva (rollback) hiba miatt.');
            } catch (rollbackError) {
                 console.error("!!! KRITIKUS HIBA: Rollback sikertelen erőforrás törlésnél!:", rollbackError);
            }
            throw transactionError; // Hiba továbbdobása
        }

    } catch (error) {
        // Külső catch
        console.error(`!!! Külső hiba a(z) ${resourceId} ID-jú erőforrás törlésekor:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) {
             try { await connection.release(); console.log("DB kapcsolat felszabadítva (resource delete finally)."); }
             catch (e) { console.error("DB connection release error POST /admin/resources/delete:", e); }
        }
    }
});

// --- Admin Hír Kezelés ---

// GET /admin/news - Hírek listázása
adminRouter.get('/news', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    console.log('Admin hírek listázása kérés érkezett.');
    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a híreket, legfrissebb elöl (publish_date is kellhet a sorrendhez)
        const [newsItems] = await connection.execute(
            'SELECT id, title, slug, image_url, is_published, created_at, publish_date FROM news ORDER BY publish_date DESC, id DESC'
            // Limit nélkül lekérjük az összeset egyelőre
        );

        response.render('admin/news', {
            newsItems: newsItems,
            successMsg: request.query.success,
            errorMsg: request.query.error,
            username: request.session.username, // Partialhoz
            current: 'news',                   // Partialhoz
            loggedIn: true, isAdmin: true,
            // csrfToken már a res.locals-ban van
       });

    } catch (error) {
        console.error("Hiba a hírek lekérdezésekor az admin felülethez:", error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) {
             try { await connection.release(); }
             catch (e) { console.error("DB connection release error GET /admin/news:", e); }
        }
    }
});
// GET /admin/news - Hírek listázása
adminRouter.get('/news', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    console.log('Admin hírek listázása kérés érkezett.');
    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a híreket, legfrissebb elöl (publish_date is kellhet a sorrendhez)
        const [newsItems] = await connection.execute(
            'SELECT id, title, slug, image_url, is_published, created_at, publish_date FROM news ORDER BY publish_date DESC, id DESC'
            // Limit nélkül lekérjük az összeset egyelőre
        );

        response.render('admin/news', {
            newsItems: newsItems,
            successMsg: request.query.success,
            errorMsg: request.query.error,
            username: request.session.username, // Partialhoz
            current: 'news',                   // Partialhoz
            loggedIn: true, isAdmin: true,
            // csrfToken már a res.locals-ban van
       });

    } catch (error) {
        console.error("Hiba a hírek lekérdezésekor az admin felülethez:", error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) {
             try { await connection.release(); }
             catch (e) { console.error("DB connection release error GET /admin/news:", e); }
        }
    }
});
// POST /admin/news/add - Új hír mentése
adminRouter.post('/news/add', async (request, response, next) => { // CSRF védelem globális
    const formData = request.body;
    let { title, slug, excerpt, content, image_url, publish_date, is_published } = formData;
    const author_id = request.session.userId; // Bejelentkezett felhasználó ID-ja
    // A checkbox értéke '1' vagy undefined/null lehet, ezt alakítjuk 0/1-re
    const isPublishedFlag = formData.is_published === '1' ? 1 : 0;
    console.log('POST /admin/news/add kérés:', { title, slug, isPublishedFlag });

    // Validálás
    const errors = [];
    if (!title || title.trim() === '') { errors.push('A Cím megadása kötelező!'); }
    if (!content || content.trim() === '') { errors.push('A Tartalom megadása kötelező!'); }

    // Slug generálás/validálás
    let finalSlug = slug ? slugify(slug, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g }) : '';
    if (finalSlug === '' && title) { // Csak akkor generáljunk névbol, ha van név
        finalSlug = slugify(title, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g });
    }
    // Ha még mindig üres (pl. csak speciális karakterek voltak a címben), generáljunk egyedit
    if (!finalSlug) { finalSlug = `hir-${Date.now()}`; }
    const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    if (!slugRegex.test(finalSlug)) {
        // Ha a generált slug sem valid (ritka eset), adjunk hibát, vagy javítsuk
        errors.push('Az URL slug formátuma érvénytelen.');
        // Alternatíva: finalSlug = finalSlug.replace(/[^a-z0-9-]+/g, ''); // További tisztítás
    }

    // Publish date kezelése (ha üres, legyen a mostani időpont)
    let finalPublishDate = publish_date ? new Date(publish_date) : new Date();
    if (isNaN(finalPublishDate.getTime())) { // Ha a megadott dátum érvénytelen
        errors.push("A publikálási dátum formátuma érvénytelen.");
        finalPublishDate = new Date(); // Visszaállunk a mostanira
    }

    // HTML Tartalom Szanitizálása
    let cleanContent = content || ''; // Legyen üres string, ha nincs tartalom
    if (cleanContent) {
         console.log("Tartalom szanitizálása mentés előtt...");
         // sanitizeOptions feltételezi, hogy létezik ebben a scope-ban (index.js elején definiáltuk)
         cleanContent = sanitizeHtml(cleanContent, sanitizeOptions);
         console.log("Tisztított tartalom hossza:", cleanContent.length);
    }

    if (errors.length > 0) {
         console.log("Validálási hiba új hírnél:", errors[0]);
         // Hiba esetén renderelés
         return response.status(400).render('admin/news_form', {
              titleAction: 'Új Hír Hozzáadása', newsItem: null, formData: formData, error: errors[0],
              username: request.session.username, current: 'news',
              // csrfToken már a res.locals-ban van
          });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        // Slug Egyediség Ellenőrzés
        const [existingSlug] = await connection.execute('SELECT id FROM news WHERE slug = ? LIMIT 1', [finalSlug]);
        if (existingSlug.length > 0) {
            console.log("Hiba: A slug már foglalt:", finalSlug);
            return response.status(409).render('admin/news_form', {
                 titleAction: 'Új Hír Hozzáadása', newsItem: null, formData: formData,
                 error: 'Ez az URL slug már foglalt, válassz másikat!',
                 username: request.session.username, current: 'news',
                 // csrfToken már a res.locals-ban van
             });
        }

        // Beszúrás a TISZTÍTOTT tartalommal és kezelt dátummal
        const sql = `INSERT INTO news
                        (title, slug, excerpt, content, image_url, publish_date, author_id, is_published, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`;
        const params = [
            title.trim(), finalSlug, excerpt || null, cleanContent, image_url || null,
            finalPublishDate, author_id, isPublishedFlag
        ];
        const [result] = await connection.execute(sql, params);
        console.log('Új hír sikeresen létrehozva, ID:', result.insertId);
        response.redirect('/admin/news?success=news_added');

    } catch (error) {
        console.error("!!! Hiba történt új hír létrehozása közben:", error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error('DB connection release error POST /admin/news/add:', e);}}
    }
}); 
// GET /admin/news/edit/:id - Szerkesztő űrlap megjelenítése
adminRouter.get('/news/edit/:id', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    const newsId = request.params.id;
    console.log(`GET /admin/news/edit/${newsId} kérés`);

    if (isNaN(parseInt(newsId))) { return next(); } // 404

    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a hírt ID alapján (minden adat kell)
        const [newsItems] = await connection.execute('SELECT * FROM news WHERE id = ? LIMIT 1', [newsId]);

        if (newsItems.length === 0) { return next(); } // 404

        response.render('admin/news_form', {
            titleAction: `Hír Szerkesztése: ${newsItems[0].title}`,
            newsItem: newsItems[0], // Átadjuk a hír adatait
            formData: {},           // Kezdetben a newsItem adatait használjuk
            error: null,
            username: request.session.username, // Partialhoz
            current: 'news',                    // Partialhoz
            // csrfToken már a res.locals-ban van
        });
    } catch (error) {
        console.error(`Hiba a(z) ${newsId} ID-jú hír lekérdezésekor szerkesztéshez:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error('DB connection release error GET /admin/news/edit:', e);} }
    }
});
// POST /admin/news/edit/:id - Hír frissítése
adminRouter.post('/news/edit/:id', async (request, response, next) => { // CSRF védelem globális
    const newsId = request.params.id;
    const formData = request.body;
    let { title, slug, excerpt, content, image_url, publish_date, is_published } = formData;
    const isPublishedFlag = formData.is_published === '1' ? 1 : 0;
    // Az author_id-t általában nem frissítjük szerkesztéskor, de ha kellene:
    // const author_id = request.session.userId;

    console.log(`POST /admin/news/edit/${newsId} kérés`, { title, slug, isPublishedFlag });

    if (isNaN(parseInt(newsId))) { return response.status(400).send("Érvénytelen Hír ID."); }

    // Validálás
    const errors = [];
    if (!title || title.trim() === '') { errors.push('A Cím megadása kötelező!'); }
    if (!content || content.trim() === '') { errors.push('A Tartalom megadása kötelező!'); }

    // Slug generálás/validálás
    let finalSlug = slug ? slugify(slug, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g }) : '';
    if (finalSlug === '' && title) { finalSlug = slugify(title, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g }); }
    if (!finalSlug) { finalSlug = `hir-${newsId}-${Date.now()}`; } // Egyedi slug, ha másképp nem megy
    const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    if (!slugRegex.test(finalSlug)) { errors.push('Az URL slug formátuma érvénytelen.'); }

    // Publish date kezelése
    let finalPublishDate = publish_date ? new Date(publish_date) : new Date(); // Ha nincs megadva, most
    if (isNaN(finalPublishDate.getTime())) {
        errors.push("A publikálási dátum formátuma érvénytelen.");
        finalPublishDate = new Date();
    }

    // HTML Tartalom Szanitizálása
    let cleanContent = content || '';
    if (cleanContent) { cleanContent = sanitizeHtml(cleanContent, sanitizeOptions); }

    if (errors.length > 0) {
        console.log("Validálási hiba hír szerkesztésekor:", errors[0]);
        // Hiba esetén újrarendereléshez le kell kérni az eredeti hírt!
        let connectionRender; let originalNewsItem = null;
        try {
            connectionRender = await pool.getConnection();
            const [newsItems] = await connectionRender.execute('SELECT * FROM news WHERE id = ? LIMIT 1', [newsId]);
            if (newsItems.length > 0) originalNewsItem = newsItems[0]; else return next(); // 404
            return response.status(400).render('admin/news_form', {
                 titleAction: `Hír Szerkesztése: ${originalNewsItem.title}`,
                 newsItem: originalNewsItem, formData: formData, error: errors[0],
                 username: request.session.username, current: 'news',
                 // csrfToken már a res.locals-ban van
             });
        } catch(dbError){ return next(dbError); }
        finally { if (connectionRender) { try { await connectionRender.release(); } catch(e){} } }
    }
    // Validálás vége

    let connection;
    try {
        connection = await pool.getConnection();
        // Slug Egyediség Ellenőrzés (kivéve saját magát!)
        const [existingSlug] = await connection.execute('SELECT id FROM news WHERE slug = ? AND id != ? LIMIT 1', [finalSlug, newsId]);
        if (existingSlug.length > 0) {
            console.log("Slug ütközés hír szerkesztésekor.");
            // Hiba esetén újrarendereléshez le kell kérni az eredeti hírt!
             let newsDataForRender = null;
             const [newsItems] = await connection.execute('SELECT * FROM news WHERE id = ? LIMIT 1', [newsId]);
             if (newsItems.length > 0) newsDataForRender = newsItems[0]; else return next(); // 404

             return response.status(409).render('admin/news_form', {
                  titleAction: `Hír Szerkesztése: ${newsDataForRender.title}`,
                  newsItem: newsDataForRender, formData: formData,
                  error: 'Ez az URL slug már foglalt egy másik hírnél!',
                  username: request.session.username, current: 'news',
                  // csrfToken már a res.locals-ban van
              });
        }

        // Adatbázis frissítése TISZTÍTOTT tartalommal
        console.log(`Hír (ID: ${newsId}) frissítése...`);
        const sql = `UPDATE news SET
                        title = ?, slug = ?, excerpt = ?, content = ?, image_url = ?,
                        publish_date = ?, is_published = ?, updated_at = NOW()
                     WHERE id = ?`;
        const params = [
            title.trim(), finalSlug, excerpt || null, cleanContent, image_url || null,
            finalPublishDate, isPublishedFlag, newsId
            // author_id-t nem frissítjük
        ];
        const [result] = await connection.execute(sql, params);

        if (result.affectedRows === 0) {
            // Nem valószínű, ha a GET sikeres volt, de kezeljük
             return response.status(404).redirect('/admin/news?error=not_found');
        }
         console.log(`Hír (ID: ${newsId}) sikeresen frissítve. Changed rows: ${result.changedRows}`);
        response.redirect('/admin/news?success=news_updated');

    } catch (error) {
        console.error(`Hiba a(z) ${newsId} ID-jú hír frissítésekor:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error('DB connection release error POST /admin/news/edit:', e);} }
    }
});
// POST /admin/news/delete/:id - Hír Törlése
adminRouter.post('/news/delete/:id', async (request, response, next) => { // CSRF védelem globális
    const newsId = request.params.id;
    console.log(`POST /admin/news/delete/${newsId} kérés`);

    if (isNaN(parseInt(newsId))) {
         return response.status(400).redirect('/admin/news?error=invalid_id');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        // Itt sincs szükség tranzakcióra, hacsak nincs más kapcsolódó tábla
        const [result] = await connection.execute( 'DELETE FROM news WHERE id = ?', [newsId] );

        if (result.affectedRows > 0) {
            console.log(`Hír (ID: ${newsId}) sikeresen törölve.`);
            response.redirect('/admin/news?success=news_deleted');
        } else {
            console.log(`Nem található törlendő hír (ID: ${newsId}).`);
            response.status(404).redirect('/admin/news?error=delete_not_found');
        }
    } catch (error) {
        console.error(`Hiba a(z) ${newsId} hír törlésekor:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error('DB connection release error POST /admin/news/delete:', e);} }
    }
});


//! === FŐ (PUBLIKUS ÉS API) ROUTER BEÁLLÍTÁSA ÉS ÚTVONALAI ===
// ============================================================

// ----- Authentikációs útvonalak importálása és használata -----
const authRoutes = require('./routes/authRoutes');
router.use('/', authRoutes); // Beillesztjük az auth útvonalakat a fő routerbe
// Az auth útvonalak (pl. /bejelentkezes) mostantól a routes/authRoutes.js-ben vannak definiálva
// és a controllers/authController.js-ben kezelve.

// ----- ITT MARADNAK A TÖBBI, MÉG KI NEM SZERVEZETT FŐ ÉS API ÚTVONAL -----

// GET / - Főoldal (Dinamikus EJS)
router.get('/', async (request, response, next) => {
    console.log("GET / (főoldal) kérés érkezett");
    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a létesítményeket a rácshoz/kártyákhoz
        const [facilities] = await connection.execute(
            'SELECT id, name, slug, address, image_url FROM facilities ORDER BY name ASC'
        );

        // Adatok átadása a nézetnek (main/index.ejs)
        response.render('main/index', {
            title: 'Kezdőlap',              // Főoldal címe
            currentPage: 'index',           // Navigációhoz (opcionális)
            facilities: facilities,         // Átadjuk a létesítményeket
            // csrfToken már a res.locals-ban van
            loggedIn: !!request.session.userId,
            username: request.session.username || null,
            isAdmin: !!request.session.isAdmin
        });

    } catch (error) {
        console.error("Hiba a főoldal adatainak lekérdezésekor:", error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch(e) { console.error("DB connection release error GET /:", e); } }
    }
});
// GET /partnereink - Partnereink oldal (EJS)
router.get('/partnereink', (request, response) => { // Nincs async/DB, nem kell next (hacsak nincs hiba)
    console.log("GET /partnereink kérés érkezett");
    // Adatok átadása a nézetnek (main/partnereink.ejs)
    response.render('main/partnereink', {
        title: 'Partnereink',
        currentPage: 'partnereink', // Navigációhoz
        // csrfToken már a res.locals-ban van
        loggedIn: !!request.session.userId,
        username: request.session.username || null,
        isAdmin: !!request.session.isAdmin
    });
});
// GET /rolunk - Rólunk oldal (EJS)
router.get('/rolunk', (request, response) => { // Nincs async/DB, nem kell next
    console.log("GET /rolunk kérés érkezett");
     // Adatok átadása a nézetnek (main/rolunk.ejs)
    response.render('main/rolunk', {
        title: 'Rólunk',
        currentPage: 'rolunk', // Navigációhoz
        // csrfToken már a res.locals-ban van
        loggedIn: !!request.session.userId,
        username: request.session.username || null,
        isAdmin: !!request.session.isAdmin
    });
});
// GET /kapcsolat - Kapcsolat oldal (most már EJS)
router.get('/kapcsolat', (request, response) => { // Nincs async/DB, nem kell next
    console.log("GET /kapcsolat kérés érkezett");
    // Adatok átadása a nézetnek (main/kapcsolat.ejs)
   response.render('main/kapcsolat', {
        title: 'Kapcsolat',
        currentPage: 'kapcsolat', // Navigációhoz
        message: request.query.message || null, // Üzenet a query stringből (pl. sikeres küldés után)
        // csrfToken már a res.locals-ban van (az űrlaphoz kell)
        loggedIn: !!request.session.userId,
        username: request.session.username || null,
        isAdmin: !!request.session.isAdmin
   });
});
// POST /urlap-feldolgozas - Kapcsolat Űrlap Feldolgozása (Redirecttel)
router.post('/urlap-feldolgozas', async (request, response, next) => { // CSRF védelem globális
    // CSRF token ellenőrzés itt automatikusan megtörténik a globális middleware miatt

    if (!request.body) {
        // Alapvető hiba, valami gond van a body-parserrel?
        console.error("Hiba: request.body undefined a /urlap-feldolgozas POST útvonalon.");
        return response.status(500).redirect('/kapcsolat?message=' + encodeURIComponent('Szerverhiba történt.'));
    }
    const { name, email, phone, subject, message, privacy } = request.body;
    console.log('Kapcsolatfelvételi űrlap adatai fogadva:', { name, email, phone, subject });

    // === Validálás ===
    const errors = [];
    if (!name || name.trim() === '') { errors.push('A név megadása kötelező!'); }
    // Validator modul használata (feltételezve, hogy be van töltve az index.js elején)
    if (!email || !validator.isEmail(email)) { errors.push('Érvényes email cím megadása kötelező!'); }
    if (!subject || subject.trim() === '') { errors.push('A tárgy megadása kötelező!'); }
    if (!message || message.trim() === '') { errors.push('Az üzenet megadása kötelező!'); }
    if (!privacy || privacy !== 'accepted') { errors.push('Az adatvédelmi tájékoztató elfogadása kötelező!'); }

    if (errors.length > 0) {
        console.log("Kapcsolati űrlap validációs hiba:", errors[0]);
        // Hiba esetén visszairányítás hibaüzenettel
        // Ideálisabb lenne az űrlapot újrarenderelni a bevitt adatokkal, de a redirect egyszerűbb.
        return response.status(400).redirect('/kapcsolat?message=' + encodeURIComponent(errors[0]));
    }
    // === Validálás vége ===

    // Email küldése (Ethereal teszt - változatlanul hagyhatjuk, vagy cserélheted élesre)
    // Nodemailer modul és beállítások kellenek (index.js elejéről vagy configból)
    console.log('Teszt kapcsolatfelvételi email összeállítása és küldése...');
    try {
        // Létrehozunk egy ideiglenes teszt fiókot MINDEN kérésnél Ethereal esetén
        let testAccount = await nodemailer.createTestAccount();
        console.log('Ethereal teszt fiók (Kapcsolat):', testAccount.user, testAccount.pass);

        // Létrehozzuk a transportert a teszt fiókhoz
        let transporter = nodemailer.createTransport({
            host: "smtp.ethereal.email",
            port: 587,
            secure: false, // true for 465, false for other ports
            auth: {
                user: testAccount.user, // generált SMTP felhasználó
                pass: testAccount.pass, // generált SMTP jelszó
            },
            tls: { rejectUnauthorized: false } // Teszteléshez kellhet
        });

        // Email opciók
        const adminEmail = process.env.ADMIN_EMAIL || "admin@example.com"; // Cél email cím .env-ből vagy default
        const senderName = process.env.MAIL_SENDER_NAME || "Weboldal Kapcsolat Űrlap";
        const senderAddress = process.env.MAIL_SENDER_ADDRESS || "form@example.com";

        let mailOptions = {
            from: `"${senderName}" <${senderAddress}>`,
            to: adminEmail, // Ide megy az üzenet
            replyTo: email, // Hogy az admin közvetlenül válaszolhasson a felhasználónak
            subject: `Kapcsolatfelvétel weboldalról: ${subject}`,
            text: `Új üzenet érkezett a weboldal kapcsolatfelvételi űrlapjáról:\n\nNév: ${name}\nEmail: ${email}\nTelefon: ${phone || '-'}\n\nTárgy: ${subject}\n\nÜzenet:\n${message}\n\nAdatvédelmi elfogadva: igen`,
            html: `<h2>Új üzenet a weboldalról</h2>
                   <p><strong>Név:</strong> ${sanitizeHtml(name)}</p>
                   <p><strong>Email:</strong> <a href="mailto:${sanitizeHtml(email)}">${sanitizeHtml(email)}</a></p>
                   <p><strong>Telefon:</strong> ${sanitizeHtml(phone || 'Nincs megadva')}</p>
                   <hr>
                   <p><strong>Tárgy:</strong> ${sanitizeHtml(subject)}</p>
                   <p><strong>Üzenet:</strong></p>
                   <p>${sanitizeHtml(message.replace(/\n/g, '<br>'))}</p> {/* Sortörések HTML-re cserélése */}
                   <hr>
                   <p><small>Az adatvédelmi tájékoztatót elfogadta.</small></p>`
        };

        // Email küldése
        let info = await transporter.sendMail(mailOptions);
        console.log("Teszt kapcsolatfelvételi üzenet elküldve: %s", info.messageId);
        console.log("Előnézeti URL: %s", nodemailer.getTestMessageUrl(info));
        console.log("------------------------------------------------------");
        console.log("FONTOS: Nyisd meg a fenti 'Előnézeti URL'-t a böngésződben, hogy lásd a teszt emailt!");
        console.log("------------------------------------------------------");

        // Sikeres válasz helyett átirányítás
        const successMessage = `Köszönjük megkeresését, ${sanitizeHtml(name)}! Hamarosan felvesszük Önnel a kapcsolatot. (Teszt email elküldve)`;
        response.redirect('/kapcsolat?message=' + encodeURIComponent(successMessage));

    } catch (error) {
        console.error('Hiba a kapcsolatfelvételi email küldésekor:', error);
        // Hiba esetén átirányítás hibaüzenettel vagy globális hiba kezelése
        // response.status(500).redirect('/kapcsolat?message=' + encodeURIComponent('Hiba történt az üzenet elküldése során.'));
        next(error); // Jobb a globális hibakezelőre bízni
    }
});
// GET /sporttelepeink - Sporttelepeink oldal (Dinamikus EJS)
router.get('/sporttelepeink', async (request, response, next) => {
    console.log("GET /sporttelepeink kérés érkezett");
    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a létesítményeket, amik a kártyákhoz kellenek
        const [facilities] = await connection.execute(
            'SELECT id, name, slug, address, image_url FROM facilities ORDER BY name ASC'
        );

        // Adatok átadása a nézetnek (main/sporttelepeink.ejs)
        response.render('main/sporttelepeink', {
            title: 'Sporttelepeink',
            currentPage: 'sporttelepeink', // Navigációhoz
            facilities: facilities,        // <<< Átadjuk a létesítmények listáját!
            // csrfToken már a res.locals-ban van
            loggedIn: !!request.session.userId,
            username: request.session.username || null,
            isAdmin: !!request.session.isAdmin
        });

    } catch (error) {
        console.error("Hiba a sporttelepeink oldal adatainak lekérdezésekor:", error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch(e) { console.error("DB connection release error GET /sporttelepeink:", e);} }
    }
});
// GET /sporttelep/:slug - Dinamikus Sporttelep Részletező Oldal
router.get('/sporttelep/:slug', async (request, response, next) => {
    const facilitySlug = request.params.slug;
    console.log(`GET /sporttelep/${facilitySlug} kérés érkezett`);

    if (!facilitySlug) { return next(); } // Ha nincs slug, 404

    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a létesítményt a slug alapján (minden adat kellhet)
        const [facilities] = await connection.execute(
            'SELECT * FROM facilities WHERE slug = ? LIMIT 1',
            [facilitySlug]
        );

        if (facilities.length === 0) {
            console.log(`Sporttelep nem található: ${facilitySlug}`);
            return next(); // 404 kezelőre bízzuk
        }
        const facilityData = facilities[0];

        // Rendereljük az általános sablont az adott létesítmény adataival (main/sporttelep_reszletek.ejs)
        response.render('main/sporttelep_reszletek', {
            title: facilityData.name,      // Dinamikus cím
            currentPage: 'sporttelepeink', // Navigációhoz
            facility: facilityData,        // <<< Átadjuk a létesítmény adatait!
            // csrfToken már a res.locals-ban van
            loggedIn: !!request.session.userId,
            username: request.session.username || null,
            isAdmin: !!request.session.isAdmin
        });

    } catch (error) {
        console.error(`Hiba a(z) ${facilitySlug} slugú sporttelep lekérdezésekor:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error GET /sporttelep/:slug:", e);} }
    }
});
// GET /sporttelep/:slug/info - Dinamikus Sporttelep További Infó Oldal
router.get('/sporttelep/:slug/info', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    const facilitySlug = request.params.slug;
    console.log(`GET /sporttelep/${facilitySlug}/info kérés érkezett`);

    if (!facilitySlug) { return next(); } // 404

    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a létesítmény alap adatait + az új tartalmi mezőket is
        // Fontos, hogy ezek az oszlopok (house_rules_url, events_info stb.) létezzenek a DB-ben!
        const [facilities] = await connection.execute(
            'SELECT id, name, slug, house_rules_url, events_info, services_info, courses_info FROM facilities WHERE slug = ? LIMIT 1',
            [facilitySlug]
        );

        if (facilities.length === 0) { return next(); } // 404
        const facilityData = facilities[0];

        // Rendereljük az általános info sablont (main/sporttelep_info.ejs)
        response.render('main/sporttelep_info', {
            title: `Infó - ${facilityData.name}`,
            currentPage: 'sporttelepeink',
            facility: facilityData,      // Átadjuk a létesítmény releváns adatait
            // csrfToken már a res.locals-ban van
            loggedIn: !!request.session.userId,
            username: request.session.username || null,
            isAdmin: !!request.session.isAdmin
            // A tartalmat (events_info, services_info stb.) az EJS sablon jeleníti meg
        });

    } catch (error) {
        console.error(`Hiba a(z) ${facilitySlug} slugú sporttelep info oldal lekérdezésekor:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error GET /sporttelep/:slug/info:", e);} }
    }
});
// GET /sporttelep/:slug/arak - Dinamikus Sporttelep Árak Oldal
router.get('/sporttelep/:slug/arak', async (request, response, next) => { // Nincs szükség CSRF-re itt
    const facilitySlug = request.params.slug;
    console.log(`GET /sporttelep/${facilitySlug}/arak kérés érkezett`);

    if (!facilitySlug) { return next(); } // 404

    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Lekérdezzük a létesítmény adatait (ID kell a szűréshez, név a címhez stb.)
        const [facilities] = await connection.execute(
            'SELECT * FROM facilities WHERE slug = ? LIMIT 1', // Kérjünk le több adatot, pl. price_notes
            [facilitySlug]
        );

        if (facilities.length === 0) { return next(); } // 404
        const facilityData = facilities[0];

        // 2. Lekérdezzük az ehhez a LÉTESÍTMÉNYHEZ tartozó erőforrások ÁRAIT
        const [prices] = await connection.execute(
            `SELECT
                p.id, p.description, p.price, p.unit, p.user_group,
                r.name as resource_name, r.type as resource_type, r.id as resource_id
             FROM prices p
             JOIN resources r ON p.resource_id = r.id
             WHERE r.facility_id = ?  -- Csak az adott létesítmény erőforrásainak árai
             ORDER BY r.name ASC, p.user_group ASC, p.description ASC`,
            [facilityData.id] // A létesítmény ID-ja alapján szűrünk
        );

        // 3. Csoportosítsuk az árakat erőforrás szerint az EJS számára
        const groupedPrices = {};
        prices.forEach(price => {
            const key = `${price.resource_name} (${price.resource_type || 'Általános'})`; // Kulcs erőforrás névvel és típussal
            if (!groupedPrices[key]) {
                groupedPrices[key] = [];
            }
            groupedPrices[key].push(price);
        });
        // Most a groupedPrices így néz ki: { 'Pálya A (Tenisz)': [ár1, ár2], 'Pálya B (Tenisz)': [ár3] }

        // Rendereljük az árak sablont (main/sporttelep_arak.ejs)
        response.render('main/sporttelep_arak', {
            title: `Árak - ${facilityData.name}`,
            currentPage: 'sporttelepeink',
            facility: facilityData,       // Létesítmény adatai (pl. price_notes megjelenítéséhez)
            groupedPrices: groupedPrices, // <<< Csoportosított árak
            // csrfToken már a res.locals-ban van (ha kellene valamiért)
            loggedIn: !!request.session.userId,
            username: request.session.username || null,
            isAdmin: !!request.session.isAdmin
        });

    } catch (error) {
        console.error(`Hiba a(z) ${facilitySlug} slugú sporttelep árak oldal lekérdezésekor:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error GET /sporttelep/:slug/arak:", e);} }
    }
// GET /sporttelep/:slug/rendezvenyek - Dinamikus Sporttelep Rendezvények Oldal
router.get('/sporttelep/:slug/rendezvenyek', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    const facilitySlug = request.params.slug;
    console.log(`GET /sporttelep/${facilitySlug}/rendezvenyek kérés érkezett`);

    if (!facilitySlug) { return next(); } // 404

    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a létesítmény alap adatait (név, slug elég a címhez és linkekhez)
        // De lekérdezhetnénk az 'events_info' mezőt is, ha az tartalmazza a tartalmat.
        const [facilities] = await connection.execute(
            'SELECT id, name, slug, events_info FROM facilities WHERE slug = ? LIMIT 1', // events_info hozzáadva
            [facilitySlug]
        );

        if (facilities.length === 0) { return next(); } // 404
        const facilityData = facilities[0];

        // Rendereljük az általános rendezvények sablont (main/sporttelep_rendezvenyek.ejs)
        response.render('main/sporttelep_rendezvenyek', {
            title: `Rendezvények - ${facilityData.name}`,
            currentPage: 'sporttelepeink',
            facility: facilityData, // Átadjuk a létesítmény adatait (events_info is)
            // csrfToken már a res.locals-ban van
            loggedIn: !!request.session.userId,
            username: request.session.username || null,
            isAdmin: !!request.session.isAdmin
            // A TARTALMAT AZ EJS SABLONNAK KELL MEGJELENÍTENIE (pl. facility.events_info alapján)
        });

    } catch (error) {
        console.error(`Hiba a(z) ${facilitySlug} slugú sporttelep rendezvények oldal lekérdezésekor:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error GET /sporttelep/:slug/rendezvenyek:", e);} }
    }
});
// GET /sporttelep/:slug/palyak - Dinamikus Sporttelep Pályák Oldal
router.get('/sporttelep/:slug/palyak', async (request, response, next) => { // csrfProtection eltávolítva GET-ről
    const facilitySlug = request.params.slug;
    console.log(`GET /sporttelep/${facilitySlug}/palyak kérés érkezett`);

    if (!facilitySlug) { return next(); } // 404

    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Lekérdezzük a létesítmény alap adatait (ID kell a szűréshez, név a címhez, házirend URL)
        const [facilities] = await connection.execute(
            'SELECT id, name, slug, house_rules_url FROM facilities WHERE slug = ? LIMIT 1',
            [facilitySlug]
        );

        if (facilities.length === 0) { return next(); } // 404
        const facilityData = facilities[0];

        // 2. Lekérdezzük az ehhez a létesítményhez tartozó erőforrásokat (pályákat)
        const [resources] = await connection.execute(
            'SELECT id, name, type, capacity, details, image_url FROM resources WHERE facility_id = ? ORDER BY name ASC',
            [facilityData.id] // A létesítmény ID-ja alapján
        );

        // Rendereljük a pályák sablont (main/sporttelep_palyak.ejs)
        response.render('main/sporttelep_palyak', {
            title: `Sportpályák - ${facilityData.name}`,
            currentPage: 'sporttelepeink',
            facility: facilityData,      // Létesítmény adatai (név, slug, házirend URL)
            resources: resources,        // <<< ÁTADJUK AZ ERŐFORRÁSOK LISTÁJÁT!
            // csrfToken már a res.locals-ban van
            loggedIn: !!request.session.userId,
            username: request.session.username || null,
            isAdmin: !!request.session.isAdmin
        });

    } catch (error) {
        console.error(`Hiba a(z) ${facilitySlug} slugú sporttelep pályák oldal lekérdezésekor:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { console.error("DB connection release error GET /sporttelep/:slug/palyak:", e);} }
    }
});
// GET /hirek - Hírek listázása (LAPOZÁSSAL)
router.get('/hirek', async (request, response, next) => {
    console.log("GET /hirek kérés érkezett (dinamikus, lapozással)", request.query);

    // Lapozás paraméterei
    const page = parseInt(request.query.page) || 1; // Aktuális oldal (query stringből), alapértelmezett: 1
    const itemsPerPage = 5; // Hány hír legyen egy oldalon (ezt is lehetne configból)
    const offset = (page - 1) * itemsPerPage; // Eltolás kiszámítása

    let connection;
    try {
        connection = await pool.getConnection();

        // 1. Összes publikált hír számának lekérdezése (a lapozóhoz)
        const countSql = `SELECT COUNT(*) as total FROM news WHERE is_published = 1 AND publish_date <= NOW()`;
        const [totalResult] = await connection.execute(countSql);
        const totalItems = totalResult[0].total;
        const totalPages = Math.ceil(totalItems / itemsPerPage);

        // Oldalszám validálása (ha túl nagy vagy túl kicsi)
        if (page > totalPages && totalPages > 0) {
            console.log(`Lapozás: Túl nagy oldalszám (${page}), átirányítás az utolsóra (${totalPages}).`);
            return response.redirect(`/hirek?page=${totalPages}`);
        }
        if (page < 1) {
             console.log(`Lapozás: Túl kicsi oldalszám (${page}), átirányítás az elsőre.`);
             return response.redirect(`/hirek`);
        }

        // 2. Az aktuális oldal híreinek lekérdezése (LIMIT és OFFSET használatával)
        // Csak a lista megjelenítéséhez szükséges mezőket kérjük le
        const itemsSql = `SELECT id, title, slug, excerpt, image_url, publish_date
                          FROM news
                          WHERE is_published = 1 AND publish_date <= NOW()
                          ORDER BY publish_date DESC
                          LIMIT ? OFFSET ?`;
        const [newsItems] = await connection.execute(itemsSql, [itemsPerPage, offset]);

        console.log(`${newsItems.length} hír lekérdezve a ${page}. oldalhoz.`);

        // Adatok átadása a nézetnek (main/hirek.ejs)
        response.render('main/hirek', {
            title: 'Hírek',
            currentPage: page,          // <<< Aktuális oldal száma
            totalPages: totalPages,     // <<< Összes oldal száma
            newsItems: newsItems,       // <<< Az aktuális oldal hírei
            // csrfToken már a res.locals-ban van
            loggedIn: !!request.session.userId,
            username: request.session.username || null,
            isAdmin: !!request.session.isAdmin
        });

    } catch (error) {
        console.error("!!! Hiba a hírek lekérdezésekor (lapozással):", error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch(e) { console.error("DB connection release error GET /hirek:", e);} }
    }
});
// GET /hirek/:slug - Egyedi hír oldal
router.get('/hirek/:slug', async (request, response, next) => {
    const slug = request.params.slug;
    console.log(`GET /hirek/${slug} kérés érkezett`);

    // Egyszerű slug validálás
    if (!slug || typeof slug !== 'string' || slug.length === 0 || !/^[a-z0-9-]+$/.test(slug)) {
        console.log("Érvénytelen slug kérés a hírekhez.");
        return next(); // Továbbadjuk a 404 kezelőnek
    }

    let connection;
    try {
        connection = await pool.getConnection();
        console.log("Adatbázis kapcsolat lekérve (egyedi hír).");

        // Hír lekérdezése slug alapján, JOIN a szerző nevéhez
        // Csak a publikált és már releváns dátumú híreket adjuk vissza
        const [newsItems] = await connection.execute(
            `SELECT
                 n.id, n.title, n.slug, n.content, n.excerpt, n.image_url, n.publish_date, n.author_id,
                 u.username as author_username
             FROM news n
             LEFT JOIN users u ON n.author_id = u.id
             WHERE n.slug = ? AND n.is_published = 1 AND n.publish_date <= NOW()
             LIMIT 1`,
            [slug]
        );

        if (newsItems.length === 0) {
            console.log(`Nem található publikált hír ezzel a slug-gal: ${slug}`);
            return next(); // Továbbadjuk a 404 kezelőnek
        }
        const newsItem = newsItems[0];

        // Rendereljük a sablont (main/hir-reszlet.ejs)
        response.render('main/hir-reszlet', {
            title: newsItem.title, // Dinamikus cím
            newsItem: newsItem,    // Teljes hír objektum
            // csrfToken már a res.locals-ban van
            loggedIn: !!request.session.userId,
            username: request.session.username || null,
            isAdmin: !!request.session.isAdmin
        });

    } catch (error) {
        console.error(`!!! Hiba a(z) ${slug} slug-ú hír lekérdezésekor:`, error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) {
             try { await connection.release(); }
             catch (e) { console.error("DB connection release error GET /hirek/:slug:", e);}
        }
    }
});
// GET /palyafoglalas - Pályafoglalás Oldal (Dinamikus - EJS)
router.get('/palyafoglalas', async (request, response, next) => {
    console.log("GET /palyafoglalas kérés érkezett");
    let connection;
    try {
        connection = await pool.getConnection();
        console.log("Adatbázis kapcsolat lekérve (pályafoglalás oldal).");

        // 1. Létesítmények lekérdezése a dropdownhoz (ID, név, slug)
        const [facilitiesData] = await connection.execute(
            'SELECT id, name, slug FROM facilities ORDER BY name ASC'
        );

        // 2. Sportágak (erőforrás DISTINCT típusok) lekérdezése a dropdownhoz
        const [sportTypesData] = await connection.execute(
            "SELECT DISTINCT type FROM resources WHERE type IS NOT NULL AND type != '' ORDER BY type ASC"
        );
        const sportTypesList = sportTypesData.map(row => row.type); // Csak a neveket tartalmazó tömb

        // 3. Adatok előkészítése a rendereléshez (main/palyafoglalas.ejs)
        response.render('main/palyafoglalas', {
            title: 'Pályafoglalás',
            currentPage: 'palyafoglalas',     // Navigáció aktív állapotához
            facilities: facilitiesData,     // Létesítmények listája
            sportTypes: sportTypesList,     // Sportágak listája
            // csrfToken már a res.locals-ban van (a foglalási űrlaphoz kelleni fog)
            loggedIn: !!request.session.userId, // Boolean: be van-e jelentkezve?
            username: request.session.username || null, // Felhasználónév vagy null
            isAdmin: !!request.session.isAdmin,   // Admin státusz
             // Opcionális: Kezdeti szűrőértékek átadása query paraméterekből
             // initialFacilitySlug: request.query.facility || null,
             // initialSportType: request.query.sport || null
        });

    } catch (error) {
        console.error("!!! Hiba a pályafoglalás oldal adatainak lekérdezésekor:", error);
        next(error); // Továbbadjuk a globális hibakezelőnek
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { console.error("DB connection release error GET /palyafoglalas:", e); }
        }
    }
});
// GET /galeria - Galéria oldal (SZŰRÉSSEL és LAPOZÁSSAL)
router.get('/galeria', async (request, response, next) => {
    // Lapozás és szűrés paraméterei
    const page = parseInt(request.query.page) || 1;
    const categoryFilter = request.query.category || null; // Aktív kategória szűrő
    const itemsPerPage = 12; // Képek száma oldalanként
    const offset = (page - 1) * itemsPerPage;

    console.log(`GET /galeria kérés (dinamikus), Szűrő: ${categoryFilter || 'Nincs'}, Oldal: ${page}`);

    let connection;
    try {
        connection = await pool.getConnection();

        // Alap WHERE feltétel és paraméterek építése a szűréshez
        let whereClause = ' WHERE 1=1 '; // Kezdő feltétel
        const countParams = [];          // Paraméterek a COUNT lekérdezéshez
        const itemsParams = [];          // Paraméterek az elemek lekérdezéséhez

        if (categoryFilter && categoryFilter !== 'all' && categoryFilter !== '') { // Ha van kategória szűrő (és nem az "ÖSSZES")
            whereClause += ` AND category = ? `;
            countParams.push(categoryFilter);
            itemsParams.push(categoryFilter);
        }

        // 1. Összes (szűrt) kép számának lekérdezése a lapozóhoz
        const countSql = `SELECT COUNT(*) as total FROM gallery_images ${whereClause}`;
        console.log("Galéria Count SQL:", pool.format(countSql, countParams));
        const [totalResult] = await connection.execute(countSql, countParams);
        const totalItems = totalResult[0].total;
        const totalPages = Math.ceil(totalItems / itemsPerPage);

        // Oldalszám validálása
        if (page > totalPages && totalPages > 0) {
             return response.redirect(`/galeria?category=${categoryFilter || ''}&page=${totalPages}`);
        }
        if (page < 1) {
             return response.redirect(`/galeria?category=${categoryFilter || ''}`);
        }

        // 2. Aktuális oldal (szűrt) képeinek lekérdezése
        // Csak a megjelenítéshez szükséges mezőket kérjük le
        const itemsSql = `SELECT id, image_url, thumbnail_url, title, category
                          FROM gallery_images
                          ${whereClause}
                          ORDER BY uploaded_at DESC
                          LIMIT ? OFFSET ?`;
        itemsParams.push(itemsPerPage, offset); // LIMIT és OFFSET hozzáadása a paraméterekhez
        console.log("Galéria Items SQL:", pool.format(itemsSql, itemsParams));
        const [images] = await connection.execute(itemsSql, itemsParams);

        // 3. Létező kategóriák lekérdezése a szűrőkhöz (a dropdown menühöz)
        const [categoryRows] = await connection.execute(
           "SELECT DISTINCT category FROM gallery_images WHERE category IS NOT NULL AND category != '' ORDER BY category ASC"
        );
        const categories = categoryRows.map(row => row.category);

        // Adatok átadása a nézetnek (main/galeria.ejs)
        response.render('main/galeria', {
            title: 'Galéria',
            currentPage: page,               // Aktuális oldal
            totalPages: totalPages,          // Összes oldal
            images: images,                // Aktuális képek
            categories: categories,          // Választható kategóriák
            activeCategory: categoryFilter,  // <<< Aktív kategória szűrő átadása
            // csrfToken már a res.locals-ban van (ha kellene a szűrő formhoz)
            loggedIn: !!request.session.userId,
            username: request.session.username || null,
            isAdmin: !!request.session.isAdmin
        });

    } catch (error) {
        console.error("Hiba a galéria adatainak lekérdezésekor (lapozással):", error);
        next(error); // Globális hibakezelő
    } finally {
        if (connection) { try { await connection.release(); } catch(e) { console.error("DB connection release error GET /galeria:", e);} }
    }
});

// GET /teszt-500-hiba (Teszt útvonal az 500-as hibaoldalhoz)
router.get('/teszt-500-hiba', (req, res, next) => {
    // Létrehozunk egy mesterséges hibát
    const hiba = new Error("Ez egy szándékos teszt hiba az 500-as oldal demonstrálásához.");
    // Opcionálisan státuszkódot is adhatsz a hibának
    // hiba.status = 503; // Pl. Service Unavailable
    console.log("Szándékos 500-as hiba generálása...");
    // Továbbadjuk a hibát a központi hibakezelő middleware-nek
    next(hiba);
});
// GET /hiba-oldal-elonezet (Teszt útvonal a hibaoldal kinézetének ellenőrzéséhez)
router.get('/hiba-oldal-elonezet', (req, res) => {
    console.log("Hiba oldal előnézetének megjelenítése...");
    // Rendereljük az error sablont (itt az 'admin/error'-t használjuk)
    // Lehetne egy külön 'public/error' sablon is.
    res.status(500).render('admin/error', { // Status 500-at adunk vissza, hogy lássuk, a böngésző hogy reagál
        title: 'Hiba Oldal Előnézet (500)',
        message: 'Ez egy teszt üzenet, hogy lásd, hogyan néz ki a szerverhiba oldal.',
        // Opcionálisan errorDetails-t is átadhatsz a fejlesztői nézethez:
        // errorDetails: 'Itt jelenhetnének meg a fejlesztői részletek, pl. a stack trace...'
        // csrfToken-t a localsból megkapja, de itt nincs rá szükség
    });
});

//! === API ÚTVONALAK (a fő router alatt maradnak egyelőre) ===
// GET /api/bookings - Foglalások Lekérdezése (SZŰRŐKKEL és JAVÍTOTT ESEMÉNY GENERÁLÁSSAL)
router.get('/api/bookings', async (request, response, next) => { // Hozzáadva next a hibakezeléshez
    // 1. Naplózás és query paraméterek kinyerése
    console.log('API kérés érkezett a foglalásokra (szűrőkkel):', request.query);
    const { start, end, sport, facility, resource } = request.query; // resource hozzáadva

    // 2. Alapvető validálás: start és end időpont szükséges a lekérdezéshez
    if (!start || !end) {
        console.warn('Hiányzó start vagy end paraméter az /api/bookings kérésben.');
        // Üres tömbbel válaszolunk, ha nincs megadva az időintervallum
        return response.json([]);
    }
    // TODO: Érdemes lehet validálni a start/end formátumát is itt

    // 3. Kapcsolat változó definiálása a try-on kívül
    let connection;
    try {
        // 4. Adatbázis kapcsolat kérése a pool-ból
        connection = await pool.getConnection();

        // 5. SQL lekérdezés összeállítása dinamikusan a szűrők alapján
        let sql = `
            SELECT b.id, b.user_id, b.resource_id, b.start_time, b.end_time, b.status,
                   r.name as resourceName, r.type as resourceType,
                   f.name as facilityName, f.slug as facilitySlug,
                   u.username
            FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            JOIN facilities f ON r.facility_id = f.id
            JOIN users u ON b.user_id = u.id
            WHERE b.status != 'cancelled'  -- Csak az aktív/megerősített
              AND b.start_time < ?       -- Amelyek vége a kért intervallum kezdete után van
              AND b.end_time > ?         -- És kezdete a kért intervallum vége előtt van (átfedés)
        `;
        const params = [end, start]; // Figyelem: A FullCalendar által kért intervallumhoz így kell!

        // Szűrő feltételek hozzáadása
        if (facility) {
            sql += ` AND f.slug = ?`;
            params.push(facility);
        }
        if (sport) {
            sql += ` AND r.type = ?`;
            params.push(sport);
        }
        if (resource && resource !== '' && !isNaN(parseInt(resource))) {
            sql += ` AND b.resource_id = ?`; // Szűrés erőforrás ID-ra
            params.push(resource);
        }
        sql += ` ORDER BY b.start_time ASC`; // Rendezés

        console.log("Lefutó SQL (foglalások API):", pool.format(sql, params));

        // 6. SQL lekérdezés futtatása
        const [bookings] = await connection.execute(sql, params);
        console.log(`Lekérdezés sikeres, ${bookings.length} foglalás található az API számára.`);

        // 7. Aktuális felhasználó adatainak lekérése a session-ből
        const currentUserId = request.session.userId;
        const isAdmin = !!request.session.isAdmin; // Biztosan boolean
        console.log(`API /bookings: Aktuális User ID: ${currentUserId}, Admin: ${isAdmin}`);

        // 8. Adatbázis eredmény átalakítása FullCalendar 'event' objektumokká
        const events = bookings.map(booking => {
            const isOwnBooking = currentUserId && booking.user_id === currentUserId;
            let eventTitle = '';
            let eventColor = '';
            let eventBorderColor = '';
            let eventEditable = false;
            let eventClassNames = [];

            // Cím, szín, szerkeszthetőség beállítása jogosultság alapján
            if (isOwnBooking) {
                eventTitle = `Foglalásom: ${booking.resourceName || '?'}`;
                eventColor = '#28a745'; // Zöld
                eventBorderColor = '#198754';
                eventEditable = true; // Sajátját módosíthatja
                eventClassNames.push('fc-event-own');
            } else {
                // Más foglalása: Csak akkor látszik a név, ha admin
                 eventTitle = isAdmin ? `Foglalt: ${booking.resourceName || '?'} (${booking.username})` : `Foglalt`;
                // Vagy ha nem akarjuk mutatni a nevet senkinek:
                // eventTitle = `Foglalt: ${booking.resourceName || '?'}`;
                eventColor = '#dc3545'; // Piros
                eventBorderColor = '#b02a37';
                eventEditable = isAdmin; // Másét csak admin módosíthatja
                eventClassNames.push('fc-event-other');
            }
            // Alapértelmezett szürke, ha valamiért nincs userId (elvileg nem fordulhat elő)
            if (!booking.user_id) { eventColor = '#6c757d'; }

            return {
                id: booking.id.toString(),
                title: eventTitle,
                start: booking.start_time,
                end: booking.end_time,
                backgroundColor: eventColor,
                borderColor: eventBorderColor,
                editable: eventEditable,
                classNames: eventClassNames,
                extendedProps: { // Extra adatok a kliensoldali logikához
                    userId: booking.user_id,
                    // username: booking.username, // Adatvédelmi megfontolásból csak adminnak adjuk át a címet
                    resourceId: booking.resource_id,
                    resourceName: booking.resourceName,
                    resourceType: booking.resourceType,
                    facilityName: booking.facilityName,
                    facilitySlug: booking.facilitySlug,
                    isOwn: isOwnBooking,
                    status: booking.status
                }
            };
        });

        // 9. Válasz elküldése JSON formátumban
        response.json(events);

    } catch (error) {
        console.error("!!! Hiba történt a foglalások lekérdezésekor az API-ban (/api/bookings):", error);
        next(error); // Globális hibakezelő kezeli (JSON választ ad API hívásnál)
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { console.error("DB connection release error GET /api/bookings:", e); }
        }
    }
});
// POST /api/book - Új Foglalás Mentése (TRANZAKCIÓVAL)
router.post('/api/book', ensureAuthenticated, async (request, response, next) => { // ensureAuthenticated + CSRF (globális)
    console.log('--- API /api/book kérés ---');
    console.log('Body:', request.body);
    console.log('User:', request.user); // ensureAuthenticated adja hozzá

    const { resourceId, start, end, notes } = request.body;
    const userId = request.user.id;
    console.log(`API kérés új foglalásra: user=${userId}, resource=${resourceId}`);

    // --- Alap Validálások ---
    if (!resourceId || !start || !end) { return response.status(400).json({ success: false, message: 'Hiányzó adatok (erőforrás ID, kezdés, végzés).' }); }
    if (isNaN(parseInt(resourceId))) { return response.status(400).json({ success: false, message: 'Érvénytelen erőforrás ID.' }); }

    let startTime, endTime;
    try {
        startTime = new Date(start);
        endTime = new Date(end);
        if (isNaN(startTime.getTime()) || isNaN(endTime.getTime())) throw new Error('Érvénytelen dátum formátum.');
    } catch(e) { return response.status(400).json({ success: false, message: e.message }); }

    if (startTime >= endTime) { return response.status(400).json({ success: false, message: 'A foglalás kezdete nem lehet későbbi vagy azonos a végével.' }); }
    const now = new Date();
    if (startTime < now) { return response.status(400).json({ success: false, message: 'Nem lehet a múltba foglalni.' }); }
    if (!isWithinBusinessHours(startTime, endTime, BUSINESS_HOURS)) { return response.status(400).json({ success: false, message: 'A kiválasztott időpont kívül esik a nyitvatartási időn.' }); }
    // Ellenőrizzük, hogy egész vagy fél órára esik-e
    if (startTime.getMinutes() % 30 !== 0 || endTime.getMinutes() % 30 !== 0) { return response.status(400).json({ success: false, message: 'A foglalásnak egész vagy fél órára kell esnie.' }); }
    // --- Validálások Vége ---

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction(); // <<< TRANZAKCIÓ INDÍTÁSA
        console.log('Tranzakció indítva (API book POST)');

        try {
            // 1. Erőforrás Létezésének Ellenőrzése (Zárolás nem szükséges itt)
            const [resources] = await connection.execute('SELECT id FROM resources WHERE id = ? LIMIT 1', [resourceId]);
            if (resources.length === 0) {
                throw new Error('A kiválasztott pálya/terem nem létezik.'); // Ezt a catch blokk kezeli
            }

            // 2. Ütközés Ellenőrzése (FOR UPDATE zárolja a releváns sorokat/rést)
            console.log(`Ütközés ellenőrzése: ResourceID=${resourceId}, Start=${startTime.toISOString()}, End=${endTime.toISOString()}`);
            const collisionSql = `SELECT id FROM bookings WHERE resource_id = ? AND status != 'cancelled' AND start_time < ? AND end_time > ? LIMIT 1 FOR UPDATE`;
            const [overlappingBookings] = await connection.execute(collisionSql, [resourceId, endTime, startTime]);

            if (overlappingBookings.length > 0) {
                console.log(`Ütközés észlelve a(z) ${overlappingBookings[0].id} foglalással.`);
                throw new Error('A kiválasztott időpont már foglalt vagy ütközik egy másik foglalással.'); // Ezt a catch blokk kezeli (409 Conflict)
            }
            console.log('Nincs ütközés.');

            // 3. Foglalás Beszúrása
            console.log('Foglalás beszúrása...');
            const insertSql = 'INSERT INTO bookings (user_id, resource_id, start_time, end_time, notes, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())';
            const insertParams = [userId, resourceId, startTime, endTime, notes || null, 'confirmed']; // Alapértelmezett státusz: confirmed
            const [result] = await connection.execute(insertSql, insertParams);
            const newBookingId = result.insertId;
            console.log('Új foglalás sikeresen beszúrva, ID:', newBookingId);

            // 4. TRANZAKCIÓ VÉGLEGESÍTÉSE
            await connection.commit();
            console.log('Tranzakció sikeresen véglegesítve (commit).');

            // 5. Sikeres Válasz Küldése (Commit UTÁN)
            response.status(201).json({
                success: true,
                message: 'Foglalás sikeresen rögzítve!',
                bookingId: newBookingId,
                // Opcionálisan visszaküldhetjük az új esemény adatait a naptár azonnali frissítéséhez
                newEventData: { id: newBookingId, start: startTime, end: endTime /* ...többi adat... */ }
            });

        } catch (transactionError) {
            // === HIBA A TRANZAKCIÓN BELÜL: ROLLBACK ===
            console.error('!!! Hiba a foglalási tranzakción belül (POST /api/book):', transactionError);
            await connection.rollback(); // Visszavonjuk az eddigi műveleteket
            console.log('Tranzakció visszavonva (rollback) hiba miatt.');
            // Specifikus hibaüzenet küldése, ha ütközés volt
            if (transactionError.message.includes('ütközik') || transactionError.message.includes('foglalt')) {
                 response.status(409).json({ success: false, message: transactionError.message }); // 409 Conflict
            } else if (transactionError.message.includes('nem létezik')) {
                 response.status(400).json({ success: false, message: transactionError.message }); // 400 Bad Request
            }
             else {
                throw transactionError; // Dobjuk tovább a külső catch blokknak / globális hibakezelőnek
            }
        }
    } catch (error) {
        // Ez elkapja a getConnection hibát vagy a tranzakcióból továbbdobott (nem kezelt) hibát
        console.error('API hiba (/api/book POST - külső catch):', error);
        next(error); // Globális hibakezelőre bízzuk
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { console.error("DB connection release error POST /api/book:", e); }
        }
    }
});
// PUT /api/bookings/:id - Foglalás Időpontjának Frissítése (API - TRANZAKCIÓVAL)
router.put('/api/bookings/:id', ensureAuthenticated, async (request, response, next) => { // ensureAuthenticated + CSRF (globális)
    const bookingId = request.params.id;
    const { start, end } = request.body; // Csak a kezdés és végzés módosítását kezeljük itt
    const userId = request.user.id;
    const isAdmin = request.user.is_admin;
    console.log(`API PUT /api/bookings/${bookingId} kérés (Tranzakcióval)`, { start, end, userId, isAdmin });

    // --- Validálások ---
    if (!start || !end || !bookingId || isNaN(parseInt(bookingId))) { return response.status(400).json({ success: false, message: 'Hiányzó vagy érvénytelen adatok (foglalás ID, kezdés, végzés).' }); }

    let startTime, endTime;
    try {
        startTime = new Date(start); endTime = new Date(end);
        if (isNaN(startTime.getTime()) || isNaN(endTime.getTime())) throw new Error('Érvénytelen dátum formátum.');
    } catch(e) { return response.status(400).json({ success: false, message: e.message }); }

    if (startTime >= endTime) { return response.status(400).json({ success: false, message: 'A foglalás kezdete nem lehet későbbi vagy azonos a végével.' }); }
    const now = new Date();
    if (startTime < now) { return response.status(400).json({ success: false, message: 'Nem lehet a múltba módosítani!' }); }
    if (!isWithinBusinessHours(startTime, endTime, BUSINESS_HOURS)) { return response.status(400).json({ success: false, message: 'Az új időpont kívül esik a nyitvatartási időn.' }); }
    if (startTime.getMinutes() % 30 !== 0 || endTime.getMinutes() % 30 !== 0) { return response.status(400).json({ success: false, message: 'Az új időpontnak egész vagy fél órára kell esnie.' }); }
    // --- Validálások Vége ---

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction(); // <<< TRANZAKCIÓ INDÍTÁSA
        console.log('Tranzakció indítva (PUT /api/bookings)');

        try {
            // 1. Eredeti Foglalás Lekérdezése és Zárolása
            const [originalBookings] = await connection.execute(
                'SELECT user_id, resource_id, status FROM bookings WHERE id = ? LIMIT 1 FOR UPDATE',
                [bookingId]
            );
            if (originalBookings.length === 0) { throw new Error('NOT_FOUND'); } // Egyedi hibakód
            const originalBooking = originalBookings[0];

            // 2. Jogosultság Ellenőrzése (Saját vagy Admin?)
            if (originalBooking.user_id !== userId && !isAdmin) { throw new Error('FORBIDDEN'); }

            // 3. Státusz Ellenőrzése (Lemondottat nem lehet módosítani)
            if (originalBooking.status === 'cancelled') { throw new Error('CONFLICT_CANCELLED'); }

            // 4. Ütközés Ellenőrzése az ÚJ időponttal (Más foglalásokkal, kivéve önmaga)
            const resourceId = originalBooking.resource_id; // Az erőforrás nem változik
            const collisionSql = `SELECT id FROM bookings WHERE resource_id = ? AND id != ? AND status != 'cancelled' AND start_time < ? AND end_time > ? LIMIT 1 FOR UPDATE`;
            const [overlappingBookings] = await connection.execute(collisionSql, [resourceId, bookingId, endTime, startTime]);
            if (overlappingBookings.length > 0) {
                 console.log(`Ütközés észlelve módosításkor a(z) ${overlappingBookings[0].id} foglalással.`);
                 throw new Error('CONFLICT_OVERLAP');
            }
            console.log('Nincs ütközés az új időponttal.');

            // 5. Foglalás Frissítése (csak start_time, end_time, updated_at)
            const updateSql = 'UPDATE bookings SET start_time = ?, end_time = ?, updated_at = NOW() WHERE id = ?';
            const [updateResult] = await connection.execute(updateSql, [startTime, endTime, bookingId]);
            if (updateResult.affectedRows === 0) { throw new Error('UPDATE_FAILED'); } // Váratlan hiba
            console.log('Foglalás sikeresen frissítve (commit előtt).');

            // 6. TRANZAKCIÓ VÉGLEGESÍTÉSE
            await connection.commit();
            console.log('Tranzakció sikeresen véglegesítve (commit).');

            // 7. Sikeres Válasz (Commit UTÁN)
            response.json({ success: true, message: 'Foglalás sikeresen frissítve!' });

        } catch (transactionError) {
            // === HIBA A TRANZAKCIÓN BELÜL: ROLLBACK ===
            console.error('!!! Hiba a foglalás frissítési tranzakción belül (PUT):', transactionError);
            await connection.rollback();
            console.log('Tranzakció visszavonva (rollback) hiba miatt.');
            // Egyedi hibák kezelése specifikus státuszkódokkal
            if (transactionError.message === 'NOT_FOUND' || transactionError.message === 'UPDATE_FAILED') {
                return response.status(404).json({ success: false, message: 'A módosítandó foglalás nem található.' });
            }
            if (transactionError.message === 'FORBIDDEN') {
                return response.status(403).json({ success: false, message: 'Nincs jogosultsága ennek a foglalásnak a módosításához!' });
            }
            if (transactionError.message === 'CONFLICT_CANCELLED') {
                return response.status(409).json({ success: false, message: 'Lemondott foglalás nem módosítható.' });
            }
            if (transactionError.message === 'CONFLICT_OVERLAP') {
                 return response.status(409).json({ success: false, message: 'A választott új időpont ütközik egy másik foglalással.' });
            }
            // Egyéb hibák továbbdobása
            throw transactionError;
        }
    } catch (error) {
        // Külső catch
        console.error(`!!! Külső hiba a(z) ${bookingId} ID-jú foglalás frissítésekor (API PUT):`, error);
        // Ha a tranzakción belül már küldtünk választ, itt nem tesszük meg újra
        if (!response.headersSent) {
             next(error); // Globális hibakezelőre bízzuk
        }
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { console.error("DB connection release error PUT /api/bookings/:id:", e); }
        }
    }
});
// POST /api/bookings/:id/cancel - Foglalás Lemondása (API - Publikus oldalról - TRANZAKCIÓVAL)
router.post('/api/bookings/:id/cancel', ensureAuthenticated, async (request, response, next) => { // ensureAuthenticated + CSRF (globális)
    const bookingId = request.params.id;
    const userId = request.user.id; // Csak a sajátját mondhatja le itt
    // const isAdmin = request.user.is_admin; // Ha admin is lemondhatná másét itt, akkor ez kellene
    console.log(`API POST /api/bookings/${bookingId}/cancel kérés (Tranzakcióval), UserID: ${userId}`);

    if (isNaN(parseInt(bookingId))) { return response.status(400).json({ success: false, message: 'Érvénytelen Foglalás ID.' }); }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction(); // <<< TRANZAKCIÓ INDÍTÁSA
        console.log('Tranzakció indítva (API cancel booking)');

        try {
            // 1. Foglalás lekérdezése és zárolása
            // Elég csak a user_id-t és a status-t lekérni
            const [bookings] = await connection.execute(
                 'SELECT user_id, status FROM bookings WHERE id = ? LIMIT 1 FOR UPDATE',
                 [bookingId]
             );
            if (bookings.length === 0) { throw new Error('NOT_FOUND'); } // Nem található
            const booking = bookings[0];

            // 2. Jogosultság ellenőrzése (Csak saját?)
            if (booking.user_id !== userId /* && !isAdmin */ ) { // Ha csak saját: !isAdmin rész nem kell
                 throw new Error('FORBIDDEN'); // Nincs jogosultsága
            }

            // 3. Státusz ellenőrzése (Már lemondottat nem lehet újra lemondani)
            if (booking.status === 'cancelled') { throw new Error('CONFLICT_CANCELLED'); }

            // 4. Státusz frissítése 'cancelled'-re és updated_at frissítése
            const [updateResult] = await connection.execute(
                 "UPDATE bookings SET status = 'cancelled', updated_at = NOW() WHERE id = ?",
                 [bookingId]
             );
            if (updateResult.affectedRows === 0) { throw new Error('UPDATE_FAILED'); } // Váratlan hiba
            console.log('Foglalás státusza "cancelled"-re állítva (commit előtt).');

            // 5. Commit
            await connection.commit();
            console.log('Tranzakció sikeresen véglegesítve (commit).');

            // 6. Sikeres válasz
            response.json({ success: true, message: 'Foglalás sikeresen lemondva.' });

        } catch (transactionError) {
            // === HIBA A TRANZAKCIÓN BELÜL: ROLLBACK ===
            console.error('!!! Hiba a foglalás lemondási tranzakción belül (POST):', transactionError);
            await connection.rollback();
            console.log('Tranzakció visszavonva (rollback) hiba miatt.');
            // Specifikus hibák kezelése
             if (transactionError.message === 'NOT_FOUND' || transactionError.message === 'UPDATE_FAILED') {
                 return response.status(404).json({ success: false, message: 'A lemondandó foglalás nem található.' });
             }
             if (transactionError.message === 'FORBIDDEN') {
                  return response.status(403).json({ success: false, message: 'Nincs jogosultsága ennek a foglalásnak a lemondásához!' });
             }
             if (transactionError.message === 'CONFLICT_CANCELLED') {
                  return response.status(409).json({ success: false, message: 'Ez a foglalás már le van mondva.' });
             }
            // Egyéb hibák továbbdobása
            throw transactionError;
        }

    } catch (error) {
        // Külső catch
        console.error(`!!! Külső hiba a(z) ${bookingId} ID-jú foglalás lemondásakor (API POST):`, error);
        if (!response.headersSent) {
            next(error); // Globális hibakezelő
        }
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { console.error("DB connection release error POST /api/bookings/:id/cancel:", e); }
        }
    }
});
// DELETE /api/bookings/:id - Foglalás Törlése (API - Admin - TRANZAKCIÓVAL)
router.delete('/api/bookings/:id', ensureAuthenticated, async (request, response, next) => { // ensureAuthenticated + CSRF (globális)
    const bookingId = request.params.id;
    const userId = request.user.id; // Logoláshoz, ki törölte
    const isAdmin = request.user.is_admin; // Kell a jogosultsághoz
    console.log(`API DELETE /api/bookings/${bookingId} kérés (Tranzakcióval), UserID: ${userId}, Admin: ${isAdmin}`);

    // Jogosultság: Csak Admin törölhet ezen az API végponton
    if (!isAdmin) {
        return response.status(403).json({ success: false, message: 'Nincs jogosultsága foglalások törléséhez!' });
    }
    if (isNaN(parseInt(bookingId))) {
        return response.status(400).json({ success: false, message: 'Érvénytelen Foglalás ID.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction(); // <<< TRANZAKCIÓ INDÍTÁSA
        console.log('Tranzakció indítva (API delete booking)');

        try {
            // 1. Törlés végrehajtása (FOR UPDATE nem szükséges itt, mert törlünk)
            const [result] = await connection.execute( 'DELETE FROM bookings WHERE id = ?', [bookingId] );

            if (result.affectedRows === 0) {
                 // Nem volt ilyen ID, vagy már törölték
                 // Dobjunk hibát, hogy a rollback megtörténjen és a kliens értesüljön
                 throw new Error('NOT_FOUND');
            }
            console.log(`Foglalás (ID: ${bookingId}) sikeresen törölve (commit előtt).`);

            // 2. Commit
            await connection.commit();
            console.log('Tranzakció sikeresen véglegesítve (commit).');

            // 3. Sikeres válasz
            response.json({ success: true, message: 'Foglalás sikeresen törölve.' });

        } catch (transactionError) {
            // === HIBA A TRANZAKCIÓN BELÜL: ROLLBACK ===
            console.error('!!! Hiba a foglalás törlési tranzakción belül (DELETE):', transactionError);
            await connection.rollback();
            console.log('Tranzakció visszavonva (rollback) hiba miatt.');
            // Egyedi hibák kezelése
             if (transactionError.message === 'NOT_FOUND') {
                  return response.status(404).json({ success: false, message: 'A törlendő foglalás nem található.' });
             }
            // Egyéb hibák továbbdobása
            throw transactionError;
        }

    } catch (error) {
        // Külső catch
        console.error(`!!! Külső hiba a(z) ${bookingId} ID-jú foglalás törlésekor (API DELETE):`, error);
        if (!response.headersSent) {
             next(error); // Globális hibakezelő
        }
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { console.error("DB connection release error DELETE /api/bookings/:id:", e); }
        }
    }
});
// GET /api/facilities - Létesítmények Lekérdezése (Dropdownhoz)
router.get('/api/facilities', async (request, response, next) => { // next hozzáadva hibakezeléshez
    console.log('API kérés érkezett a létesítményekre.');
    let connection;
    try {
        connection = await pool.getConnection();
        // ID, név és slug lekérdezése (a slug hasznos lehet kliens oldalon is)
        const [facilities] = await connection.execute(
            'SELECT id, name, slug FROM facilities ORDER BY name ASC'
        );
        // Sikeres lekérdezés után a finally blokk szabadít fel

        response.json(facilities); // Visszaadjuk a listát JSON-ként

    } catch (error) {
        console.error("Hiba a létesítmények lekérdezésekor (/api/facilities):", error);
        next(error); // Globális hibakezelő (JSON választ fog adni)
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { console.error("DB connection release error GET /api/facilities:", e); }
        }
    }
});
// GET /api/sport-types - Sportágak Lekérdezése (Dropdownhoz)
router.get('/api/sport-types', async (request, response, next) => { // next hozzáadva hibakezeléshez
    console.log('API kérés érkezett a sportágakra.');
    let connection;
    try {
        connection = await pool.getConnection();
        // Egyedi, nem üres típusok a resources táblából
        const [types] = await connection.execute(
            "SELECT DISTINCT type FROM resources WHERE type IS NOT NULL AND type != '' ORDER BY type ASC"
        );
        // Sikeres lekérdezés után a finally blokk szabadít fel

        // Csak a típus neveket tartalmazó tömböt küldjük vissza
        response.json(types.map(row => row.type));

    } catch (error) {
        console.error("Hiba a sportágak lekérdezésekor (/api/sport-types):", error);
        next(error); // Globális hibakezelő (JSON választ fog adni)
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { console.error("DB connection release error GET /api/sport-types:", e); }
        }
    }
});
// GET /api/resources - Erőforrások Lekérdezése szűrők alapján (API)
router.get('/api/resources', async (request, response, next) => {
    const { facilitySlug, sportType } = request.query; // Query paraméterek olvasása
    console.log(`API kérés erőforrásokra: facilitySlug=${facilitySlug || 'N/A'}, sportType=${sportType || 'N/A'}`);

    // Opcionális validálás: Pl. legalább az egyik szűrő megadása kötelező lehetne
    // if (!facilitySlug && !sportType) {
    //     console.warn("Hiányzó szűrők az erőforrás lekérdezéshez (/api/resources).");
    //     return response.status(400).json({ success: false, message: "Legalább egy szűrő (létesítmény vagy sportág) megadása szükséges." });
    // }

    let connection;
    try {
        connection = await pool.getConnection();

        // SQL lekérdezés összeállítása JOIN-nal és dinamikus WHERE feltételekkel
        let sql = `SELECT
                       r.id,            -- Erőforrás ID-ja (ez kell a foglaláshoz)
                       r.name as title  -- Erőforrás neve (ezt jelenítjük meg a dropdownban)
                   FROM resources r
                   LEFT JOIN facilities f ON r.facility_id = f.id -- LEFT JOIN biztonságosabb, ha esetleg nincs facility_id
                   WHERE 1=1 `; // Kezdő feltétel
        const params = [];

        if (facilitySlug) {
            sql += ` AND f.slug = ?`;
            params.push(facilitySlug);
        }
        if (sportType) {
            sql += ` AND r.type = ?`;
            params.push(sportType);
        }
        sql += ` ORDER BY r.name ASC`; // Név szerint rendezve adjuk vissza

        console.log("Erőforrás lekérdezés SQL (/api/resources):", pool.format(sql, params));
        const [resources] = await connection.execute(sql, params);
        // Sikeres lekérdezés után a finally blokk szabadít fel

        console.log(`${resources.length} erőforrás található a szűrők alapján.`);
        response.json(resources); // Visszaadjuk a talált erőforrásokat (ID és Név/Title)

    } catch (error) {
        console.error("!!! Hiba az erőforrások API lekérdezésekor (/api/resources):", error);
        next(error); // Globális hibakezelő (JSON választ fog adni)
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { console.error("DB connection release error GET /api/resources:", e); }
        }
    }
});


//! === ROUTEREK CSATLAKOZTATÁSA AZ ALKALMAZÁSHOZ ===
// =================================================
app.use('/admin', adminRouter); // Admin útvonalak (ezeket még nem bontottuk)
app.use('/', router); // Fő router (tartalmazza a beillesztett auth útvonalakat és a többi fő/API útvonalat)

//! === 404 Hiba Kezelése (Ha egyik útvonal sem illeszkedett) ===
// ===========================================================
app.use((req, res, next) => {
    console.log(`--- 404 Handler Triggered ---`);
    console.log(`404 Request: ${req.method} ${req.originalUrl}`);
    console.log(`Referrer: ${req.headers.referer || 'N/A'}`);
    console.log(`-----------------------------`);
    res.status(404).render('admin/error', { // Használjuk az admin error sablont általános célra is?
        title: 'Az oldal nem található',
        message: `Az "${req.originalUrl}" útvonal nem található ezen a szerveren.`
        // Itt lehetne specifikus publikus 404 oldalt is renderelni
        // res.status(404).render('main/404', { title: 'Oldal nem található' });
    });
});

//! === Általános Hiba Kezelése (500) ===
// =====================================
// Ennek a middleware-nek 4 argumentuma van! (err, req, res, next)
app.use((err, req, res, next) => {
    console.error("!!! Kezeletlen szerverhiba (globális hibakezelő): !!!");
    console.error(err.stack); // Teljes hívási lánc a konzolra

    const isDevelopment = process.env.NODE_ENV === 'development';
    const statusCode = typeof err.status === 'number' ? err.status : 500;
    const defaultMessage = 'Sajnáljuk, váratlan szerverhiba történt.';
    // Próbáljuk meg a hibaüzenetet használni, ha nem általános 500-as
    let message = (statusCode !== 500 && err.message) ? err.message : defaultMessage;

    // Ha a hiba egy adatbázis hiba, ne szivárogtassuk ki a részleteket, csak fejlesztéskor
    if (err.code && err.code.startsWith('ER_')) { // Myhibakódok általában így kezdődnek
        console.error("Adatbázis hiba részletei:", { code: err.code, errno: err.errno, sqlMessage: err.sqlMessage });
        if (!isDevelopment) {
            message = defaultMessage; // Éles környezetben általános üzenet
        } else {
            message = `Adatbázis hiba: ${err.sqlMessage || err.message}`; // Fejlesztéskor több infó
        }
    }

    // Kérés típusa alapján válaszolunk (JSON vagy HTML)
    if (req.originalUrl.startsWith('/api/')) {
        console.log("API hiba -> JSON válasz küldése.");
        if (!res.headersSent) { // Csak akkor küldjünk, ha még nem ment válasz
            return res.status(statusCode).json({
                success: false,
                message: message,
                // Fejlesztéskor adjuk hozzá a stack trace-t is
                error: isDevelopment ? { message: err.message, stack: err.stack?.split('\n').map(l => l.trim()) } : undefined
            });
        } else {
             console.warn("API hiba történt, de a válasz fejlécei már elküldve.");
        }
    } else {
        // Nem API hiba -> HTML hibaoldal renderelése
        console.log("Nem API hiba -> HTML hibaoldal renderelése.");
        if (!res.headersSent) {
             return res.status(statusCode).render('admin/error', { // Itt is az admin error sablont használjuk
                 title: statusCode === 404 ? 'Az oldal nem található' : 'Szerverhiba',
                 message: message,
                 // Fejlesztéskor adjuk hozzá a részletesebb hibaüzenetet/stack trace-t
                 errorDetails: isDevelopment ? err.stack : undefined
             });
        } else {
             console.warn("Nem API hiba történt, de a válasz fejlécei már elküldve.");
        }
    }
    // Ha a fejlécek már elküldve, a default Express hibakezelő kezeli tovább
    // (Bár ideális esetben nem jutunk ide)
     if (!res.headersSent) {
         next(err);
     }
});


//! === SZERVER INDÍTÁSA ===
// ========================
// '0.0.0.0' használata, hogy a hálózaton belül más gépekről is elérhető legyen (teszteléshez hasznos)
app.listen(port, '0.0.0.0', () => {
    console.log('=========================================================');
    // Dinamikusan próbáljuk meg lekérni a helyi IP címet a loghoz (opcionális)
    let localIp = 'localhost';
    try {
        const networkInterfaces = require('os').networkInterfaces();
        // Keressük az első nem belső IPv4 címet
        for (const name of Object.keys(networkInterfaces)) {
            for (const net of networkInterfaces[name]) {
                if (net.family === 'IPv4' && !net.internal) {
                    localIp = net.address;
                    break;
                }
            }
            if (localIp !== 'localhost') break;
        }
    } catch (e) { /* Hiba esetén marad a localhost */ }

    console.log(`Szerver figyelése a következő címeken:`);
    console.log(`  - Helyi:    http://localhost:${port}`);
    if (localIp !== 'localhost') {
        console.log(`  - Hálózati: http://${localIp}:${port} (ha a tűzfal engedi)`);
    }
    console.log('---------------------------------------------------------');
    console.log('Middleware-ek beállítva (Session, Body Parsers, Static, Helmet, CSRF).');
    console.log('Authentikációs útvonalak kiszervezve (routes/authRoutes.js).');
    console.log('Admin útvonalak csatlakoztatva a /admin alatt (még nem bontva).');
    console.log('Fő/API útvonalak csatlakoztatva a / alatt (részben bontva).');
    console.log('EJS nézetmotor beállítva a "publicHU/html" mappára.');
    console.log('Adatbázis pool konfigurálva (config/db.js).');
    console.log('---------------------------------------------------------');
    console.log('Aktuális NODE_ENV:', process.env.NODE_ENV || 'nem beállított (development feltételezve)');
    console.log('CSRF védelem aktív.');
    console.log('=========================================================');
    console.log('Szerver sikeresen elindult! Ctrl+C a leállításhoz.');
});