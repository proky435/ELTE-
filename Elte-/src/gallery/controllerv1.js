// controllers/admin/galleryController.js
const pool = require('../../config/db');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const sharp = require('sharp'); 
const { PAGINATION, GALLERY_THUMBNAIL } = require('../../config/constants');
const logger = require('../../config/logger'); // Winston logger importálása

const unlinkAsync = promisify(fs.unlink);
const mkdirAsync = promisify(fs.mkdir);

const galleryUploadsBaseDir = path.join(__dirname, '..', '..', 'publicHU', 'uploads', 'gallery');
const galleryThumbnailsDir = path.join(galleryUploadsBaseDir, GALLERY_THUMBNAIL.SUBFOLDER);

async function ensureThumbnailDirExists() {
    try {
        await mkdirAsync(galleryThumbnailsDir, { recursive: true });
        logger.debug(`Thumbnail mappa biztosítva: ${galleryThumbnailsDir}`, { context: 'AdminGalleryController:ensureThumbnailDirExists' });
    } catch (err) {
        if (err.code !== 'EEXIST') {
            logger.error(`Hiba a thumbnail mappa (${galleryThumbnailsDir}) létrehozásakor/ellenőrzésekor.`, { errorMessage: err.message, stack: err.stack, context: 'AdminGalleryController:ensureThumbnailDirExists' });
        }
    }
}
ensureThumbnailDirExists();

exports.listImages = async (request, response, next) => {
    const page = parseInt(request.query.page) || 1;
    const categoryFilter = request.query.category || null;
    const itemsPerPage = PAGINATION.ADMIN_GALLERY;
    const offset = (page - 1) * itemsPerPage;
    logger.info(`Admin galéria listázása kérés.`, { filters: { category: categoryFilter, page }, adminUserId: request.session.userId, context: 'AdminGalleryController:listImages' });

    let connection;
    try {
        connection = await pool.getConnection();
        let whereClause = ' WHERE 1=1 ';
        const paramsForCount = [];
        const paramsForItems = [];

        if (categoryFilter && categoryFilter !== 'all' && categoryFilter !== '') {
            whereClause += ` AND category = ? `;
            paramsForCount.push(categoryFilter);
            paramsForItems.push(categoryFilter);
        }

        const countSql = `SELECT COUNT(*) as total FROM gallery_images ${whereClause}`;
        const [totalResult] = await connection.execute(countSql, paramsForCount);
        const totalItems = totalResult[0].total;
        const totalPages = Math.ceil(totalItems / itemsPerPage);
        const currentPageNum = page;

        if (totalPages > 0 && (currentPageNum < 1 || currentPageNum > totalPages)) {
            let redirectPage = currentPageNum < 1 ? 1 : totalPages;
            const queryParams = new URLSearchParams();
            if (categoryFilter) queryParams.append('category', categoryFilter);
            queryParams.append('page', redirectPage);
            logger.info(`Érvénytelen oldalszám, átirányítás.`, { requestedPage: currentPageNum, totalPages, redirectTo: redirectPage, context: 'AdminGalleryController:listImages' });
            return response.redirect(`/admin/gallery?${queryParams.toString()}`);
        }
        
        const itemsSql = `SELECT id, image_url, thumbnail_url, title, category, uploaded_at 
                          FROM gallery_images 
                          ${whereClause} 
                          ORDER BY uploaded_at DESC 
                          LIMIT ? OFFSET ?`;
        paramsForItems.push(itemsPerPage, offset);
        const [images] = await connection.execute(itemsSql, paramsForItems);

        const [categoryRows] = await connection.execute("SELECT DISTINCT category FROM gallery_images WHERE category IS NOT NULL AND category != '' ORDER BY category ASC");
        const categories = categoryRows.map(row => row.category);

        response.render('admin/gallery', {
            title: 'Galéria Kezelése',
            images: images,
            categories: categories,
            activeCategory: categoryFilter,
            totalPages: totalPages,
            currentPage: currentPageNum,
            current: 'gallery'
        });
    } catch (error) {
        logger.error("Hiba az admin galéria listázásakor.", { errorMessage: error.message, stack: error.stack, context: 'AdminGalleryController:listImages' });
        next(error);
    } finally {
        if (connection) {
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (listImages).", { errorMessage: e.message, context: 'AdminGalleryController:listImages' }); }
        }
    }
};

