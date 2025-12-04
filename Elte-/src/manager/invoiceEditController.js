const pool = require('../../config/db');
const logger = require('../../config/logger');
const auditLogger = require('../../utils/auditLogger');

/**
 * Megjeleníti a számla szerkesztő űrlapot.
 * GET /manager/szamlak/edit/:id
 */
exports.showEditInvoiceForm = async (req, res, next) => {
    const { id: invoiceId } = req.params;
    const managerId = req.user.id;
    let connection;

    try {
        connection = await pool.getConnection();

        // Számla lekérdezése jogosultság ellenőrzéssel
        const invoiceQuery = `
            SELECT i.*, 
                   COALESCE(u.fullname, i.guest_name) as user_fullname, 
                   COALESCE(u.email, i.guest_email) as user_email,
                   i.guest_phone as user_phone,
                   f.name as facility_name
            FROM invoices i
            LEFT JOIN users u ON i.user_id = u.id
            JOIN facilities f ON i.facility_id = f.id
            WHERE i.id = ?
            LIMIT 1;
        `;
        console.log('Manager invoice edit - invoiceId:', invoiceId, 'managerId:', managerId);
        const [invoices] = await connection.query(invoiceQuery.replace('?', invoiceId));
        console.log('Manager invoice edit - query result:', invoices.length);

        if (invoices.length === 0) {
            req.flash('error', 'A számla nem található vagy nincs jogosultsága megtekinteni.');
            return res.redirect('/manager/szamlak');
        }

        const invoice = invoices[0];

        // Fix date fields to ensure they are valid Date objects
        if (invoice.issue_date && !(invoice.issue_date instanceof Date)) {
            invoice.issue_date = new Date(invoice.issue_date);
        }
        if (invoice.due_date && !(invoice.due_date instanceof Date)) {
            invoice.due_date = new Date(invoice.due_date);
        }
        
        // Add fallbacks for invalid dates
        if (!invoice.issue_date || isNaN(invoice.issue_date.getTime())) {
            invoice.issue_date = new Date();
        }
        if (!invoice.due_date || isNaN(invoice.due_date.getTime())) {
            invoice.due_date = new Date(Date.now() + 30*24*60*60*1000); // 30 days from now
        }

        // Számla tételek lekérdezése
        const [items] = await connection.query(
            `SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id`, [invoiceId]
        );
        console.log('Manager invoice edit - items query result:', items.length, items);

        // Létesítmények lekérdezése
        const [facilities] = await connection.query(
            `SELECT DISTINCT f.id, f.name FROM facilities f JOIN user_facility_roles ufr ON f.id = ufr.facility_id WHERE ufr.user_id = ?`, [managerId]
        );

        // Felhasználók lekérdezése
        const [users] = await connection.query('SELECT id, fullname, email FROM users ORDER BY fullname ASC');

        console.log('Manager invoice edit - invoice:', invoice);
        console.log('Manager invoice edit - items:', items);
        console.log('Manager invoice edit - combined:', { ...invoice, items });
        
        res.render('manager/invoice_form', {
            title: 'Számla Szerkesztése',
            current: 'invoices',
            facilities,
            users,
            invoice: { ...invoice, items },
            isEdit: true,
            csrfToken: req.csrfToken()
        });

    } catch (error) {
        logger.error("Hiba a számla szerkesztő űrlap megjelenítésekor:", { errorMessage: error.message, stack: error.stack });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

/**
 * Frissíti a számlát.
 * POST /manager/szamlak/edit/:id
 */
exports.updateInvoice = async (req, res, next) => {
    const { id: invoiceId } = req.params;
    const managerId = req.user.id;
    const { facility_id, user_id, customer_type, guest_name, guest_email, guest_phone, guest_address, issue_date, due_date, status, notes, items } = req.body;

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Jogosultság ellenőrzése
        const [checkInvoice] = await connection.query(
            `SELECT i.id FROM invoices i JOIN user_facility_roles ufr ON i.facility_id = ufr.facility_id WHERE i.id = ${invoiceId} AND ufr.user_id = ${managerId}`
        );

        if (checkInvoice.length === 0) {
            return res.status(404).json({ success: false, message: 'Számla nem található vagy nincs jogosultsága szerkeszteni.' });
        }

        // Összeg számítása
        let total_amount = 0;
        if (items && Array.isArray(items)) {
            total_amount = items.reduce((sum, item) => {
                const quantity = parseFloat(item.quantity) || 0;
                const unit_price = parseFloat(item.unit_price) || 0;
                return sum + (quantity * unit_price);
            }, 0);
        }

        // Vendég ügyfél kezelése
        let finalUserId = user_id;
        if (customer_type === 'guest') {
            finalUserId = null;
        }

        // Számla frissítése
        const updateQuery = `
            UPDATE invoices SET 
                facility_id = ?, user_id = ?, issue_date = ?, due_date = ?, 
                total_amount = ?, status = ?, notes = ?, 
                customer_type = ?, guest_name = ?, guest_email = ?, guest_phone = ?, guest_address = ?
            WHERE id = ?
        `;
        await connection.query(updateQuery.replace(/\?/g, () => [
            facility_id, finalUserId, issue_date || new Date().toISOString().split('T')[0], due_date, total_amount, status, notes,
            customer_type || 'registered', guest_name || null, guest_email || null, guest_phone || null, guest_address || null,
            invoiceId
        ].shift()));

        // Régi tételek törlése
        await connection.query(`DELETE FROM invoice_items WHERE invoice_id = ${invoiceId}`);

        // Új tételek beszúrása
        if (items && Array.isArray(items)) {
            const itemQuery = `
                INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price)
                VALUES ?
            `;
            const itemValues = items.map(item => [
                invoiceId,
                item.description,
                parseFloat(item.quantity) || 0,
                parseFloat(item.unit_price) || 0,
                (parseFloat(item.quantity) || 0) * (parseFloat(item.unit_price) || 0)
            ]);
            await connection.query(itemQuery, [itemValues]);
        }

        await connection.commit();

        // Audit log
        await auditLogger.auditLog({
            userId: managerId,
            ip: req.ip,
            actionType: 'invoice_update',
            targetType: 'invoices',
            targetId: invoiceId,
            details: { facility_id, customer_type, total_amount, status }
        });

        res.json({ success: true, message: 'Számla sikeresen frissítve!', redirectUrl: `/manager/szamlak/${invoiceId}` });

    } catch (error) {
        if (connection) await connection.rollback();
        logger.error("Hiba a számla frissítésekor:", { errorMessage: error.message, stack: error.stack });
        res.status(500).json({ success: false, message: 'Hiba történt a számla frissítése során.' });
    } finally {
        if (connection) connection.release();
    }
};
