// controllers/admin/facilityController.js
const pool = require('../../config/db');
const logger = require('../../config/logger');
const slugify = require('slugify');
const validator = require('validator');
const { auditLog } = require('../../utils/auditLogger');
const { processAndSaveFacilityHouseRulesPdf } = require('../../middleware/uploadMiddleware');

// Minden függvényt 'const'-ként definiálunk, ahelyett, hogy közvetlenül az exports-hoz adnánk.
const listFacilities = async (request, response, next) => {
  logger.info('Admin létesítmények listázása kérés érkezett.', { adminUserId: request.user.id, context: 'AdminFacilityController:listFacilities' });
  let connection;
  try {
    connection = await pool.getConnection();
    const [facilities] = await connection.execute('SELECT id, name, slug, address FROM facilities ORDER BY name ASC');
    response.render('admin/facilities', {
      title: 'Létesítmények Kezelése',
            facilities: facilities,
            current: 'facilities'
    });
  } catch (error) {
    logger.error("Hiba az admin létesítmények lekérdezésekor.", { errorMessage: error.message, stack: error.stack });
    next(error);
  } finally {
    if (connection) { await connection.release(); }
  }
};

const showAddForm = (request, response) => {
  logger.debug('GET /admin/facilities/add kérés (új létesítmény űrlap).', { adminUserId: request.user.id });
  response.render('admin/facility_form', {
    titleAction: 'Új Létesítmény Hozzáadása',
        facility: null,
        formData: {},
        error: null,
        current: 'facilities'
  });
};

const addFacility = async (request, response, next) => {
  const { name, slug, address, description, image_url, hero_image_url } = request.body;
  logger.info('POST /admin/facilities/add kérés (új létesítmény mentése).', { name, slug, adminUserId: request.user.id });

  const errors = [];
  if (!name || name.trim() === '') { errors.push("A név kötelező."); }
  let finalSlug = slug ? slug.trim() : slugify(name, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g });
  const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  if (!finalSlug || !slugRegex.test(finalSlug)) { errors.push('Az URL slug kötelező és érvénytelen formátumú.'); }
  
  if (errors.length > 0) {
    errors.forEach(err => request.flash('error', err));
    return response.status(400).render('admin/facility_form', {
      titleAction: 'Új Létesítmény Hozzáadása',
            facility: null,
            formData: request.body,
            current: 'facilities'
    });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    const [existingSlug] = await connection.execute('SELECT id FROM facilities WHERE slug = ? LIMIT 1', [finalSlug]);
    if (existingSlug.length > 0) {
      request.flash('error', 'Ez az URL slug már foglalt!');
      return response.status(409).render('admin/facility_form', {
        titleAction: 'Új Létesítmény Hozzáadása',
                facility: null,
                formData: request.body,
                current: 'facilities'
      });
    }
    const [result] = await connection.execute(
      'INSERT INTO facilities (name, slug, address, description, image_url, hero_image_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())',
      [ name.trim(), finalSlug, address || null, description || null, image_url || null, hero_image_url || null ]
    );
    await auditLog({
        userId: request.user.id,
        ip: request.ip,
        actionType: 'FACILITY_CREATED',
        targetType: 'facility',
        targetId: result.insertId,
        details: { name: name.trim(), slug: finalSlug }
    });
    logger.info('Új létesítmény sikeresen létrehozva.', { facilityId: result.insertId });
    request.flash('success', `Létesítmény '${name.trim()}' sikeresen hozzáadva.`);
    response.redirect('/admin/facilities');
  } catch (error) {
    next(error);
  } finally {
    if (connection) { await connection.release(); }
  }
};

const showEditForm = async (request, response, next) => {
  const facilityId = request.params.id;
  try {
    const [facilities] = await pool.execute('SELECT * FROM facilities WHERE id = ? LIMIT 1', [facilityId]);
    if (facilities.length === 0) { 
      request.flash('error', 'A szerkesztendő létesítmény nem található.');
      return response.redirect('/admin/facilities');
    }
    response.render('admin/facility_form', {
      titleAction: `Létesítmény Szerkesztése: ${facilities[0].name}`,
            facility: facilities[0],
      formData: {},
            error: null,
            current: 'facilities'
    });
  } catch (error) {
    next(error);
  }
};