exports.showAddImageForm = async (request, response, next) => {
    logger.debug("GET /admin/gallery/add kérés (új kép űrlap).", { adminUserId: request.session.userId, context: 'AdminGalleryController:showAddImageForm' });
    let connection;
    try {
        connection = await pool.getConnection();
        const [categoryRows] = await connection.execute("SELECT DISTINCT category FROM gallery_images WHERE category IS NOT NULL AND category != '' ORDER BY category ASC");
        const categories = categoryRows.map(row => row.category);

        response.render('admin/gallery_form', {
            titleAction: 'Új Kép Feltöltése',
            galleryItem: null,
            categories: categories,
            formData: {},
            isEditMode: false,
            current: 'gallery'
        });
    } catch (error) {
        logger.error("Hiba az új kép űrlap megjelenítésekor.", { errorMessage: error.message, stack: error.stack, context: 'AdminGalleryController:showAddImageForm' });
        next(error);
    } finally {
        if (connection) {
            try { await connection.release(); } 
            catch (e) { logger.error("DB conn release error (showAddImageForm).", { errorMessage: e.message, context: 'AdminGalleryController:showAddImageForm' }); }
        }
    }
};

exports.handleImageUpload = async (request, response, next) => {
    const { title, category } = request.body;
    logger.info("POST /admin/gallery/upload kérés (képfeltöltés).", { title, category, adminUserId: request.session.userId, context: 'AdminGalleryController:handleImageUpload' });
    
    if (!request.file) {
        logger.warn("Képfeltöltési kísérlet fájl nélkül.", { context: 'AdminGalleryController:handleImageUpload' });
        request.flash('error', 'Képfájl feltöltése kötelező!');
        return response.redirect('/admin/gallery/add');
    }

    const originalFilename = request.file.filename;
    const originalImagePathAbsolute = request.file.path;
    const imageUrl = `/uploads/gallery/${originalFilename}`;

    const thumbnailFilename = `thumb_${originalFilename}`;
    const thumbnailPathAbsolute = path.join(galleryThumbnailsDir, thumbnailFilename);
    const thumbnailUrl = `/uploads/gallery/${GALLERY_THUMBNAIL.SUBFOLDER}/${thumbnailFilename}`;

    let connection;
    try {
        await ensureThumbnailDirExists(); // Biztosítjuk a mappát

        await sharp(originalImagePathAbsolute)
            .resize(GALLERY_THUMBNAIL.WIDTH, GALLERY_THUMBNAIL.HEIGHT, {
                fit: sharp.fit.inside,
                withoutEnlargement: true
            })
            .jpeg({ quality: GALLERY_THUMBNAIL.QUALITY })
            .toFile(thumbnailPathAbsolute);
        
        logger.debug(`Thumbnail sikeresen generálva: ${thumbnailPathAbsolute}`, { context: 'AdminGalleryController:handleImageUpload' });

        connection = await pool.getConnection();
        await connection.execute(
            'INSERT INTO gallery_images (image_url, thumbnail_url, title, category, uploaded_at) VALUES (?, ?, ?, ?, NOW())',
            [imageUrl, thumbnailUrl, title || null, category || null]
        );
        logger.info(`Kép és thumbnail sikeresen feltöltve és mentve. ImageURL: ${imageUrl}, ThumbnailURL: ${thumbnailUrl}`, { adminUserId: request.session.userId, context: 'AdminGalleryController:handleImageUpload' });
        request.flash('success', 'Kép és bélyegkép sikeresen feltöltve a galériába!');
        response.redirect('/admin/gallery');

    } catch (error) {
        logger.error("Hiba a kép feltöltésekor vagy thumbnail generálásakor.", { errorMessage: error.message, stack: error.stack, originalFile: request.file ? request.file.path : 'N/A', context: 'AdminGalleryController:handleImageUpload' });
        if (request.file && request.file.path) {
            try {
                await unlinkAsync(request.file.path);
                logger.info("Sikertelen feltöltés után az eredeti fájl törölve.", { filePath: request.file.path, context: 'AdminGalleryController:handleImageUpload' });
            } catch (unlinkError) {
                logger.error("Hiba az eredeti fájl törlésekor sikertelen feltöltés után.", { filePath: request.file.path, errorMessage: unlinkError.message, context: 'AdminGalleryController:handleImageUpload' });
            }
        }
        if (fs.existsSync(thumbnailPathAbsolute)) {
            try {
                await unlinkAsync(thumbnailPathAbsolute);
                logger.info("Sikertelen feltöltés után a thumbnail fájl törölve.", { filePath: thumbnailPathAbsolute, context: 'AdminGalleryController:handleImageUpload' });
            } catch (unlinkThumbError) {
                logger.error("Hiba a thumbnail fájl törlésekor sikertelen feltöltés után.", { filePath: thumbnailPathAbsolute, errorMessage: unlinkThumbError.message, context: 'AdminGalleryController:handleImageUpload' });
            }
        }
        request.flash('error', `Adatbázis vagy képfeldolgozási hiba történt: ${error.message}`);
        response.redirect('/admin/gallery/add');
    } finally {
        if (connection) {
            try { await connection.release(); } 
            catch (e) { logger.error("DB conn release error (handleImageUpload).", { errorMessage: e.message, context: 'AdminGalleryController:handleImageUpload' }); }
        }
    }
};

