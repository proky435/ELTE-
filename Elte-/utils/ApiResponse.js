/**
 * Standardizált API válasz formátum
 */
class ApiResponse {
    /**
     * Sikeres válasz
     */
    static success(data = null, message = null, meta = null) {
        const response = {
            success: true,
            timestamp: new Date().toISOString()
        };

        if (message) response.message = message;
        if (data !== null) response.data = data;
        if (meta) response.meta = meta;

        return response;
    }

    /**
     * Hiba válasz
     */
    static error(message, errorCode = null, statusCode = 500, details = null) {
        const response = {
            success: false,
            error: {
                message,
                code: errorCode,
                statusCode,
                timestamp: new Date().toISOString()
            }
        };

        if (details) response.error.details = details;

        return response;
    }

    /**
     * Validációs hiba válasz
     */
    static validationError(errors, message = 'Validációs hibák') {
        return this.error(message, 'VALIDATION_ERROR', 400, { errors });
    }

    /**
     * Nem található válasz
     */
    static notFound(resource = 'Erőforrás', id = null) {
        const message = `${resource} nem található${id ? ` (ID: ${id})` : ''}`;
        return this.error(message, 'NOT_FOUND', 404);
    }

    /**
     * Jogosultság hiba válasz
     */
    static unauthorized(message = 'Nincs jogosultsága ehhez a művelethez') {
        return this.error(message, 'UNAUTHORIZED', 403);
    }

    /**
     * Paginated válasz
     */
    static paginated(data, pagination) {
        const { total, page, limit, totalPages } = pagination;
        
        return this.success(data, null, {
            pagination: {
                total,
                page,
                limit,
                totalPages,
                hasNext: page < totalPages,
                hasPrev: page > 1
            }
        });
    }

    /**
     * Lista válasz számokkal
     */
    static list(items, total = null, filters = null) {
        const meta = {};
        
        if (total !== null) meta.total = total;
        if (filters) meta.filters = filters;
        if (Array.isArray(items)) meta.count = items.length;

        return this.success(items, null, meta);
    }

    /**
     * Létrehozott erőforrás válasz
     */
    static created(data, message = 'Sikeresen létrehozva') {
        return {
            ...this.success(data, message),
            statusCode: 201
        };
    }

    /**
     * Frissített erőforrás válasz
     */
    static updated(data = null, message = 'Sikeresen frissítve') {
        return this.success(data, message);
    }

    /**
     * Törölt erőforrás válasz
     */
    static deleted(message = 'Sikeresen törölve') {
        return this.success(null, message);
    }

    /**
     * Rate limit hiba válasz
     */
    static rateLimitExceeded(limit, windowMs, message = null) {
        const defaultMessage = `Túl sok kérés. Limit: ${limit} kérés ${windowMs / 1000} másodpercenként`;
        return this.error(message || defaultMessage, 'RATE_LIMIT_EXCEEDED', 429, {
            limit,
            windowMs,
            retryAfter: Math.ceil(windowMs / 1000)
        });
    }

    /**
     * Szerver hiba válasz
     */
    static serverError(message = 'Belső szerver hiba') {
        return this.error(message, 'INTERNAL_SERVER_ERROR', 500);
    }

    /**
     * Egyéni státuszkóddal
     */
    static withStatus(statusCode, data = null, message = null, errorCode = null) {
        if (statusCode >= 400) {
            return this.error(message || 'Hiba történt', errorCode, statusCode);
        }
        return this.success(data, message);
    }
}

/**
 * Express middleware az API válaszok standardizálásához
 */
const apiResponseMiddleware = (req, res, next) => {
    // Sikeres válasz helper
    res.apiSuccess = (data, message, meta) => {
        return res.json(ApiResponse.success(data, message, meta));
    };

    // Hiba válasz helper
    res.apiError = (message, errorCode, statusCode = 500, details) => {
        return res.status(statusCode).json(ApiResponse.error(message, errorCode, statusCode, details));
    };

    // Validációs hiba helper
    res.apiValidationError = (errors, message) => {
        return res.status(400).json(ApiResponse.validationError(errors, message));
    };

    // Nem található helper
    res.apiNotFound = (resource, id) => {
        return res.status(404).json(ApiResponse.notFound(resource, id));
    };

    // Jogosultság hiba helper
    res.apiUnauthorized = (message) => {
        return res.status(403).json(ApiResponse.unauthorized(message));
    };

    // Paginated válasz helper
    res.apiPaginated = (data, pagination) => {
        return res.json(ApiResponse.paginated(data, pagination));
    };

    // Lista válasz helper
    res.apiList = (items, total, filters) => {
        return res.json(ApiResponse.list(items, total, filters));
    };

    // Létrehozott válasz helper
    res.apiCreated = (data, message) => {
        return res.status(201).json(ApiResponse.created(data, message));
    };

    // Frissített válasz helper
    res.apiUpdated = (data, message) => {
        return res.json(ApiResponse.updated(data, message));
    };

    // Törölt válasz helper
    res.apiDeleted = (message) => {
        return res.json(ApiResponse.deleted(message));
    };

    next();
};

module.exports = {
    ApiResponse,
    apiResponseMiddleware
};
