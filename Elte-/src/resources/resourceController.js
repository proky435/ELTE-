// controllers/admin/resourceController.js
const pool = require('../../config/db');
const logger = require('../../config/logger'); // Winston logger importálása
const { auditLog } = require('../../utils/auditLogger');

// GET /admin/resources - Erőforrások listázása (SZŰRŐKKEL)
exports.listResources = async (request, response, next) => {
    logger.info('Admin erőforrások listázása kérés érkezett.', { 
        filters: request.query, 
        adminUserId: request.session.userId,
        context: 'AdminResourceController:listResources' 
    });
    const { facility, type } = request.query;
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        const [resourceTypesResult] = await connection.execute(
            "SELECT DISTINCT type FROM resources WHERE type IS NOT NULL AND type != '' ORDER BY type ASC"
        );
        const resourceTypes = resourceTypesResult.map(row => row.type);

        let resourcesSql = `SELECT r.id, r.name, r.type, r.capacity, f.name as facility_name, f.id as facility_id FROM resources r LEFT JOIN facilities f ON r.facility_id = f.id WHERE 1=1 `;
        const resourcesParams = [];
        if (facility && facility !== '') { resourcesSql += ` AND f.id = ?`; resourcesParams.push(facility); }
        if (type && type !== '') { resourcesSql += ` AND r.type = ?`; resourcesParams.push(type); }
        resourcesSql += ` ORDER BY f.name ASC, r.name ASC`;

        const [filteredResources] = await connection.execute(resourcesSql, resourcesParams);
        const activeFilters = { facility, type };

        response.render('admin/resources', {
            title: 'Erőforrások Kezelése', resources: filteredResources, facilities: facilities,
            resourceTypes: resourceTypes, activeFilters: activeFilters,
            // successMsg, errorMsg, username, current, loggedIn, isAdmin, csrfToken a res.locals-ból jön
        });
    } catch (error) {
        logger.error("Hiba az erőforrások lekérdezésekor (admin).", { 
            errorMessage: error.message, 
            stack: error.stack, 
            filters: request.query,
            context: 'AdminResourceController:listResources' 
        });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (listResources).", { errorMessage: e.message, context: 'AdminResourceController:listResources' }); } 
        }
    }
};


/**
 * GET /admin/resources/add
 * Megjeleníti az új erőforrás hozzáadása űrlapot.
 * JAVÍTOTT FUNKCIÓ
 */
exports.showAddForm = async (req, res, next) => {
    logger.debug('GET /admin/resources/add kérés (új erőforrás űrlap).', { adminUserId: req.session.userId });
    let connection;
    try {
        connection = await pool.getConnection();
        // Lekérdezzük a létesítményeket, hogy a select mezőt fel tudjuk tölteni.
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
        
        res.render('admin/resource_form', {
            titleAction: 'Új Erőforrás Hozzáadása',
            resource: undefined,
            facilities: facilities, // Átadjuk a létesítményeket a nézetnek
            formData: {},
            error: null,
            csrfToken: req.csrfToken()
        });
    } catch (error) {
        logger.error("Hiba az új erőforrás űrlap lekérdezésekor.", { errorMessage: error.message, stack: error.stack });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch(e){ logger.error("DB connection release error (showAddForm).", { errorMessage: e.message }); } 
        }
    }
};

