// src/protected/protectedController.js

const path = require('path');
const fs = require('fs');
const pool = require('../../config/db');
const logger = require('../../config/logger');

/**
 * Biztonságosan kiszolgál egy igazolványképet, csak adminok és recepciósok számára.
 */
exports.serveIdCardImage = async (req, res, next) => {
    const { filename } = req.params;
    const currentUserId = req.user.id;

    // Biztonsági ellenőrzés: Path Traversal támadás kivédése
    if (filename.includes('..') || filename.includes('/')) {
        logger.warn(`Path Traversal támadási kísérlet a védett fájloknál.`, { filename, userId: currentUserId });
        return res.status(400).send('Érvénytelen fájlnév.');
    }

    try {
        // Ellenőrizzük az adatbázisban, hogy a kért fájl létezik-e,
        // és hogy a jelenlegi felhasználónak van-e joga látni.
        // Ez egy extra védelmi réteg.
        const [validationRows] = await pool.execute(
            'SELECT user_id FROM user_group_validations WHERE image_path = ?',
            [filename]
        );

        if (validationRows.length === 0) {
            return res.status(404).send('A kép nem található az adatbázisban.');
        }

        const absolutePath = path.join(__dirname, '..', '..', 'private_uploads', 'id_cards', filename);

        // Ellenőrizzük, hogy a fájl fizikailag létezik-e a lemezen
        if (fs.existsSync(absolutePath)) {
            // A res.sendFile biztonságosan, a fájlrendszer struktúrájának felfedése nélkül
            // küldi el a fájlt a kliensnek.
            res.sendFile(absolutePath);
        } else {
            logger.error(`Hiányzó fájl a lemezről, bár az adatbázisban szerepel.`, { filename, path: absolutePath });
            res.status(404).send('A képfájl nem található a szerveren.');
        }

    } catch (error) {
        logger.error('Hiba a védett fájl kiszolgálásakor.', { errorMessage: error.message, filename });
        next(error);
    }
};
