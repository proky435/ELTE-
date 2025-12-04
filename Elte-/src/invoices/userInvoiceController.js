// controllers/userInvoiceController.js
const db = require('../../config/db');
const { generateInvoicePdf } = require('../../services/invoiceGenerator');

// Felhasználó számláinak listázása
exports.getUserInvoices = async (req, res) => {
    try {
        const userId = req.user.user_id;
        
        const query = `
            SELECT i.*, 
                   f.name as facility_name,
                   b.id as booking_id, b.start_time, b.end_time,
                   r.name as resource_name
            FROM invoices i
            LEFT JOIN bookings b ON i.booking_id = b.id
            LEFT JOIN resources r ON b.resource_id = r.id
            LEFT JOIN facilities f ON r.facility_id = f.id
            WHERE i.user_id = ?
            ORDER BY i.created_at DESC
        `;
        
        const [invoices] = await db.execute(query, [userId]);
        
        return invoices;
    } catch (error) {
        console.error('Hiba a felhasználói számlák lekérésekor:', error);
        throw error;
    }
};

// Számla részletek megjelenítése (csak saját számla)
exports.showUserInvoiceDetails = async (req, res) => {
    const invoiceId = req.params.id;
    const userId = req.user.id;
    
    try {
        // Számla adatok lekérése (csak saját számla)
        const query = `
            SELECT i.*, 
                   f.name as facility_name,
                   b.id as booking_id, b.start_time, b.end_time,
                   r.name as resource_name
            FROM invoices i
            LEFT JOIN bookings b ON i.booking_id = b.id
            LEFT JOIN resources r ON b.resource_id = r.id
            LEFT JOIN facilities f ON r.facility_id = f.id
            WHERE i.id = ? AND i.user_id = ?
        `;
        
        const [invoices] = await db.execute(query, [invoiceId, userId]);
        
        if (invoices.length === 0) {
            req.flash('error_msg', 'Számla nem található.');
            return res.redirect('/profil');
        }
        
        // Számla tételek lekérése
        const itemsQuery = 'SELECT * FROM invoice_items WHERE invoice_id = ?';
        const [items] = await db.execute(itemsQuery, [invoices[0].id]);
        
        res.render('main/invoice_details', {
            invoice: invoices[0],
            items,
            csrfToken: req.csrfToken(),
            lang: req.session.lang || 'hu',
            isEnglish: req.session.lang === 'en'
        });
        
    } catch (error) {
        console.error('Hiba a számla részletek betöltésekor:', error);
        req.flash('error_msg', 'Hiba történt a számla betöltésekor.');
        res.redirect('/profil');
    }
};

// Számla PDF letöltés (csak saját számla)
exports.downloadUserInvoicePdf = async (req, res) => {
    const invoiceId = req.params.id;
    const userId = req.user.id;
    
    try {
        // Számla adatok lekérése (csak saját számla)
        const invoiceQuery = `
            SELECT i.*, 
                   f.name as facility_name, f.address as facility_address
            FROM invoices i
            LEFT JOIN facilities f ON i.facility_id = f.id
            WHERE i.id = ? AND i.user_id = ?
        `;
        
        const [invoices] = await db.execute(invoiceQuery, [invoiceId, userId]);
        
        if (invoices.length === 0) {
            return res.status(404).send('Számla nem található.');
        }
        
        // Számla tételek lekérése
        const itemsQuery = 'SELECT * FROM invoice_items WHERE invoice_id = ?';
        const [items] = await db.execute(itemsQuery, [invoices[0].id]);
        
        const invoice = invoices[0];
        
        // PDF generálás
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="szamla_${invoice.invoice_number}.pdf"`);
        
        generateInvoicePdf(
            invoice,
            items,
            (chunk) => res.write(chunk),
            () => res.end()
        );
        
    } catch (error) {
        console.error('Hiba a PDF generálásakor:', error);
        res.status(500).send('Hiba történt a PDF generálásakor.');
    }
};

module.exports = exports;
