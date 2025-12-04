const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const fileType = require('file-type'); // ✅ Helyes import 16.x-hez
const logger = require('../config/logger');

logger.info('>>> [VÉGLEGES BIZTONSÁGOS v7.4] uploadMiddleware.js BETÖLTVE <<<', { context: 'UploadMiddlewareInit' });

const storage = multer.memoryStorage();

const ALLOWED_MIMETYPES = {
    id_card: ['image/jpeg', 'image/png', 'application/pdf'],
    gallery: ['image/jpeg', 'image/png', 'image/webp'],
    pdf: ['application/pdf']
};

const secureFileFilter = (allowedTypes, file) => {
    return new Promise(async (resolve, reject) => {
        logger.debug('[secureFileFilter] Indul MIME validáció', { filename: file.originalname });

        if (!file.buffer) {
            const msg = 'A fájl buffer nem található! A multer konfigurációja hibás.';
            logger.warn(msg, { filename: file.originalname });
            return reject(new Error(msg));
        }

        const ext = path.extname(file.originalname).toLowerCase();
        const forbiddenExtensions = ['.php', '.js', '.sh', '.exe', '.bat'];
        if (forbiddenExtensions.includes(ext)) {
            const msg = `Veszélyes fájlkiterjesztés: ${ext}`;
            logger.warn(msg, { filename: file.originalname });
            return reject(new Error(msg));
        }

        try {
            const type = await fileType.fromBuffer(file.buffer); // ✅ HELYES FÜGGVÉNY
            if (!type || !allowedTypes.includes(type.mime)) {
                const errMsg = `Nem engedélyezett fájltípus. Valódi MIME: ${type ? type.mime : 'ismeretlen'}. Engedélyezett: ${allowedTypes.join(', ')}`;
                logger.warn('[secureFileFilter] MIME típus elutasítva.', { filename: file.originalname, detectedMime: type?.mime });
                return reject(new Error(errMsg));
            }

            logger.debug('[secureFileFilter] MIME típus valid.', { filename: file.originalname, mime: type.mime });
            resolve(true);
        } catch (err) {
            logger.error('[secureFileFilter] MIME ellenőrzés hiba', { errorMessage: err.message });
            reject(err);
        }
    });
};

const createValidatorMiddleware = (allowedTypes, fileRequired = true) => async (req, res, next) => {
    logger.debug('[ValidatorMiddleware] Futtatás indult.', { fileRequired });
    if (!req.file) {
        if (fileRequired) {
            const error = new Error('Kép fájl kötelező a feltöltéshez.');
            req.fileValidationError = error;
            logger.warn('[ValidatorMiddleware] Hiányzó fájl hiba');
        } else {
            logger.debug('[ValidatorMiddleware] Nincs fájl, de nem kötelező (szerkesztés).');
        }
        return next();
    }
    try {
        await secureFileFilter(allowedTypes, req.file);
        logger.debug('[ValidatorMiddleware] Fájl validáció sikeres.');
        next();
    } catch (error) {
        req.fileValidationError = error;
        logger.warn('[ValidatorMiddleware] Fájl validációs hiba', {
            filename: req.file.originalname,
            errorMessage: error.message
        });
        next();
    }
};

const processAndSaveImage = async (buffer, destinationPath, filename) => {
    const fullPath = path.join(destinationPath, filename);
    logger.debug('[processAndSaveImage] Kép mentése indul.', { path: fullPath });

    await fs.promises.mkdir(destinationPath, { recursive: true });
    await sharp(buffer).webp({ quality: 80 }).toFile(fullPath);

    logger.debug('[processAndSaveImage] Kép sikeresen mentve.', { path: fullPath });
    return filename;
};

// =================================================================
// === EXPORTÁLT MIDDLEWARE-EK ===
// =================================================================

exports.uploadIdCardImageMiddleware = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }
});
exports.validateIdCardType = createValidatorMiddleware(ALLOWED_MIMETYPES.id_card);