// POST /admin/resources/add - Új erőforrás mentése
exports.addResource = async (request, response, next) => {
    const formData = request.body;
    const { name, type, facility_id, capacity, details, image_url } = formData;
    logger.info('POST /admin/resources/add kérés (új erőforrás mentése).', { name, type, facility_id, adminUserId: request.session.userId, context: 'AdminResourceController:addResource' });

    const errors = [];
    if (!name || name.trim() === '') { errors.push("Név kötelező."); }
    if (!type || type.trim() === '') { errors.push("Típus kötelező."); }
    if (!facility_id || facility_id === '') { errors.push("Létesítmény kötelező."); }
    let capacityInt = capacity ? parseInt(capacity, 10) : null;
    if (capacity && (isNaN(capacityInt) || capacityInt < 0)) { errors.push("Kapacitás nem negatív szám legyen."); capacityInt = null; }

    if (errors.length > 0) {
        logger.warn("Validálási hiba új erőforrás mentésekor.", { errors, formData, context: 'AdminResourceController:addResource' });
        errors.forEach(err => request.flash('error', err));
        let connRender;
        try {
            connRender = await pool.getConnection();
            const [facilities] = await connRender.execute('SELECT id, name FROM facilities ORDER BY name ASC');
            return response.status(400).render('admin/resource_form', {
                titleAction: 'Új Erőforrás Hozzáadása', resource: null, facilities: facilities,
                formData: formData, 
            });
        } catch (dbError) { 
            logger.error("Hiba a létesítmények lekérdezésekor validációs hiba után (addResource).", { errorMessage: dbError.message, context: 'AdminResourceController:addResource' });
            return next(dbError); 
        }
        finally { if (connRender) { try { await connRender.release(); } catch(e){} } }
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            'INSERT INTO resources (name, type, facility_id, capacity, details, image_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())',
            [ name.trim(), type.trim(), facility_id, capacityInt, details || null, image_url || null ]
        );
        await auditLog({
            userId: request.session.userId,
            ip: request.ip,
            actionType: 'RESOURCE_CREATED',
            targetType: 'resource',
            targetId: result.insertId,
            details: { name: name.trim(), type: type.trim(), facility_id }
        });
        logger.info('Új erőforrás sikeresen létrehozva.', { resourceId: result.insertId, name, adminUserId: request.session.userId, context: 'AdminResourceController:addResource' });
        request.flash('success', `Erőforrás '${name.trim()}' sikeresen hozzáadva.`);
        response.redirect('/admin/resources');
    } catch (error) {
        logger.error("Hiba új erőforrás mentésekor (DB).", { 
            errorMessage: error.message, 
            stack: error.stack, 
            formData, 
            context: 'AdminResourceController:addResource' 
        });
        if (error.code === 'ER_NO_REFERENCED_ROW' || error.code === 'ER_NO_REFERENCED_ROW_2') {
            request.flash('error', 'Hiba: A kiválasztott létesítmény nem létezik!');
        } else {
            request.flash('error', 'Adatbázis hiba történt az erőforrás mentésekor.');
        }
        let facilitiesConnection;
        try {
            facilitiesConnection = await pool.getConnection();
            const [facilities] = await facilitiesConnection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
            return response.status(400).render('admin/resource_form', {
                 titleAction: 'Új Erőforrás Hozzáadása', resource: null, facilities: facilities,
                 formData: formData,
             });
        } catch (fetchError) { next(fetchError); }
        finally { if (facilitiesConnection) { try { await facilitiesConnection.release(); } catch(e){} } }
    } finally {
        if (connection && !response.headersSent) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (addResource).", { errorMessage: e.message, context: 'AdminResourceController:addResource' }); } 
        }
    }
};

// Segédfüggvény a szűrőkhöz szükséges adatok lekérdezéséhez
async function getFilterData(connection) {
    const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');
    const [resourceTypes] = await connection.execute("SELECT DISTINCT type FROM resources WHERE type IS NOT NULL AND type != '' ORDER BY type ASC");
    return { facilities, resourceTypes: resourceTypes.map(row => row.type) };
}



/**
 * GET /admin/resources/edit/:id - Erőforrás szerkesztő űrlap megjelenítése
 * JAVÍTOTT FUNKCIÓ
 */
