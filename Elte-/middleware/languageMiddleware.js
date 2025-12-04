// =======================================================
// Fájl: middleware/languageMiddleware.js
// Cél: Nyelvi beállítások kezelése a query paraméter alapján
// =======================================================

const logger = require('../config/logger');

/**
 * Nyelvi middleware - kezeli a ?lang=en/hu paramétereket
 * és beállítja a megfelelő nyelvi változókat a view-khoz
 */
const languageMiddleware = (req, res, next) => {
    // Alapértelmezett nyelv magyar
    let currentLang = 'hu';
    
    // Ellenőrizzük a query paraméterben érkező nyelvet
    if (req.query.lang) {
        const requestedLang = req.query.lang.toLowerCase();
        if (requestedLang === 'en' || requestedLang === 'hu') {
            currentLang = requestedLang;
            // Session-ben tároljuk a kiválasztott nyelvet
            if (req.session) {
                req.session.language = currentLang;
            }
        }
    } else if (req.session && req.session.language) {
        // Ha nincs query paraméter, de van session-ben tárolt nyelv, azt használjuk
        currentLang = req.session.language;
    }
    
    // Beállítjuk a response locals-ban, hogy minden view-ban elérhető legyen
    res.locals.lang = currentLang;
    res.locals.isHungarian = currentLang === 'hu';
    res.locals.isEnglish = currentLang === 'en';
    
    // TinyMCE nyelvbeállítások
    res.locals.tinyMCELang = currentLang === 'en' ? 'en_US' : 'hu_HU';
    res.locals.tinyMCELangUrl = `/langs/${currentLang === 'en' ? 'en_US' : 'hu_HU'}.js`;
    
    logger.debug(`Nyelv beállítva: ${currentLang}`, { 
        context: 'LanguageMiddleware',
        userAgent: req.get('User-Agent'),
        ip: req.ip 
    });
    
    next();
};

module.exports = languageMiddleware;
