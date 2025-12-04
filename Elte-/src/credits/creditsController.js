// src/credits/creditsController.js
const pool = require('../../config/db');
const logger = require('../../config/logger');

/**
 * Felhasználó kredit egyenlegének lekérdezése
 */
exports.getUserCreditBalance = async (userId) => {
    let connection;
    try {
        connection = await pool.getConnection();
        
        const [balanceResult] = await connection.execute(`
            SELECT 
                COALESCE(SUM(CASE WHEN expires_at IS NULL OR expires_at > NOW() THEN amount ELSE 0 END), 0) as available_credits,
                COALESCE(SUM(CASE WHEN expires_at IS NOT NULL AND expires_at <= NOW() THEN amount ELSE 0 END), 0) as expired_credits,
                COALESCE(SUM(amount), 0) as total_credits
            FROM user_credits 
            WHERE user_id = ?
        `, [userId]);
        
        return balanceResult[0] || { available_credits: 0, expired_credits: 0, total_credits: 0 };
        
    } catch (error) {
        logger.error('Hiba a kredit egyenleg lekérdezésekor:', error);
        throw error;
    } finally {
        if (connection) connection.release();
    }
};

/**
 * Kredit jóváírás
 */
exports.addCredit = async (userId, amount, transactionType = 'refund', referenceType = null, referenceId = null, description = null, createdBy = null, expiresAt = null) => {
    let connection;
    try {
        connection = await pool.getConnection();
        
        const [result] = await connection.execute(`
            INSERT INTO user_credits (user_id, amount, transaction_type, reference_type, reference_id, description, created_by, expires_at, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())
        `, [userId, amount, transactionType, referenceType, referenceId, description, createdBy, expiresAt]);
        
        logger.info(`Kredit jóváírás: ${amount} Ft felhasználó ${userId}, tranzakció ID: ${result.insertId}`);
        return result.insertId;
        
    } catch (error) {
        logger.error('Hiba a kredit jóváírásakor:', error);
        throw error;
    } finally {
        if (connection) connection.release();
    }
};

/**
 * Kredit felhasználás
 */
exports.useCredit = async (userId, amount, referenceType = null, referenceId = null, description = null, createdBy = null) => {
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        
        // Ellenőrizzük, hogy van-e elegendő kredit
        const balance = await this.getUserCreditBalance(userId);
        if (balance.available_credits < amount) {
            throw new Error(`Nincs elegendő kredit. Elérhető: ${balance.available_credits} Ft, szükséges: ${amount} Ft`);
        }
        
        // Negatív összeggel rögzítjük a felhasználást
        const [result] = await connection.execute(`
            INSERT INTO user_credits (user_id, amount, transaction_type, reference_type, reference_id, description, created_by, created_at)
            VALUES (?, ?, 'usage', ?, ?, ?, ?, NOW())
        `, [userId, -amount, referenceType, referenceId, description, createdBy]);
        
        await connection.commit();
        logger.info(`Kredit felhasználás: ${amount} Ft felhasználó ${userId}, tranzakció ID: ${result.insertId}`);
        return result.insertId;
        
    } catch (error) {
        if (connection) await connection.rollback();
        logger.error('Hiba a kredit felhasználásakor:', error);
        throw error;
    } finally {
        if (connection) connection.release();
    }
};

/**
 * Felhasználó kredit tranzakcióinak listázása
 */
exports.getUserCreditTransactions = async (userId, limit = 50, offset = 0) => {
    let connection;
    try {
        connection = await pool.getConnection();
        
        const [transactions] = await connection.execute(`
            SELECT 
                uc.*,
                u.username as created_by_username
            FROM user_credits uc
            LEFT JOIN users u ON uc.created_by = u.id
            WHERE uc.user_id = ?
            ORDER BY uc.created_at DESC
            LIMIT ? OFFSET ?
        `, [userId, limit, offset]);
        
        return transactions;
        
    } catch (error) {
        logger.error('Hiba a kredit tranzakciók lekérdezésekor:', error);
        throw error;
    } finally {
        if (connection) connection.release();
    }
};

/**
 * Admin/Manager kredit kezelés - felhasználó kredit egyenlegének megtekintése
 */
exports.showUserCredits = async (req, res, next) => {
    try {
        const userId = req.params.userId;
        
        const balance = await this.getUserCreditBalance(userId);
        const transactions = await this.getUserCreditTransactions(userId, 20, 0);
        
        res.render('admin/user_credits', {
            title: 'Felhasználói Kreditek',
            userId,
            balance,
            transactions,
            current: 'users'
        });
        
    } catch (error) {
        logger.error('Hiba a felhasználói kreditek megjelenítésekor:', error);
        req.flash('error', 'Hiba történt a kreditek betöltésekor.');
        res.redirect('/admin/users');
    }
};

/**
 * Manuális kredit jóváírás/levonás admin által
 */
exports.adjustUserCredit = async (req, res, next) => {
    try {
        const userId = req.params.userId;
        const { amount, description, transaction_type } = req.body;
        const adminId = req.user.id;
        
        if (!amount || isNaN(amount) || amount == 0) {
            req.flash('error', 'Érvényes összeget kell megadni.');
            return res.redirect(`/admin/users/${userId}/credits`);
        }
        
        const transactionType = transaction_type || 'adjustment';
        const finalAmount = transactionType === 'deduction' ? -Math.abs(amount) : Math.abs(amount);
        
        await this.addCredit(
            userId, 
            finalAmount, 
            transactionType, 
            'manual', 
            null, 
            description || 'Manuális kredit módosítás', 
            adminId
        );
        
        req.flash('success', `Kredit sikeresen módosítva: ${finalAmount > 0 ? '+' : ''}${finalAmount} Ft`);
        res.redirect(`/admin/users/${userId}/credits`);
        
    } catch (error) {
        logger.error('Hiba a kredit módosításakor:', error);
        req.flash('error', 'Hiba történt a kredit módosításakor.');
        res.redirect(`/admin/users/${req.params.userId}/credits`);
    }
};

module.exports = exports;
