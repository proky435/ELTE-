// controllers/admin/productController.js
const pool = require('../../config/db');
const logger = require('../../config/logger');
const { validationResult, body } = require('express-validator');
const { auditLog } = require('../../utils/auditLogger');

exports.listProducts = async (request, response, next) => {
    let connection;
    try {
        connection = await pool.getConnection();
        const [products] = await connection.execute(`
            SELECT p.*, f.name as facility_name 
            FROM products p
            JOIN facilities f ON p.facility_id = f.id
            ORDER BY f.name, p.category, p.name
        `);
        response.render('admin/products', {
            title: 'Termékek Kezelése',
            products: products,
            current: 'products',
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

exports.showProductForm = async (request, response, next) => {
    const productId = request.params.id;
    const isEditMode = !!productId;
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        let product = {};

        if (isEditMode) {
            const [productRows] = await connection.execute('SELECT * FROM products WHERE id = ?', [productId]);
            if (productRows.length === 0) {
                request.flash('error', 'A termék nem található.');
                return response.redirect('/admin/products');
            }
            product = productRows[0];
        }

        response.render('admin/product_form', {
            titleAction: isEditMode ? 'Termék Szerkesztése' : 'Új Termék Hozzáadása',
            product: product,
            facilities: facilities,
            isEditMode: isEditMode,
            formData: product,
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        next(error);
    } finally {
        if (connection) connection.release();
    }
};

exports.upsertProduct = [
    body('name').notEmpty().withMessage('A név megadása kötelező.'),
    body('facility_id').isInt({ min: 1 }).withMessage('A létesítmény kiválasztása kötelező.'),
    body('price').isNumeric().withMessage('Az árnak számnak kell lennie.'),
    body('stock_quantity').isInt({ min: 0 }).withMessage('A készletnek pozitív egész számnak kell lennie.'),
    body('category').trim(),

    async (request, response, next) => {
        const errors = validationResult(request);
        const productId = request.params.id;
        const isEditMode = !!productId;

        if (!errors.isEmpty()) {
            request.flash('error', errors.array().map(e => e.msg).join('<br>'));
            return response.redirect(isEditMode ? `/admin/products/edit/${productId}` : '/admin/products/add');
        }

        const { name, facility_id, description, price, stock_quantity, category } = request.body;
        const is_active = request.body.is_active ? 1 : 0;

        try {
            if (isEditMode) {
                await pool.execute(
                    'UPDATE products SET name = ?, category = ?, facility_id = ?, description = ?, price = ?, stock_quantity = ?, is_active = ? WHERE id = ?',
                    [name, category || 'Egyéb', facility_id, description || null, price, stock_quantity, is_active, productId]
                );
                await auditLog({
                    userId: request.user.id,
                    ip: request.ip,
                    actionType: 'PRODUCT_UPDATED',
                    targetType: 'product',
                    targetId: productId,
                    details: { name, category, price, stock_quantity }
                });
                request.flash('success', 'Termék sikeresen frissítve.');
            } else {
                const [result] = await pool.execute(
                    'INSERT INTO products (name, category, facility_id, description, price, stock_quantity, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [name, category || 'Egyéb', facility_id, description || null, price, stock_quantity, is_active]
                );
                await auditLog({
                    userId: request.user.id,
                    ip: request.ip,
                    actionType: 'PRODUCT_CREATED',
                    targetType: 'product',
                    targetId: result.insertId,
                    details: { name, category, price, stock_quantity }
                });
                request.flash('success', 'Termék sikeresen létrehozva.');
            }
            response.redirect('/admin/products');
        } catch (error) {
            next(error);
        }
    }
];



/**
 * POST /admin/products/delete/:id - Termék törlése
 */
exports.deleteProduct = async (request, response, next) => {
    const productId = request.params.id;
    try {
        await pool.execute('DELETE FROM products WHERE id = ?', [productId]);
        await auditLog({
            userId: request.user.id,
            ip: request.ip,
            actionType: 'PRODUCT_DELETED',
            targetType: 'product',
            targetId: productId
        });
        request.flash('success', 'Termék sikeresen törölve.');
        response.redirect('/admin/products');
    } catch (error) {
        logger.error(`Hiba a termék (ID: ${productId}) törlésekor.`, { error: error.message });
        if (error.code === 'ER_ROW_IS_REFERENCED_2') {
            request.flash('error', 'A termék nem törölhető, mert már történt rá eladás.');
        } else {
            request.flash('error', 'Adatbázis hiba történt a törlés során.');
        }
        response.redirect('/admin/products');
    }
};
