const db = require('../../config/db');
const auditLog = require('../../utils/auditLogger');

// Recepciós számla lista megjelenítése
exports.showInvoiceList = async (req, res) => {
    try {
        // Recepciós csak a saját létesítményéhez tartozó számlákat láthatja
        const userFacilities = req.user.facilityRoles ? req.user.facilityRoles.map(fr => fr.facility_id) : [];
        
        if (userFacilities.length === 0) {
            req.flash('error_msg', 'Nincs hozzáférésed egyetlen létesítményhez sem.');
            return res.redirect('/reception/dashboard');
        }
        
        const placeholders = userFacilities.map(() => '?').join(',');
        const invoiceQuery = `
            SELECT i.*, 
                   COALESCE(u.fullname, i.guest_name) as customer_name,
                   COALESCE(u.email, i.guest_email) as customer_email,
                   f.name as facility_name,
                   creator.fullname as created_by_name
            FROM invoices i
            LEFT JOIN users u ON i.user_id = u.id
            LEFT JOIN facilities f ON i.facility_id = f.id
            LEFT JOIN users creator ON i.created_by = creator.id
            WHERE i.facility_id IN (${placeholders})
            ORDER BY i.created_at DESC
            LIMIT 100
        `;
        
        const [invoices] = await db.execute(invoiceQuery, userFacilities);
        
        res.render('reception/invoices_list', {
            invoices,
            user: req.user
        });
        
    } catch (error) {
        console.error('Hiba a recepciós számla lista betöltésekor:', error);
        req.flash('error_msg', 'Hiba történt a számlák betöltésekor.');
        res.redirect('/reception/dashboard');
    }
};

// Recepciós számla részletek
exports.showInvoiceDetails = async (req, res) => {
    try {
        const invoiceId = req.params.id;
        const userFacilities = req.user.facilityRoles ? req.user.facilityRoles.map(fr => fr.facility_id) : [];
        
        if (userFacilities.length === 0) {
            return res.status(403).render('error', { message: 'Nincs hozzáférésed.' });
        }
        
        const placeholders = userFacilities.map(() => '?').join(',');
        
        // Számla adatok lekérése
        const invoiceQuery = `
            SELECT i.*, 
                   COALESCE(u.fullname, i.guest_name) as customer_name,
                   COALESCE(u.email, i.guest_email) as customer_email,
                   COALESCE(u.username, 'Vendég') as customer_username,
                   f.name as facility_name, f.address as facility_address,
                   creator.fullname as created_by_name,
                   b.start_time, b.end_time, r.name as resource_name
            FROM invoices i
            LEFT JOIN users u ON i.user_id = u.id
            LEFT JOIN facilities f ON i.facility_id = f.id
            LEFT JOIN users creator ON i.created_by = creator.id
            LEFT JOIN bookings b ON i.booking_id = b.id
            LEFT JOIN resources r ON b.resource_id = r.id
            WHERE i.id = ? AND i.facility_id IN (${placeholders})
        `;
        
        const [invoices] = await db.execute(invoiceQuery, [invoiceId, ...userFacilities]);
        
        if (invoices.length === 0) {
            return res.status(404).render('error', { message: 'Számla nem található.' });
        }
        
        const invoice = invoices[0];
        
        // Számla tételek lekérése
        const [invoiceItems] = await db.execute(
            'SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id',
            [invoiceId]
        );
        
        res.render('reception/invoice_details', {
            invoice,
            invoiceItems,
            user: req.user
        });
        
    } catch (error) {
        console.error('Hiba a számla részletek betöltésekor:', error);
        res.status(500).render('error', { message: 'Hiba történt a számla betöltésekor.' });
    }
};

// Recepciós számla létrehozás oldal
exports.showCreateInvoice = async (req, res) => {
    try {
        const userFacilities = req.user.facilityRoles ? req.user.facilityRoles.map(fr => fr.facility_id) : [];
        
        if (userFacilities.length === 0) {
            req.flash('error_msg', 'Nincs hozzáférésed számla létrehozásához.');
            return res.redirect('/reception/dashboard');
        }
        
        // Felhasználók lekérése
        const [users] = await db.execute(
            'SELECT id, username, fullname, email FROM users WHERE is_active = 1 ORDER BY fullname'
        );
        
        // Létesítmények lekérése (csak azok, amelyekhez hozzáfér)
        const placeholders = userFacilities.map(() => '?').join(',');
        const [facilities] = await db.execute(
            `SELECT id, name FROM facilities WHERE id IN (${placeholders}) ORDER BY name`,
            userFacilities
        );
        
        res.render('reception/create_invoice', {
            users,
            facilities,
            user: req.user,
            csrfToken: req.csrfToken()
        });
        
    } catch (error) {
        console.error('Hiba a recepciós számla létrehozás oldal betöltésekor:', error);
        req.flash('error_msg', 'Hiba történt az oldal betöltésekor.');
        res.redirect('/reception/invoices');
    }
};

// Recepciós számla létrehozása
exports.createInvoice = async (req, res) => {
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

        const userFacilities = req.user.facilityRoles ? req.user.facilityRoles.map(fr => fr.facility_id) : [];
        
        // Ellenőrizzük, hogy a recepciós hozzáfér-e a kiválasztott létesítményhez
        if (facility_id && !userFacilities.includes(parseInt(facility_id))) {
            req.flash('error_msg', 'Nincs jogosultságod ehhez a létesítményhez.');
            return res.redirect('/reception/invoices/create');
        }

        // Validáció
        if (!items || !Array.isArray(items) || items.length === 0) {
            req.flash('error_msg', 'Legalább egy számla tételt meg kell adni.');
            return res.redirect('/reception/invoices/create');
        }

        if (customer_type === 'registered' && !user_id) {
            req.flash('error_msg', 'Regisztrált felhasználó esetén ki kell választani a felhasználót.');
            return res.redirect('/reception/invoices/create');
        }

        if (customer_type === 'guest' && !guest_name) {
            req.flash('error_msg', 'Vendég esetén meg kell adni a nevet.');
            return res.redirect('/reception/invoices/create');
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
            return res.redirect('/reception/invoices/create');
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
        await auditLog({
            userId: req.user.id,
            ip: req.ip,
            actionType: 'RECEPTION_INVOICE_CREATED',
            targetType: 'invoice',
            targetId: invoiceId,
            details: {
                invoice_number: invoiceNumber,
                customer_type: customer_type,
                total_amount: totalAmount,
                items_count: validItems.length,
                facility_id: facility_id
            }
        });

        req.flash('success_msg', `Számla sikeresen létrehozva: ${invoiceNumber}`);
        res.redirect(`/reception/invoices/details/${invoiceId}`);

    } catch (error) {
        console.error('Hiba a recepciós számla létrehozásakor:', error);
        req.flash('error_msg', 'Hiba történt a számla létrehozásakor.');
        res.redirect('/reception/invoices/create');
    }
};

// Számla szám generálása (helper function)
async function generateInvoiceNumber() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    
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

module.exports = exports;