const updateFacility = async (request, response, next) => {
  const facilityId = request.params.id;
  const formData = request.body;
  const { name, slug, ...otherFields } = formData;
  
  if (isNaN(parseInt(facilityId))) { 
    request.flash('error', 'Érvénytelen létesítmény azonosító.');
    return response.status(400).redirect('/admin/facilities'); 
  }

  const errors = [];
  if (!name || name.trim() === '') { errors.push("Név kötelező."); }
  let finalSlug = slug ? slug.trim() : slugify(name, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g });
  const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  if (!finalSlug || !slugRegex.test(finalSlug)) { errors.push('Slug kötelező és érvénytelen formátumú.'); }
  if (formData.contact_email && !validator.isEmail(formData.contact_email)) { errors.push('Kontakt email formátuma érvénytelen.'); }
  
  if (errors.length > 0) {
    errors.forEach(err => request.flash('error', err));
    return response.redirect(`/admin/facilities/edit/${facilityId}`);
  }

  let connection;
  try {
    connection = await pool.getConnection();
    const [existingSlug] = await connection.execute( 'SELECT id FROM facilities WHERE slug = ? AND id != ? LIMIT 1', [finalSlug, facilityId] );
    if (existingSlug.length > 0) {
      request.flash('error', 'Ez az URL slug már foglalt egy másik létesítménynél!');
      return response.redirect(`/admin/facilities/edit/${facilityId}`);
    }

    // Get current facility data to preserve existing images if not updated
    const [currentFacility] = await connection.execute('SELECT image_url, hero_image_url FROM facilities WHERE id = ?', [facilityId]);
    const current = currentFacility[0];

    const { address, description, image_url, hero_image_url, opening_hours, parking_info, phone, contact_person, contact_email, reception_phone, transport_info, parking_details, map_embed_url, house_rules_url, events_info, services_info, courses_info, price_notes } = formData;
    
    // Preserve existing images if new ones are not provided
    const finalImageUrl = image_url && image_url.trim() !== '' ? image_url : current.image_url;
    const finalHeroImageUrl = hero_image_url && hero_image_url.trim() !== '' ? hero_image_url : current.hero_image_url;
    
    const sql = `UPDATE facilities SET name = ?, slug = ?, address = ?, description = ?, image_url = ?, hero_image_url = ?, opening_hours = ?, parking_info = ?, phone = ?, contact_person = ?, contact_email = ?, reception_phone = ?, transport_info = ?, parking_details = ?, map_embed_url = ?, house_rules_url = ?, events_info = ?, services_info = ?, courses_info = ?, price_notes = ? WHERE id = ?`;
    const params = [ name.trim(), finalSlug, address || null, description || null, finalImageUrl || null, finalHeroImageUrl || null, opening_hours || null, parking_info || null, phone || null, contact_person || null, contact_email || null, reception_phone || null, transport_info || null, parking_details || null, map_embed_url || null, house_rules_url || null, events_info || null, services_info || null, courses_info || null, price_notes || null, facilityId ];
    await connection.execute(sql, params);

    await auditLog({
        userId: request.user.id,
        ip: request.ip,
        actionType: 'FACILITY_UPDATED',
        targetType: 'facility',
        targetId: facilityId,
        details: { name: name.trim(), slug: finalSlug }
    });

    request.flash('success', `Létesítmény '${name.trim()}' sikeresen frissítve.`);
    response.redirect('/admin/facilities');
  } catch (error) {
    next(error);
  } finally {
    if (connection) { await connection.release(); }
  }
};

const deleteFacility = async (request, response, next) => {
  const facilityId = request.params.id;
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    
    const [resources] = await connection.execute('SELECT id FROM resources WHERE facility_id = ? LIMIT 1', [facilityId]);
    if (resources.length > 0) {
      await connection.rollback();
      request.flash('error', 'A létesítmény nem törölhető, mert vannak hozzárendelt erőforrások (pályák/termek).');
      return response.redirect('/admin/facilities');
    }
    
    const [result] = await connection.execute('DELETE FROM facilities WHERE id = ?', [facilityId]);
    if (result.affectedRows === 0) {
      await connection.rollback();
      request.flash('error', 'A törlendő létesítmény nem található.');
      return response.status(404).redirect('/admin/facilities');
    }
    
    await connection.commit();
    await auditLog({
        userId: request.user.id,
        ip: request.ip,
        actionType: 'FACILITY_DELETED',
        targetType: 'facility',
        targetId: facilityId
    });
    request.flash('success', `Létesítmény (ID: ${facilityId}) sikeresen törölve.`);
    response.redirect('/admin/facilities');
  } catch (error) {
        if(connection) await connection.rollback();
    next(error);
  } finally {
    if (connection) { await connection.release(); }
  }
};

// Új: settings.ejs-ből érkező facility update
const updateFacilityFromSettings = async (req, res, next) => {
  // Ha csak 1 létesítmény van, azt szerkesztjük (pl. id=1), vagy kérd le dinamikusan!
  const facilityId = 1; // vagy req.body.facility_id, ha több van
  const { facility_name, facility_address, facility_phone, facility_email } = req.body;

  // Validáció
  const errors = [];
  if (!facility_name || !facility_address) errors.push('Név és cím kötelező!');
  if (facility_email && !/^[^@]+@[^@]+\.[^@]+$/.test(facility_email)) errors.push('Hibás email formátum!');

  if (errors.length > 0) {
    errors.forEach(err => req.flash('error', err));
    return res.redirect('/admin/settings');
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.execute(
      'UPDATE facilities SET name=?, address=?, phone=?, email=? WHERE id=?',
      [facility_name, facility_address, facility_phone || null, facility_email || null, facilityId]
    );
    req.flash('success', 'Létesítmény adatai sikeresen frissítve!');
    res.redirect('/admin/settings');
  } catch (error) {
    next(error);
  } finally {
    if (connection) await connection.release();
  }
};

