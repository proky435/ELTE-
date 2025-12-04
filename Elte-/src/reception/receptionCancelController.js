// src/reception/receptionCancelController.js
const pool = require('../../config/db');
const logger = require('../../config/logger');
const systemSettings = require('../../services/systemSettingsService');

/**
 * POST /reception/api/bookings/:id/cancel - Recepciós foglalás lemondás
 */
exports.cancelBookingReception = async (req, res, next) => {
    const bookingId = parseInt(req.params.id);
    const receptionistId = req.user.id;
    
    if (!bookingId || isNaN(bookingId)) {
        return res.status(400).json({ success: false, message: 'Érvénytelen foglalás azonosító.' });
    }
    
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        
        // Foglalás lekérdezése
        const [bookings] = await connection.execute(`
            SELECT b.*, r.facility_id 
            FROM bookings b 
            JOIN resources r ON b.resource_id = r.id 
            WHERE b.id = ? FOR UPDATE
        `, [bookingId]);
        
        if (bookings.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'A foglalás nem található.' });
        }
        
        const booking = bookings[0];
        
        // Ellenőrizzük, hogy a recepciós hozzáfér-e ehhez a létesítményhez
        const hasAccess = req.user.facilityRoles.some(fr => fr.facility_id == booking.facility_id);
        if (!hasAccess) {
            await connection.rollback();
            return res.status(403).json({ success: false, message: 'Nincs jogosultsága ehhez a létesítményhez.' });
        }
        
        if (booking.status === 'cancelled') {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Ez a foglalás már le van mondva.' });
        }
        
        // Payment status logika
        let newPaymentStatus = booking.payment_status;
        if (booking.payment_status === 'pending_payment' || booking.payment_status === 'failed') {
            newPaymentStatus = 'cancelled_unpaid';
        } else if (booking.payment_status === 'paid') {
            newPaymentStatus = 'cancelled_paid';
            
            // Kredit visszatérítés ellenőrzése
            const enableCreditRefunds = await systemSettings.get('enable_credit_refunds');
            if (enableCreditRefunds === 'true') {
                if (booking.final_price > 0) {
                    // Kredit jóváírás a credits controller használatával
                    const creditsController = require('../credits/creditsController');
                    await creditsController.addCredit(
                        booking.user_id,
                        booking.final_price,
                        'refund',
                        'booking',
                        bookingId,
                        'Recepciós által lemondott foglalás visszatérítése',
                        receptionistId
                    );
                    
                    logger.info(`Recepciós kredit jóváírás: ${booking.final_price} Ft a ${booking.user_id} felhasználónak a ${bookingId} foglalás lemondása miatt`);
                }
            }
        }
        
        // Foglalás lemondása
        await connection.execute(`
            UPDATE bookings 
            SET status = 'cancelled', payment_status = ?, updated_by = ?, updated_at = NOW() 
            WHERE id = ?
        `, [newPaymentStatus, receptionistId, bookingId]);
        
        await connection.commit();
        
        logger.info(`Recepciós foglalás lemondás: ${bookingId} - ${receptionistId} által`);
        res.json({ success: true, message: 'Foglalás sikeresen lemondva.' });
        
    } catch (error) {
        if (connection) await connection.rollback();
        logger.error('Hiba a recepciós foglalás lemondásakor:', error);
        res.status(500).json({ success: false, message: 'Szerver hiba történt.' });
    } finally {
        if (connection) connection.release();
    }
};
