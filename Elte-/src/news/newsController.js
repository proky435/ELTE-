// controllers/admin/newsController.js
const pool = require('../../config/db');
const logger = require('../../config/logger'); // Winston logger importálása
const slugify = require('slugify');
const sanitizeHtml = require('sanitize-html');
const sanitizeOptions = require('../../config/sanitizeOptions');
const { auditLog } = require('../../utils/auditLogger');

// GET /admin/news - Hírek listázása
exports.listNews = async (request, response, next) => {
    logger.info('Admin hírek listázása kérés érkezett.', { adminUserId: request.session.userId, context: 'AdminNewsController:listNews' });
    let connection;
    try {
        connection = await pool.getConnection();
        const [newsItems] = await connection.execute(
            'SELECT id, title, slug, image_url, is_published, created_at, publish_date FROM news ORDER BY publish_date DESC, id DESC'
        );
        response.render('admin/news', {
            newsItems: newsItems,
            // successMsg, errorMsg, username, current, loggedIn, isAdmin, csrfToken a res.locals-ból jön
        });
    } catch (error) {
        logger.error("Hiba a hírek lekérdezésekor (admin).", { errorMessage: error.message, stack: error.stack, context: 'AdminNewsController:listNews' });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (listNews).", { errorMessage: e.message, context: 'AdminNewsController:listNews' });} 
        }
    }
};

// GET /admin/news/add - Új hír űrlap
exports.showAddForm = (request, response) => {
    logger.debug('GET /admin/news/add kérés (új hír űrlap).', { adminUserId: request.session.userId, context: 'AdminNewsController:showAddForm' });
    response.render('admin/news_form', {
        titleAction: 'Új Hír Hozzáadása', newsItem: null, formData: {}, error: null,
    });
};

// POST /admin/news/add - Új hír mentése
exports.addNews = async (request, response, next) => {
    const formData = request.body;
    let { title, slug, excerpt, content, image_url, pdf_url, publish_date, is_published } = formData;
    const author_id = request.session.userId;
    const isPublishedFlag = formData.is_published === '1' ? 1 : 0;
    logger.info('POST /admin/news/add kérés (új hír mentése).', { title, slug, isPublished: isPublishedFlag, authorId: author_id, context: 'AdminNewsController:addNews' });

    const errors = [];
    if (!title || title.trim() === '') { errors.push('Cím kötelező.'); }
    if (!content || content.trim() === '') { errors.push('Tartalom kötelező.'); }

    let finalSlug = slug ? slugify(slug, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g }) : '';
    if (finalSlug === '' && title) { finalSlug = slugify(title, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g }); }
    if (!finalSlug) { finalSlug = `hir-${Date.now()}`; } // Egyedi slug generálás, ha minden más üres
    const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    if (!slugRegex.test(finalSlug)) { errors.push('Érvénytelen slug formátum. Csak kisbetű, szám és kötőjel megengedett.'); }

    let finalPublishDate = publish_date ? new Date(publish_date) : new Date();
    if (isNaN(finalPublishDate.getTime())) { 
        errors.push("Érvénytelen publikálási dátum."); 
        finalPublishDate = new Date(); // Visszaállítás alapértelmezettre hiba esetén
    }
    
    let cleanContent = sanitizeHtml(content || '', sanitizeOptions);

    if (errors.length > 0) {
        logger.warn("Validálási hiba új hír mentésekor.", { errors, formData, context: 'AdminNewsController:addNews' });
        errors.forEach(err => request.flash('error', err));
        return response.status(400).render('admin/news_form', {
             titleAction: 'Új Hír Hozzáadása', newsItem: null, formData: formData,
         });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [existingSlugResult] = await connection.execute('SELECT id FROM news WHERE slug = ? LIMIT 1', [finalSlug]);
        if (existingSlugResult.length > 0) {
            logger.warn(`Hír létrehozási kísérlet foglalt sluggal: ${finalSlug}`, { context: 'AdminNewsController:addNews' });
            request.flash('error', 'Ez az URL slug már foglalt! Kérjük, válasszon másikat, vagy hagyja üresen az automatikus generáláshoz.');
            return response.status(409).render('admin/news_form', {
                 titleAction: 'Új Hír Hozzáadása', newsItem: null, formData: formData, // Visszaadjuk a bevitt adatokat
             });
        }
        
        const sql = `INSERT INTO news (title, slug, excerpt, content, image_url, pdf_url, publish_date, author_id, is_published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`;
        const params = [ title.trim(), finalSlug, excerpt || null, cleanContent, image_url || null, pdf_url || null, finalPublishDate, author_id, isPublishedFlag ];
        const [result] = await connection.execute(sql, params);
        await auditLog({
            userId: author_id,
            ip: request.ip,
            actionType: 'NEWS_CREATED',
            targetType: 'news',
            targetId: result.insertId,
            details: { title: title.trim(), slug: finalSlug }
        });
        logger.info('Új hír sikeresen létrehozva.', { newsId: result.insertId, title: title.trim(), slug: finalSlug, authorId: author_id, context: 'AdminNewsController:addNews' });
        request.flash('success', `Hír '${title.trim()}' sikeresen hozzáadva.`);
        response.redirect('/admin/news');
    } catch (error) {
        logger.error("Hiba új hír mentésekor (DB).", { errorMessage: error.message, stack: error.stack, formData, context: 'AdminNewsController:addNews' });
        next(error);
    } finally {
        if (connection && !response.headersSent) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (addNews).", { errorMessage: e.message, context: 'AdminNewsController:addNews' }); } 
        }
    }
};