// A végén, egyetlen objektumban exportáljuk az összes függvényt
// Image upload endpoint for facility images
const uploadFacilityImage = async (request, response) => {
  logger.info('POST /admin/upload-facility-image kérés (facility kép feltöltés).', { adminUserId: request.user.id });
  
  try {
    if (!request.file) {
      return response.status(400).json({ success: false, message: 'Nincs fájl feltöltve.' });
    }

    const file = request.file;
    const imageType = request.body.type || 'listing'; // 'listing' or 'hero'
    
    // Validate file type
    if (!file.mimetype.startsWith('image/')) {
      return response.status(400).json({ success: false, message: 'Csak képfájlokat lehet feltölteni.' });
    }

    // Validate file size (5MB limit)
    if (file.size > 5 * 1024 * 1024) {
      return response.status(400).json({ success: false, message: 'A fájl mérete nem lehet nagyobb 5MB-nál.' });
    }

    // The file is already saved by multer middleware with the correct filename
    // Use the filename that multer generated
    const fileName = file.filename;
    const imageUrl = `/images/facilities/${fileName}`;
    
    logger.info('Facility kép sikeresen feltöltve.', { 
      fileName, 
      imageType, 
      adminUserId: request.user.id,
      fileSize: file.size 
    });

    // Audit log
    await auditLog({
      userId: request.user.id,
      ip: request.ip,
      actionType: 'FACILITY_IMAGE_UPLOAD',
      targetType: 'facilities',
      targetId: null,
      details: {
        fileName,
        imageType,
        fileSize: file.size
      }
    });

    response.json({ 
      success: true, 
      imageUrl: imageUrl,
      message: 'Kép sikeresen feltöltve.' 
    });

  } catch (error) {
    logger.error('Hiba a facility kép feltöltésekor.', { 
      errorMessage: error.message, 
      stack: error.stack,
      adminUserId: request.user.id 
    });
    response.status(500).json({ 
      success: false, 
      message: 'Szerver hiba a feltöltés során.' 
    });
  }
};

// House rules PDF upload endpoint for facilities
const uploadHouseRulesPdf = async (request, response) => {
  logger.info('POST /admin/facilities/upload-house-rules-pdf kérés (házirend PDF feltöltés).', { adminUserId: request.user.id });
  
  try {
    if (!request.file) {
      return response.status(400).json({ success: false, message: 'Nincs fájl feltöltve.' });
    }

    const file = request.file;
    
    // Validate file type
    if (file.mimetype !== 'application/pdf') {
      return response.status(400).json({ success: false, message: 'Csak PDF fájlokat lehet feltölteni.' });
    }

    // Validate file size (10MB limit)
    if (file.size > 10 * 1024 * 1024) {
      return response.status(400).json({ success: false, message: 'A fájl mérete nem lehet nagyobb 10MB-nál.' });
    }

    // Process and save the PDF
    const pdfUrl = await processAndSaveFacilityHouseRulesPdf(file.buffer, file.originalname);
    
    logger.info('Facility házirend PDF sikeresen feltöltve.', { 
      fileName: file.originalname, 
      pdfUrl,
      adminUserId: request.user.id,
      fileSize: file.size 
    });

    // Audit log
    await auditLog({
      userId: request.user.id,
      ip: request.ip,
      actionType: 'FACILITY_HOUSE_RULES_PDF_UPLOAD',
      targetType: 'facilities',
      targetId: null,
      details: {
        fileName: file.originalname,
        pdfUrl,
        fileSize: file.size
      }
    });

    response.json({ 
      success: true, 
      pdfUrl: pdfUrl,
      message: 'Házirend PDF sikeresen feltöltve.' 
    });

  } catch (error) {
    logger.error('Hiba a facility házirend PDF feltöltésekor.', { 
      errorMessage: error.message, 
      stack: error.stack,
      adminUserId: request.user.id 
    });
    response.status(500).json({ 
      success: false, 
      message: 'Szerver hiba a feltöltés során.' 
    });
  }
};

module.exports = {
    listFacilities,
    showAddForm,
    addFacility,
    showEditForm,
    updateFacility,
    deleteFacility,
    updateFacilityFromSettings,
    uploadFacilityImage,
    uploadHouseRulesPdf
};
