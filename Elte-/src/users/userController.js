// controllers/admin/userController.js
// VÉGLEGES, JAVÍTOTT VERZIÓ, AMI A SZEREPKÖRÖKET HELYESEN KEZELI ÉS EGY KÖZÖS ŰRLAPOT SZOLGÁL KI

const pool = require('../../config/db');
const logger = require('../../config/logger');
const bcrypt = require('bcryptjs');
const { SALT_ROUNDS } = require('../../config/constants');
const { validationResult, body } = require('express-validator');
const fs = require('fs');
const path = require('path');
const { auditLog } = require('../../utils/auditLogger');

/**
 * GET /admin/users - Felhasználók listázása szerepkörökkel
 */
exports.listUsers = async (request, response, next) => {
    let connection;
    try {
        connection = await pool.getConnection();
        // JAVÍTVA: A 'ufr.role' helyett a 'roles' táblából vesszük a nevet
        const [users] = await connection.execute(`
            SELECT 
                u.id, u.username, u.email, u.fullname, u.created_at,
                (SELECT GROUP_CONCAT(r.name SEPARATOR ', ') FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = u.id) as global_roles,
                (SELECT GROUP_CONCAT(CONCAT(f.name, ': ', r.name) SEPARATOR '; ') 
                 FROM user_facility_roles ufr 
                 JOIN facilities f ON ufr.facility_id = f.id 
                 JOIN roles r ON ufr.role_id = r.id 
                 WHERE ufr.user_id = u.id) as facility_roles
            FROM users u
            GROUP BY u.id
            ORDER BY u.id ASC
        `);

        response.render('admin/users', {
            title: 'Felhasználók Kezelése',
            users: users,
            loggedInUserId: request.user.id,
            current: 'users',
            username: request.user.username || request.user.fullname || 'Admin',
            csrfToken: request.csrfToken ? request.csrfToken() : ''
        });
    } catch (error) {
        logger.error("Hiba a felhasználók listázásakor (admin).", { errorMessage: error.message, stack: error.stack });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * GET /admin/users/add VAGY /admin/users/edit/:id
 * Megjeleníti a felhasználó szerkesztő/létrehozó űrlapot.
 */
exports.showUserForm = async (request, response, next) => {
    const userId = request.params.id;
    const isEditMode = !!userId;
    let connection;
    try {
        connection = await pool.getConnection();
        const [allRoles] = await connection.execute('SELECT id, name FROM roles ORDER BY name');
        const [allFacilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        
        let user = {};
        let userGlobalRoles = [];
        let userFacilityRoles = {}; // Objektum: { facility_id: role_id }

        if (isEditMode) {
            const [userRows] = await connection.execute('SELECT id, username, email, fullname FROM users WHERE id = ?', [userId]);
            if (userRows.length === 0) {
                request.flash('error', 'Felhasználó nem található.');
                return response.redirect('/admin/users');
            }
            user = userRows[0];
            
            const [globalRoleRows] = await connection.execute('SELECT role_id FROM user_roles WHERE user_id = ?', [userId]);
            userGlobalRoles = globalRoleRows.map(r => r.role_id);
            
            // JAVÍTVA: role_id-t olvasunk ki
            const [facilityRoleRows] = await connection.execute('SELECT facility_id, role_id FROM user_facility_roles WHERE user_id = ?', [userId]);
            facilityRoleRows.forEach(fr => {
                userFacilityRoles[fr.facility_id] = fr.role_id;
            });
        }

        response.render('admin/user_form', {
            titleAction: isEditMode ? `Felhasználó Szerkesztése: ${user.username}` : 'Új Felhasználó Létrehozása',
            user: user,
            allRoles: allRoles,
            allFacilities: allFacilities,
            userGlobalRoles: userGlobalRoles,
            userRoles: userGlobalRoles,
            userFacilityRoles: userFacilityRoles,
            isEditMode: isEditMode,
            formData: user,
            errors: {},
            csrfToken: request.csrfToken()
        });

    } catch (error) {
        logger.error(`Hiba a felhasználói űrlap betöltésekor.`, { error: error.message, userId });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * POST /admin/users/add VAGY /admin/users/edit/:id
 * Kezeli a felhasználó létrehozását vagy frissítését.
 */
exports.upsertUser = [
    // Validáció
    body('username').notEmpty().withMessage('A felhasználónév kötelező.'),
    body('email').isEmail().withMessage('Érvénytelen e-mail cím.'),
    body('password').if((value, { req }) => !req.params.id || value).isLength({ min: 6 }).withMessage('A jelszónak legalább 6 karakternek kell lennie.'),
    
    async (request, response, next) => {
        const errors = validationResult(request);
        const userId = request.params.id;
        const isEditMode = !!userId;
        const { username, email, fullname, password, global_roles, facility_roles, is_admin, user_group } = request.body;
        
        logger.info(`User ${isEditMode ? 'edit' : 'create'} started`, { 
            userId, 
            isEditMode, 
            userRoles: request.user.roles,
            globalRoles: request.user.globalRoles,
            url: request.originalUrl 
        });
        const assignedGlobalRoles = Array.isArray(global_roles) ? global_roles.map(Number) : (global_roles ? [Number(global_roles)] : []);
        
        if (!errors.isEmpty()) {
            request.flash('error', errors.array().map(e => e.msg).join('<br>'));
            return response.redirect(isEditMode ? `/admin/users/edit/${userId}` : '/admin/users/add');
        }

        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            let targetUserId = userId;

            if (isEditMode) {
                // FRISSÍTÉS
                await connection.execute(
                    'UPDATE users SET username = ?, email = ?, fullname = ?, is_admin = ?, user_group = ? WHERE id = ?',
                    [username, email, fullname || null, is_admin ? 1 : 0, user_group || null, userId]
                );
                if (password) {
                    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
                    await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [hashedPassword, userId]);
                }
            } else {
                // LÉTREHOZÁS
                const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
                const [result] = await connection.execute(
                    'INSERT INTO users (username, email, password_hash, fullname, is_admin, user_group, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
                    [username, email, hashedPassword, fullname || null, is_admin ? 1 : 0, user_group || null]
                );
                targetUserId = result.insertId;
                await auditLog({
                    userId: request.user.id,
                    ip: request.ip,
                    actionType: 'USER_CREATED',
                    targetType: 'user',
                    targetId: targetUserId,
                    details: { username, email, fullname }
                });
            }

            // FRISSÍTÉS
            if (isEditMode) {
                await auditLog({
                    userId: request.user.id,
                    ip: request.ip,
                    actionType: 'USER_UPDATED',
                    targetType: 'user',
                    targetId: targetUserId,
                    details: { username, email, fullname }
                });
            }

            // SZEREPKÖRÖK FRISSÍTÉSE
            await connection.execute('DELETE FROM user_roles WHERE user_id = ?', [targetUserId]);
            if (assignedGlobalRoles.length > 0) {
                const roleValues = assignedGlobalRoles.map(roleId => [targetUserId, roleId]);
                await connection.query('INSERT INTO user_roles (user_id, role_id) VALUES ?', [roleValues]);
            }

            // JAVÍTVA: LÉTESÍTMÉNY SZEREPKÖRÖK FRISSÍTÉSE a role_id-val
            await connection.execute('DELETE FROM user_facility_roles WHERE user_id = ?', [targetUserId]);
            if (facility_roles) {
                console.log('DEBUG facility_roles:', facility_roles); // LOGOLÁS: mit kap a backend
                let facilityRoleEntries = [];
                if (Array.isArray(facility_roles)) {
                    // Ha tömb, akkor index+1 a facility_id (mert 0-tól indexel)
                    facilityRoleEntries = facility_roles
                        .map((roleId, idx) => [targetUserId, idx + 1, parseInt(roleId)])
                        .filter(([, , roleId]) => roleId && !isNaN(roleId));
                } else {
                    // Ha objektum, akkor a kulcs a facility_id
                    facilityRoleEntries = Object.entries(facility_roles)
                        .filter(([facilityId, roleId]) =>
                            roleId && roleId.trim() !== '' &&
                            facilityId && !isNaN(parseInt(facilityId)) && parseInt(facilityId) > 0
                        )
                        .map(([facilityId, roleId]) => [targetUserId, parseInt(facilityId), parseInt(roleId)]);
                }
                if (facilityRoleEntries.length > 0) {
                    console.log('facilityRoleEntries:', facilityRoleEntries); // LOGOLÁS: ide kerülnek a beszúrandó sorok
                    const placeholders = facilityRoleEntries.map(() => '(?, ?, ?)').join(',');
                    const values = facilityRoleEntries.flat();
                    await connection.query(
                        `INSERT INTO user_facility_roles (user_id, facility_id, role_id) VALUES ${placeholders}`,
                        values
                    );
                }
            }

            await connection.commit();
            logger.info(`User ${isEditMode ? 'update' : 'create'} successful, about to redirect to /admin/users`, { userId, isEditMode });
            request.flash('success', `Felhasználó sikeresen ${isEditMode ? 'frissítve' : 'létrehozva'}.`);
            logger.info('Calling response.redirect("/admin/users")');
            return response.redirect('/admin/users');

        } catch (error) {
            if (connection) await connection.rollback();
            logger.error(`Hiba a felhasználó ${isEditMode ? 'frissítésekor' : 'létrehozásakor'}.`, { error: error.message, userId });
            request.flash('error', `Hiba: ${error.code === 'ER_DUP_ENTRY' ? 'A felhasználónév vagy email cím már foglalt.' : 'Adatbázis hiba.'}`);
            response.redirect(isEditMode ? `/admin/users/edit/${userId}` : '/admin/users/add');
        } finally {
            if (connection) connection.release();
        }
    }
];

/**
 * POST /admin/users/delete/:id - Felhasználó törlése
 */
exports.deleteUser = async (request, response, next) => {
    const userIdToDelete = request.params.id;
    if (userIdToDelete == request.user.id) {
        request.flash('error', 'Saját magadat nem törölheted!');
        return response.redirect('/admin/users');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [userToDelete] = await connection.execute('SELECT username, email FROM users WHERE id = ?', [userIdToDelete]);
        await connection.execute('DELETE FROM users WHERE id = ?', [userIdToDelete]);
        await auditLog({
            userId: request.user.id,
            ip: request.ip,
            actionType: 'ADMIN_USER_DELETED',
            targetType: 'user',
            targetId: userIdToDelete,
            details: { deleted_user: userToDelete[0] }
        });
        request.flash('success', 'Felhasználó sikeresen törölve.');
        response.redirect('/admin/users');
    } catch (error) {
        logger.error(`Hiba a felhasználó (ID: ${userIdToDelete}) törlésekor.`, { error: error.message });
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            request.flash('error', 'A felhasználó nem törölhető, mert kapcsolódó adatok (pl. foglalások) tartoznak hozzá!');
        } else {
            request.flash('error', 'Adatbázis hiba történt a törlés során.');
        }
        response.redirect('/admin/users');
    } finally {
        if (connection) connection.release();
    }
};

// === IGazolvány-ellenőrző admin funkció ===

// GET /admin/id-validations - várólista
exports.listIdValidations = async (req, res, next) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [rows] = await connection.execute(`
            SELECT v.*, u.username, u.fullname, u.email
            FROM user_group_validations v
            JOIN users u ON v.user_id = u.id
            WHERE v.status = 'pending'
            ORDER BY v.uploaded_at ASC
        `);
        const [checkedRows] = await connection.execute(`
            SELECT v.*, u.username, u.fullname, u.email
            FROM user_group_validations v
            JOIN users u ON v.user_id = u.id
            WHERE v.status IN ('approved', 'rejected')
            ORDER BY v.uploaded_at DESC
            LIMIT 20
        `);
        res.render('admin/id_validations', { 
            validations: rows, 
            checkedValidations: checkedRows,
            username: req.user.username || req.user.fullname || 'Admin',
            csrfToken: req.csrfToken ? req.csrfToken() : ''
        });
    } catch (err) {
        logger.error('Hiba az igazolvány validációk listázásakor.', { error: err.message });
        next(err);
    } finally {
        if (connection) connection.release();
    }
};

