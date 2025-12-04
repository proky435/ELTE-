// controllers/admin/priceController.js
const pool = require('../../config/db');
const logger = require('../../config/logger');
const { USER_GROUPS } = require('../../config/constants');
const { body, validationResult, param } = require('express-validator');
const { auditLog } = require('../../utils/auditLogger');

async function getFormData(connection) {
    const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
    const [resourcesForFilter] = await connection.execute(
        `SELECT r.id, r.name, f.name as facility_name
         FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id
         ORDER BY f.name ASC, r.name ASC`
    );
    return { facilities, resourcesForFilter };
}

exports.listPrices = async (request, response, next) => {
    const { facility, resource, user_group } = request.query;
    logger.info('Admin árak listázása kérés érkezett.', { filters: request.query, adminUserId: request.session.userId, context: 'AdminPriceController:listPrices' });
    let connection;
    try {
        connection = await pool.getConnection();
        const { facilities, resourcesForFilter } = await getFormData(connection);

        let pricesSql = `SELECT p.id, p.description, p.price, p.unit, p.user_group, r.name as resource_name, f.name as facility_name, f.id as facility_id, r.id as resource_id FROM prices p LEFT JOIN resources r ON p.resource_id = r.id LEFT JOIN facilities f ON r.facility_id = f.id WHERE 1=1 `;
        const pricesParams = [];
        if (facility) { pricesSql += ` AND f.id = ?`; pricesParams.push(facility); }
        if (resource) { pricesSql += ` AND r.id = ?`; pricesParams.push(resource); }
        if (user_group) { pricesSql += ` AND p.user_group = ?`; pricesParams.push(user_group); }
        pricesSql += ` ORDER BY f.name ASC, r.name ASC, p.user_group ASC, p.description ASC`;

        const [prices] = await connection.execute(pricesSql, pricesParams);
        const activeFilters = { facility, resource, user_group };

        response.render('admin/prices', {
            title: 'Árak Kezelése', prices: prices, facilities: facilities, resources: resourcesForFilter,
            userGroups: USER_GROUPS, 
            activeFilters: activeFilters, 
        });
    } catch (error) {
        logger.error("Hiba az árak lekérdezésekor/szűrésekor (admin).", { errorMessage: error.message, stack: error.stack, filters: request.query, context: 'AdminPriceController:listPrices' });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (listPrices).", { errorMessage: e.message, context: 'AdminPriceController:listPrices' }); } 
        }
    }
};


/**
 * GET /admin/prices/add - Új ár hozzáadása űrlap megjelenítése
 * JAVÍTOTT FUNKCIÓ
 */
exports.showAddForm = async (req, res, next) => {
    logger.debug('GET /admin/prices/add kérés (új ár űrlap).', { adminUserId: req.session.userId });
    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a létesítményeket, hogy átadhassuk a nézetnek.
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        
        res.render('admin/price_form', {
            titleAction: 'Új Ár Hozzáadása',
            price: undefined,
            facilities: facilities, // Átadjuk a létesítményeket
            resources: [], // Kezdetben üres, a JS tölti fel a választás alapján
            userGroups: USER_GROUPS,
            formData: {}, 
            errors: {},
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        logger.error("Hiba az új ár űrlap lekérdezésekor.", { errorMessage: error.message, stack: error.stack });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch(e){ logger.error("DB connection release error (showAddForm).", { errorMessage: e.message }); } 
        }
    }
};