exports.uploadGalleryImageMiddleware = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }
});
exports.validateGalleryType = createValidatorMiddleware(ALLOWED_MIMETYPES.gallery);
exports.validateGalleryTypeOptional = createValidatorMiddleware(ALLOWED_MIMETYPES.gallery, false);

// Facility images upload middleware with security
exports.uploadFacilityImageMiddleware = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }
});
exports.validateFacilityImageType = createValidatorMiddleware(ALLOWED_MIMETYPES.gallery);

// Secure facility image processing and saving
exports.processAndSaveFacilityImage = async (buffer, imageType = 'listing') => {
    const destinationPath = path.join(__dirname, '../public/images/facilities');
    const timestamp = Date.now();
    const secureFilename = `facility-${imageType}-${timestamp}.webp`;
    
    await fs.promises.mkdir(destinationPath, { recursive: true });
    await sharp(buffer).webp({ quality: 80 }).toFile(path.join(destinationPath, secureFilename));
    
    logger.debug('[processAndSaveFacilityImage] Kép sikeresen mentve.', { filename: secureFilename });
    return `/images/facilities/${secureFilename}`;
};

// News images upload middleware with security
exports.uploadNewsImageMiddleware = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }
});
exports.validateNewsImageType = createValidatorMiddleware(ALLOWED_MIMETYPES.gallery);

// Secure news image processing and saving
exports.processAndSaveNewsImage = async (buffer, filename) => {
    const destinationPath = path.join(__dirname, '../public/images/news');
    const timestamp = Date.now();
    const secureFilename = `news-${timestamp}.webp`;
    
    await fs.promises.mkdir(destinationPath, { recursive: true });
    await sharp(buffer).webp({ quality: 80 }).toFile(path.join(destinationPath, secureFilename));
    
    logger.debug('[processAndSaveNewsImage] Kép sikeresen mentve.', { filename: secureFilename });
    return `/images/news/${secureFilename}`;
};

// News PDF upload middleware with security
exports.uploadNewsPdfMiddleware = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit for PDFs
});
exports.validateNewsPdfType = createValidatorMiddleware(ALLOWED_MIMETYPES.pdf);

// Secure news PDF processing and saving
exports.processAndSaveNewsPdf = async (buffer, filename) => {
    const destinationPath = path.join(__dirname, '../public/dokumentumok/news');
    const timestamp = Date.now();
    const originalName = path.basename(filename, path.extname(filename));
    const secureFilename = `news-${originalName}-${timestamp}.pdf`;
    
    await fs.promises.mkdir(destinationPath, { recursive: true });
    await fs.promises.writeFile(path.join(destinationPath, secureFilename), buffer);
    
    logger.debug('[processAndSaveNewsPdf] PDF sikeresen mentve a news mappába.', { filename: secureFilename });
    return `/dokumentumok/news/${secureFilename}`;
};

// Facility house rules PDF upload middleware with security
exports.uploadFacilityHouseRulesPdfMiddleware = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit for PDFs
});
exports.validateFacilityHouseRulesPdfType = createValidatorMiddleware(ALLOWED_MIMETYPES.pdf);

// Secure facility house rules PDF processing and saving
exports.processAndSaveFacilityHouseRulesPdf = async (buffer, filename) => {
    const destinationPath = path.join(__dirname, '../public/dokumentumok/hazirendek');
    const timestamp = Date.now();
    const originalName = path.basename(filename, path.extname(filename));
    const secureFilename = `hazirend-${originalName}-${timestamp}.pdf`;
    
    await fs.promises.mkdir(destinationPath, { recursive: true });
    await fs.promises.writeFile(path.join(destinationPath, secureFilename), buffer);
    
    logger.debug('[processAndSaveFacilityHouseRulesPdf] PDF sikeresen mentve a házirendek mappába.', { filename: secureFilename });
    return `/dokumentumok/hazirendek/${secureFilename}`;
};

exports.processAndSaveImage = processAndSaveImage;