// POST /admin/id-validations/:id/approve
exports.approveIdValidation = async (req, res, next) => {
    const validationId = req.params.id;
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        
        const [rows] = await connection.execute('SELECT * FROM user_group_validations WHERE id = ?', [validationId]);
        if (!rows.length) {
            req.flash('error_msg', 'Nem található igazolvány rekord.');
            return res.redirect('/admin/users/id-validations');
        }
        const validation = rows[0];
        // --- KONVERZIÓ: csak helyes értékek kerülhetnek be ---
        const groupMap = {
            'diák': 'Diák',
            'diak': 'Diák',
            'alumnus': 'Alumnus',
            'alumni': 'Alumnus',
            'dolgozó': 'Dolgozó',
            'dolgozo': 'Dolgozó',
        };
        let groupType = validation.group_type;
        if (groupType) groupType = groupType.trim().toLowerCase();
        const normalizedGroup = groupMap[groupType] || 'Mindenki';
        const validUntil = new Date();
        validUntil.setMonth(validUntil.getMonth() + 6);
        await connection.execute('UPDATE users SET user_group = ?, group_valid_until = ? WHERE id = ?', [normalizedGroup, validUntil, validation.user_id]);
        await connection.execute(
            'UPDATE user_group_validations SET status = "approved", validated_by = ?, validated_at = NOW() WHERE id = ?', 
            [req.user.id, validationId]
        );
        if (validation.image_path && fs.existsSync(validation.image_path)) {
            fs.unlinkSync(validation.image_path);
        }
        await auditLog({
            userId: req.user.id,
            ip: req.ip,
            actionType: 'ID_VALIDATION_APPROVED',
            targetType: 'user_group_validation',
            targetId: validationId,
            details: { user_id: validation.user_id, new_group: normalizedGroup }
        });
        
        await connection.commit();
        req.flash('success_msg', 'Igazolvány jóváhagyva, csoport beállítva!');
        res.redirect('/admin/users/id-validations');
    } catch (err) {
        if (connection) await connection.rollback();
        logger.error('Hiba az igazolvány jóváhagyásakor.', { error: err.message, validationId });
        req.flash('error_msg', 'Hiba történt az igazolvány jóváhagyása során.');
        res.redirect('/admin/users/id-validations');
    } finally {
        if (connection) connection.release();
    }
};

