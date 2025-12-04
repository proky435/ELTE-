// controllers/admin/globalRoleController.js

const pool = require('../../config/db');
const logger = require('../../config/logger');
const { auditLog } = require('../../utils/auditLogger');

// =================================================================
// === GLOBÁLIS SZEREPKÖR KEZELÉS ===
// =================================================================

// Globális szerepkör hozzáadása felhasználóhoz
exports.addGlobalRole = async (req, res) => {
    let connection;
    
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        
        const { user_id, role_id } = req.body;
        
        logger.info('Globális szerepkör hozzáadása kezdődik:', { user_id, role_id });
        
        // Validáció
        if (!user_id || !role_id) {
            await connection.rollback();
            req.flash('error', 'Minden mező kitöltése kötelező.');
            logger.error('Validációs hiba: hiányzó mezők');
            return res.redirect('/admin/settings');
        }
        
        // Felhasználó adatainak lekérése
        const [userRows] = await connection.execute(
            'SELECT id, username, email FROM users WHERE id = ? AND is_active = 1',
            [user_id]
        );
        
        if (userRows.length === 0) {
            await connection.rollback();
            req.flash('error', 'A kiválasztott felhasználó nem található vagy nem aktív.');
            logger.error('Felhasználó nem található:', { user_id });
            return res.redirect('/admin/settings');
        }
        
        const user = userRows[0];
        logger.info('Felhasználó megtalálva:', { user });
        
        // Ellenőrizzük, hogy már van-e ilyen globális szerepkör hozzárendelve
        const [existingRows] = await connection.execute(
            'SELECT user_id FROM user_roles WHERE user_id = ? AND role_id = ?',
            [user.id, role_id]
        );
        
        logger.info('Meglévő szerepkörök ellenőrzése:', { existingCount: existingRows.length });
        
        if (existingRows.length > 0) {
            await connection.rollback();
            req.flash('error', 'Ez a felhasználó már rendelkezik ezzel a globális szerepkörrel.');
            logger.error('Szerepkör már létezik');
            return res.redirect('/admin/settings');
        }
        
        // Globális szerepkör hozzáadása
        logger.info('Szerepkör beszúrása az adatbázisba...');
        const [insertResult] = await connection.execute(
            'INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, ?, NOW())',
            [user.id, role_id]
        );
        
        logger.info('Beszúrás eredménye:', { insertResult });
        
        if (insertResult.affectedRows === 0) {
            throw new Error('Nem sikerült beszúrni a globális szerepkört');
        }
        
        // Audit log
        await auditLog({
            userId: req.user.id,
            ip: req.ip,
            actionType: 'GLOBAL_ROLE_ASSIGNED',
            targetType: 'user_role',
            targetId: user.id,
            details: {
                assignedUserId: user.id,
                assignedUserEmail: user.email,
                roleId: role_id,
                assignedBy: req.user.id
            }
        });

        await connection.commit();
        logger.info('Tranzakció sikeresen véglegesítve');
        req.flash('success', `Globális szerepkör sikeresen hozzárendelve: ${user.email}`);
        
    } catch (error) {
        if (connection) await connection.rollback();
        logger.error('Hiba a globális szerepkör hozzáadásakor:', { 
            errorMessage: error.message, 
            stack: error.stack,
            user_id,
            role_id 
        });
        req.flash('error', 'Hiba történt a globális szerepkör hozzáadásakor.');
    } finally {
        if (connection) connection.release();
    }
    
    res.redirect('/admin/settings');
};

// Globális szerepkör eltávolítása felhasználótól
exports.removeGlobalRole = async (req, res) => {
    const { user_id, role_id } = req.body;
    let connection;
    
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        
        // Lekérdezzük a felhasználó adatait az audit loghoz
        const [userRows] = await connection.execute(
            'SELECT username, fullname, email FROM users WHERE id = ?',
            [user_id]
        );
        
        if (userRows.length === 0) {
            req.flash('error', 'Nem található felhasználó.');
            return res.redirect('/admin/settings');
        }
        
        const user = userRows[0];
        
        // Eltávolítjuk a globális szerepkört
        const [result] = await connection.execute(
            'DELETE FROM user_roles WHERE user_id = ? AND role_id = ?',
            [user_id, role_id]
        );
        
        if (result.affectedRows === 0) {
            req.flash('error', 'Nem található ilyen globális szerepkör hozzárendelés.');
            return res.redirect('/admin/settings');
        }
        
        await connection.commit();
        
        // Audit log
        await auditLog({
            userId: req.user.id,
            ip: req.ip,
            actionType: 'GLOBAL_ROLE_REMOVED',
            targetType: 'user_role',
            targetId: user_id,
            details: {
                removedUserId: user_id,
                removedUserEmail: user.email,
                removedUserName: user.fullname,
                roleId: role_id,
                removedBy: req.user.username || req.user.email
            }
        });
        
        req.flash('success', `Globális szerepkör sikeresen eltávolítva: ${user.fullname || user.username} (${user.email})`);
        
    } catch (error) {
        if (connection) await connection.rollback();
        logger.error('Hiba a globális szerepkör eltávolításakor:', { errorMessage: error.message });
        req.flash('error', 'Hiba történt a globális szerepkör eltávolításakor.');
    } finally {
        if (connection) connection.release();
    }
    
    res.redirect('/admin/settings');
};
