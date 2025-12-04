const express = require('express');
const router = express.Router();
const authController = require('./authController');
const rateLimiters = require('../../middleware/rateLimitMiddleware');
const { redirectIfAuthenticated } = require('../../middleware/authMiddleware');
const csrf = require('csurf');

// =======================================================
// === Middleware-ek beállítása csak ehhez a routerhez ===
// =======================================================

// CSRF védelem beállítása. Ezt fogjuk alkalmazni a megfelelő útvonalakra.
const csrfProtection = csrf({ cookie: true });

// Beágyazott hibakezelő middleware, ami csak a CSRF hibákat kapja el.
// Ennek a funkciónak 4 argumentuma van, így az Express tudja, hogy ez egy hibakezelő.
function handleCsrfError(err, req, res, next) {
    // Ellenőrizzük, hogy a hiba egy CSRF hiba-e a `csurf` csomagtól.
    if (err.code === 'EBADCSRFTOKEN') {
        console.log('Helyi CSRF hiba elkapva a /bejelentkezes útvonalon.'); // Debug üzenet
        // Fontos: 403-as hibát küldünk, amit a rate limiter sikertelen kérésnek fog számolni.
        res.status(403).send('Hiba: Érvénytelen biztonsági token.');
    } else {
        // Ha más típusú hiba történt, továbbadjuk a globális hibakezelőnek az index.js-ben.
        next(err);
    }
}


// =======================================================
// === Útvonalak definíciója ===
// =======================================================

// --- GET Útvonalak (Formok megjelenítése) ---
// A csrfProtection itt azért kell, hogy a renderelt EJS sablon megkapja a CSRF tokent.
router.get('/regisztracio', redirectIfAuthenticated, csrfProtection, authController.showRegistrationForm);
router.get('/bejelentkezes', redirectIfAuthenticated, csrfProtection, authController.showLoginForm);
router.get('/elfelejtett-jelszo', redirectIfAuthenticated, csrfProtection, authController.showForgotPasswordForm);
router.get('/jelszo-visszaallitas', redirectIfAuthenticated, csrfProtection, authController.showResetPasswordForm);


// --- POST Útvonalak (Adatok feldolgozása) ---
// Itt a middleware-ek sorrendje kritikus a helyes működéshez.

router.post('/bejelentkezes', 
    redirectIfAuthenticated,     // 1. Általános ellenőrzés
    rateLimiters.loginLimiter,   // 2. Rate Limiter (a brute-force ellen)
    csrfProtection,              // 3. CSRF Védelem (token ellenőrzése)
    handleCsrfError,             // 4. Helyi CSRF Hibakezelő (a 403-as válaszhoz)
    authController.handleLogin   // 5. Végrehajtó Controller (csak ha minden rendben)
);

router.post('/regisztracio', 
    redirectIfAuthenticated, 
    csrfProtection, 
    handleCsrfError, 
    authController.handleRegistration
);

router.post('/elfelejtett-jelszo', 
    redirectIfAuthenticated, 
    rateLimiters.passwordResetLimiter, 
    csrfProtection, 
    handleCsrfError, 
    authController.handleForgotPassword
);

router.post('/jelszo-visszaallitas', 
    redirectIfAuthenticated, 
    csrfProtection, 
    handleCsrfError, 
    authController.handleResetPassword
);

router.post('/kijelentkezes', 
    csrfProtection, 
    handleCsrfError, 
    authController.handleLogout
);

module.exports = router;