// POST /admin/id-validations/:id/reject
exports.rejectIdValidation = async (req, res, next) => {
    const validationId = req.params.id;
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        
        // Lekérjük a validációs rekordot
        const [rows] = await connection.execute('SELECT * FROM user_group_validations WHERE id = ?', [validationId]);
        if (!rows.length) {
            req.flash('error_msg', 'Nem található igazolvány rekord.');
            return res.redirect('/admin/users/id-validations');
        }
        const validation = rows[0];
        // Frissítjük a validáció státuszát
        await connection.execute(
            'UPDATE user_group_validations SET status = "rejected", validated_by = ?, validated_at = NOW() WHERE id = ?', 
            [req.user.id, validationId]
        );
        // Kép törlése
        if (validation.image_path && fs.existsSync(validation.image_path)) {
            fs.unlinkSync(validation.image_path);
        }
        await auditLog({
            userId: req.user.id,
            ip: req.ip,
            actionType: 'ID_VALIDATION_REJECTED',
            targetType: 'user_group_validation',
            targetId: validationId,
            details: { user_id: validation.user_id }
        });
        
        await connection.commit();
        req.flash('info_msg', 'Igazolvány elutasitva, kép törölve.');
        res.redirect('/admin/users/id-validations');
    } catch (err) {
        if (connection) await connection.rollback();
        logger.error('Hiba az igazolvány elutasitásakor.', { error: err.message, validationId });
        req.flash('error_msg', 'Hiba történt az igazolvány elutasitása során.');
        res.redirect('/admin/users/id-validations');
    } finally {
        if (connection) connection.release();
    }
};
