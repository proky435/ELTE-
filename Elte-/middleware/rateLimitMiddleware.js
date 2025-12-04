// middleware/rateLimitMiddleware.js
const rateLimit = require('express-rate-limit');

// Környezeti változók vagy alapértelmezett értékek
const loginLimiterWindowMs = parseInt(process.env.LOGIN_LIMITER_WINDOW_MS) || (15 * 60 * 1000); // 15 perc
const loginLimiterMax = parseInt(process.env.LOGIN_LIMITER_MAX_REQUESTS) || 10;
const passwordResetLimiterWindowMs = parseInt(process.env.PASSWORD_RESET_LIMITER_WINDOW_MS) || (60 * 60 * 1000); // 1 óra
const passwordResetLimiterMax = parseInt(process.env.PASSWORD_RESET_LIMITER_MAX_REQUESTS) || 5;

// Biztonságos kulcsgenerátor - csak a megbízható IP címet használja
const keyGenerator = (req) => {
    return req.ip;
};

// Bejelentkezési kísérletek korlátozása
const loginLimiter = rateLimit({
    windowMs: loginLimiterWindowMs,
    max: loginLimiterMax,
    keyGenerator: keyGenerator,
    message: { success: false, message: 'Túl sok bejelentkezési kísérlet erről az IP címről, próbálja újra később!' },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true
});

// Jelszó-visszaállítási kérelmek korlátozása
const passwordResetLimiter = rateLimit({
    windowMs: passwordResetLimiterWindowMs,
    max: passwordResetLimiterMax,
    keyGenerator: keyGenerator,
    message: { success: false, message: 'Túl sok jelszó-visszaállítási kérelem erről az IP címről, próbálja újra később!' },
    standardHeaders: true,
    legacyHeaders: false,
});

// API endpoint-ok általános korlátozása
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 perc
    max: 500, // 500 kérés per IP per 15 perc (növelve a profil oldal miatt)
    keyGenerator: keyGenerator,
    message: { success: false, message: 'Túl sok API kérés erről az IP címről, próbálja újra később!' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => {
        // Ár lekérdezések kihagyása a rate limitingből admin felhasználók számára
        if (req.path.includes('/price') && req.user && req.user.is_admin) {
            return true;
        }
        return false;
    }
});

// Foglalás létrehozás korlátozása
const bookingLimiter = rateLimit({
    windowMs: 5 * 60 * 1000, // 5 perc
    max: 10, // 10 foglalás per IP per 5 perc
    keyGenerator: keyGenerator,
    message: { success: false, message: 'Túl sok foglalási kísérlet erről az IP címről, próbálja újra később!' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Fájlfeltöltés korlátozása
const uploadLimiter = rateLimit({
    windowMs: 10 * 60 * 1000, // 10 perc
    max: 20, // 20 feltöltés per IP per 10 perc
    keyGenerator: keyGenerator,
    message: { success: false, message: 'Túl sok fájlfeltöltési kísérlet erről az IP címről, próbálja újra később!' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Keresési kérések korlátozása
const searchLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 perc
    max: 30, // 30 keresés per IP per perc
    keyGenerator: keyGenerator,
    message: { success: false, message: 'Túl sok keresési kérés erről az IP címről, próbálja újra később!' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Szigorú limiter kritikus műveletekhez (törlés, admin műveletek)
const strictLimiter = rateLimit({
    windowMs: 30 * 60 * 1000, // 30 perc
    max: 5, // 5 kérés per IP per 30 perc
    keyGenerator: keyGenerator,
    message: { success: false, message: 'Túl sok kritikus művelet erről az IP címről, próbálja újra később!' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Globális rate limiter minden kéréshez
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 perc
    max: 1000, // 1000 kérés per IP per 15 perc
    keyGenerator: keyGenerator,
    message: { success: false, message: 'Túl sok kérés erről az IP címről, próbálja újra később!' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => {
        // Statikus fájlok kihagyása
        return req.path.startsWith('/css/') || 
               req.path.startsWith('/js/') || 
               req.path.startsWith('/images/') ||
               req.path.startsWith('/uploads/');
    }
});

module.exports = {
    loginLimiter,
    passwordResetLimiter,
    apiLimiter,
    bookingLimiter,
    uploadLimiter,
    searchLimiter,
    strictLimiter,
    globalLimiter
};
