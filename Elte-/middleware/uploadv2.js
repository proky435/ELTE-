const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const { fileTypeFromBuffer } = require('file-type');
const logger = require('../config/logger');

// === Általános Feltöltési Konfiguráció ===
// JAVÍTÁS: A fájlt a memóriában tároljuk, nem mentjük azonnal lemezre.
const storage = multer.memoryStorage();

// Engedélyezett fájltípusok listája
const ALLOWED_MIMETYPES = {
    // PDF is engedélyezve az igazolványoknál
    id_card: ['image/jpeg', 'image/png', 'application/pdf'],
    logo: ['image/jpeg', 'image/png', 'image/svg+xml'],
    gallery: ['image/jpeg', 'image/png', 'image/webp']
};

// === Biztonságos Fájlszűrő Függvény ===
const secureFileFilter = (allowedTypes) => async (req, file, cb) => {
    // A multer.memoryStorage a fájlt a `file.buffer`-ben teszi elérhetővé
    if (!file.buffer) {
        return cb(new Error('Hiba: A fájl buffer nem található!'), false);
    }

    try {
        // 1. Mágikus szám ellenőrzés: a fájl valódi tartalmát elemezzük
        const type = await fileTypeFromBuffer(file.buffer);

        if (!type || !allowedTypes.includes(type.mime)) {
            logger.warn(`Nem engedélyezett fájltípus detektálva (magic number). Várt: ${allowedTypes.join(', ')}, Kapott: ${type ? type.mime : 'ismeretlen'}`, { filename: file.originalname });
            return cb(new Error('Hiba: A fájl tartalma nem megengedett!'), false);
        }

        // Ha a fájl típusa rendben van, engedélyezzük a további feldolgozást
        cb(null, true);
    } catch (err) {
        logger.error('Hiba a fájltípus elemzése közben.', { errorMessage: err.message });
        return cb(new Error('Hiba a fájltípus elemzése közben.'), false);
    }
};

// === Képfeldolgozó és Mentő Szolgáltatás ===
// Ez a függvény felel a kép "megtisztításáért" és elmentéséért.
const processAndSaveImage = async (buffer, destinationPath, filename) => {
    const fullPath = path.join(destinationPath, filename);
    
    // Győződj meg róla, hogy a célmappa létezik
    await fs.promises.mkdir(destinationPath, { recursive: true });

    // A sharp segítségével újrarendereljük a képet.
    // Ez a folyamat garantáltan eltávolít minden nem-kép adatot (pl. PHP kódot).
    // A képet WebP formátumba konvertáljuk a jobb teljesítmény érdekében.
    await sharp(buffer)
        .webp({ quality: 80 })
        .toFile(fullPath);
        
    return filename;
};


// === Különböző Middleware-ek Exportálása ===

// Igazolványkép feltöltése
exports.uploadIdCardImageMiddleware = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB limit
    fileFilter: secureFileFilter(ALLOWED_MIMETYPES.id_card)
});

// Logó feltöltése
exports.uploadLogoMiddleware = multer({
    storage: storage,
    limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB limit
    fileFilter: secureFileFilter(ALLOWED_MIMETYPES.logo)
});

// Galéria kép feltöltése
exports.uploadGalleryImageMiddleware = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB limit
    fileFilter: secureFileFilter(ALLOWED_MIMETYPES.gallery)
});

// A képfeldolgozó függvény exportálása, hogy a controllerek is elérjék
exports.processAndSaveImage = processAndSaveImage;
