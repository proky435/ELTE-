const express = require('express');
const router = express.Router();
const db = require('../../config/db');
const logger = require('../../config/logger');

/**
 * Ellenőrzi, hogy a felhasználónév elérhető-e
 * GET /api/check-username?username=teszt
 */
router.get('/check-username', async (req, res) => {
    try {
        const { username } = req.query;
        
        if (!username || username.length < 3) {
            return res.json({ 
                available: false, 
                message: 'A felhasználónév legalább 3 karakter hosszú kell legyen.' 
            });
        }

        const [existingUsers] = await db.execute(
            'SELECT id FROM users WHERE username = ? LIMIT 1', 
            [username]
        );

        const available = existingUsers.length === 0;
        
        res.json({
            available,
            message: available ? 'A felhasználónév elérhető.' : 'Ez a felhasználónév már foglalt.'
        });

        logger.debug('Felhasználónév ellenőrzés', { username, available });

    } catch (error) {
        logger.error('Hiba a felhasználónév ellenőrzésekor', { error: error.message, username: req.query.username });
        res.status(500).json({ 
            available: false, 
            message: 'Szerver hiba történt.' 
        });
    }
});

/**
 * Ellenőrzi, hogy az email cím elérhető-e
 * GET /api/check-email?email=teszt@example.com
 */
router.get('/check-email', async (req, res) => {
    try {
        const { email } = req.query;
        
        if (!email || !email.includes('@')) {
            return res.json({ 
                available: false, 
                message: 'Érvényes email címet adjon meg.' 
            });
        }

        const [existingUsers] = await db.execute(
            'SELECT id FROM users WHERE email = ? LIMIT 1', 
            [email]
        );

        const available = existingUsers.length === 0;
        
        res.json({
            available,
            message: available ? 'Az email cím elérhető.' : 'Ez az email cím már foglalt.'
        });

        logger.debug('Email ellenőrzés', { email, available });

    } catch (error) {
        logger.error('Hiba az email ellenőrzésekor', { error: error.message, email: req.query.email });
        res.status(500).json({ 
            available: false, 
            message: 'Szerver hiba történt.' 
        });
    }
});

module.exports = router;