exports.showEditImageForm = async (request, response, next) => {
    const imageId = request.params.id;
    logger.debug(`GET /admin/gallery/edit/${imageId} kérés (kép szerkesztő űrlap).`, { imageId, adminUserId: request.session.userId, context: 'AdminGalleryController:showEditImageForm' });
    if (isNaN(parseInt(imageId))) {
        logger.warn(`Érvénytelen kép ID a szerkesztéshez: ${imageId}`, { context: 'AdminGalleryController:showEditImageForm' });
        request.flash('error', 'Érvénytelen képazonosító.');
        return response.redirect('/admin/gallery');
    }
    let connection;
    try {
        connection = await pool.getConnection();
        const [imageRows] = await connection.execute('SELECT id, image_url, thumbnail_url, title, category FROM gallery_images WHERE id = ?', [imageId]);
        if (imageRows.length === 0) {
            logger.warn(`Szerkesztendő kép (ID: ${imageId}) nem található.`, { context: 'AdminGalleryController:showEditImageForm' });
            request.flash('error', 'A szerkesztendő kép nem található.');
            return response.redirect('/admin/gallery');
        }
        const [categoryRows] = await connection.execute("SELECT DISTINCT category FROM gallery_images WHERE category IS NOT NULL AND category != '' ORDER BY category ASC");
        const categories = categoryRows.map(row => row.category);

        response.render('admin/gallery_form', {
            titleAction: `Kép Szerkesztése (ID: ${imageId})`,
            galleryItem: imageRows[0],
            categories: categories,
            formData: imageRows[0],
            isEditMode: true,
            current: 'gallery'
        });
    } catch (error) {
        logger.error(`Hiba a kép (ID: ${imageId}) szerkesztő űrlapjának betöltésekor.`, { errorMessage: error.message, stack: error.stack, context: 'AdminGalleryController:showEditImageForm' });
        next(error);
    } finally {
        if (connection) {
            try { await connection.release(); } 
            catch (e) { logger.error("DB conn release error (showEditImageForm).", { errorMessage: e.message, context: 'AdminGalleryController:showEditImageForm' }); }
        }
    }
};

exports.handleUpdateImage = async (request, response, next) => {
    const imageId = request.params.id;
    const { title, category } = request.body;
    logger.info(`POST /admin/gallery/edit/${imageId} kérés (kép adatainak frissítése).`, { imageId, title, category, adminUserId: request.session.userId, context: 'AdminGalleryController:handleUpdateImage' });

    if (isNaN(parseInt(imageId))) {
        logger.warn(`Érvénytelen kép ID a frissítéshez: ${imageId}`, { context: 'AdminGalleryController:handleUpdateImage' });
        request.flash('error', 'Érvénytelen képazonosító.');
        return response.redirect('/admin/gallery');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            'UPDATE gallery_images SET title = ?, category = ?, updated_at = NOW() WHERE id = ?',
            [title || null, category || null, imageId]
        );

        if (result.affectedRows > 0) {
            logger.info(`Kép (ID: ${imageId}) adatai sikeresen frissítve.`, { changedRows: result.changedRows, context: 'AdminGalleryController:handleUpdateImage' });
            request.flash('success', `Kép (ID: ${imageId}) adatai sikeresen frissítve.`);
        } else {
            logger.warn(`Kép (ID: ${imageId}) frissítése sikertelen (nem található).`, { context: 'AdminGalleryController:handleUpdateImage' });
            request.flash('error', 'A kép frissítése sikertelen (nem található).');
        }
        response.redirect('/admin/gallery');
    } catch (error) {
        logger.error(`Hiba a kép (ID: ${imageId}) frissítésekor.`, { errorMessage: error.message, stack: error.stack, context: 'AdminGalleryController:handleUpdateImage' });
        request.flash('error', 'Adatbázis hiba történt a kép frissítésekor.');
        response.redirect(`/admin/gallery/edit/${imageId}`); 
    } finally {
        if (connection) {
            try { await connection.release(); } 
            catch (e) { logger.error("DB conn release error (handleUpdateImage).", { errorMessage: e.message, context: 'AdminGalleryController:handleUpdateImage' }); }
        }
    }
};

