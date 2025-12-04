const pool = require('../config/db');
const logger = require('../config/logger');
const { auditLog } = require('../utils/auditLogger');
const { validateBookingRules } = require('./bookingRulesValidator');

/**
 * Booking Service - Business logika a foglalások kezeléséhez
 */
class BookingService {
    /**
     * Új foglalás létrehozása
     */
    async createBooking(bookingData, userId) {
        const {
            resource_id,
            start_time,
            end_time,
            guest_name,
            notes,
            payment_method = 'pending_payment'
        } = bookingData;

        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            // 1. Erőforrás ellenőrzése
            const resource = await this.getResourceById(connection, resource_id);
            if (!resource) {
                throw new Error('Az erőforrás nem található');
            }

            // 2. Időpont validáció
            const startDate = new Date(start_time);
            const endDate = new Date(end_time);
            
            if (startDate >= endDate) {
                throw new Error('A befejezési időpont később kell legyen a kezdésinél');
            }

            if (startDate <= new Date()) {
                throw new Error('A kezdési időpont nem lehet múltbeli');
            }

            // 3. Üzleti szabályok ellenőrzése
            const validationResult = await validateBookingRules({
                resource_id,
                start_time: startDate,
                end_time: endDate,
                user_id: userId
            });

            if (!validationResult.isValid) {
                throw new Error(validationResult.message);
            }

            // 4. Ütközés ellenőrzése
            const conflicts = await this.checkBookingConflicts(connection, resource_id, startDate, endDate);
            if (conflicts.length > 0) {
                throw new Error('A kiválasztott időpontban már van foglalás');
            }

            // 5. Ár számítása
            const price = await this.calculateBookingPrice(connection, resource_id, userId, startDate, endDate);
            if (price === null) {
                throw new Error('Nem található ár ehhez az erőforráshoz');
            }

            // 6. Foglalás létrehozása
            const bookingId = await this.insertBooking(connection, {
                resource_id,
                user_id: userId,
                start_time: startDate,
                end_time: endDate,
                guest_name,
                notes,
                final_price: price,
                payment_status: payment_method === 'cash' ? 'paid' : 'pending_payment',
                status: 'confirmed'
            });

            // 7. Audit log
            await auditLog(userId, 'booking_created', 'bookings', bookingId, {
                resource_id,
                start_time: startDate,
                end_time: endDate,
                price
            });

            await connection.commit();
            logger.info(`Új foglalás létrehozva: ${bookingId}`, { userId, resourceId: resource_id });

            return { id: bookingId, price };

        } catch (error) {
            if (connection) await connection.rollback();
            logger.error('Hiba a foglalás létrehozásakor:', error);
            throw error;
        } finally {
            if (connection) connection.release();
        }
    }

    /**
     * Foglalás lemondása
     */
    async cancelBooking(bookingId, userId, isAdmin = false) {
        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            // 1. Foglalás lekérdezése
            const booking = await this.getBookingById(connection, bookingId);
            if (!booking) {
                throw new Error('A foglalás nem található');
            }

            // 2. Jogosultság ellenőrzése
            if (!isAdmin && booking.user_id !== userId) {
                throw new Error('Nincs jogosultsága ehhez a foglaláshoz');
            }

            // 3. Lemondási szabályok ellenőrzése
            const now = new Date();
            const startTime = new Date(booking.start_time);
            const hoursUntilStart = (startTime - now) / (1000 * 60 * 60);

            if (!isAdmin && hoursUntilStart < 24) {
                throw new Error('A foglalást legalább 24 órával előre kell lemondani');
            }

            // 4. Státusz frissítése
            await connection.execute(
                'UPDATE bookings SET status = ?, updated_at = NOW() WHERE id = ?',
                ['cancelled', bookingId]
            );

            // 5. Audit log
            await auditLog(userId, 'booking_cancelled', 'bookings', bookingId, {
                original_status: booking.status,
                cancelled_at: new Date()
            });

            await connection.commit();
            logger.info(`Foglalás lemondva: ${bookingId}`, { userId });

            return { success: true };

        } catch (error) {
            if (connection) await connection.rollback();
            logger.error('Hiba a foglalás lemondásakor:', error);
            throw error;
        } finally {
            if (connection) connection.release();
        }
    }

    /**
     * Foglalások listázása szűrőkkel
     */
    async getBookings(filters = {}) {
        const {
            user_id,
            resource_id,
            facility_id,
            status,
            start_date,
            end_date,
            limit = 50,
            offset = 0
        } = filters;

        let connection;
        try {
            connection = await pool.getConnection();

            let query = `
                SELECT 
                    b.id,
                    b.user_id,
                    b.resource_id,
                    b.start_time,
                    b.end_time,
                    b.status,
                    b.payment_status,
                    b.final_price,
                    b.guest_name,
                    b.notes,
                    b.created_at,
                    u.username,
                    u.fullname,
                    r.name as resource_name,
                    f.name as facility_name
                FROM bookings b
                LEFT JOIN users u ON b.user_id = u.id
                JOIN resources r ON b.resource_id = r.id
                JOIN facilities f ON r.facility_id = f.id
                WHERE 1=1
            `;

            const params = [];

            if (user_id) {
                query += ' AND b.user_id = ?';
                params.push(user_id);
            }

            if (resource_id) {
                query += ' AND b.resource_id = ?';
                params.push(resource_id);
            }

            if (facility_id) {
                query += ' AND r.facility_id = ?';
                params.push(facility_id);
            }

            if (status) {
                query += ' AND b.status = ?';
                params.push(status);
            }

            if (start_date) {
                query += ' AND DATE(b.start_time) >= ?';
                params.push(start_date);
            }

            if (end_date) {
                query += ' AND DATE(b.start_time) <= ?';
                params.push(end_date);
            }

            query += ' ORDER BY b.start_time DESC LIMIT ? OFFSET ?';
            params.push(limit, offset);

            const [bookings] = await connection.execute(query, params);

            // Összesített statisztikák
            const [countResult] = await connection.execute(
                query.replace('SELECT b.id,', 'SELECT COUNT(*) as total,')
                     .replace(/ORDER BY.*LIMIT.*OFFSET.*/, ''),
                params.slice(0, -2)
            );

            return {
                bookings,
                total: countResult[0].total,
                limit,
                offset
            };

        } catch (error) {
            logger.error('Hiba a foglalások lekérdezésekor:', error);
            throw error;
        } finally {
            if (connection) connection.release();
        }
    }

    /**
     * Privát segédmetódusok
     */
    async getResourceById(connection, resourceId) {
        const [resources] = await connection.execute(
            'SELECT * FROM resources WHERE id = ? AND is_active = 1',
            [resourceId]
        );
        return resources[0] || null;
    }

    async getBookingById(connection, bookingId) {
        const [bookings] = await connection.execute(
            'SELECT * FROM bookings WHERE id = ?',
            [bookingId]
        );
        return bookings[0] || null;
    }

    async checkBookingConflicts(connection, resourceId, startTime, endTime) {
        const [conflicts] = await connection.execute(`
            SELECT id FROM bookings 
            WHERE resource_id = ? 
            AND status IN ('confirmed', 'pending_payment')
            AND (
                (start_time <= ? AND end_time > ?) OR
                (start_time < ? AND end_time >= ?) OR
                (start_time >= ? AND end_time <= ?)
            )
        `, [resourceId, startTime, startTime, endTime, endTime, startTime, endTime]);

        return conflicts;
    }

    async calculateBookingPrice(connection, resourceId, userId, startTime, endTime) {
        let userGroup = 'Mindenki';
        
        if (userId) {
            const [users] = await connection.execute(
                'SELECT user_group FROM users WHERE id = ?',
                [userId]
            );
            if (users.length > 0 && users[0].user_group) {
                userGroup = users[0].user_group;
            }
        }

        const durationInMillis = endTime.getTime() - startTime.getTime();
        const durationInHours = durationInMillis / (1000 * 60 * 60);

        const [prices] = await connection.execute(`
            SELECT price, unit FROM prices 
            WHERE resource_id = ? AND user_group IN (?, 'Mindenki')
            ORDER BY FIELD(user_group, ?, 'Mindenki') 
            LIMIT 1
        `, [resourceId, userGroup, userGroup]);

        if (prices.length === 0) {
            return null;
        }

        const { price, unit } = prices[0];

        if (unit.includes('óra')) {
            return Math.round(price * durationInHours);
        } else if (unit.includes('alkalom')) {
            return price;
        }

        return price;
    }

    async insertBooking(connection, bookingData) {
        const [result] = await connection.execute(`
            INSERT INTO bookings (
                resource_id, user_id, start_time, end_time, 
                guest_name, notes, final_price, payment_status, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
        `, [
            bookingData.resource_id,
            bookingData.user_id,
            bookingData.start_time,
            bookingData.end_time,
            bookingData.guest_name,
            bookingData.notes,
            bookingData.final_price,
            bookingData.payment_status,
            bookingData.status
        ]);

        return result.insertId;
    }
}

module.exports = new BookingService();