// GET /admin/news/edit/:id - Szerkesztő űrlap
exports.showEditForm = async (request, response, next) => {
    const newsId = request.params.id;
    logger.debug(`GET /admin/news/edit/${newsId} kérés (hír szerkesztő űrlap).`, { newsId, adminUserId: request.session.userId, context: 'AdminNewsController:showEditForm' });
    if (isNaN(parseInt(newsId))) { 
        logger.warn(`Érvénytelen newsId a szerkesztéshez: ${newsId}`, { context: 'AdminNewsController:showEditForm' });
        return next(); 
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [newsItems] = await connection.execute('SELECT * FROM news WHERE id = ? LIMIT 1', [newsId]);
        if (newsItems.length === 0) { 
            logger.warn(`Nem található hír szerkesztéshez: ID ${newsId}`, { context: 'AdminNewsController:showEditForm' });
            request.flash('error', 'A szerkesztendő hír nem található.');
            return response.redirect('/admin/news');
        }
        // Dátum formázása a datetime-local inputhoz
        if (newsItems[0].publish_date) {
            const pubDate = new Date(newsItems[0].publish_date);
            // Helyi időzóna eltolás figyelembevétele
            const localDate = new Date(pubDate.getTime() - (pubDate.getTimezoneOffset() * 60000));
            newsItems[0].publish_date_form_value = localDate.toISOString().slice(0,16);
        }

        response.render('admin/news_form', {
            titleAction: `Hír Szerkesztése: ${newsItems[0].title}`, newsItem: newsItems[0],
            formData: {}, error: null, 
        });
    } catch (error) {
        logger.error(`Hiba hír (ID: ${newsId}) lekérdezésekor szerkesztéshez.`, { errorMessage: error.message, stack: error.stack, context: 'AdminNewsController:showEditForm' });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showEditForm).", { errorMessage: e.message, context: 'AdminNewsController:showEditForm' }); } 
        }
    }
};

