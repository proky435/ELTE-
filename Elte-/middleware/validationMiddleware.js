const { body, param, query, validationResult } = require('express-validator');
const sanitizeHtml = require('sanitize-html');

/**
 * Validációs hibák kezelése
 */
const handleValidationErrors = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        const errorMessages = errors.array().map(error => error.msg);
        req.flash('error', errorMessages.join(', '));
        
        // API kérések esetén JSON választ küldünk
        if (req.xhr || req.headers.accept?.includes('application/json')) {
            return res.status(400).json({
                success: false,
                errors: errors.array(),
                message: 'Validációs hibák'
            });
        }
        
        // Web kérések esetén visszairányítjuk
        const logger = require('../config/logger');
        logger.error('Validation failed, redirecting:', { 
            url: req.originalUrl, 
            errors: errorMessages, 
            referrer: req.get('Referrer') 
        });
        return res.redirect(req.get('Referrer') || '/');
    }
    next();
};

/**
 * HTML tartalom sanitizálása
 */
const sanitizeInput = (field) => {
    return body(field).customSanitizer(value => {
        if (typeof value === 'string') {
            return sanitizeHtml(value, {
                allowedTags: [],
                allowedAttributes: {}
            });
        }
        return value;
    });
};

/**
 * Foglalás validációs szabályok
 */
const validateBooking = [
    body('resource_id')
        .isInt({ min: 1 })
        .withMessage('Érvényes erőforrás ID szükséges'),
    
    body('start_time')
        .isISO8601()
        .withMessage('Érvényes kezdési időpont szükséges')
        .custom(value => {
            const startTime = new Date(value);
            const now = new Date();
            if (startTime <= now) {
                throw new Error('A kezdési időpont nem lehet múltbeli');
            }
            return true;
        }),
    
    body('end_time')
        .isISO8601()
        .withMessage('Érvényes befejezési időpont szükséges')
        .custom((value, { req }) => {
            const startTime = new Date(req.body.start_time);
            const endTime = new Date(value);
            if (endTime <= startTime) {
                throw new Error('A befejezési időpont később kell legyen a kezdésinél');
            }
            return true;
        }),
    
    body('guest_name')
        .optional()
        .isLength({ min: 2, max: 100 })
        .withMessage('A vendég neve 2-100 karakter között lehet'),
    
    sanitizeInput('guest_name'),
    sanitizeInput('notes'),
    
    handleValidationErrors
];

/**
 * Felhasználó validációs szabályok
 */
const validateUser = [
    body('username')
        .isLength({ min: 3, max: 50 })
        .withMessage('A felhasználónév 3-50 karakter között lehet')
        .matches(/^[a-zA-Z0-9_]+$/)
        .withMessage('A felhasználónév csak betűket, számokat és aláhúzást tartalmazhat'),
    
    body('email')
        .isEmail()
        .withMessage('Érvényes email cím szükséges')
        .normalizeEmail(),
    
    body('fullname')
        .optional()
        .isLength({ min: 2, max: 100 })
        .withMessage('A teljes név 2-100 karakter között lehet'),
    
    body('password')
        .optional({ checkFalsy: true })
        .isLength({ min: 6 })
        .withMessage('A jelszó legalább 6 karakter hosszú legyen'),
    
    sanitizeInput('username'),
    sanitizeInput('fullname'),
    
    handleValidationErrors
];

/**
 * Erőforrás validációs szabályok
 */
const validateResource = [
    body('name')
        .isLength({ min: 2, max: 100 })
        .withMessage('Az erőforrás neve 2-100 karakter között lehet'),
    
    body('facility_id')
        .isInt({ min: 1 })
        .withMessage('Érvényes létesítmény ID szükséges'),
    
    body('capacity')
        .optional()
        .isInt({ min: 1, max: 1000 })
        .withMessage('A kapacitás 1-1000 között lehet'),
    
    body('hourly_rate')
        .optional()
        .isFloat({ min: 0 })
        .withMessage('Az óradíj nem lehet negatív'),
    
    sanitizeInput('name'),
    sanitizeInput('description'),
    
    handleValidationErrors
];

/**
 * Ár validációs szabályok
 */
const validatePrice = [
    body('resource_id')
        .isInt({ min: 1 })
        .withMessage('Érvényes erőforrás ID szükséges'),
    
    body('user_group')
        .isIn(['student', 'staff', 'external', 'guest'])
        .withMessage('Érvényes felhasználói csoport szükséges'),
    
    body('price')
        .isFloat({ min: 0 })
        .withMessage('Az ár nem lehet negatív'),
    
    body('currency')
        .optional()
        .isIn(['HUF', 'EUR', 'USD'])
        .withMessage('Érvényes pénznem szükséges'),
    
    handleValidationErrors
];

/**
 * ID paraméter validáció
 */
const validateId = [
    param('id')
        .isInt({ min: 1 })
        .withMessage('Érvényes ID szükséges'),
    
    handleValidationErrors
];

/**
 * Dátum query paraméter validáció
 */
const validateDateQuery = [
    query('date')
        .optional()
        .isDate()
        .withMessage('Érvényes dátum formátum szükséges (YYYY-MM-DD)'),
    
    query('start_date')
        .optional()
        .isDate()
        .withMessage('Érvényes kezdő dátum szükséges'),
    
    query('end_date')
        .optional()
        .isDate()
        .withMessage('Érvényes befejező dátum szükséges')
        .custom((value, { req }) => {
            if (req.query.start_date && value < req.query.start_date) {
                throw new Error('A befejező dátum nem lehet korábbi a kezdő dátumnál');
            }
            return true;
        }),
    
    handleValidationErrors
];

/**
 * Fájl feltöltés validáció
 */
const validateFileUpload = [
    body('file_type')
        .optional()
        .isIn(['image', 'document', 'id_card'])
        .withMessage('Érvényes fájl típus szükséges'),
    
    // A fájl validációt a multer middleware végzi
    handleValidationErrors
];

/**
 * Keresési query validáció
 */
const validateSearch = [
    query('q')
        .optional()
        .isLength({ min: 1, max: 100 })
        .withMessage('A keresési kifejezés 1-100 karakter között lehet')
        .matches(/^[a-zA-Z0-9\s\-_áéíóöőúüűÁÉÍÓÖŐÚÜŰ]+$/)
        .withMessage('A keresési kifejezés érvénytelen karaktereket tartalmaz'),
    
    query('limit')
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage('A limit 1-100 között lehet'),
    
    query('offset')
        .optional()
        .isInt({ min: 0 })
        .withMessage('Az offset nem lehet negatív'),
    
    handleValidationErrors
];

module.exports = {
    handleValidationErrors,
    sanitizeInput,
    validateBooking,
    validateUser,
    validateResource,
    validatePrice,
    validateId,
    validateDateQuery,
    validateFileUpload,
    validateSearch
};
