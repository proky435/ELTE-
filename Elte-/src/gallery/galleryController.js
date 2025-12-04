// controllers/admin/galleryController.js

const pool = require('../../config/db');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const sharp = require('sharp'); 
const { PAGINATION, GALLERY_THUMBNAIL } = require('../../config/constants');
const logger = require('../../config/logger');
// JAVÍTÁS: Importáljuk a biztonságos képfeldolgozó és mentő függvényt
const { processAndSaveImage } = require('../../middleware/uploadMiddleware');
const { auditLog } = require('../../utils/auditLogger');

const unlinkAsync = fs.promises.unlink;
const mkdirAsync = fs.promises.mkdir;

// JAVÍTÁS: Az útvonalak a 'public' mappára mutatnak a 'publicHU' helyett
const galleryUploadsBaseDir = path.join(__dirname, '..', '..', 'public', 'uploads', 'gallery');
const galleryThumbnailsDir = path.join(galleryUploadsBaseDir, GALLERY_THUMBNAIL.SUBFOLDER);

// Biztosítja, hogy a thumbnail mappa létezzen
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

// GET /admin/gallery - Képek listázása (változatlan)
exports.listImages = async (request, response, next) => {
  const page = parseInt(request.query.page) || 1;
  const categoryFilter = request.query.category || null;
  const itemsPerPage = PAGINATION.ADMIN_GALLERY;
  const offset = (page - 1) * itemsPerPage;
  logger.info(`Admin galéria listázása kérés.`, { filters: { category: categoryFilter, page }, adminUserId: request.user.id, context: 'AdminGalleryController:listImages' });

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
    
    const itemsSql = `SELECT id, image_url, thumbnail_url, title, category, uploaded_at FROM gallery_images ${whereClause} ORDER BY uploaded_at DESC LIMIT ? OFFSET ?`;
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

// GET /admin/gallery/add - Kép feltöltő űrlap (változatlan)
exports.showAddImageForm = async (request, response, next) => {
  logger.debug("GET /admin/gallery/add kérés (új kép űrlap).", { adminUserId: request.user.id, context: 'AdminGalleryController:showAddImageForm' });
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

// =================================================================
// === BIZTONSÁGOS KÉPFELTÖLTÉS ===
// =================================================================
exports.handleImageUpload = async (request, response, next) => {
    if (request.fileValidationError) {
        return response.status(400).json({
            success: false,
            message: request.fileValidationError.message
        });
    }
    if (!request.file) {
        return response.status(400).json({
            success: false,
            message: 'Nem lett fájl kiválasztva a feltöltéshez.'
        });
    }

    const { title, category } = request.body;
    const adminUserId = request.user.id;

    let connection;
    try {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const newFilename = `gallery-${uniqueSuffix}.webp`;

        // A kép "megtisztítása" és elmentése a processAndSaveImage függvénnyel
        await processAndSaveImage(request.file.buffer, galleryUploadsBaseDir, newFilename);

        // Thumbnail generálása a megtisztított képből
        await ensureThumbnailDirExists();
        await sharp(path.join(galleryUploadsBaseDir, newFilename))
            .resize(GALLERY_THUMBNAIL.WIDTH, GALLERY_THUMBNAIL.HEIGHT, { fit: 'cover' })
            .toFile(path.join(galleryThumbnailsDir, newFilename));

        const imageUrlForDb = `/uploads/gallery/${newFilename}`;
        const thumbnailUrlForDb = `/uploads/gallery/${GALLERY_THUMBNAIL.SUBFOLDER}/${newFilename}`;

        connection = await pool.getConnection();
        await connection.execute(
            'INSERT INTO gallery_images (image_url, thumbnail_url, title, category, uploaded_at) VALUES (?, ?, ?, ?, NOW())',
            [imageUrlForDb, thumbnailUrlForDb, title || null, category || null]
        );
        
        const [insertedImage] = await connection.execute('SELECT LAST_INSERT_ID() as id');
        const imageId = insertedImage[0].id;

        await auditLog({
            userId: adminUserId,
            ip: request.ip,
            actionType: 'GALLERY_IMAGE_UPLOAD',
            targetType: 'gallery_image',
            targetId: imageId,
            details: { 
                filename: newFilename, 
                title: title || null, 
                category: category || null,
                uploadedBy: request.user.username || request.user.email,
                uploadedByName: `${request.user.first_name || ''} ${request.user.last_name || ''}`.trim()
            }
        });

        // Mindig JSON választ küldünk vissza
        return response.status(200).json({
            success: true,
            message: 'A kép sikeresen feltöltve a galériába.',
            imageId: imageId,
            redirectUrl: '/admin/gallery'
        });

    } catch (error) {
        logger.error("Hiba a galéria kép feltöltése során:", { errorMessage: error.message, stack: error.stack });
        return response.status(500).json({
            success: false,
            message: 'Szerverhiba történt a kép feldolgozása közben.'
        });
    } finally {
        if (connection) {
            try { await connection.release(); } 
            catch (e) { logger.error("DB conn release error (handleImageUpload).", { errorMessage: e.message }); }
        }
    }
};

// GET /admin/gallery/edit/:id - Kép szerkesztő űrlap (változatlan)
exports.showEditImageForm = async (request, response, next) => {
  const imageId = request.params.id;
  logger.debug(`GET /admin/gallery/edit/${imageId} kérés.`, { imageId, adminUserId: request.user.id, context: 'AdminGalleryController:showEditImageForm' });
  if (isNaN(parseInt(imageId))) {
    request.flash('error', 'Érvénytelen képazonosító.');
    return response.redirect('/admin/gallery');
  }
  let connection;
  try {
    connection = await pool.getConnection();
    const [imageRows] = await connection.execute('SELECT id, image_url, thumbnail_url, title, category FROM gallery_images WHERE id = ?', [imageId]);
    if (imageRows.length === 0) {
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


// =================================================================
// === JAVÍTOTT KÉPFRISSÍTÉS A RÉGI FÁJLOK TÖRLÉSÉVEL ===
// =================================================================
exports.handleUpdateImage = async (request, response, next) => {
    const { id } = request.params;
    const { title, category } = request.body;

    logger.info(`[handleUpdateImage] Kezdés - ID: ${id}`, { title, category, hasFile: !!request.file });

    let connection;
    try {
        connection = await pool.getConnection();
        logger.debug(`[handleUpdateImage] DB kapcsolat létrehozva`);

        let newFilename = null; // Tároljuk a fájlnevet az audit loghoz
        
        // Ha új fájlt is feltöltöttek
        if (request.file) {
            if (request.fileValidationError) {
                return response.status(400).json({
                    success: false,
                    message: request.fileValidationError.message
                });
            }

            // 1. Lekérdezzük a régi fájlneveket az adatbázisból
            const [oldImageRows] = await connection.execute('SELECT image_url, thumbnail_url FROM gallery_images WHERE id = ?', [id]);

            // 2. Töröljük a régi fájlokat a lemezről (ha léteznek)
            if (oldImageRows.length > 0) {
                const oldImage = oldImageRows[0];
                const oldImagePath = path.join(galleryUploadsBaseDir, path.basename(oldImage.image_url));
                const oldThumbPath = path.join(galleryThumbnailsDir, path.basename(oldImage.thumbnail_url));
                
                try {
                    if (fs.existsSync(oldImagePath)) await unlinkAsync(oldImagePath);
                    if (fs.existsSync(oldThumbPath)) await unlinkAsync(oldThumbPath);
                    logger.info(`Régi galéria képek sikeresen törölve (ID: ${id})`, { oldImagePath, oldThumbPath });
                } catch (unlinkError) {
                    logger.error(`Hiba a régi galéria képek törlésekor (ID: ${id}). A folyamat folytatódik.`, { errorMessage: unlinkError.message });
                }
            }

            // 3. Feldolgozzuk és elmentjük az új képet
            newFilename = `gallery-${Date.now()}.webp`;
            await processAndSaveImage(request.file.buffer, galleryUploadsBaseDir, newFilename);
            await sharp(path.join(galleryUploadsBaseDir, newFilename))
                .resize(GALLERY_THUMBNAIL.WIDTH, GALLERY_THUMBNAIL.HEIGHT, { fit: 'cover' })
                .toFile(path.join(galleryThumbnailsDir, newFilename));

            const imageUrlForDb = `/uploads/gallery/${newFilename}`;
            const thumbnailUrlForDb = `/uploads/gallery/${GALLERY_THUMBNAIL.SUBFOLDER}/${newFilename}`;

            // 4. Frissítjük az adatbázist az új adatokkal és fájlnevekkel
            await connection.execute(
                'UPDATE gallery_images SET title = ?, category = ?, image_url = ?, thumbnail_url = ? WHERE id = ?',
                [title, category, imageUrlForDb, thumbnailUrlForDb, id]
            );
        } else {
            // Ha nem töltöttek fel új képet, csak az adatokat frissítjük
            await connection.execute(
                'UPDATE gallery_images SET title = ?, category = ? WHERE id = ?',
                [title, category, id]
            );
        }
        
        logger.info(`[handleUpdateImage] Audit log készülés`, { 
            actionType: request.file ? 'GALLERY_IMAGE_REPLACE' : 'GALLERY_IMAGE_UPDATE',
            hasFile: !!request.file,
            newFilename: newFilename
        });
        
        await auditLog({
            userId: request.user.id,
            ip: request.ip,
            actionType: request.file ? 'GALLERY_IMAGE_REPLACE' : 'GALLERY_IMAGE_UPDATE',
            targetType: 'gallery_image',
            targetId: id,
            details: { 
                title: title, 
                category: category, 
                imageReplaced: request.file ? true : false,
                newFileName: newFilename,
                originalFileName: request.file ? request.file.originalname : null,
                updatedBy: request.user.username || request.user.email,
                updatedByName: `${request.user.first_name || ''} ${request.user.last_name || ''}`.trim(),
                updateType: request.file ? 'Kép és adatok frissítése' : 'Csak adatok frissítése'
            }
        });
        
        logger.info(`[handleUpdateImage] Audit log sikeresen elmentve`);
        
        // Mindig JSON választ küldünk vissza
        return response.status(200).json({
            success: true,
            message: 'A kép adatai sikeresen frissítve.',
            imageId: id,
            redirectUrl: '/admin/gallery'
        });
    } catch (error) {
        logger.error(`Hiba a galéria kép (ID: ${id}) frissítésekor:`, { errorMessage: error.message });
        return response.status(500).json({
            success: false,
            message: 'Hiba történt a frissítés során.'
        });
    } finally {
        if (connection) connection.release();
    }
};

// POST /admin/gallery/delete/:id - Kép törlése (javított útvonallal)
exports.handleDeleteImage = async (request, response, next) => {
  const imageId = request.params.id;
  logger.info(`POST /admin/gallery/delete/${imageId} kérés.`, { imageId, adminUserId: request.user.id, context: 'AdminGalleryController:handleDeleteImage' });

  if (isNaN(parseInt(imageId))) {
    request.flash('error', 'Érvénytelen képazonosító.');
    return response.redirect('/admin/gallery');
  }

  let connection;
  try {
    connection = await pool.getConnection();
    const [imageRows] = await connection.execute('SELECT image_url, thumbnail_url FROM gallery_images WHERE id = ?', [imageId]);
    
    if (imageRows.length === 0) {
      request.flash('error', 'A törlendő kép nem található.');
      return response.redirect('/admin/gallery');
    }
    const imageToDelete = imageRows[0];

    // Fájl elérési útvonalak meghatározása a törléshez
        const imagePathAbsolute = path.join(galleryUploadsBaseDir, path.basename(imageToDelete.image_url));
        const thumbPathAbsolute = path.join(galleryThumbnailsDir, path.basename(imageToDelete.thumbnail_url));

    await connection.execute('DELETE FROM gallery_images WHERE id = ?', [imageId]);
    logger.info(`Kép DB rekord (ID: ${imageId}) törölve.`, { context: 'AdminGalleryController:handleDeleteImage' });

        try {
            if (fs.existsSync(imagePathAbsolute)) {
                await unlinkAsync(imagePathAbsolute);
                logger.info(`Eredeti képfájl (${imagePathAbsolute}) sikeresen törölve.`, { context: 'AdminGalleryController:handleDeleteImage' });
            }
            if (fs.existsSync(thumbPathAbsolute)) {
                await unlinkAsync(thumbPathAbsolute);
                logger.info(`Thumbnail fájl (${thumbPathAbsolute}) sikeresen törölve.`, { context: 'AdminGalleryController:handleDeleteImage' });
            }
        } catch (fileError) {
            logger.warn(`Hiba a képfájlok törlésekor (ID: ${imageId}). A DB rekord törölve lett.`, { errorMessage: fileError.message, context: 'AdminGalleryController:handleDeleteImage' });
        }

    await auditLog({
        userId: request.user.id,
        ip: request.ip,
        actionType: 'GALLERY_IMAGE_DELETE',
        targetType: 'gallery_image',
        targetId: imageId,
        details: { filename: imageToDelete.image_url }
    });

    request.flash('success', `Kép (ID: ${imageId}) és a hozzá tartozó fájlok sikeresen törölve.`);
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