exports.showEditForm = async (request, response, next) => {
    const resourceId = request.params.id;
    if (isNaN(parseInt(resourceId))) {
        request.flash('error', 'Érvénytelen azonosító.');
        return response.redirect('/admin/resources');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [resources] = await connection.execute('SELECT * FROM resources WHERE id = ?', [resourceId]);
        
        if (resources.length === 0) {
            request.flash('error', 'A keresett erőforrás nem található.');
            return response.redirect('/admin/resources');
        }
        
        const resourceToEdit = resources[0];
        const [facilities] = await connection.execute('SELECT id, name FROM facilities ORDER BY name ASC');

        response.render('admin/resource_form', {
            titleAction: `Erőforrás Szerkesztése: ${resourceToEdit.name}`,
            resource: resourceToEdit,
            facilities: facilities,
            // JAVÍTÁS: A formData-t feltöltjük a szerkesztendő erőforrás adataival.
            formData: resourceToEdit, 
            error: null,
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        logger.error(`Hiba az erőforrás (ID: ${resourceId}) szerkesztő oldalának betöltésekor.`, { error: error.message });
        next(error);
    } finally {
        if (connection) connection.release();
    }
};




// POST /admin/resources/edit/:id - Frissítés feldolgozása
exports.updateResource = async (request, response, next) => {
    const resourceId = request.params.id;
    const formData = request.body;
    const { name, type, facility_id, capacity, details, image_url } = formData;
    logger.info(`POST /admin/resources/edit/${resourceId} kérés (erőforrás frissítése).`, { resourceId, name, type, adminUserId: request.session.userId, context: 'AdminResourceController:updateResource' });
    
    if (isNaN(parseInt(resourceId))) { 
        logger.warn(`Érvénytelen resourceId a frissítéshez: ${resourceId}`, { context: 'AdminResourceController:updateResource' });
        request.flash('error', 'Érvénytelen Erőforrás ID.');
        return response.status(400).redirect('/admin/resources'); 
    }

    const errors = [];
    if (!name || name.trim() === '') { errors.push("Név kötelező."); }
    if (!type || type.trim() === '') { errors.push("Típus kötelező."); }
    if (!facility_id || facility_id === '') { errors.push("Létesítmény kötelező."); }
    let capacityInt = capacity ? parseInt(capacity, 10) : null;
    if (capacity && (isNaN(capacityInt) || capacityInt < 0)) { errors.push("Kapacitás nem negatív szám legyen."); capacityInt = null; }

    if (errors.length > 0) {
        logger.warn("Validálási hiba erőforrás szerkesztésekor.", { resourceId, errors, formData, context: 'AdminResourceController:updateResource' });
        errors.forEach(err => request.flash('error', err));
        let connRender;
        try {
            connRender = await pool.getConnection();
            const [resourcesData] = await connRender.execute('SELECT * FROM resources WHERE id = ? LIMIT 1', [resourceId]);
            const [facilities] = await connRender.execute('SELECT id, name FROM facilities ORDER BY name ASC');
            if (resourcesData.length === 0) { 
                request.flash('error', 'A szerkesztendő erőforrás nem található a validációs hiba utáni újratöltéshez.');
                return response.redirect('/admin/resources');
            }
            return response.status(400).render('admin/resource_form', {
                 titleAction: `Erőforrás Szerkesztése: ${resourcesData[0].name}`, resource: resourcesData[0],
                 facilities: facilities, formData: formData, 
             });
        } catch (dbError) { 
            logger.error("Hiba az adatok lekérdezésekor validációs hiba után (updateResource).", { resourceId, errorMessage: dbError.message, context: 'AdminResourceController:updateResource' });
            return next(dbError); 
        }
        finally { if (connRender) { try { await connRender.release(); } catch(e){} } }
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            `UPDATE resources SET name = ?, type = ?, facility_id = ?, capacity = ?, details = ?, image_url = ?, updated_at = NOW() WHERE id = ?`,
            [ name.trim(), type.trim(), facility_id, capacityInt, details || null, image_url || null, resourceId ]
        );
        if (result.affectedRows === 0) { 
            logger.warn(`Nem található erőforrás a frissítéshez: ID ${resourceId}`, { context: 'AdminResourceController:updateResource' });
            request.flash('error', 'A frissítendő erőforrás nem található.');
            return response.status(404).redirect('/admin/resources'); 
        }
        await auditLog({
            userId: request.session.userId,
            ip: request.ip,
            actionType: 'RESOURCE_UPDATED',
            targetType: 'resource',
            targetId: resourceId,
            details: { name: name.trim(), type: type.trim(), facility_id }
        });
        logger.info(`Erőforrás (ID: ${resourceId}) sikeresen frissítve.`, { changedRows: result.changedRows, adminUserId: request.session.userId, context: 'AdminResourceController:updateResource' });
        request.flash('success', `Erőforrás '${name.trim()}' sikeresen frissítve.`);
        response.redirect('/admin/resources');
    } catch (error) {
        logger.error(`Hiba erőforrás (ID: ${resourceId}) frissítésekor (DB).`, { 
            errorMessage: error.message, 
            stack: error.stack, 
            formData, 
            context: 'AdminResourceController:updateResource' 
        });
        if (error.code === 'ER_NO_REFERENCED_ROW' || error.code === 'ER_NO_REFERENCED_ROW_2') {
            request.flash('error', 'Hiba: A kiválasztott létesítmény nem létezik!');
        } else {
            request.flash('error', 'Adatbázis hiba történt az erőforrás frissítésekor.');
        }
        response.redirect(`/admin/resources/edit/${resourceId}`);
    } finally {
        if (connection && !response.headersSent) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (updateResource).", { errorMessage: e.message, context: 'AdminResourceController:updateResource' }); } 
        }
    }
};