exports.addPrice = async (request, response, next) => {
    const formData = request.body;
    const { resource_id, description, price, unit, user_group } = formData;
    logger.info('POST /admin/prices/add kérés (új ár mentése).', { formData, adminUserId: request.session.userId, context: 'AdminPriceController:addPrice' });

    const errors = [];
    if (!resource_id) { errors.push("Erőforrás kötelező."); }
    if (!price || isNaN(parseInt(price)) || parseInt(price) < 0) { errors.push("Ár kötelező (pozitív szám)."); }
    if (!unit || unit.trim() === '') { errors.push("Egység kötelező."); }
    if (!user_group || !USER_GROUPS.includes(user_group)) { errors.push("Érvénytelen felhasználói csoport."); }

    if (errors.length > 0) {
        logger.warn("Validálási hiba új ár mentésekor.", { errors, formData, context: 'AdminPriceController:addPrice' });
        errors.forEach(err => request.flash('error', err));
        let connRender;
        try {
            connRender = await pool.getConnection();
            const [resources] = await connRender.execute( `SELECT r.id, r.name, f.name as facility_name FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id ORDER BY f.name ASC, r.name ASC`);
            return response.status(400).render('admin/price_form', {
                titleAction: 'Új Ár Rögzítése', price: null, resources: resources,
                userGroups: USER_GROUPS, 
                formData: formData, 
            });
        } catch (dbError) { 
            logger.error("Hiba az erőforrások lekérdezésekor validációs hiba után (addPrice).", { errorMessage: dbError.message, context: 'AdminPriceController:addPrice' });
            return next(dbError); 
        }
        finally { if (connRender) { try { await connRender.release(); } catch(e){} } }
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const sql = 'INSERT INTO prices (resource_id, description, price, unit, user_group, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())';
        const params = [ resource_id, description || null, parseInt(price), unit.trim(), user_group ];
        const [result] = await connection.execute(sql, params);
        logger.info('Új ár sikeresen létrehozva.', { priceId: result.insertId, formData, adminUserId: request.session.userId, context: 'AdminPriceController:addPrice' });
        request.flash('success', `Ár sikeresen hozzáadva (ID: ${result.insertId}).`);
        response.redirect('/admin/prices');
        // Ár létrehozás után
        await auditLog({
          userId: request.session.userId,
          ip: request.ip,
          actionType: 'PRICE_CREATED',
          targetType: 'price',
          targetId: result.insertId,
          details: { formData }
        });
    } catch (error) {
        logger.error("Hiba új ár mentésekor (DB).", { errorMessage: error.message, stack: error.stack, formData, context: 'AdminPriceController:addPrice' });
        if (error.code === 'ER_NO_REFERENCED_ROW' || error.code === 'ER_NO_REFERENCED_ROW_2') {
            request.flash('error', 'Hiba: A kiválasztott erőforrás nem létezik!');
        } else {
            request.flash('error', 'Adatbázis hiba történt az ár mentésekor.');
        }
        // Visszairányítás az űrlapra a bevitt adatokkal
        let connRender;
        try {
            connRender = await pool.getConnection();
            const [resources] = await connRender.execute( `SELECT r.id, r.name, f.name as facility_name FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id ORDER BY f.name ASC, r.name ASC`);
            return response.status(400).render('admin/price_form', {
                 titleAction: 'Új Ár Rögzítése', price: null, resources: resources,
                 userGroups: USER_GROUPS, 
                 formData: formData,
             });
        } catch (renderError) { next(renderError); }
        finally { if (connRender) { try { await connRender.release(); } catch(e){} } }
    } finally {
        if (connection && !response.headersSent) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (addPrice).", { errorMessage: e.message, context: 'AdminPriceController:addPrice' }); } 
        }
    }
};

/**
 * GET /admin/prices/edit/:id - Ár szerkesztése űrlap
 * JAVÍTOTT FUNKCIÓ
 */
exports.showEditForm = async (request, response, next) => {
    const priceId = request.params.id;
    if (isNaN(parseInt(priceId))) { 
        return next(); 
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [prices] = await connection.execute('SELECT * FROM prices WHERE id = ? LIMIT 1', [priceId]);
        
        if (prices.length === 0) { 
            request.flash('error', 'A szerkesztendő ár nem található.');
            return response.redirect('/admin/prices');
        }
        const priceToEdit = prices[0];
        
        // JAVÍTÁS: A helyes facility_id lekérdezése a resources táblából
        const [resourceData] = await connection.execute('SELECT facility_id FROM resources WHERE id = ?', [priceToEdit.resource_id]);
        if (resourceData.length === 0) {
            request.flash('error', 'A szerkesztendő ár egy nem létező erőforráshoz tartozik.');
            return response.redirect('/admin/prices');
        }
        const facilityIdForPrice = resourceData[0].facility_id;
        priceToEdit.facility_id = facilityIdForPrice; // Hozzáadjuk az objekthez a nézet számára

        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        const [resourcesForFacility] = await connection.execute('SELECT id, name FROM resources WHERE facility_id = ? ORDER BY name ASC', [facilityIdForPrice]);

        response.render('admin/price_form', {
            titleAction: `Ár Szerkesztése (ID: ${priceToEdit.id})`,
            price: priceToEdit,
            facilities: facilities,
            resources: resourcesForFacility,
            userGroups: USER_GROUPS,
            formData: priceToEdit,
            errors: {},
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        logger.error(`Hiba ár (ID: ${priceId}) lekérdezésekor szerkesztéshez.`, { errorMessage: error.message, stack: error.stack });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showEditForm).", { errorMessage: e.message }); } 
        }
    }
};

