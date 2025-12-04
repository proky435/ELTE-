// middleware/authMiddleware.js

// JAVÍTÁS: Hozzáadtuk a hiányzó logger importot.
const logger = require('../config/logger');

/**
 * Ellenőrzi, hogy a felhasználó be van-e jelentkezve.
 */
function isLoggedIn(req, res, next) {
    if (req.isAuthenticated()) {
        return next();
    }
    if (req.xhr || (req.headers.accept && req.headers.accept.indexOf('application/json') > -1)) {
        return res.status(401).json({ success: false, message: 'Bejelentkezés szükséges.' });
    }
    req.flash('error_msg', 'Az oldal megtekintéséhez be kell jelentkezned.');
    res.redirect('/bejelentkezes');
}

/**
 * Átirányítja a bejelentkezett felhasználókat, ha megpróbálják a login/regisztráció oldalt elérni.
 */
function redirectIfAuthenticated(req, res, next) {
    if (req.isAuthenticated()) {
        req.flash('info_msg', 'Már be vagy jelentkezve.');
        return res.redirect('/profil');
    }
    return next();
}

/**
 * VÉGLEGESEN JAVÍTOTT JOGOSULTSÁGKEZELŐ
 * Ellenőrzi, hogy a felhasználó rendelkezik-e a szükséges szerepkörök valamelyikével.
 */
function hasRole(requiredRoles) {
    return function(req, res, next) {
        if (!req.isAuthenticated()) {
            if (req.xhr || (req.headers.accept && req.headers.accept.indexOf('application/json') > -1)) {
                return res.status(401).json({ success: false, message: 'Bejelentkezés szükséges.' });
            }
            req.flash('error_msg', 'Az oldal megtekintéséhez be kell jelentkezned.');
            return res.redirect('/bejelentkezes');
        }

        const userRoles = req.user.roles || req.user.globalRoles || [];
        const hasPermission = userRoles.some(role => requiredRoles.includes(role));

        if (hasPermission) {
            return next();
        }

        logger.warn(`Jogosulatlan hozzáférési kísérlet: User #${req.user.id} (${userRoles.join(', ')}) -> ${req.originalUrl}. Szükséges: ${requiredRoles.join(', ')}`);
        logger.info(`User object details:`, { user: req.user, globalRoles: req.user.globalRoles, facilityRoles: req.user.facilityRoles });
        logger.error(`AUTH MIDDLEWARE REDIRECT TO HOME - URL: ${req.originalUrl}, Method: ${req.method}, Required: ${requiredRoles.join(', ')}, User has: ${userRoles.join(', ')}`);
        if (req.xhr || (req.headers.accept && req.headers.accept.indexOf('application/json') > -1)) {
            return res.status(403).json({ success: false, message: 'Nincs jogosultság.' });
        }
        req.flash('error_msg', 'Nincs jogosultságod az oldal megtekintéséhez.');
        return res.redirect('/');
    };
}

module.exports = {
    isLoggedIn,
    redirectIfAuthenticated,
    hasRole,
};