// POST /admin/resources/delete/:id - Erőforrás törlése (TRANZAKCIÓVAL)
exports.deleteResource = async (request, response, next) => {
    const resourceId = request.params.id;
    logger.info(`POST /admin/resources/delete/${resourceId} kérés (erőforrás törlése).`, { resourceId, adminUserId: request.session.userId, context: 'AdminResourceController:deleteResource' });
    if (isNaN(parseInt(resourceId))) { 
        logger.warn(`Érvénytelen resourceId a törléshez: ${resourceId}`, { context: 'AdminResourceController:deleteResource' });
        request.flash('error', 'Érvénytelen Erőforrás ID.');
        return response.status(400).redirect('/admin/resources'); 
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        logger.debug(`Tranzakció indítva erőforrás törléséhez (ID: ${resourceId})`, { context: 'AdminResourceController:deleteResource' });
        try {
            const [bookings] = await connection.execute( `SELECT id FROM bookings WHERE resource_id = ? AND status != 'cancelled' AND end_time > NOW() LIMIT 1 FOR UPDATE`, [resourceId]);
            if (bookings.length > 0) {
                await connection.rollback();
                logger.warn(`Erőforrás (ID: ${resourceId}) nem törölhető, mert aktív/jövőbeli foglalásai vannak (pl. Booking ID: ${bookings[0].id}). Rollback.`, { context: 'AdminResourceController:deleteResource' });
                request.flash('error', 'Az erőforrás nem törölhető, mert vannak hozzárendelt aktív vagy jövőbeli foglalások. Előbb törölje vagy módosítsa azokat!');
                return response.redirect('/admin/resources');
            }
            
            // Árak törlése (ha nincs ON DELETE CASCADE) - vagy ellenőrzés, hogy vannak-e hozzá árak
            // Jelenleg feltételezzük, hogy az árak törlődnek, vagy nincs ON DELETE CASCADE, és itt kellene kezelni.
            // Most egyszerűsítve nem töröljük expliciten az árakat itt, de éles rendszerben fontos lenne.
            // await connection.execute('DELETE FROM prices WHERE resource_id = ?', [resourceId]);
            // logger.debug(`Árak törölve az erőforráshoz (ID: ${resourceId})`, { context: 'AdminResourceController:deleteResource' });


            logger.debug(`Erőforrás (ID: ${resourceId}) törlése...`, { context: 'AdminResourceController:deleteResource' });
            const [result] = await connection.execute('DELETE FROM resources WHERE id = ?', [resourceId]);
            if (result.affectedRows === 0) {
                 await connection.rollback();
                 logger.warn(`Nem található törlendő erőforrás (ID: ${resourceId}). Rollback.`, { context: 'AdminResourceController:deleteResource' });
                 request.flash('error', 'A törlendő erőforrás nem található.');
                 return response.status(404).redirect('/admin/resources');
            }
            await connection.commit();
            await auditLog({
                userId: request.session.userId,
                ip: request.ip,
                actionType: 'RESOURCE_DELETED',
                targetType: 'resource',
                targetId: resourceId
            });
            logger.info(`Erőforrás (ID: ${resourceId}) sikeresen törölve. Commit kész.`, { adminUserId: request.session.userId, context: 'AdminResourceController:deleteResource' });
            request.flash('success', `Erőforrás (ID: ${resourceId}) sikeresen törölve.`);
            response.redirect('/admin/resources');
        } catch (transactionError) {
            await connection.rollback();
            logger.error(`Hiba az erőforrás törlési tranzakción belül (ID: ${resourceId}).`, { 
                errorMessage: transactionError.message, 
                stack: transactionError.stack, 
                context: 'AdminResourceController:deleteResource' 
            });
            throw transactionError;
        }
    } catch (error) {
        logger.error(`Külső hiba az erőforrás (ID: ${resourceId}) törlésekor.`, { 
            errorMessage: error.message, 
            stack: error.stack, 
            context: 'AdminResourceController:deleteResource' 
        });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (deleteResource).", { errorMessage: e.message, context: 'AdminResourceController:deleteResource' }); } 
        }
    }
};