// POST /admin/news/edit/:id - Frissítés feldolgozása
exports.updateNews = async (request, response, next) => {
    const newsId = request.params.id;
    const formData = request.body;
    let { title, slug, excerpt, content, image_url, pdf_url, publish_date, is_published } = formData;
    const isPublishedFlag = formData.is_published === '1' ? 1 : 0;
    logger.info(`POST /admin/news/edit/${newsId} kérés (hír frissítése).`, { newsId, title, slug, isPublished: isPublishedFlag, adminUserId: request.session.userId, context: 'AdminNewsController:updateNews' });

    if (isNaN(parseInt(newsId))) { 
        logger.warn(`Érvénytelen newsId a frissítéshez: ${newsId}`, { context: 'AdminNewsController:updateNews' });
        request.flash('error', 'Érvénytelen Hír ID.');
        return response.status(400).redirect('/admin/news'); 
    }

    const errors = [];
    if (!title || title.trim() === '') { errors.push('Cím kötelező.'); }
    if (!content || content.trim() === '') { errors.push('Tartalom kötelező.'); }
    let finalSlug = slug ? slugify(slug, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g }) : '';
    if (finalSlug === '' && title) { finalSlug = slugify(title, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g }); }
    if (!finalSlug) { finalSlug = `hir-${newsId}-${Date.now()}`; }
    const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    if (!slugRegex.test(finalSlug)) { errors.push('Érvénytelen slug formátum.'); }
    let finalPublishDate = publish_date ? new Date(publish_date) : new Date();
    if (isNaN(finalPublishDate.getTime())) { errors.push("Érvénytelen publikálási dátum."); finalPublishDate = new Date(); }
    let cleanContent = sanitizeHtml(content || '', sanitizeOptions);

    if (errors.length > 0) {
        logger.warn("Validálási hiba hír szerkesztésekor.", { newsId, errors, formData, context: 'AdminNewsController:updateNews' });
        errors.forEach(err => request.flash('error', err));
        // Újrarendereléshez le kell kérdezni az eredeti hír adatait
        let originalNewsItem = null;
        try {
            const conn = await pool.getConnection();
            const [newsItems] = await conn.execute('SELECT * FROM news WHERE id = ? LIMIT 1', [newsId]);
            if (conn) await conn.release();
            if (newsItems.length > 0) {
                originalNewsItem = newsItems[0];
                if (originalNewsItem.publish_date) { // Dátum formázása az űrlaphoz
                     const pubDate = new Date(originalNewsItem.publish_date);
                     const localDate = new Date(pubDate.getTime() - (pubDate.getTimezoneOffset() * 60000));
                     originalNewsItem.publish_date_form_value = localDate.toISOString().slice(0,16);
                }
            } else {
                request.flash('error', 'A szerkesztendő hír nem található a validációs hiba utáni újratöltéshez.');
                return response.redirect('/admin/news');
            }
        } catch (dbError) {
            logger.error("Hiba a hír adatainak lekérdezésekor validációs hiba után.", { newsId, errorMessage: dbError.message, context: 'AdminNewsController:updateNews' });
        }
        return response.status(400).render('admin/news_form', {
             titleAction: `Hír Szerkesztése: ${originalNewsItem ? originalNewsItem.title : 'Hiba'}`, 
             newsItem: originalNewsItem, // Eredeti adat
             formData: formData, // Felhasználó által beküldött (hibás) adatok
         });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [existingSlugResult] = await connection.execute('SELECT id FROM news WHERE slug = ? AND id != ? LIMIT 1', [finalSlug, newsId]);
        if (existingSlugResult.length > 0) {
            logger.warn(`Hír szerkesztési kísérlet foglalt sluggal: ${finalSlug} (ID: ${newsId})`, { context: 'AdminNewsController:updateNews' });
            request.flash('error', 'Ez az URL slug már foglalt egy másik hírnél!');
            return response.redirect(`/admin/news/edit/${newsId}`); // Vissza az űrlapra
        }
        
        const sql = `UPDATE news SET title = ?, slug = ?, excerpt = ?, content = ?, image_url = ?, pdf_url = ?, publish_date = ?, is_published = ?, updated_at = NOW() WHERE id = ?`;
        const params = [ title.trim(), finalSlug, excerpt || null, cleanContent, image_url || null, pdf_url || null, finalPublishDate, isPublishedFlag, newsId ];
        const [result] = await connection.execute(sql, params);
        if (result.affectedRows === 0) { 
            logger.warn(`Nem található hír a frissítéshez: ID ${newsId}`, { context: 'AdminNewsController:updateNews' });
            request.flash('error', 'A frissítendő hír nem található.');
            return response.status(404).redirect('/admin/news'); 
        }
        await auditLog({
            userId: request.session.userId,
            ip: request.ip,
            actionType: 'NEWS_UPDATED',
            targetType: 'news',
            targetId: newsId,
            details: { title: title.trim(), slug: finalSlug }
        });
        logger.info(`Hír (ID: ${newsId}) sikeresen frissítve.`, { changedRows: result.changedRows, title: title.trim(), adminUserId: request.session.userId, context: 'AdminNewsController:updateNews' });
        request.flash('success', `Hír '${title.trim()}' sikeresen frissítve.`);
        response.redirect('/admin/news');
    } catch (error) {
        logger.error(`Hiba hír (ID: ${newsId}) frissítésekor (DB).`, { errorMessage: error.message, stack: error.stack, formData, context: 'AdminNewsController:updateNews' });
        next(error);
    } finally {
        if (connection && !response.headersSent) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (updateNews).", { errorMessage: e.message, context: 'AdminNewsController:updateNews' }); } 
        }
    }
};

