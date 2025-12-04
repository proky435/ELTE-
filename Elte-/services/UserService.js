const pool = require('../config/db');
const logger = require('../config/logger');
const bcrypt = require('bcrypt');
const { auditLog } = require('../utils/auditLogger');

/**
 * User Service - Felhasználó kezelési business logika
 */
class UserService {
    /**
     * Felhasználó létrehozása
     */
    async createUser(userData, createdBy) {
        const {
            username,
            email,
            fullname,
            password,
            user_group = 'student',
            is_active = 1
        } = userData;

        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            // 1. Egyediség ellenőrzése
            await this.checkUserUniqueness(connection, username, email);

            // 2. Jelszó hashelése
            const hashedPassword = await bcrypt.hash(password, 12);

            // 3. Felhasználó beszúrása
            const [result] = await connection.execute(`
                INSERT INTO users (username, email, fullname, password, user_group, is_active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, NOW())
            `, [username, email, fullname, hashedPassword, user_group, is_active]);

            const userId = result.insertId;

            // 4. Audit log
            await auditLog(createdBy, 'user_created', 'users', userId, {
                username,
                email,
                user_group
            });

            await connection.commit();
            logger.info(`Új felhasználó létrehozva: ${username}`, { userId, createdBy });

            return { id: userId, username, email, fullname };

        } catch (error) {
            if (connection) await connection.rollback();
            logger.error('Hiba a felhasználó létrehozásakor:', error);
            throw error;
        } finally {
            if (connection) connection.release();
        }
    }

    /**
     * Felhasználó frissítése
     */
    async updateUser(userId, userData, updatedBy) {
        const {
            username,
            email,
            fullname,
            password,
            user_group,
            is_active
        } = userData;

        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            // 1. Felhasználó létezésének ellenőrzése
            const existingUser = await this.getUserById(connection, userId);
            if (!existingUser) {
                throw new Error('A felhasználó nem található');
            }

            // 2. Egyediség ellenőrzése (ha változtak az adatok)
            if (username !== existingUser.username || email !== existingUser.email) {
                await this.checkUserUniqueness(connection, username, email, userId);
            }

            // 3. Frissítési adatok összeállítása
            const updateFields = [];
            const updateValues = [];

            if (username) {
                updateFields.push('username = ?');
                updateValues.push(username);
            }
            if (email) {
                updateFields.push('email = ?');
                updateValues.push(email);
            }
            if (fullname) {
                updateFields.push('fullname = ?');
                updateValues.push(fullname);
            }
            if (user_group) {
                updateFields.push('user_group = ?');
                updateValues.push(user_group);
            }
            if (typeof is_active !== 'undefined') {
                updateFields.push('is_active = ?');
                updateValues.push(is_active);
            }

            // 4. Jelszó frissítése ha megadták
            if (password) {
                const hashedPassword = await bcrypt.hash(password, 12);
                updateFields.push('password = ?');
                updateValues.push(hashedPassword);
            }

            updateFields.push('updated_at = NOW()');
            updateValues.push(userId);

            // 5. Frissítés végrehajtása
            await connection.execute(`
                UPDATE users SET ${updateFields.join(', ')} WHERE id = ?
            `, updateValues);

            // 6. Audit log
            await auditLog(updatedBy, 'user_updated', 'users', userId, {
                changes: userData,
                previous: existingUser
            });

            await connection.commit();
            logger.info(`Felhasználó frissítve: ${userId}`, { updatedBy });

            return { success: true };

        } catch (error) {
            if (connection) await connection.rollback();
            logger.error('Hiba a felhasználó frissítésekor:', error);
            throw error;
        } finally {
            if (connection) connection.release();
        }
    }

    /**
     * Felhasználó törlése (soft delete)
     */
    async deleteUser(userId, deletedBy) {
        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            // 1. Felhasználó létezésének ellenőrzése
            const user = await this.getUserById(connection, userId);
            if (!user) {
                throw new Error('A felhasználó nem található');
            }

            // 2. Aktív foglalások ellenőrzése
            const [activeBookings] = await connection.execute(`
                SELECT COUNT(*) as count FROM bookings 
                WHERE user_id = ? AND status IN ('confirmed', 'pending_payment') 
                AND start_time > NOW()
            `, [userId]);

            if (activeBookings[0].count > 0) {
                throw new Error('A felhasználónak aktív foglalásai vannak, nem törölhető');
            }

            // 3. Soft delete
            await connection.execute(`
                UPDATE users SET is_active = 0, deleted_at = NOW() WHERE id = ?
            `, [userId]);

            // 4. Audit log
            await auditLog(deletedBy, 'user_deleted', 'users', userId, {
                username: user.username,
                email: user.email
            });

            await connection.commit();
            logger.info(`Felhasználó törölve: ${userId}`, { deletedBy });

            return { success: true };

        } catch (error) {
            if (connection) await connection.rollback();
            logger.error('Hiba a felhasználó törlésekor:', error);
            throw error;
        } finally {
            if (connection) connection.release();
        }
    }

    /**
     * Felhasználók listázása szűrőkkel
     */
    async getUsers(filters = {}) {
        const {
            search,
            user_group,
            is_active,
            limit = 50,
            offset = 0
        } = filters;

        let connection;
        try {
            connection = await pool.getConnection();

            let query = `
                SELECT 
                    id, username, email, fullname, user_group, 
                    is_active, created_at, updated_at
                FROM users 
                WHERE 1=1
            `;

            const params = [];

            if (search) {
                query += ' AND (username LIKE ? OR email LIKE ? OR fullname LIKE ?)';
                const searchPattern = `%${search}%`;
                params.push(searchPattern, searchPattern, searchPattern);
            }

            if (user_group) {
                query += ' AND user_group = ?';
                params.push(user_group);
            }

            if (typeof is_active !== 'undefined') {
                query += ' AND is_active = ?';
                params.push(is_active);
            }

            query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
            params.push(limit, offset);

            const [users] = await connection.execute(query, params);

            // Összesített statisztikák
            const [countResult] = await connection.execute(
                query.replace('SELECT id, username,', 'SELECT COUNT(*) as total,')
                     .replace(/ORDER BY.*LIMIT.*OFFSET.*/, ''),
                params.slice(0, -2)
            );

            return {
                users,
                total: countResult[0].total,
                limit,
                offset
            };

        } catch (error) {
            logger.error('Hiba a felhasználók lekérdezésekor:', error);
            throw error;
        } finally {
            if (connection) connection.release();
        }
    }

    /**
     * Felhasználó szerepkörök kezelése
     */
    async assignFacilityRole(userId, facilityId, role, assignedBy) {
        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            // 1. Létező szerepkör ellenőrzése
            const [existing] = await connection.execute(`
                SELECT id FROM user_facility_roles 
                WHERE user_id = ? AND facility_id = ?
            `, [userId, facilityId]);

            if (existing.length > 0) {
                // Frissítés
                await connection.execute(`
                    UPDATE user_facility_roles 
                    SET role = ?, updated_at = NOW() 
                    WHERE user_id = ? AND facility_id = ?
                `, [role, userId, facilityId]);
            } else {
                // Új szerepkör
                await connection.execute(`
                    INSERT INTO user_facility_roles (user_id, facility_id, role, created_at)
                    VALUES (?, ?, ?, NOW())
                `, [userId, facilityId, role]);
            }

            // 2. Audit log
            await auditLog(assignedBy, 'user_role_assigned', 'user_facility_roles', null, {
                user_id: userId,
                facility_id: facilityId,
                role
            });

            await connection.commit();
            logger.info(`Szerepkör hozzárendelve: User ${userId}, Facility ${facilityId}, Role ${role}`);

            return { success: true };

        } catch (error) {
            if (connection) await connection.rollback();
            logger.error('Hiba a szerepkör hozzárendelésekor:', error);
            throw error;
        } finally {
            if (connection) connection.release();
        }
    }

    /**
     * Privát segédmetódusok
     */
    async checkUserUniqueness(connection, username, email, excludeUserId = null) {
        let query = 'SELECT id, username, email FROM users WHERE (username = ? OR email = ?)';
        const params = [username, email];

        if (excludeUserId) {
            query += ' AND id != ?';
            params.push(excludeUserId);
        }

        const [existing] = await connection.execute(query, params);

        if (existing.length > 0) {
            const existingUser = existing[0];
            if (existingUser.username === username) {
                throw new Error('Ez a felhasználónév már foglalt');
            }
            if (existingUser.email === email) {
                throw new Error('Ez az email cím már használatban van');
            }
        }
    }

    async getUserById(connection, userId) {
        const [users] = await connection.execute(
            'SELECT * FROM users WHERE id = ?',
            [userId]
        );
        return users[0] || null;
    }
}

module.exports = new UserService();
