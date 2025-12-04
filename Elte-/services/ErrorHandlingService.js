const logger = require('../config/logger');

/**
 * Centralizált hibakezelési szolgáltatás
 */
class ErrorHandlingService {
    /**
     * Standardizált hiba objektum létrehozása
     */
    createError(message, statusCode = 500, errorCode = null, details = null) {
        const error = new Error(message);
        error.statusCode = statusCode;
        error.errorCode = errorCode;
        error.details = details;
        error.timestamp = new Date().toISOString();
        return error;
    }

    /**
     * Validációs hiba
     */
    createValidationError(message, field = null, value = null) {
        return this.createError(message, 400, 'VALIDATION_ERROR', {
            field,
            value,
            type: 'validation'
        });
    }

    /**
     * Nem található hiba
     */
    createNotFoundError(resource, id = null) {
        return this.createError(
            `${resource} nem található${id ? ` (ID: ${id})` : ''}`,
            404,
            'NOT_FOUND',
            { resource, id }
        );
    }

    /**
     * Jogosultság hiba
     */
    createAuthorizationError(action = null) {
        return this.createError(
            `Nincs jogosultsága ehhez a művelethez${action ? `: ${action}` : ''}`,
            403,
            'AUTHORIZATION_ERROR',
            { action }
        );
    }

    /**
     * Adatbázis hiba
     */
    createDatabaseError(originalError, operation = null) {
        logger.error('Adatbázis hiba:', {
            error: originalError.message,
            operation,
            stack: originalError.stack
        });

        return this.createError(
            'Adatbázis hiba történt',
            500,
            'DATABASE_ERROR',
            { operation, originalMessage: originalError.message }
        );
    }

    /**
     * Üzleti logika hiba
     */
    createBusinessLogicError(message, code = null) {
        return this.createError(message, 422, code || 'BUSINESS_LOGIC_ERROR');
    }

    /**
     * Rate limiting hiba
     */
    createRateLimitError(limit, windowMs) {
        return this.createError(
            `Túl sok kérés. Limit: ${limit} kérés ${windowMs / 1000} másodpercenként`,
            429,
            'RATE_LIMIT_EXCEEDED',
            { limit, windowMs }
        );
    }

    /**
     * Hiba logolása kontextussal
     */
    logError(error, context = {}) {
        const logData = {
            message: error.message,
            statusCode: error.statusCode || 500,
            errorCode: error.errorCode,
            stack: error.stack,
            timestamp: error.timestamp || new Date().toISOString(),
            ...context
        };

        if (error.statusCode >= 500) {
            logger.error('Szerver hiba:', logData);
        } else if (error.statusCode >= 400) {
            logger.warn('Kliens hiba:', logData);
        } else {
            logger.info('Hiba információ:', logData);
        }
    }

    /**
     * Async függvény wrapper hibakezeléssel
     */
    asyncWrapper(fn) {
        return (req, res, next) => {
            Promise.resolve(fn(req, res, next)).catch(next);
        };
    }

    /**
     * Express hibakezelő middleware
     */
    errorHandler() {
        return (err, req, res, next) => {
            // Hiba logolása kontextussal
            this.logError(err, {
                url: req.originalUrl,
                method: req.method,
                ip: req.ip,
                userAgent: req.get('User-Agent'),
                userId: req.user?.id
            });

            // Alapértelmezett értékek
            let statusCode = err.statusCode || 500;
            let message = err.message || 'Belső szerver hiba';
            let errorCode = err.errorCode || 'INTERNAL_ERROR';

            // Specifikus hibatípusok kezelése
            if (err.name === 'ValidationError') {
                statusCode = 400;
                errorCode = 'VALIDATION_ERROR';
            } else if (err.name === 'CastError') {
                statusCode = 400;
                message = 'Érvénytelen ID formátum';
                errorCode = 'INVALID_ID';
            } else if (err.code === 'ER_DUP_ENTRY') {
                statusCode = 409;
                message = 'Az adat már létezik';
                errorCode = 'DUPLICATE_ENTRY';
            }

            // Fejlesztői módban részletes hibák
            const isDevelopment = process.env.NODE_ENV === 'development';
            
            const errorResponse = {
                success: false,
                error: {
                    message,
                    code: errorCode,
                    statusCode,
                    timestamp: new Date().toISOString()
                }
            };

            // Fejlesztői módban további információk
            if (isDevelopment) {
                errorResponse.error.stack = err.stack;
                errorResponse.error.details = err.details;
            }

            // API kérések JSON választ kapnak
            if (req.xhr || req.headers.accept?.includes('application/json')) {
                return res.status(statusCode).json(errorResponse);
            }

            // Web kérések esetén hibaoldal renderelése
            res.status(statusCode).render('main/error', {
                title: 'Hiba történt',
                error: errorResponse.error,
                user: req.user,
                isDevelopment
            });
        };
    }

    /**
     * 404 hibakezelő middleware
     */
    notFoundHandler() {
        return (req, res, next) => {
            const error = this.createNotFoundError('Oldal', req.originalUrl);
            
            if (req.xhr || req.headers.accept?.includes('application/json')) {
                return res.status(404).json({
                    success: false,
                    error: {
                        message: error.message,
                        code: error.errorCode,
                        statusCode: 404
                    }
                });
            }

            res.status(404).render('main/404', {
                title: 'Az oldal nem található',
                message: error.message,
                user: req.user
            });
        };
    }

    /**
     * Validációs eredmény ellenőrzése
     */
    checkValidationResult(req) {
        const { validationResult } = require('express-validator');
        const errors = validationResult(req);
        
        if (!errors.isEmpty()) {
            const errorMessages = errors.array().map(error => ({
                field: error.path,
                message: error.msg,
                value: error.value
            }));
            
            throw this.createError(
                'Validációs hibák',
                400,
                'VALIDATION_ERROR',
                { errors: errorMessages }
            );
        }
    }
}

module.exports = new ErrorHandlingService();