// POST /admin/news/delete/:id - Hír törlése
exports.deleteNews = async (request, response, next) => {
    const newsId = request.params.id;
    logger.info(`POST /admin/news/delete/${newsId} kérés (hír törlése).`, { newsId, adminUserId: request.session.userId, context: 'AdminNewsController:deleteNews' });
    if (isNaN(parseInt(newsId))) { 
        logger.warn(`Érvénytelen newsId a törléshez: ${newsId}`, { context: 'AdminNewsController:deleteNews' });
        request.flash('error', 'Érvénytelen Hír ID.');
        return response.status(400).redirect('/admin/news'); 
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [result] = await connection.execute( 'DELETE FROM news WHERE id = ?', [newsId] );
        if (result.affectedRows > 0) {
            await auditLog({
                userId: request.session.userId,
                ip: request.ip,
                actionType: 'NEWS_DELETED',
                targetType: 'news',
                targetId: newsId
            });
            logger.info(`Hír (ID: ${newsId}) sikeresen törölve.`, { adminUserId: request.session.userId, context: 'AdminNewsController:deleteNews' });
            request.flash('success', `Hír (ID: ${newsId}) sikeresen törölve.`);
        } else {
            logger.warn(`Nem található törlendő hír (ID: ${newsId}).`, { context: 'AdminNewsController:deleteNews' });
            request.flash('error', 'A törlendő hír nem található.');
        }
        response.redirect('/admin/news');
    } catch (error) {
        logger.error(`Hiba hír (ID: ${newsId}) törlésekor.`, { errorMessage: error.message, stack: error.stack, context: 'AdminNewsController:deleteNews' });
        next(error);
    } finally {
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (deleteNews).", { errorMessage: e.message, context: 'AdminNewsController:deleteNews' }); } 
        }
    }
};

// POST /admin/news/upload-image - Biztonságos kép feltöltése
exports.uploadImage = async (request, response) => {
    logger.info('POST /admin/news/upload-image kérés (biztonságos kép feltöltése).', { adminUserId: request.session.userId, context: 'AdminNewsController:uploadImage' });
    
    try {
        // Ellenőrizzük a fájl validációs hibákat
        if (request.fileValidationError) {
            logger.warn('Fájl validációs hiba a hírkép feltöltésekor.', { 
                errorMessage: request.fileValidationError.message, 
                adminUserId: request.session.userId, 
                context: 'AdminNewsController:uploadImage' 
            });
            return response.status(400).json({
                success: false,
                message: request.fileValidationError.message
            });
        }

        if (!request.file) {
            return response.status(400).json({
                success: false,
                message: 'Nincs feltöltött fájl.'
            });
        }

        // Biztonságos képfeldolgozás és mentés
        const { processAndSaveNewsImage } = require('../../middleware/uploadMiddleware');
        const imageUrl = await processAndSaveNewsImage(request.file.buffer, request.file.originalname);
        
        logger.info('Hír kép biztonságosan feltöltve.', { 
            imageUrl, 
            originalName: request.file.originalname,
            adminUserId: request.session.userId, 
            context: 'AdminNewsController:uploadImage' 
        });

        response.json({
            success: true,
            imageUrl: imageUrl,
            message: 'Kép sikeresen és biztonságosan feltöltve.'
        });
    } catch (error) {
        logger.error("Hiba biztonságos kép feltöltésekor.", { 
            errorMessage: error.message, 
            stack: error.stack, 
            context: 'AdminNewsController:uploadImage' 
        });
        response.status(500).json({
            success: false,
            message: 'Hiba történt a kép feltöltése során.'
        });
    }
};

// POST /admin/news/upload-pdf - Biztonságos PDF feltöltése
exports.uploadPdf = async (request, response) => {
    logger.info('POST /admin/news/upload-pdf kérés (biztonságos PDF feltöltése).', { adminUserId: request.session.userId, context: 'AdminNewsController:uploadPdf' });
    
    try {
        // Ellenőrizzük a fájl validációs hibákat
        if (request.fileValidationError) {
            logger.warn('Fájl validációs hiba a PDF feltöltésekor.', { 
                errorMessage: request.fileValidationError.message, 
                adminUserId: request.session.userId, 
                context: 'AdminNewsController:uploadPdf' 
            });
            return response.status(400).json({
                success: false,
                message: request.fileValidationError.message
            });
        }

        if (!request.file) {
            return response.status(400).json({
                success: false,
                message: 'Nincs feltöltött PDF fájl.'
            });
        }

        // Biztonságos PDF feldolgozás és mentés
        const { processAndSaveNewsPdf } = require('../../middleware/uploadMiddleware');
        const pdfUrl = await processAndSaveNewsPdf(request.file.buffer, request.file.originalname);
        
        logger.info('Hír PDF biztonságosan feltöltve.', { 
            pdfUrl, 
            originalName: request.file.originalname,
            adminUserId: request.session.userId, 
            context: 'AdminNewsController:uploadPdf' 
        });

        response.json({
            success: true,
            pdfUrl: pdfUrl,
            message: 'PDF sikeresen és biztonságosan feltöltve.'
        });
    } catch (error) {
        logger.error("Hiba biztonságos PDF feltöltésekor.", { 
            errorMessage: error.message, 
            stack: error.stack, 
            context: 'AdminNewsController:uploadPdf' 
        });
        response.status(500).json({
            success: false,
            message: 'Hiba történt a PDF feltöltése során.'
        });
    }
};
