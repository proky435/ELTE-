// controllers/admin/invoiceController.js
const db = require('../../config/db');
const { generateInvoicePdf } = require('../../services/invoiceGenerator');
const fs = require('fs');
const path = require('path');

// Számlák listázása
exports.listInvoices = async (req, res) => {
    try {
        const query = `
            SELECT i.*, 
                   u.username, u.fullname as user_fullname, u.email as user_email,
                   f.name as facility_name,
                   b.id as booking_id, b.start_time, b.end_time
            FROM invoices i
            LEFT JOIN users u ON i.user_id = u.id
            LEFT JOIN facilities f ON i.facility_id = f.id
            LEFT JOIN bookings b ON i.booking_id = b.id
            ORDER BY i.created_at DESC
        `;
        
        const [invoices] = await db.query(query);
        
        res.render('admin/invoices_list', {
            invoices,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        console.error('Hiba a számlák listázásakor:', error);
        req.flash('error_msg', 'Hiba történt a számlák betöltésekor.');
        res.redirect('/admin/dashboard');
    }
};

// Automatikus számla generálás foglalásból
exports.generateInvoiceFromBooking = async (req, res) => {
    const bookingId = req.params.bookingId;
    
    try {
        // Foglalás adatok lekérése
        const bookingQuery = `
            SELECT b.*, 
                   u.username, u.fullname, u.email as user_email,
                   f.name as facility_name, f.address as facility_address, f.id as facility_id,
                   r.name as resource_name, r.type as resource_type
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            LEFT JOIN resources r ON b.resource_id = r.id
            LEFT JOIN facilities f ON r.facility_id = f.id
            WHERE b.id = ? AND b.payment_status = 'paid'
        `;
        
        const [bookings] = await db.execute(bookingQuery, [bookingId]);
        
        if (bookings.length === 0) {
            req.flash('error_msg', 'Foglalás nem található vagy még nem fizetett.');
            return res.redirect(`/admin/bookings/details/${bookingId}`);
        }
        
        const booking = bookings[0];
        
        // Ellenőrizzük, hogy már van-e számla ehhez a foglaláshoz
        const existingInvoiceQuery = 'SELECT id FROM invoices WHERE booking_id = ?';
        const [existingInvoices] = await db.execute(existingInvoiceQuery, [bookingId]);
        
        if (existingInvoices.length > 0) {
            req.flash('error_msg', 'Ehhez a foglaláshoz már létezik számla.');
            return res.redirect(`/admin/bookings/details/${bookingId}`);
        }
        
        // Számla szám generálása
        const invoiceNumber = await generateInvoiceNumber();
        
        // Számla létrehozása az adatbázisban
        const insertInvoiceQuery = `
            INSERT INTO invoices (
                invoice_number, user_id, facility_id, booking_id,
                total_amount, issue_date, due_date, status, created_by
            ) VALUES (?, ?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 'sent', ?)
        `;
        
        const totalAmount = booking.amount_paid || booking.final_price || 0;
        const facilityId = booking.facility_id || null;
        const userId = booking.user_id || null;
        const createdBy = req.user?.user_id || req.user?.id || null;
        
        const [invoiceResult] = await db.execute(insertInvoiceQuery, [
            invoiceNumber,
            userId,
            facilityId,
            bookingId,
            totalAmount,
            createdBy
        ]);
        
        const invoiceId = invoiceResult.insertId;
        
        // Számla tételek létrehozása
        const insertItemQuery = `
            INSERT INTO invoice_items (
                invoice_id, description, quantity, unit_price, total_price
            ) VALUES (?, ?, ?, ?, ?)
        `;
        
        const description = `${booking.resource_name} foglalás - ${new Date(booking.start_time).toLocaleDateString('hu-HU')} ${new Date(booking.start_time).toLocaleTimeString('hu-HU', {hour: '2-digit', minute: '2-digit'})} - ${new Date(booking.end_time).toLocaleTimeString('hu-HU', {hour: '2-digit', minute: '2-digit'})}`;
        
        await db.execute(insertItemQuery, [
            invoiceId,
            description,
            1,
            totalAmount,
            totalAmount
        ]);
        
        req.flash('success_msg', `Számla sikeresen generálva: ${invoiceNumber}`);
        res.redirect(`/admin/invoices/details/${invoiceId}`);
        
    } catch (error) {
        console.error('Hiba a számla generálásakor:', error);
        req.flash('error_msg', 'Hiba történt a számla generálásakor.');
        res.redirect(`/admin/bookings/details/${bookingId}`);
    }
};

// Számla részletek megjelenítése
exports.showInvoiceDetails = async (req, res) => {
    const invoiceId = req.params.id;
    
    try {
        // Számla adatok lekérése
        const invoiceQuery = `
            SELECT i.*, 
                   u.username, u.fullname as user_fullname, u.email as user_email,
                   f.name as facility_name,
                   b.id as booking_id, b.start_time, b.end_time
            FROM invoices i
            LEFT JOIN users u ON i.user_id = u.id
            LEFT JOIN facilities f ON i.facility_id = f.id
            LEFT JOIN bookings b ON i.booking_id = b.id
            WHERE i.id = ?
        `;
        
        const [invoices] = await db.query(invoiceQuery.replace('?', invoiceId));
        
        if (invoices.length === 0) {
            req.flash('error_msg', 'Számla nem található.');
            return res.redirect('/admin/invoices');
        }
        
        // Számla tételek lekérése
        const itemsQuery = `SELECT * FROM invoice_items WHERE invoice_id = ${invoices[0].id}`;
        const [items] = await db.query(itemsQuery);
        
        res.render('admin/invoice_details', {
            invoice: invoices[0],
            items,
            csrfToken: req.csrfToken()
        });
        
    } catch (error) {
        console.error('Hiba a számla részletek betöltésekor:', error);
        req.flash('error_msg', 'Hiba történt a számla betöltésekor.');
        res.redirect('/admin/invoices');
    }
};

// Számla PDF letöltés
exports.downloadInvoicePdf = async (req, res) => {
    const invoiceId = req.params.id;
    
    try {
        // Számla adatok lekérése
        const invoiceQuery = `
            SELECT i.*, 
                   u.username, u.fullname as user_fullname, u.email as user_email,
                   f.name as facility_name, f.address as facility_address
            FROM invoices i
            LEFT JOIN users u ON i.user_id = u.id
            LEFT JOIN facilities f ON i.facility_id = f.id
            WHERE i.id = ?
        `;
        
        const [invoices] = await db.query(invoiceQuery.replace('?', invoiceId));
        
        if (invoices.length === 0) {
            return res.status(404).send('Számla nem található.');
        }
        
        // Számla tételek lekérése
        const itemsQuery = `SELECT * FROM invoice_items WHERE invoice_id = ${invoices[0].id}`;
        const [items] = await db.query(itemsQuery);
        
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

// Számla törlése
exports.deleteInvoice = async (req, res) => {
    const invoiceId = req.params.id;
    
    try {
        // Számla tételek törlése
        await db.execute('DELETE FROM invoice_items WHERE invoice_id = ?', [invoiceId]);
        
        // Számla törlése
        await db.execute('DELETE FROM invoices WHERE id = ?', [invoiceId]);
        
        req.flash('success_msg', 'Számla sikeresen törölve.');
        res.redirect('/admin/invoices');
        
    } catch (error) {
        console.error('Hiba a számla törlésekor:', error);
        req.flash('error_msg', 'Hiba történt a számla törlésekor.');
        res.redirect('/admin/invoices');
    }
};

// Segédfüggvény: számla szám generálása
async function generateInvoiceNumber() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    
    // Keresés a legnagyobb számla számra ebben a hónapban
    const query = 'SELECT invoice_number FROM invoices WHERE invoice_number LIKE ? ORDER BY invoice_number DESC LIMIT 1';
    const pattern = `${year}${month}%`;
    
    const [rows] = await db.execute(query, [pattern]);
    
    let nextNumber = 1;
    if (rows.length > 0) {
        const lastNumber = rows[0].invoice_number;
        const lastSequence = parseInt(lastNumber.slice(-4));
        nextNumber = lastSequence + 1;
    }
    
    return `${year}${month}${String(nextNumber).padStart(4, '0')}`;
}

// Automatikus konszolidált számla generálás sorozatfoglalásokhoz
exports.autoGenerateConsolidatedInvoiceForSeries = async (bookingIds, createdByUserId = null) => {
    try {
        if (!bookingIds || bookingIds.length === 0) {
            console.log('Automatikus konszolidált számla generálás: Nincs foglalás ID megadva.');
            return false;
        }

        // Foglalások adatainak lekérése
        const placeholders = bookingIds.map(() => '?').join(',');
        const bookingQuery = `
            SELECT b.*, 
                   u.username, u.fullname, u.email as user_email,
                   f.name as facility_name, f.address as facility_address, f.id as facility_id,
                   r.name as resource_name, r.type as resource_type,
                   s.id as series_id, s.title as series_title
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            LEFT JOIN resources r ON b.resource_id = r.id
            LEFT JOIN facilities f ON r.facility_id = f.id
            LEFT JOIN recurring_booking_series s ON b.recurring_booking_series_id = s.id
            WHERE b.id IN (${placeholders}) AND b.payment_status = 'paid'
        `;
        
        const [bookings] = await db.execute(bookingQuery, bookingIds);
        
        if (bookings.length === 0) {
            console.log(`Automatikus konszolidált számla generálás: Foglalások nem találhatók vagy még nem fizetettek.`);
            return false;
        }

        // Ellenőrizzük, hogy már van-e számla valamelyik foglaláshoz
        const existingInvoiceQuery = `SELECT id, booking_id FROM invoices WHERE booking_id IN (${placeholders})`;
        const [existingInvoices] = await db.execute(existingInvoiceQuery, bookingIds);
        
        if (existingInvoices.length > 0) {
            console.log(`Automatikus konszolidált számla generálás: Már létezik számla a foglalások közül néhányhoz.`);
            return false;
        }

        const firstBooking = bookings[0];
        const totalAmount = bookings.reduce((sum, booking) => sum + (booking.amount_paid || booking.final_price || 0), 0);
        
        // Számla szám generálása
        const invoiceNumber = await generateInvoiceNumber();
        
        // Konszolidált számla létrehozása
        const insertInvoiceQuery = `
            INSERT INTO invoices (
                invoice_number, user_id, facility_id, booking_id,
                total_amount, issue_date, due_date, status, created_by
            ) VALUES (?, ?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 'paid', ?)
        `;
        
        const facilityId = firstBooking.facility_id || null;
        const userId = firstBooking.user_id || null;
        const createdBy = createdByUserId || userId;
        
        // Az első foglalás ID-ját használjuk referenciának
        const [invoiceResult] = await db.execute(insertInvoiceQuery, [
            invoiceNumber,
            userId,
            facilityId,
            firstBooking.id,
            totalAmount,
            createdBy
        ]);
        
        const invoiceId = invoiceResult.insertId;
        
        // Konszolidált számla tételek létrehozása
        const insertItemQuery = `
            INSERT INTO invoice_items (
                invoice_id, description, quantity, unit_price, total_price
            ) VALUES (?, ?, ?, ?, ?)
        `;
        
        if (firstBooking.series_title) {
            // Sorozatfoglalás esetén egy tétel az összes alkalmmal
            const seriesDescription = `${firstBooking.series_title} - ${firstBooking.resource_name} sorozatfoglalás (${bookings.length} alkalom)`;
            await db.execute(insertItemQuery, [
                invoiceId,
                seriesDescription,
                bookings.length,
                totalAmount / bookings.length,
                totalAmount
            ]);
        } else {
            // Egyedi tételek minden foglaláshoz
            for (const booking of bookings) {
                const description = `${booking.resource_name} foglalás - ${new Date(booking.start_time).toLocaleDateString('hu-HU')} ${new Date(booking.start_time).toLocaleTimeString('hu-HU', {hour: '2-digit', minute: '2-digit'})} - ${new Date(booking.end_time).toLocaleTimeString('hu-HU', {hour: '2-digit', minute: '2-digit'})}`;
                const itemAmount = booking.amount_paid || booking.final_price || 0;
                
                await db.execute(insertItemQuery, [
                    invoiceId,
                    description,
                    1,
                    itemAmount,
                    itemAmount
                ]);
            }
        }
        
        console.log(`Automatikus konszolidált számla generálás sikeres: ${invoiceNumber} (${bookings.length} foglalás)`);
        return { invoiceId, invoiceNumber, bookingCount: bookings.length };
        
    } catch (error) {
        console.error(`Hiba az automatikus konszolidált számla generálásakor:`, error);
        return false;
    }
};

// Automatikus számla generálás foglalás kifizetése után
exports.autoGenerateInvoiceForBooking = async (bookingId, createdByUserId = null) => {
    try {
        // Foglalás adatok lekérése
        const bookingQuery = `
            SELECT b.*, 
                   u.username, u.fullname, u.email as user_email,
                   f.name as facility_name, f.address as facility_address, f.id as facility_id,
                   r.name as resource_name, r.type as resource_type
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            LEFT JOIN resources r ON b.resource_id = r.id
            LEFT JOIN facilities f ON r.facility_id = f.id
            WHERE b.id = ? AND b.payment_status = 'paid'
        `;
        
        const [bookings] = await db.execute(bookingQuery, [bookingId]);
        
        if (bookings.length === 0) {
            console.log(`Automatikus számla generálás: Foglalás ${bookingId} nem található vagy még nem fizetett.`);
            return false;
        }
        
        const booking = bookings[0];
        
        // Ellenőrizzük, hogy már van-e számla ehhez a foglaláshoz
        const existingInvoiceQuery = 'SELECT id FROM invoices WHERE booking_id = ?';
        const [existingInvoices] = await db.execute(existingInvoiceQuery, [bookingId]);
        
        if (existingInvoices.length > 0) {
            console.log(`Automatikus számla generálás: Foglalás ${bookingId}-hoz már létezik számla.`);
            return false;
        }
        
        // Számla szám generálása
        const invoiceNumber = await generateInvoiceNumber();
        
        // Számla létrehozása az adatbázisban
        const insertInvoiceQuery = `
            INSERT INTO invoices (
                invoice_number, user_id, facility_id, booking_id,
                total_amount, issue_date, due_date, status, created_by
            ) VALUES (?, ?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 'paid', ?)
        `;
        
        const totalAmount = booking.amount_paid || booking.final_price || 0;
        const facilityId = booking.facility_id || null;
        const userId = booking.user_id || null;
        const createdBy = createdByUserId || userId;
        
        const [invoiceResult] = await db.execute(insertInvoiceQuery, [
            invoiceNumber,
            userId,
            facilityId,
            bookingId,
            totalAmount,
            createdBy
        ]);
        
        const invoiceId = invoiceResult.insertId;
        
        // Számla tételek létrehozása
        const insertItemQuery = `
            INSERT INTO invoice_items (
                invoice_id, description, quantity, unit_price, total_price
            ) VALUES (?, ?, ?, ?, ?)
        `;
        
        const description = `${booking.resource_name} foglalás - ${new Date(booking.start_time).toLocaleDateString('hu-HU')} ${new Date(booking.start_time).toLocaleTimeString('hu-HU', {hour: '2-digit', minute: '2-digit'})} - ${new Date(booking.end_time).toLocaleTimeString('hu-HU', {hour: '2-digit', minute: '2-digit'})}`;
        
        await db.execute(insertItemQuery, [
            invoiceId,
            description,
            1,
            totalAmount,
            totalAmount
        ]);
        
        console.log(`Automatikus számla generálás sikeres: ${invoiceNumber} (Foglalás: ${bookingId})`);
        return { invoiceId, invoiceNumber };
        
    } catch (error) {
        console.error(`Hiba az automatikus számla generálásakor (Foglalás: ${bookingId}):`, error);
        return false;
    }
};

// Manuális számla létrehozás oldal megjelenítése
exports.showCreateInvoice = async (req, res) => {
    try {
        // Felhasználók lekérése
        const [users] = await db.execute(
            'SELECT id, username, fullname, email FROM users WHERE is_active = 1 ORDER BY fullname',
            []
        );
        
        // Létesítmények lekérése
        const [facilities] = await db.execute(
            'SELECT id, name FROM facilities ORDER BY name',
            []
        );
        
        res.render('admin/create_invoice', {
            users,
            facilities,
            invoice: {},
            isEdit: false,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        console.error('Hiba a számla létrehozás oldal betöltésekor:', error);
        req.flash('error_msg', 'Hiba történt az oldal betöltésekor.');
        res.redirect('/admin/invoices');
    }
};

// Manuális számla létrehozása
exports.createManualInvoice = async (req, res) => {
    try {
        const {
            customer_type,
            user_id,
            guest_name,
            guest_email,
            guest_phone,
            guest_address,
            facility_id,
            items,
            notes,
            payment_status
        } = req.body;

        // Validáció
        if (!items || !Array.isArray(items) || items.length === 0) {
            req.flash('error_msg', 'Legalább egy számla tételt meg kell adni.');
            return res.redirect('/admin/invoices/create');
        }

        if (customer_type === 'registered' && !user_id) {
            req.flash('error_msg', 'Regisztrált felhasználó esetén ki kell választani a felhasználót.');
            return res.redirect('/admin/invoices/create');
        }

        if (customer_type === 'guest' && !guest_name) {
            req.flash('error_msg', 'Vendég esetén meg kell adni a nevet.');
            return res.redirect('/admin/invoices/create');
        }

        // Számla szám generálása
        const invoiceNumber = await generateInvoiceNumber();

        // Összeg számítása
        let totalAmount = 0;
        const validItems = [];
        
        for (const item of items) {
            if (item.description && item.quantity && item.unit_price) {
                const quantity = parseInt(item.quantity);
                const unitPrice = parseFloat(item.unit_price);
                const totalPrice = quantity * unitPrice;
                
                validItems.push({
                    description: item.description,
                    quantity: quantity,
                    unit_price: unitPrice,
                    total_price: totalPrice
                });
                
                totalAmount += totalPrice;
            }
        }

        if (validItems.length === 0) {
            req.flash('error_msg', 'Nem található érvényes számla tétel.');
            return res.redirect('/admin/invoices/create');
        }

        // Számla létrehozása
        const insertInvoiceQuery = `
            INSERT INTO invoices (
                invoice_number, user_id, facility_id, 
                total_amount, issue_date, due_date, status, created_by,
                guest_name, guest_email, guest_phone, guest_address, notes
            ) VALUES (?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), ?, ?, ?, ?, ?, ?, ?)
        `;

        const finalUserId = customer_type === 'registered' ? user_id : null;
        const finalGuestName = customer_type === 'guest' ? guest_name : null;
        const finalGuestEmail = customer_type === 'guest' ? guest_email : null;
        const finalGuestPhone = customer_type === 'guest' ? guest_phone : null;
        const finalGuestAddress = customer_type === 'guest' ? guest_address : null;

        const [invoiceResult] = await db.execute(insertInvoiceQuery, [
            invoiceNumber,
            finalUserId,
            facility_id || null,
            totalAmount,
            payment_status || 'pending',
            req.user.id,
            finalGuestName,
            finalGuestEmail,
            finalGuestPhone,
            finalGuestAddress,
            notes || null
        ]);

        const invoiceId = invoiceResult.insertId;

        // Számla tételek létrehozása
        const insertItemQuery = `
            INSERT INTO invoice_items (
                invoice_id, description, quantity, unit_price, total_price
            ) VALUES (?, ?, ?, ?, ?)
        `;

        for (const item of validItems) {
            await db.execute(insertItemQuery, [
                invoiceId,
                item.description,
                item.quantity,
                item.unit_price,
                item.total_price
            ]);
        }

        // Audit log
        const { auditLog } = require('../../utils/auditLogger');
        await auditLog({
            userId: req.user.id,
            ip: req.ip,
            actionType: 'MANUAL_INVOICE_CREATED',
            targetType: 'invoice',
            targetId: invoiceId,
            details: {
                invoice_number: invoiceNumber,
                customer_type: customer_type,
                total_amount: totalAmount,
                items_count: validItems.length
            }
        });

        req.flash('success_msg', `Számla sikeresen létrehozva: ${invoiceNumber}`);
        res.redirect(`/admin/invoices/details/${invoiceId}`);

    } catch (error) {
        console.error('Hiba a manuális számla létrehozásakor:', error);
        req.flash('error_msg', 'Hiba történt a számla létrehozásakor.');
        res.redirect('/admin/invoices/create');
    }
};

// Számla szerkesztő űrlap megjelenítése
exports.showEditInvoice = async (req, res) => {
    const invoiceId = req.params.id;
    
    try {
        // Számla adatok lekérdezése
        const invoiceQuery = `
            SELECT i.*, 
                   COALESCE(u.fullname, i.guest_name) as user_fullname, 
                   COALESCE(u.email, i.guest_email) as user_email,
                   f.name as facility_name
            FROM invoices i
            LEFT JOIN users u ON i.user_id = u.id
            LEFT JOIN facilities f ON i.facility_id = f.id
            WHERE i.id = ?
        `;
        const [invoices] = await db.query(invoiceQuery.replace('?', invoiceId));
        
        if (invoices.length === 0) {
            req.flash('error_msg', 'A számla nem található.');
            return res.redirect('/admin/invoices');
        }
        
        const invoice = invoices[0];
        
        // Számla tételek lekérdezése
        const [items] = await db.query(
            `SELECT * FROM invoice_items WHERE invoice_id = ${invoiceId} ORDER BY id`
        );
        
        // Létesítmények és felhasználók lekérdezése
        const [facilities] = await db.query('SELECT id, name FROM facilities ORDER BY name');
        const [users] = await db.query('SELECT id, fullname, email FROM users ORDER BY fullname ASC');
        
        console.log('Admin invoice edit - invoice:', invoice);
        console.log('Admin invoice edit - items:', items);
        console.log('Admin invoice edit - combined:', { ...invoice, items });
        
        res.render('admin/create_invoice', {
            title: 'Számla Szerkesztése',
            facilities,
            users,
            invoice: { ...invoice, items },
            isEdit: true,
            csrfToken: req.csrfToken()
        });
        
    } catch (error) {
        console.error('Hiba a számla szerkesztő űrlap megjelenítésekor:', error);
        req.flash('error_msg', 'Hiba történt a számla betöltésekor.');
        res.redirect('/admin/invoices');
    }
};

// Számla frissítése
exports.updateInvoice = async (req, res) => {
    const invoiceId = req.params.id;
    const { facility_id, user_id, customer_type, guest_name, guest_email, guest_phone, guest_address, issue_date, due_date, status, notes, items } = req.body;
    
    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        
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
        await connection.execute(updateQuery, [
            facility_id || null, 
            finalUserId, 
            issue_date || new Date().toISOString().split('T')[0], 
            due_date || null, 
            total_amount || 0, 
            status || 'draft', 
            notes || null,
            customer_type || 'registered', 
            guest_name || null, 
            guest_email || null, 
            guest_phone || null, 
            guest_address || null,
            invoiceId
        ]);
        
        // Régi tételek törlése
        await connection.execute('DELETE FROM invoice_items WHERE invoice_id = ?', [invoiceId]);
        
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
        
        req.flash('success_msg', 'Számla sikeresen frissítve!');
        res.redirect(`/admin/invoices/details/${invoiceId}`);
        
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error('Rollback error:', rollbackError);
            }
        }
        console.error('Hiba a számla frissítésekor:', error);
        req.flash('error_msg', 'Hiba történt a számla frissítése során.');
        res.redirect(`/admin/invoices/edit/${invoiceId}`);
    } finally {
        if (connection) {
            connection.release();
        }
    }
};

module.exports = exports;