exports.handleDeleteImage = async (request, response, next) => {
    const imageId = request.params.id;
    logger.info(`POST /admin/gallery/delete/${imageId} kérés (kép törlése).`, { imageId, adminUserId: request.session.userId, context: 'AdminGalleryController:handleDeleteImage' });

    if (isNaN(parseInt(imageId))) {
        logger.warn(`Érvénytelen kép ID a törléshez: ${imageId}`, { context: 'AdminGalleryController:handleDeleteImage' });
        request.flash('error', 'Érvénytelen képazonosító.');
        return response.redirect('/admin/gallery');
    }

    let connection;
    let imagePathAbsolute = '';
    let thumbPathAbsolute = '';
    try {
        connection = await pool.getConnection();
        const [imageRows] = await connection.execute('SELECT image_url, thumbnail_url FROM gallery_images WHERE id = ?', [imageId]);
        
        if (imageRows.length === 0) {
            logger.warn(`Törlendő kép (ID: ${imageId}) nem található.`, { context: 'AdminGalleryController:handleDeleteImage' });
            request.flash('error', 'A törlendő kép nem található.');
            return response.redirect('/admin/gallery');
        }
        const imageToDelete = imageRows[0];

        // Fájl elérési útvonalak meghatározása a törléshez
        if (imageToDelete.image_url) {
            imagePathAbsolute = path.join(galleryUploadsBaseDir, path.basename(imageToDelete.image_url));
        }
        if (imageToDelete.thumbnail_url) {
            thumbPathAbsolute = path.join(galleryThumbnailsDir, path.basename(imageToDelete.thumbnail_url));
        }

        await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);
        logger.info(`Kép DB rekord (ID: ${imageId}) törölve.`, { context: 'AdminGalleryController:handleDeleteImage' });

        if (imageToDelete.image_url) {
            try {
                if (fs.existsSync(imagePathAbsolute)) {
                    await unlinkAsync(imagePathAbsolute);
                    logger.info(`Eredeti képfájl (${imagePathAbsolute}) sikeresen törölve.`, { context: 'AdminGalleryController:handleDeleteImage' });
                } else {
                    logger.warn(`Eredeti képfájl (${imagePathAbsolute}) nem található a törléshez.`, { context: 'AdminGalleryController:handleDeleteImage' });
                }
            } catch (fileError) {
                logger.warn(`Hiba az eredeti képfájl (${imagePathAbsolute}) törlésekor.`, { errorMessage: fileError.message, context: 'AdminGalleryController:handleDeleteImage' });
            }
        }
        if (imageToDelete.thumbnail_url && imageToDelete.thumbnail_url !== imageToDelete.image_url) {
             try {
                if (fs.existsSync(thumbPathAbsolute)) {
                    await unlinkAsync(thumbPathAbsolute);
                    logger.info(`Thumbnail fájl (${thumbPathAbsolute}) sikeresen törölve.`, { context: 'AdminGalleryController:handleDeleteImage' });
                } else {
                    logger.warn(`Thumbnail fájl (${thumbPathAbsolute}) nem található a törléshez.`, { context: 'AdminGalleryController:handleDeleteImage' });
                }
            } catch (fileError) {
                logger.warn(`Hiba a thumbnail fájl (${thumbPathAbsolute}) törlésekor.`, { errorMessage: fileError.message, context: 'AdminGalleryController:handleDeleteImage' });
            }
        }

        request.flash('success', `Kép (ID: ${imageId}) és bélyegképe sikeresen törölve.`);
        response.redirect('/admin/gallery');

    } catch (error) {
        logger.error(`Hiba a kép (ID: ${imageId}) törlésekor.`, { errorMessage: error.message, stack: error.stack, context: 'AdminGalleryController:handleDeleteImage' });
        request.flash('error', 'Adatbázis vagy fájlrendszeri hiba történt a kép törlésekor.');
        response.redirect('/admin/gallery');
    } finally {
        if (connection) {
            try { await connection.release(); } 
            catch (e) { logger.error("DB conn release error (handleDeleteImage).", { errorMessage: e.message, context: 'AdminGalleryController:handleDeleteImage' }); }
        }
    }
};