exports.updatePrice = async (request, response, next) => {
    const priceId = request.params.id;
    const formData = request.body;
    const { resource_id, description, price, unit, user_group } = formData;
    logger.info(`POST /admin/prices/edit/${priceId} kérés (ár frissítése).`, { priceId, formData, adminUserId: request.session.userId, context: 'AdminPriceController:updatePrice' });
    
    if (isNaN(parseInt(priceId))) { 
        logger.warn(`Érvénytelen priceId a frissítéshez: ${priceId}`, { context: 'AdminPriceController:updatePrice' });
        request.flash('error', 'Érvénytelen Ár ID.');
        return response.status(400).redirect('/admin/prices'); 
    }

    const errors = [];
    if (!resource_id) { errors.push("Erőforrás kötelező."); }
    if (!price || isNaN(parseInt(price)) || parseInt(price) < 0) { errors.push("Ár kötelező (pozitív szám)."); }
    if (!unit || unit.trim() === '') { errors.push("Egység kötelező."); }
    if (!user_group || !USER_GROUPS.includes(user_group)) { errors.push("Érvénytelen felhasználói csoport."); }

    if (errors.length > 0) {
        logger.warn("Validálási hiba ár szerkesztésekor.", { priceId, errors, formData, context: 'AdminPriceController:updatePrice' });
        errors.forEach(err => request.flash('error', err));
        let connRender;
        try {
            connRender = await pool.getConnection();
            const [pricesData] = await connRender.execute('SELECT * FROM prices WHERE id = ? LIMIT 1', [priceId]);
            const [resources] = await connRender.execute( `SELECT r.id, r.name, f.name as facility_name FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id ORDER BY f.name ASC, r.name ASC`);
            if (pricesData.length === 0) { 
                request.flash('error', 'A szerkesztendő ár nem található a validációs hiba utáni újratöltéshez.');
                return response.redirect('/admin/prices');
            }
            return response.status(400).render('admin/price_form', {
                titleAction: `Ár Szerkesztése (ID: ${pricesData[0].id})`, price: pricesData[0],
                resources: resources, userGroups: USER_GROUPS,
                formData: formData, 
            });
        } catch (dbError) { 
            logger.error("Hiba az adatok lekérdezésekor validációs hiba után (updatePrice).", { priceId, errorMessage: dbError.message, context: 'AdminPriceController:updatePrice' });
            return next(dbError); 
        }
        finally { if (connRender) { try { await connRender.release(); } catch(e){} } }
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const sql = `UPDATE prices SET resource_id = ?, description = ?, price = ?, unit = ?, user_group = ?, updated_at = NOW() WHERE id = ?`;
        const params = [ resource_id, description || null, parseInt(price), unit.trim(), user_group, priceId ];
        const [result] = await connection.execute(sql, params);
        if (result.affectedRows === 0) { 
            logger.warn(`Nem található ár a frissítéshez: ID ${priceId}`, { context: 'AdminPriceController:updatePrice' });
            request.flash('error', 'A frissítendő ár nem található.');
            return response.status(404).redirect('/admin/prices'); 
        }
        logger.info(`Ár (ID: ${priceId}) sikeresen frissítve.`, { changedRows: result.changedRows, formData, adminUserId: request.session.userId, context: 'AdminPriceController:updatePrice' });
        request.flash('success', `Ár (ID: ${priceId}) sikeresen frissítve.`);
        response.redirect('/admin/prices');
        // Ár módosítás után
        await auditLog({
          userId: request.session.userId,
          ip: request.ip,
          actionType: 'PRICE_UPDATED',
          targetType: 'price',
          targetId: priceId,
          details: { formData }
        });
    } catch (error) {
        logger.error(`Hiba ár (ID: ${priceId}) frissítésekor (DB).`, { errorMessage: error.message, stack: error.stack, formData, context: 'AdminPriceController:updatePrice' });
        if (error.code === 'ER_NO_REFERENCED_ROW' || error.code === 'ER_NO_REFERENCED_ROW_2') {
            request.flash('error', 'Hiba: A kiválasztott erőforrás nem létezik!');
        } else {
            request.flash('error', 'Adatbázis hiba történt az ár frissítésekor.');
        }
        response.redirect(`/admin/prices/edit/${priceId}`);
    } finally {
        if (connection && !response.headersSent) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (updatePrice).", { errorMessage: e.message, context: 'AdminPriceController:updatePrice' }); } 
        }
    }
};

exports.deletePrice = async (request, response, next) => {
    const priceId = request.params.id;
    logger.info(`POST /admin/prices/delete/${priceId} kérés (ár törlése).`, { priceId, adminUserId: request.session.userId, context: 'AdminPriceController:deletePrice' });
    if (isNaN(parseInt(priceId))) { 
        logger.warn(`Érvénytelen priceId a törléshez: ${priceId}`, { context: 'AdminPriceController:deletePrice' });
        request.flash('error', 'Érvénytelen Ár ID.');
        return response.status(400).redirect('/admin/prices'); 
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [result] = await connection.execute('DELETE FROM prices WHERE id = ?', [priceId]);
        if (result.affectedRows > 0) {
            logger.info(`Ár (ID: ${priceId}) sikeresen törölve.`, { adminUserId: request.session.userId, context: 'AdminPriceController:deletePrice' });
            request.flash('success', `Ár (ID: ${priceId}) sikeresen törölve.`);
            // Ár törlés után
            await auditLog({
              userId: request.session.userId,
              ip: request.ip,
              actionType: 'PRICE_DELETED',
              targetType: 'price',
              targetId: priceId,
              details: { deletedPriceData: { id: priceId } }
            });
        } else {
            logger.warn(`Nem található törlendő ár (ID: ${priceId}).`, { context: 'AdminPriceController:deletePrice' });
            request.flash('error', 'A törlendő ár nem található.');
        }
        response.redirect('/admin/prices');
    } catch (error) {
        logger.error(`Hiba ár (ID: ${priceId}) törlésekor.`, { errorMessage: error.message, stack: error.stack, context: 'AdminPriceController:deletePrice' });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (deletePrice).", { errorMessage: e.message, context: 'AdminPriceController:deletePrice' }); } 
        }
    }
};
