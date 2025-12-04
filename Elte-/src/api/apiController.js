// controllers/apiController.js

// === Modulok Importálása (Frissített útvonalakkal) ===
// Mivel a fájl a 'src/api' mappában van, a gyökér eléréséhez '../..' szükséges.
const pool = require('../../config/db');
const logger = require('../../config/logger');
const { isWithinBusinessHours, BUSINESS_HOURS } = require('../../utils/businessHours');
const { formatServerDateTime } = require('../../utils/dateTimeHelpers');
const { body, param, validationResult } = require('express-validator');
const { ensureAuthenticated, isAdmin } = require('../../middleware/authMiddleware');
const { validateBookingRules } = require('../../services/bookingRulesValidator');
const systemSettings = require('../../services/systemSettingsService');
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');
// Hivatkozás egy másik modul controllerére az új struktúrában
const { sendDevelopmentEmail } = require('../auth/authController');

const { processAndSaveImage } = require('../../middleware/uploadMiddleware');
const { auditLog } = require('../../utils/auditLogger');



// =================================================================
// === ÚJ, BIZTONSÁGOS GALÉRIA KÉPFRISSÍTÉS API FUNKCIÓ ===
// =================================================================
/**
 * Kezeli egy meglévő galéria kép adatainak és/vagy fájljának frissítését.
 * Ha új képet töltenek fel, a régit letörli a szerverről.
 */
exports.updateGalleryImage = async (req, res, next) => {
  const { id } = req.params;
  const { title, category } = req.body;

  // A validáló middleware a hibát a req.fileValidationError-be teszi
  if (req.fileValidationError) {
      return res.status(400).json({ success: false, message: req.fileValidationError.message });
  }

  let connection;
  try {
      connection = await pool.getConnection();

      // Ha új fájlt is feltöltöttek a szerkesztés során
      if (req.file) {
          // 1. Lekérdezzük a régi fájlneveket az adatbázisból a törléshez
          const [oldImageRows] = await connection.execute('SELECT image_url, thumbnail_url FROM gallery_images WHERE id = ?', [id]);

          // 2. Töröljük a régi fájlokat a lemezről, ha léteztek
          if (oldImageRows.length > 0) {
              const oldImage = oldImageRows[0];
              const galleryUploadsBaseDir = path.join(__dirname, '..', '..', 'public', 'uploads', 'gallery');
              const oldImagePath = path.join(galleryUploadsBaseDir, path.basename(oldImage.image_url));
              const oldThumbPath = path.join(galleryUploadsBaseDir, 'thumbnails', path.basename(oldImage.thumbnail_url));
              
              try {
                  if (fs.existsSync(oldImagePath)) await fs.promises.unlink(oldImagePath);
                  if (fs.existsSync(oldThumbPath)) await fs.promises.unlink(oldThumbPath);
                  logger.info(`Régi API galéria képek sikeresen törölve (ID: ${id})`);
              } catch (unlinkError) {
                  logger.error(`Hiba a régi API galéria képek törlésekor (ID: ${id}).`, { errorMessage: unlinkError.message });
              }
          }

          // 3. Feldolgozzuk és elmentjük az új, "megtisztított" képet
          const newFilename = `gallery-${Date.now()}.webp`;
          const destinationPath = path.join(__dirname, '..', '..', 'public', 'uploads', 'gallery');
          const thumbnailPath = path.join(destinationPath, 'thumbnails');

          await processAndSaveImage(req.file.buffer, destinationPath, newFilename);
          await fs.promises.mkdir(thumbnailPath, { recursive: true });
          await sharp(path.join(destinationPath, newFilename))
              .resize(400, 400, { fit: 'cover' })
              .toFile(path.join(thumbnailPath, newFilename));

          const imageUrlForDb = `/uploads/gallery/${newFilename}`;
          const thumbnailUrlForDb = `/uploads/gallery/thumbnails/${newFilename}`;

          // 4. Frissítjük az adatbázist az új adatokkal és az új fájlnevekkel
          await connection.execute(
              'UPDATE gallery_images SET title = ?, category = ?, image_url = ?, thumbnail_url = ? WHERE id = ?',
              [title, category, imageUrlForDb, thumbnailUrlForDb, id]
          );
      } else {
          // Ha nem töltöttek fel új képet, csak az adatokat (cím, kategória) frissítjük
          await connection.execute(
              'UPDATE gallery_images SET title = ?, category = ? WHERE id = ?',
              [title, category, id]
          );
      }
      
      // Audit log hozzáadása
      await auditLog({
          userId: req.user.id,
          ip: req.ip,
          actionType: req.file ? 'GALLERY_IMAGE_REPLACE' : 'GALLERY_IMAGE_UPDATE',
          targetType: 'gallery_image',
          targetId: id,
          details: { 
              title: title, 
              category: category, 
              imageReplaced: req.file ? true : false,
              originalFileName: req.file ? req.file.originalname : null,
              updatedBy: req.user.username || req.user.email,
              updatedByName: `${req.user.first_name || ''} ${req.user.last_name || ''}`.trim(),
              updateType: req.file ? 'Kép és adatok frissítése (API)' : 'Csak adatok frissítése (API)'
          }
      });
      
      res.status(200).json({ success: true, message: 'A kép adatai sikeresen frissítve.' });
  } catch (error) {
      logger.error(`Hiba a galéria kép API (ID: ${id}) frissítésekor:`, { errorMessage: error.message });
      res.status(500).json({ success: false, message: 'Szerverhiba történt a frissítés során.' });
  } finally {
      if (connection) connection.release();
  }
};


// =================================================================
// === ÚJ, BIZTONSÁGOS GALÉRIA KÉPFELTÖLTÉS FUNKCIÓ ===
// =================================================================
/**
 * Feldolgozza a galéria képfeltöltését az API-n keresztül.
 */
exports.uploadGalleryImage = async (req, res, next) => {
  // A validáló middleware a hibát a req.fileValidationError-be teszi
  if (req.fileValidationError) {
      return res.status(400).json({ success: false, message: req.fileValidationError.message });
  }
  if (!req.file) {
      return res.status(400).json({ success: false, message: 'Nem lett fájl kiválasztva a feltöltéshez.' });
  }

  const { title, category } = req.body;
  const adminUserId = req.user.id;

  try {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
      const newFilename = `gallery-${uniqueSuffix}.webp`;
      // JAVÍTÁS: A mentési útvonal a 'public' mappára mutat
      const destinationPath = path.join(__dirname, '..', '..', 'public', 'uploads', 'gallery');
      const thumbnailPath = path.join(destinationPath, 'thumbnails');

      // A kép "megtisztítása" és elmentése
      await processAndSaveImage(req.file.buffer, destinationPath, newFilename);

      // Thumbnail generálása
      await fs.promises.mkdir(thumbnailPath, { recursive: true });
      await sharp(path.join(destinationPath, newFilename))
          .resize(400, 400, { fit: 'cover' })
          .toFile(path.join(thumbnailPath, newFilename));

      const imageUrlForDb = `/uploads/gallery/${newFilename}`;
      const thumbnailUrlForDb = `/uploads/gallery/thumbnails/${newFilename}`;

      const [result] = await pool.execute(
          'INSERT INTO gallery_images (image_url, thumbnail_url, title, category) VALUES (?, ?, ?, ?)',
          [imageUrlForDb, thumbnailUrlForDb, title || null, category || null]
      );

      logger.info(`Új galéria kép feltöltve (ID: ${result.insertId}) admin által.`, { adminUserId });
      res.status(201).json({ 
          success: true, 
          message: 'Kép sikeresen feltöltve!',
          file: {
              id: result.insertId,
              url: imageUrlForDb,
              thumbnail: thumbnailUrlForDb
          }
      });

  } catch (error) {
      logger.error("Hiba a galéria kép feltöltése és feldolgozása során:", { errorMessage: error.message, stack: error.stack, adminUserId });
      res.status(500).json({ success: false, message: 'Szerverhiba történt a kép feldolgozása közben.' });
  }
};



// GET /api/bookings - Foglalások és egyedi események lekérdezése a publikus naptárhoz
/**
* Lekérdezi a foglalásokat a naptár számára.
 * JAVÍTVA: Hozzáadva a létesítmény nevének (facility_name) lekérdezése.
*/
exports.getBookings = async (req, res, next) => {
  const { facility_id, start, end } = req.query;

  if (!start || !end || !facility_id) {
    logger.warn('[ApiController:getBookings]: Hiányzó facility_id, start vagy end paraméter.', { query: req.query });
    return res.status(400).json({ success: false, message: 'A létesítmény, a kezdő és végdátum megadása kötelező.' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
        // JAVÍTÁS: A lekérdezés kiegészítve a facilities táblával és a facility_name mezővel.
    // Lekérdezzük a normál foglalásokat
    const bookingsQuery = `
      SELECT 
        b.id, 
        b.resource_id, 
        b.start_time, 
        b.end_time, 
        b.status, 
        b.payment_status, 
        b.checked_in_at,
        r.name as resource_name,
        f.name as facility_name,
        u.username as user_username,
        u.fullname as user_fullname,
        b.user_id,
        'booking' as event_type
      FROM bookings b
      JOIN resources r ON b.resource_id = r.id
      JOIN facilities f ON r.facility_id = f.id
      LEFT JOIN users u ON b.user_id = u.id
      WHERE r.facility_id = ? 
       AND b.status != 'cancelled'
       AND (
         (b.start_time >= ? AND b.start_time < ?) OR
         (b.end_time > ? AND b.end_time <= ?) OR
         (b.start_time < ? AND b.end_time > ?)
       )
      ORDER BY b.start_time, r.name;
    `;
    
    // Lekérdezzük a visszatérő foglalásokat is
    const recurringQuery = `
      SELECT 
        CONCAT('recurring_', rbs.id) as id,
        rbs.resource_id,
        rbs.day_of_week,
        rbs.slot_start_time,
        rbs.slot_end_time,
        rbs.title,
        r.name as resource_name,
        f.name as facility_name,
        u.username as user_username,
        u.fullname as user_fullname,
        rbs.user_id,
        'recurring' as event_type
      FROM recurring_booking_series rbs
      JOIN resources r ON rbs.resource_id = r.id
      JOIN facilities f ON r.facility_id = f.id
      LEFT JOIN users u ON rbs.user_id = u.id
      WHERE r.facility_id = ? 
       AND rbs.status = 'active'
       AND rbs.series_start_date <= ?
       AND rbs.series_end_date >= ?
    `;
    
    // Végrehajtjuk mindkét lekérdezést
    const bookingsParams = [facility_id, start, end, start, end, start, end];
    const [bookings] = await connection.execute(bookingsQuery, bookingsParams);
    
    const recurringParams = [facility_id, end, start]; // end és start fordítva a dátum összehasonlításhoz
    const [recurringSeries] = await connection.execute(recurringQuery, recurringParams);
    
    // Visszatérő foglalások kibontása a megadott időszakra
    const recurringEvents = [];
    const startDate = new Date(start);
    const endDate = new Date(end);
    
    recurringSeries.forEach(series => {
      const currentDate = new Date(startDate);
      while (currentDate <= endDate) {
        const dayOfWeek = currentDate.getDay(); // JavaScript: 0=vasárnap, 1=hétfő, ...
        
        // JavaScript getDay(): vasárnap=0, hétfő=1, kedd=2, ..., szombat=6
        // Adatbázis day_of_week: vasárnap=0, hétfő=1, kedd=2, ..., szombat=6
        // Nincs konverzió szükséges - mindkettő ugyanazt a számozást használja
        
        if (dayOfWeek === parseInt(series.day_of_week)) {
          const eventStart = new Date(currentDate);
          const eventEnd = new Date(currentDate);
          
          // Időpontok beállítása
          const [startHour, startMin] = series.slot_start_time.split(':');
          const [endHour, endMin] = series.slot_end_time.split(':');
          
          eventStart.setHours(parseInt(startHour), parseInt(startMin), 0, 0);
          eventEnd.setHours(parseInt(endHour), parseInt(endMin), 0, 0);
          
          recurringEvents.push({
            id: series.id,
            resource_id: series.resource_id,
            start_time: eventStart.toISOString(),
            end_time: eventEnd.toISOString(),
            status: 'confirmed',
            payment_status: 'pending_payment',
            checked_in_at: null,
            resource_name: series.resource_name,
            facility_name: series.facility_name,
            user_username: series.user_username,
            user_fullname: series.user_fullname,
            user_id: series.user_id,
            event_type: 'recurring',
            title: series.title
          });
        }
        currentDate.setDate(currentDate.getDate() + 1);
      }
    });
    
    // Összevonjuk a normál és visszatérő foglalásokat
    const allEvents = [...bookings, ...recurringEvents];
    
    res.status(200).json({
      success: true,
      bookings: allEvents
    });

  } catch (error) {
    logger.error('API hiba a foglalások lekérdezésekor:', { errorMessage: error.message, stack: error.stack });
    res.status(500).json({ success: false, message: 'Szerverhiba történt a foglalások lekérdezésekor.' });
  } finally {
    if (connection) connection.release();
  }
};

// GET /api/facilities
exports.getFacilitiesApi = async (req, res, next) => {
  try {
    const [facilities] = await pool.query('SELECT id, name FROM facilities ORDER BY name ASC');
    res.json(facilities);
  } catch (error) {
    logger.error('API hiba a létesítmények lekérdezésekor:', { errorMessage: error.message });
    next(error);
  }
};

// POST /api/bookings - Új foglalás létrehozása
exports.createBooking = [
    // 1. Validáció
    body('resourceId').notEmpty().isInt({ min: 1 }).withMessage('Az erőforrás azonosítója kötelező.'),
    body('start').isISO8601().toDate().withMessage('Érvénytelen kezdési időpont.')
        .custom((value, { req }) => {
            const startDate = new Date(value);
            if (startDate.getHours() > 21 || (startDate.getHours() === 21 && startDate.getMinutes() > 30) || startDate.getHours() >= 22) {
                throw new Error('Az utolsó foglalható idősáv kezdete 21:30 lehet. 22:00 vagy későbbi kezdés nem engedélyezett.');
            }
            return true;
        }),
    body('end').isISO8601().toDate().withMessage('Érvénytelen befejezési időpont.')
        .custom((value, { req }) => {
            if (new Date(value) <= new Date(req.body.start)) {
                throw new Error('A foglalás vége nem lehet korábbi a kezdésnél.');
            }
            return true;
        }),
    body('notes').optional({ checkFalsy: true }).trim(),
    body('user_id').optional({ checkFalsy: true }).isInt().withMessage('Érvénytelen felhasználói azonosító.'),
    body('guest_name').optional({ checkFalsy: true }).trim()
        .custom((value, { req }) => {
            // Csak akkor lehet üres mindkettő, ha a felhasználó magának foglal
            if (!req.body.user_id && !value && !req.user) {
                 throw new Error('Vagy egy regisztrált felhasználót, vagy egy vendég nevet meg kell adni.');
            }
            // Egyszerre csak az egyik lehet kitöltve
            if (req.body.user_id && value) {
                throw new Error('Egyszerre csak regisztrált felhasználó vagy vendég adható meg, nem mindkettő.');
            }
            return true;
        }),

    // 2. Fő controller logika
    async (request, response, next) => {
        const errors = validationResult(request);
        if (!errors.isEmpty()) {
            return response.status(400).json({ success: false, message: 'Validációs hibák.', errors: errors.array() });
        }
        
        const { resourceId, notes, user_id, guest_name } = request.body;
        const startTimeObj = new Date(request.body.start);
        const endTimeObj = new Date(request.body.end);

        // --- FOGLALÁSI SZABÁLYOK VALIDÁLÁSA ---
        const bookingRuleErrors = await validateBookingRules(startTimeObj);
        if (bookingRuleErrors.length > 0) {
            return response.status(400).json({ success: false, message: 'Foglalási szabályok megsértése.', errors: bookingRuleErrors });
        }

        let connection;
        try {
            connection = await pool.getConnection();

            // --- Jogosultság és Felhasználó Kezelése ---
            const userRoles = (request.user && Array.isArray(request.user.roles)) ? request.user.roles : [];
            const isCurrentUserAdmin = userRoles.includes('admin') || userRoles.includes('superadmin') || userRoles.includes('receptionist');
            
            let bookingUserId = null;
            let bookingGuestName = null;

            if (user_id) { // Ha regisztrált felhasználót választottak
                // Ha a kérést küldő felhasználó NEM admin, de más user_id-t küld, az hiba.
                if (!isCurrentUserAdmin && parseInt(user_id) !== request.user.id) {
                    logger.warn('Jogosulatlan foglalási kísérlet más nevében.', { requestingUserId: request.user.id, targetUserId: user_id });
                    return response.status(403).json({ success: false, message: 'Nincs jogosultság más felhasználó nevében foglalni.' });
                }
                bookingUserId = parseInt(user_id);
            } else if (guest_name) { // Ha vendég nevet adtak meg
                // Vendég nevére csak admin foglalhat
                if (!isCurrentUserAdmin) {
                     return response.status(403).json({ success: false, message: 'Csak adminisztrátor rögzíthet foglalást nem regisztrált vendégnek.' });
                }
                bookingGuestName = guest_name.trim();
            } else { // Ha egyiket sem, akkor a bejelentkezett user a foglaló
                bookingUserId = request.user.id;
            }

            const createdByUserId = request.user.id; 

            // --- Ütközésvizsgálat és Adatbázis Műveletek ---
            await connection.beginTransaction();
            
            // 1. ÜTKÖZÉSVIZSGÁLAT MÁSIK FOGLALÁSSAL
            const [overlappingBookings] = await connection.execute(
                `SELECT id FROM bookings WHERE resource_id = ? AND status != 'cancelled' AND start_time < ? AND end_time > ? LIMIT 1 FOR UPDATE`,
                [resourceId, endTimeObj.toISOString(), startTimeObj.toISOString()]
            );

            if (overlappingBookings.length > 0) {
                await connection.rollback();
                return response.status(409).json({ success: false, message: 'A kiválasztott időpont már foglalt.' });
            }
            
            // 2. ÜTKÖZÉSVIZSGÁLAT EGYEDI ESEMÉNNYEL
            const [resourceData] = await connection.execute('SELECT facility_id FROM resources WHERE id = ?', [resourceId]);
            if (resourceData.length === 0) {
                await connection.rollback();
                return response.status(404).json({ success: false, message: 'A megadott pálya nem található.' });
            }
            const facilityId = resourceData[0].facility_id;

            const customEventCheckSql = `
                SELECT ce.id, ce.title FROM custom_events ce
                LEFT JOIN custom_event_resources cer ON ce.id = cer.event_id
                WHERE ce.start_time < ? AND ce.end_time > ?
                AND (cer.resource_id = ? OR (ce.facility_id = ? AND NOT EXISTS (SELECT 1 FROM custom_event_resources WHERE event_id = ce.id)))
                LIMIT 1
            `;
            const [overlappingCustomEvents] = await connection.execute(customEventCheckSql, [endTimeObj.toISOString(), startTimeObj.toISOString(), resourceId, facilityId]);

            if (overlappingCustomEvents.length > 0) {
                await connection.rollback();
                const eventTitle = overlappingCustomEvents[0].title;
                return response.status(409).json({ success: false, message: `A kiválasztott időpont ütközik egy "${eventTitle}" nevű eseménnyel, ezért nem foglalható.` });
            }

            // ÁR KISZÁMÍTÁSA
            const targetUserId = bookingUserId || null;
            let userGroupForPrice = 'Mindenki';
            
            if (targetUserId) {
                const [userRows] = await connection.execute('SELECT user_group FROM users WHERE id = ?', [targetUserId]);
                if (userRows.length > 0) {
                    userGroupForPrice = userRows[0].user_group || 'Mindenki';
                }
            }
            
            // Árkalkulációs logika javítása: Alumnus és Diák csoportok esetén Dolgozó árat használjuk, ha nincs specifikus ár
            let priceGroupPriority = [userGroupForPrice];
            if (userGroupForPrice === 'Alumnus' || userGroupForPrice === 'Diák') {
                priceGroupPriority = [userGroupForPrice, 'Dolgozó', 'Mindenki'];
            } else {
                priceGroupPriority = [userGroupForPrice, 'Mindenki'];
            }
            
            const durationMs = endTimeObj.getTime() - startTimeObj.getTime();
            const durationHours = durationMs / (1000 * 60 * 60);
            
            const placeholders = priceGroupPriority.map(() => '?').join(',');
            const [priceRows] = await connection.execute(
                `SELECT price, unit, description, user_group FROM prices 
                 WHERE resource_id = ? AND user_group IN (${placeholders}) 
                 ORDER BY FIELD(user_group, ${placeholders}) LIMIT 1`, 
                [resourceId, ...priceGroupPriority, ...priceGroupPriority]
            );
            
            let finalPrice = 0;
            if (priceRows.length > 0) {
                const priceData = priceRows[0];
                const unitLower = (priceData.unit || '').toLowerCase();
                
                if (unitLower.includes('óra') || unitLower.includes('hour')) {
                    finalPrice = priceData.price * durationHours;
                } else if (unitLower.includes('alkalom')) {
                    finalPrice = priceData.price;
                } else if (unitLower.includes('hó') || unitLower.includes('month') || unitLower.includes('havi')) {
                    finalPrice = priceData.price;
                } else {
                    finalPrice = priceData.price; // fallback
                }
            }
            
            // FOGLALÁS MENTÉSE
            const [result] = await connection.execute(
                `INSERT INTO bookings (user_id, resource_id, start_time, end_time, status, notes, guest_name, payment_status, created_by, final_price, created_at, updated_at)
                 VALUES (?, ?, ?, ?, 'confirmed', ?, ?, 'pending_payment', ?, ?, NOW(), NOW())`,
                [bookingUserId, resourceId, startTimeObj, endTimeObj, notes || null, bookingGuestName, createdByUserId, Math.round(finalPrice)]
            );
            await connection.commit();
            
            response.status(201).json({ success: true, message: 'Foglalás sikeresen rögzítve!', bookingId: result.insertId });

        } catch (error) {
            if (connection) await connection.rollback();
            logger.error('Hiba a foglalás létrehozásakor.', { errorMessage: error.message, stack: error.stack });
            response.status(500).json({ success: false, message: 'Szerverhiba történt a foglalás mentésekor.' });
        } finally {
            if (connection) connection.release();
        }
    }
];







// Adatok lekérdezése a publikus táblázatos menetrendhez
exports.getPublicScheduleTableData = async (request, response, next) => {
  const { facility_id, sport_type, date } = request.query;
  const currentUserId = request.user && request.user.id ? parseInt(request.user.id, 10) : (request.session && request.session.userId ? parseInt(request.session.userId, 10) : null);

  logger.http(`[getPublicScheduleTableData] Kérés: facility_id=${facility_id}, sport_type=${sport_type}, date=${date}`, { userId: currentUserId });

  let viewDateLocal;
  try {
    viewDateLocal = new Date(date + "T00:00:00");
    if (isNaN(viewDateLocal.getTime())) throw new Error('Érvénytelen dátum.');
  } catch (e) {
    logger.warn('[getPublicScheduleTableData] Érvénytelen dátum paraméter.', { date, error: e.message });
    return response.status(400).json({ success: false, message: 'Érvénytelen dátum paraméter.' });
  }
  const startDateUTC = new Date(Date.UTC(viewDateLocal.getFullYear(), viewDateLocal.getMonth(), viewDateLocal.getDate(), 0, 0, 0, 0));
  const endDateUTC = new Date(Date.UTC(viewDateLocal.getFullYear(), viewDateLocal.getMonth(), viewDateLocal.getDate(), 23, 59, 59, 999));

  let connection;
  try {
    connection = await pool.getConnection();

    const [resources] = await connection.execute(
      'SELECT id, name, type FROM resources WHERE facility_id = ? AND type = ? ORDER BY name ASC',
      [facility_id, sport_type]
    );

    if (resources.length === 0) {
      return response.json({ success: true, resources: [], schedule: {}, timeSlots: [], message: "Nincsenek elérhető pályák/termek." });
    }

    const schedule = {};
    const timeSlots = []; 
    for (let hour = 7; hour <= 22; hour++) { 
      timeSlots.push(`${String(hour).padStart(2, '0')}:00`);
      if (hour < 22) {
        timeSlots.push(`${String(hour).padStart(2, '0')}:30`);
      }
    }
    // ÚJ: schedule inicializálása minden slot/resource-ra
    timeSlots.forEach(slot => {
      schedule[slot] = {};
        resources.forEach(resource => {
        schedule[slot][resource.id] = null;
        });
    });
    
    const resourceIds = resources.map(r => r.id);
    if (resourceIds.length === 0) { 
      return response.json({ success: true, resources: [], schedule, timeSlots });
    }

    const bookingsSql = `
      SELECT b.id as booking_id, b.resource_id, b.start_time, b.end_time, b.user_id, b.status, b.payment_status
      FROM bookings b
      WHERE b.resource_id IN (${resourceIds.map(() => '?').join(',')}) 
      AND b.status != 'cancelled'
      AND b.start_time < ? AND b.end_time > ?`;
    
    const bookingParams = [...resourceIds, endDateUTC.toISOString(), startDateUTC.toISOString()];
    const [bookingRows] = await connection.execute(bookingsSql, bookingParams);

    bookingRows.forEach(booking => {
      const bookingStartUTC = new Date(booking.start_time);
      const bookingStartLocal = new Date(bookingStartUTC.toLocaleString("en-US", {timeZone: "Europe/Budapest"}));

      if (bookingStartLocal.getFullYear() === viewDateLocal.getFullYear() &&
        bookingStartLocal.getMonth() === viewDateLocal.getMonth() &&
        bookingStartLocal.getDate() === viewDateLocal.getDate()) {
        
        const localHour = bookingStartLocal.getHours();
        const localMinute = bookingStartLocal.getMinutes() < 30 ? 0 : 30;
        const timeSlotKey = `${String(localHour).padStart(2, '0')}:${String(localMinute).padStart(2, '0')}`;

        if (schedule[timeSlotKey] && schedule[timeSlotKey].hasOwnProperty(booking.resource_id) && schedule[timeSlotKey][booking.resource_id] === null) {
          schedule[timeSlotKey][booking.resource_id] = {
            type: 'booking',
            id: booking.booking_id,
            resource_id: booking.resource_id, // Szükséges az ár lekérdezéshez
            start: booking.start_time,
            end: booking.end_time,
            isOwn: currentUserId && booking.user_id === currentUserId,
            user_id: booking.user_id,
            payment_status: booking.payment_status 
          };
        }
      }
    });
    
    const customEventsSql = `
      SELECT 
        ce.id as custom_event_id, ce.title, ce.description, ce.facility_id, 
        ce.start_time, ce.end_time, 
        ce.all_day, ce.is_public,
        GROUP_CONCAT(DISTINCT cer.resource_id) as resource_ids_str
      FROM custom_events ce
      LEFT JOIN custom_event_resources cer ON ce.id = cer.event_id
      WHERE ce.facility_id = ?
      AND ce.start_time < ? AND ce.end_time > ?
      GROUP BY ce.id`;
    
    const [customEventRows] = await connection.execute(customEventsSql, [facility_id, endDateUTC.toISOString(), startDateUTC.toISOString()]);

    customEventRows.forEach(customEvent => {
      const eventStartUTC = new Date(customEvent.start_time);
      const eventStartLocal = new Date(eventStartUTC.toLocaleString("en-US", {timeZone: "Europe/Budapest"}));

      if (eventStartLocal.getFullYear() === viewDateLocal.getFullYear() &&
        eventStartLocal.getMonth() === viewDateLocal.getMonth() &&
        eventStartLocal.getDate() === viewDateLocal.getDate()) {
        
        const localHour = eventStartLocal.getHours();
        const localMinute = eventStartLocal.getMinutes() < 30 ? 0 : 30;
        const timeSlotKey = `${String(localHour).padStart(2, '0')}:${String(localMinute).padStart(2, '0')}`;
        
        const resourceIdsArray = customEvent.resource_ids_str ? customEvent.resource_ids_str.split(',').map(id => parseInt(id, 10)) : [];
        const eventDataForSchedule = {
          type: 'custom_event',
          id: customEvent.custom_event_id,
          title: customEvent.title,
          start: customEvent.start_time,
          end: customEvent.end_time,
          all_day: !!customEvent.all_day,
          is_public: !!customEvent.is_public,
          description: customEvent.description,
          resource_ids: resourceIdsArray
        };

        if (resourceIdsArray.length > 0) { 
          resourceIdsArray.forEach(resId => {
            if (schedule[timeSlotKey] && schedule[timeSlotKey].hasOwnProperty(resId) && schedule[timeSlotKey][resId] === null) {
              schedule[timeSlotKey][resId] = eventDataForSchedule;
            }
          });
        } else { // Létesítményszintű esemény
          resources.forEach(resource => {
            if (schedule[timeSlotKey] && schedule[timeSlotKey].hasOwnProperty(resource.id) && schedule[timeSlotKey][resource.id] === null) {
              schedule[timeSlotKey][resource.id] = eventDataForSchedule;
            }
          });
        }
      }
    });
    
    response.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    response.setHeader('Pragma', 'no-cache');
    response.setHeader('Expires', '0');
    response.json({ success: true, resources, schedule, timeSlots });

  } catch (error) {
    logger.error("[getPublicScheduleTableData] Hiba.", { errorMessage: error.message, stack: error.stack, query: request.query });
    response.status(500).json({ success: false, message: 'Szerverhiba a menetrend adatok lekérésekor.' });
  } finally {
    if (connection) { 
      try { await connection.release(); } 
      catch (e) { logger.error("[getPublicScheduleTableData] DB connection release error.", { errorMessage: e.message }); } 
    }
  }
};

// API VÉGPONT: Foglalás alapadatainak lekérése
exports.getBookingById = [
  param('id').isInt({min: 1}).withMessage('Érvénytelen foglalás azonosító.'),
  async (request, response, next) => {
    const errors = validationResult(request);
    if (!errors.isEmpty()) {
      return response.status(400).json({ success: false, message: 'Validációs hiba.', errors: errors.array() });
    }

    const bookingId = request.params.id;
    const userId = request.user.id; 
    logger.info(`API kérés: GET /api/bookings/${bookingId}`, { bookingId, userId });

    let connection;
    try {
      connection = await pool.getConnection();
      const [bookingRows] = await connection.execute(
        `SELECT b.id, b.user_id, b.resource_id, b.start_time, b.end_time, b.status, 
            b.payment_status, b.payment_deadline, b.notes, b.guest_name, b.final_price,
            u.username, u.fullname as user_fullname, u.user_group,
            r.name as resource_name, 
            fac.name as facility_name
        FROM bookings b
        LEFT JOIN users u ON b.user_id = u.id
        JOIN resources r ON b.resource_id = r.id
        JOIN facilities fac ON r.facility_id = fac.id
        WHERE b.id = ?`,
        [bookingId]
      );

      if (bookingRows.length === 0) {
        return response.status(404).json({ success: false, message: 'Foglalás nem található.' });
      }
      const booking = bookingRows[0];

      // Jogosultság ellenőrzése: saját foglalás vagy admin vagy recepciós vagy vendég foglalás esetén
      const isOwnBooking = booking.user_id && booking.user_id === userId;
      const isAdmin = request.user && request.user.is_admin;
      const isReceptionist = request.user && request.user.globalRoles && request.user.globalRoles.includes('receptionist');
      const isGuestBooking = !booking.user_id && booking.guest_name;
      
      if (!isOwnBooking && !isAdmin && !isReceptionist && !isGuestBooking) { 
        logger.warn(`Jogosulatlan hozzáférési kísérlet a foglaláshoz. Booking ID: ${bookingId}, User ID: ${userId}`);
        return response.status(403).json({ success: false, message: 'Nincs jogosultsága ennek a foglalásnak a megtekintéséhez.' });
      }

      response.json({ 
        success: true, 
        booking: {
          id: booking.id,
          user_id: booking.user_id,
          resource_id: booking.resource_id,
          start_time: booking.start_time,
          end_time: booking.end_time,
          status: booking.status,
          payment_status: booking.payment_status,
          payment_deadline: booking.payment_deadline,
          notes: booking.notes,
          guest_name: booking.guest_name,
          final_price: booking.final_price,
          username: booking.username,
          user_fullname: booking.user_fullname,
          user_group: booking.user_group,
          resource_name: booking.resource_name,
          facility_name: booking.facility_name
        }
      });

    } catch (error) {
      logger.error('Hiba a foglalás lekérdezésekor', { error: error.message, bookingId, userId });
      response.status(500).json({ success: false, message: 'Hiba a foglalás adatok betöltésekor' });
    } finally {
      if (connection) {
        try { 
          await connection.release(); 
        } catch(e) {
          logger.error("DB connection release error (getBookingById).", { errorMessage: e.message });
        }
      }
    }
  }
];

// API VÉGPONT: Foglalás részleteinek lekérése felhasználó által
exports.getBookingDetailsForUserApi = [
  param('id').isInt({min: 1}).withMessage('Érvénytelen foglalás azonosító.'),
  async (request, response, next) => {
    const errors = validationResult(request);
    if (!errors.isEmpty()) {
      return response.status(400).json({ success: false, message: 'Validációs hiba.', errors: errors.array() });
    }

    const bookingId = request.params.id;
    const userId = request.user.id; 
    logger.info(`API kérés: GET /api/bookings/${bookingId}/details-for-user`, { bookingId, userId });

    let connection;
    try {
      connection = await pool.getConnection();
      const [bookingRows] = await connection.execute(
        `SELECT b.id, b.user_id, b.resource_id, b.start_time, b.end_time, b.status, 
            b.payment_status, b.payment_deadline, b.notes, b.guest_name, b.final_price,
            u.username, u.fullname as user_fullname, u.user_group,
            r.name as resource_name, 
            fac.name as facility_name
        FROM bookings b
        LEFT JOIN users u ON b.user_id = u.id
        JOIN resources r ON b.resource_id = r.id
        JOIN facilities fac ON r.facility_id = fac.id
        WHERE b.id = ?`,
        [bookingId]
      );

      if (bookingRows.length === 0) {
        return response.status(404).json({ success: false, message: 'Foglalás nem található.' });
      }
      const booking = bookingRows[0];

      // Jogosultság ellenőrzése: saját foglalás vagy admin vagy recepciós vagy vendég foglalás esetén
      const isOwnBooking = booking.user_id && booking.user_id === userId;
      const isAdmin = request.user && request.user.is_admin;
      const isReceptionist = request.user && request.user.globalRoles && request.user.globalRoles.includes('receptionist');
      const isGuestBooking = !booking.user_id && booking.guest_name;
      
      if (!isOwnBooking && !isAdmin && !isReceptionist && !isGuestBooking) { 
        logger.warn(`Jogosulatlan hozzáférési kísérlet a foglalás részleteihez. Booking ID: ${bookingId}, User ID: ${userId}`);
        return response.status(403).json({ success: false, message: 'Nincs jogosultsága ennek a foglalásnak a részleteinek megtekintéséhez.' });
      }
      
      const startTime = new Date(booking.start_time);
      const endTime = new Date(booking.end_time);
      const durationMs = endTime.getTime() - startTime.getTime();
      const durationHours = durationMs / (1000 * 60 * 60);
      const userGroupNameForPrice = booking.user_group || 'Mindenki';

      const [priceRows] = await connection.execute(
        `SELECT price, unit, description as price_description FROM prices 
        WHERE resource_id = ? 
        AND (user_group = ? OR user_group = 'Mindenki') 
        ORDER BY FIELD(user_group, ?, 'Mindenki') 
        LIMIT 1`,
        [booking.resource_id, userGroupNameForPrice, userGroupNameForPrice]
      );

      if (priceRows.length > 0) {
        const priceData = priceRows[0];
        if (priceData.unit && (priceData.unit.toLowerCase().includes('óra') || priceData.unit.toLowerCase().includes('hour'))) {
          booking.price = Math.round(priceData.price * durationHours);
        } else if (priceData.unit && priceData.unit.toLowerCase().includes('alkalom')) {
          booking.price = priceData.price;
        } else {
          logger.warn(`Ismeretlen árazási egység a ${bookingId} foglaláshoz: ${priceData.unit}`);
          booking.price = null;
        }
        booking.currency = 'Ft';
        booking.price_description = priceData.price_description;
      } else {
        logger.warn(`Nem található ár a ${bookingId} foglaláshoz (resource: ${booking.resource_id}, group: ${userGroupNameForPrice})`);
        booking.price = null;
        booking.currency = null;
      }
      
      response.json({ success: true, booking });

    } catch (error) {
      logger.error(`Hiba a foglalás (ID: ${bookingId}) részleteinek API lekérdezésekor.`, { errorMessage: error.message, stack: error.stack });
      response.status(500).json({ success: false, message: 'Szerverhiba a foglalás részleteinek lekérésekor.' });
    } finally {
      if (connection) {
        try { await connection.release(); }
        catch (e) { logger.error("DB connection release error (getBookingDetailsForUserApi).", { errorMessage: e.message }); }
      }
    }
  }
];

// GET /api/reception/schedule - Recepciós napi menetrend lekérdezése
exports.getReceptionSchedule = async (req, res, next) => {
    const { date, facility_id } = req.query;

    if (!date || !facility_id) {
        return res.status(400).json({ success: false, message: 'Hiányzó dátum vagy létesítmény azonosító.' });
    }

    logger.http(`[API] Recepciós menetrend lekérdezése: Dátum=${date}, Létesítmény=${facility_id}`);

    // Dátumkezelés: a teljes napot vesszük figyelembe
    const startDate = new Date(date);
    startDate.setHours(0, 0, 0, 0);

    const endDate = new Date(date);
    endDate.setHours(23, 59, 59, 999);

    let connection;
    try {
        connection = await pool.getConnection();

        const sql = `
            SELECT 
                b.id, b.start_time, b.end_time, b.status, b.payment_status, b.checked_in_at,
                r.name as resource_name,
                u.username, u.fullname
            FROM bookings b
            JOIN resources r ON b.resource_id = r.id
            JOIN users u ON b.user_id = u.id
            WHERE 
                r.facility_id = ? 
                AND b.status != 'cancelled'
                AND b.start_time < ? 
                AND b.end_time > ?
            ORDER BY b.start_time ASC, r.name ASC
        `;

        const [bookings] = await connection.execute(sql, [facility_id, endDate, startDate]);

        res.json({ success: true, bookings });

    } catch (error) {
        logger.error("Hiba a recepciós menetrend API lekérdezésekor.", {
            errorMessage: error.message,
            stack: error.stack,
            query: req.query
        });
        res.status(500).json({ success: false, message: 'Szerverhiba történt a menetrend lekérése közben.' });
    } finally {
        if (connection) {
            await connection.release();
        }
    }
};

exports.handleCheckIn = async (request, response, next) => {
    const errors = validationResult(request);
    if (!errors.isEmpty()) {
        return response.status(400).json({ success: false, message: 'Érvénytelen kérés.', errors: errors.array() });
    }
    const { id } = request.params;
    logger.info(`API kérés: Foglalás becsekkolása (ID: ${id})`, { receptionistId: request.session.userId });
    
    let connection;
    try {
        connection = await pool.getConnection();
        const [result] = await connection.execute(
            "UPDATE bookings SET checked_in_at = NOW() WHERE id = ? AND checked_in_at IS NULL",
            [id]
        );
        if (result.affectedRows === 0) {
            return response.status(404).json({ success: false, message: 'A foglalás nem található, vagy már be lett csekkolva.' });
        }
        response.json({ success: true, message: 'A vendég sikeresen becsekkolva.' });
    } catch (error) {
        logger.error(`[handleCheckIn] Hiba a(z) ${id} ID-jú foglalás becsekkolásakor.`, { errorMessage: error.message, stack: error.stack });
        response.status(500).json({ success: false, message: 'Szerverhiba történt a becsekkolás során.' });
    } finally {
        if (connection) try { await connection.release(); } catch(e) { logger.error("DB connection release error (handleCheckIn).", { errorMessage: e.message }); }
    }
};


// ... (a többi függvény, mint updateBookingTime, cancelBookingApi stb. változatlan marad,
// de azokat is érdemes lenne átnézni, hogy a user_id kezelése konzisztens-e,
// különösen, ha admin módosít más foglalását)
// PUT /api/bookings/:id - Foglalás időpontjának módosítása (drag & drop, resize)
exports.updateBookingTime = [ 
    param('id').customSanitizer(value => String(value).replace('booking_', '')).isInt({min: 1}).withMessage('Érvénytelen foglalás azonosító formátum.'),
    body('start')
        .isISO8601().withMessage('A kezdési időpontnak érvényes ISO8601 dátumnak kell lennie.')
        .toDate()
        .custom((value, { req }) => {
            return true;
        }),
    body('end')
        .isISO8601().withMessage('A befejezési időpontnak érvényes ISO8601 dátumnak kell lennie.')
        .toDate()
        .custom((value, { req }) => {
            const startTime = req.body.start; 
            if (value <= startTime) {
                throw new Error('A foglalás vége nem lehet korábbi vagy azonos a kezdéssel.');
            }
            return true;
        }),

    async (request, response, next) => {
        const errors = validationResult(request);
        if (!errors.isEmpty()) {
            logger.warn('Érvénytelen adatok a foglalás időpontjának módosításához (express-validator).', {
                bookingIdFromParam: request.params.id, 
                errors: errors.array(),
                context: 'ApiController:updateBookingTime'
            });
            return response.status(400).json({
                success: false,
                message: 'Érvénytelen adatok.',
                errors: errors.array()
            });
        }

        const bookingId = parseInt(request.params.id); 
        const startTimeObj = request.body.start; 
        const endTimeObj = request.body.end;     
        const userId = request.session.userId;
        const isAdmin = request.session.isAdmin;

        const startISO = startTimeObj.toISOString();
        const endISO = endTimeObj.toISOString();

        logger.info(`API kérés: Foglalás időpont módosítása (PUT /api/bookings/${bookingId})`, {
            bookingId, start: startISO, end: endISO, userId, isAdmin, context: 'ApiController:updateBookingTime'
        });

        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();

            const [bookingRows] = await connection.execute('SELECT user_id, resource_id, status FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
            if (bookingRows.length === 0) {
                await connection.rollback();
                logger.warn(`Nem található foglalás a módosításhoz (ID: ${bookingId}).`, { context: 'ApiController:updateBookingTime' });
                return response.status(404).json({ success: false, message: 'Foglalás nem található.' });
            }
            const booking = bookingRows[0];

            if (booking.status === 'cancelled') {
                await connection.rollback();
                logger.warn(`Lemondott foglalás (ID: ${bookingId}) nem módosítható.`, { context: 'ApiController:updateBookingTime' });
                return response.status(400).json({ success: false, message: 'Lemondott foglalás nem módosítható.' });
            }

            if (!isAdmin && booking.user_id !== userId) {
                await connection.rollback();
                logger.warn(`Jogosulatlan foglalásmódosítási kísérlet (ID: ${bookingId}, User: ${userId}).`, { context: 'ApiController:updateBookingTime' });
                return response.status(403).json({ success: false, message: 'Nincs jogosultsága ennek a foglalásnak a módosításához.' });
            }

            const [conflictingBookings] = await connection.execute(
                `SELECT id FROM bookings
                 WHERE resource_id = ? AND status != 'cancelled' AND id != ?
                 AND start_time < ? AND end_time > ?
                 LIMIT 1`,
                [booking.resource_id, bookingId, endISO, startISO]
            );
            if (conflictingBookings.length > 0) {
                await connection.rollback();
                logger.warn(`Ütközés más foglalással (ID: ${conflictingBookings[0].id}) a(z) ${bookingId} foglalás módosításakor.`, { context: 'ApiController:updateBookingTime' });
                return response.status(409).json({ success: false, message: 'A kiválasztott időpont ütközik egy másik foglalással.' });
            }

            const [resourceDetails] = await connection.execute('SELECT facility_id FROM resources WHERE id = ?', [booking.resource_id]);
            if (resourceDetails.length > 0) {
                const facilityIdOfResource = resourceDetails[0].facility_id;
                const [conflictingCustomEvents] = await connection.execute(
                    `SELECT id, title FROM custom_events
                     WHERE facility_id = ?
                     AND (resource_id IS NULL OR resource_id = ?)
                     AND start_time < ? AND end_time > ?
                     LIMIT 1`,
                    [facilityIdOfResource, booking.resource_id, endISO, startISO]
                );
                if (conflictingCustomEvents.length > 0) {
                    await connection.rollback();
                    logger.warn(`Ütközés egyedi eseménnyel ('${conflictingCustomEvents[0].title}') a(z) ${bookingId} foglalás módosításakor.`, { context: 'ApiController:updateBookingTime' });
                    return response.status(409).json({ success: false, message: `A kiválasztott időpont ütközik egy "${conflictingCustomEvents[0].title}" nevű eseménnyel.` });
                }
            }

            await connection.execute(
                'UPDATE bookings SET start_time = ?, end_time = ?, updated_at = NOW() WHERE id = ?',
                [startISO, endISO, bookingId]
            );
            await connection.commit();
            logger.info(`Foglalás (ID: ${bookingId}) sikeresen módosítva. Új időpont: ${startISO} - ${endISO}`, { context: 'ApiController:updateBookingTime' });
            response.json({ success: true, message: 'Foglalás sikeresen módosítva.' });

        } catch (error) {
            if (connection) await connection.rollback();
            logger.error(`Hiba a foglalás (ID: ${bookingId}) módosításakor.`, { errorMessage: error.message, stack: error.stack, context: 'ApiController:updateBookingTime' });
            next(error);
        } finally {
            if (connection) {
                try { await connection.release(); }
                catch (e) { logger.error("DB connection release error (updateBookingTime).", { errorMessage: e.message, context: 'ApiController:updateBookingTime' });}
            }
        }
    }
];

// POST /api/bookings/:id/cancel - Foglalás Lemondása
exports.cancelBookingApi = [
  param('id').isInt({ min: 1 }).withMessage('Érvénytelen foglalás azonosító formátum.'),

  async (request, response, next) => {
    const errors = validationResult(request);
    if (!errors.isEmpty()) {
      return response.status(400).json({ success: false, message: 'Érvénytelen foglalás azonosító.', errors: errors.array() });
    }

    const bookingId = parseInt(request.params.id);
    const currentUserId = request.user.id;
    const isAdmin = request.user.is_admin;
    
    let connection;
    try {
      connection = await pool.getConnection();
      await connection.beginTransaction();

      const [bookings] = await connection.execute('SELECT b.user_id, b.status, b.start_time, b.payment_status FROM bookings b WHERE b.id = ? LIMIT 1 FOR UPDATE', [bookingId]);
      if (bookings.length === 0) {
        await connection.rollback();
        return response.status(404).json({ success: false, message: 'A lemondandó foglalás nem található.' });
      }
      const booking = bookings[0];

      if (booking.user_id !== currentUserId && !isAdmin) {
        await connection.rollback();
        return response.status(403).json({ success: false, message: 'Nincs jogosultsága ennek a foglalásnak a lemondásához!' });
      }
      if (booking.status === 'cancelled') {
        await connection.rollback();
        return response.status(409).json({ success: false, message: 'Ez a foglalás már le van mondva.' });
      }

      if (!isAdmin) {
        const bookingOriginalStartTime = new Date(booking.start_time);
        // Dinamikus lemondási határidő (óra)
        const cancelLimitHours = parseInt(await systemSettings.get('booking_cancel_limit')) || 24;
        console.log('cancelLimitHours:', cancelLimitHours);
        const cancellationDeadline = new Date(bookingOriginalStartTime.getTime() - (cancelLimitHours * 60 * 60 * 1000));
        if (new Date() >= cancellationDeadline) {
          await connection.rollback();
          return response.status(403).json({ success: false, message: `A foglalás a kezdés előtt ${cancelLimitHours} órán belül már nem lemondható.` });
        }
      }

      let newPaymentStatus = booking.payment_status;
      if (booking.payment_status === 'pending_payment' || booking.payment_status === 'failed') {
        newPaymentStatus = 'cancelled_unpaid';
      } else if (booking.payment_status === 'paid') {
        newPaymentStatus = 'cancelled_paid';
        
        // Kredit visszatérítés ellenőrzése
        const enableCreditRefunds = await systemSettings.get('enable_credit_refunds');
        if (enableCreditRefunds === 'true') {
          // Kredit jóváírás a fizetett foglalás lemondásakor
          const [bookingDetails] = await connection.execute(`
            SELECT final_price, user_id FROM bookings WHERE id = ?
          `, [bookingId]);
          
          if (bookingDetails.length > 0 && bookingDetails[0].final_price > 0) {
            const refundAmount = bookingDetails[0].final_price;
            const userId = bookingDetails[0].user_id;
            
            // Kredit jóváírás a credits controller használatával
            const creditsController = require('../credits/creditsController');
            await creditsController.addCredit(
              userId,
              refundAmount,
              'refund',
              'booking',
              bookingId,
              'Felhasználó által lemondott foglalás visszatérítése',
              currentUserId
            );
            
            logger.info(`Felhasználói kredit jóváírás: ${refundAmount} Ft a ${userId} felhasználónak a ${bookingId} foglalás lemondása miatt`);
          }
        }
      }

      await connection.execute("UPDATE bookings SET status = 'cancelled', payment_status = ?, updated_at = NOW() WHERE id = ?", [newPaymentStatus, bookingId]);
      await connection.commit();
      response.json({ success: true, message: 'Foglalás sikeresen lemondva.' });
    } catch (error) {
      if (connection) await connection.rollback();
      next(error);
    } finally {
      if (connection) await connection.release();
    }
  }
];

// GET /api/sport-types
exports.getSportTypesApi = async (request, response, next) => {
    logger.http('API kérés: /api/sport-types', { context: 'ApiController:getSportTypesApi' });
    let connection;
    try {
        connection = await pool.getConnection();
        const [types] = await connection.execute("SELECT DISTINCT type FROM resources WHERE type IS NOT NULL AND type != '' ORDER BY type ASC");
        response.json(types.map(row => row.type));
    } catch (error) {
        logger.error("Hiba a sporttípusok API lekérdezésekor.", { errorMessage: error.message, stack: error.stack, context: 'ApiController:getSportTypesApi' });
        next(error);
    }
    finally { if (connection) { try { await connection.release(); } catch(e) {logger.error("DB connection release error (getSportTypesApi).", { errorMessage: e.message, context: 'ApiController:getSportTypesApi' });} } }
};

// GET /api/resources
exports.getResourcesApi = async (request, response, next) => {
    logger.http('API kérés: /api/resources', { query: request.query, context: 'ApiController:getResourcesApi' });
    const { facilitySlug, sportType, facility_id } = request.query;
    let connection;
    try {
        connection = await pool.getConnection();
        let sql = `SELECT r.id, r.name as title, r.type, r.facility_id, f.name as facility_name
                   FROM resources r
                   JOIN facilities f ON r.facility_id = f.id
                   WHERE 1=1 `;
        const params = [];

        if (facility_id && !isNaN(parseInt(facility_id))) {
            sql += ` AND r.facility_id = ?`;
            params.push(parseInt(facility_id));
        } else if (facilitySlug) {
            sql += ` AND f.slug = ?`;
            params.push(facilitySlug);
        }

        if (sportType) {
            sql += ` AND r.type = ?`;
            params.push(sportType);
        }
        sql += ` ORDER BY f.name ASC, r.name ASC`;

        const [resources] = await connection.execute(sql, params);
        response.json(resources);
    } catch (error) {
        logger.error("Hiba az erőforrások API lekérdezésekor.", { errorMessage: error.message, stack: error.stack, query: request.query, context: 'ApiController:getResourcesApi' });
        next(error);
    }
    finally { if (connection) { try { await connection.release(); } catch(e) {logger.error("DB connection release error (getResourcesApi).", { errorMessage: e.message, context: 'ApiController:getResourcesApi' });} } }
};

// POST /api/bookings/:id/pay - Foglalás fizetése (demo)
exports.handleBookingPayment = async (req, res) => {
    const bookingId = parseInt(req.params.id, 10);
    const userId = req.user.id;
        let connection;
        try {
            connection = await pool.getConnection();
        // Ellenőrizd, hogy a foglalás a felhasználóé
        const [rows] = await connection.execute(
            'SELECT * FROM bookings WHERE id = ? AND user_id = ?', [bookingId, userId]
        );
        if (!rows.length) {
            return res.status(404).json({ success: false, message: 'Foglalás nem található vagy nem a tiéd.' });
        }
        // Demo: csak státuszt állítunk
        await connection.execute('UPDATE bookings SET payment_status = ? WHERE id = ?', ['paid', bookingId]);
        res.json({ success: true, message: 'Fizetés sikeres (demo).' });
    } catch (err) {
        res.status(500).json({ success: false, message: 'Szerverhiba a fizetés során.' });
    } finally {
        if (connection) try { await connection.release(); } catch (e) {}
    }
};

// GET /api/bookings/:id/price - Egy adott foglalás árának lekérdezése
exports.getBookingPrice = [
    param('id').isInt({ min: 1 }).withMessage('Érvénytelen foglalás azonosító formátum.'),

    async (request, response, next) => {
        const errors = validationResult(request);
        if (!errors.isEmpty()) {
            logger.warn('[getBookingPrice] Érvénytelen foglalás ID az árlekérdezéshez (express-validator).', {
                bookingIdFromParam: request.params.id,
                errors: errors.array(),
                context: 'ApiController:getBookingPrice'
            });
            return response.status(400).json({
                success: false,
                message: 'Érvénytelen foglalás azonosító.',
                errors: errors.array()
            });
        }

        const bookingId = parseInt(request.params.id);
        const currentUserId = request.user ? request.user.id : null;
        const isAdmin = request.user ? request.user.is_admin : false;
        logger.info(`[getBookingPrice] API kérés: /api/bookings/${bookingId}/price`, { bookingId, currentUserId, isAdmin });

        let connection;
        try {
            connection = await pool.getConnection();
            const [bookingRows] = await connection.execute( `SELECT b.resource_id, b.start_time, b.end_time, b.user_id, u.user_group FROM bookings b JOIN users u ON b.user_id = u.id WHERE b.id = ?`, [bookingId]);
            if (bookingRows.length === 0) {
                logger.warn(`[getBookingPrice] Árlekérdezés: Foglalás (ID: ${bookingId}) nem található.`, { bookingId, currentUserId });
                return response.status(404).json({ success: false, message: 'Foglalás nem található.' });
            }
            const booking = bookingRows[0];
            logger.info(`[getBookingPrice] Lekérdezett booking:`, { booking });
            if (booking.user_id !== currentUserId && !isAdmin) {
                logger.warn(`[getBookingPrice] Jogosulatlan árlekérdezési kísérlet (ID: ${bookingId}, User: ${currentUserId}).`, { bookingId, currentUserId, bookingUserId: booking.user_id, isAdmin });
                return response.status(403).json({ success: false, message: 'Nincs jogosultsága ennek az információnak a lekérdezéséhez.' });
            }

            const startTime = new Date(booking.start_time);
            const endTime = new Date(booking.end_time);
            if (isNaN(startTime.getTime()) || isNaN(endTime.getTime()) || endTime <= startTime) {
                logger.warn(`[getBookingPrice] Érvénytelen foglalási időtartam az árkalkulációhoz (ID: ${bookingId}).`, { start: booking.start_time, end: booking.end_time });
                return response.status(400).json({ success: false, message: 'Érvénytelen foglalási időtartam.' });
            }
            const durationMs = endTime.getTime() - startTime.getTime();
            const durationHours = durationMs / (1000 * 60 * 60);
            const userGroupNameForPrice = booking.user_group || 'Mindenki';
            
            // Árkalkulációs logika javítása: Alumnus és Diák csoportok esetén Dolgozó árat használjuk, ha nincs specifikus ár
            let priceGroupPriority = [userGroupNameForPrice];
            if (userGroupNameForPrice === 'Alumnus' || userGroupNameForPrice === 'Diák') {
                priceGroupPriority = [userGroupNameForPrice, 'Dolgozó', 'Mindenki'];
            } else {
                priceGroupPriority = [userGroupNameForPrice, 'Mindenki'];
            }
            
            const placeholders = priceGroupPriority.map(() => '?').join(',');
            const [priceRows] = await connection.execute(
                `SELECT price, unit, description, user_group FROM prices 
                 WHERE resource_id = ? AND user_group IN (${placeholders}) 
                 ORDER BY FIELD(user_group, ${placeholders}) LIMIT 1`, 
                [booking.resource_id, ...priceGroupPriority, ...priceGroupPriority]
            );

            let priceData;
            logger.info(`[DEBUG] Árlekérdezés eredménye:`, { priceRows, resource_id: booking.resource_id, user_group: userGroupNameForPrice });
            if (priceRows.length > 0) {
                priceData = priceRows[0];
            } else {
                logger.warn(`[getBookingPrice] Nincs ár meghatározva az erőforráshoz/felhasználói csoporthoz.`, { resourceId: booking.resource_id, userGroup: userGroupNameForPrice });
                return response.status(404).json({ success: false, message: 'Nincs ár meghatározva ehhez az erőforráshoz.' });
            }
            let calculatedPrice = 0;
            if (priceData.unit && (priceData.unit.toLowerCase().includes('óra') || priceData.unit.toLowerCase().includes('hour'))) {
                calculatedPrice = priceData.price * durationHours;
            } else if (priceData.unit && priceData.unit.toLowerCase().includes('alkalom')) {
                calculatedPrice = priceData.price;
            } else {
                logger.error(`[getBookingPrice] Ismeretlen árazási egység: ${priceData.unit}`, { bookingId, resourceId: booking.resource_id, unit: priceData.unit });
                return response.status(500).json({ success: false, message: 'Árkalkulációs hiba: ismeretlen egység.' });
            }
            logger.info(`[getBookingPrice] Sikeres árkalkuláció.`, { bookingId, calculatedPrice, currency: 'Ft', unit: priceData.unit });
            response.json({
                success: true,
                price: Math.round(calculatedPrice),
                currency: 'Ft',
                unit: priceData.unit,
                price_description: priceData.description,
                duration_hours: durationHours.toFixed(1)
            });
        } catch (error) {
            logger.error(`[getBookingPrice] Hiba a foglalás (ID: ${bookingId}) árának lekérdezésekor.`, { errorMessage: error.message, stack: error.stack });
            next(error);
        } finally {
            if (connection) {
                try { await connection.release(); } catch (e) { logger.error('[getBookingPrice] DB connection release error.', { errorMessage: e.message }); }
            }
        }
    }
];

// === ÁR ELŐNÉZET: POST /api/booking/price-preview ===
exports.getBookingPricePreview = [
    async (request, response) => {
        if (!request.user) {
            return response.status(401).json({ success: false, message: 'Bejelentkezés szükséges az ár előnézethez.' });
        }
        const { resourceId, start, end, userGroup } = request.body;
        if (!resourceId || !start || !end) {
            return response.status(400).json({ success: false, message: 'Hiányzó adatok.' });
        }
        let connection;
        try {
            connection = await pool.getConnection();
            
            // Árkategória meghatározása: admin által megadott userGroup vagy felhasználó saját csoportja
            let userGroupNameForPrice = 'Mindenki';
            if (userGroup) {
                // Admin által megadott árkategória használata
                userGroupNameForPrice = userGroup;
            } else {
                // Felhasználó saját csoportjának lekérdezése az adatbázisból
                const [userRows] = await connection.execute('SELECT user_group FROM users WHERE id = ?', [request.user.id]);
                if (userRows.length > 0 && userRows[0].user_group) {
                    userGroupNameForPrice = userRows[0].user_group;
                }
            }
            const startTime = new Date(start);
            const endTime = new Date(end);
            if (isNaN(startTime.getTime()) || isNaN(endTime.getTime()) || endTime <= startTime) {
                return response.status(400).json({ success: false, message: 'Érvénytelen foglalási időtartam.' });
            }
            const durationMs = endTime.getTime() - startTime.getTime();
            const durationHours = durationMs / (1000 * 60 * 60);
            
            // Árkalkulációs logika javítása: Alumnus és Diák csoportok esetén Dolgozó árat használjuk, ha nincs specifikus ár
            let priceGroupPriority = [userGroupNameForPrice];
            if (userGroupNameForPrice === 'Alumnus' || userGroupNameForPrice === 'Diák') {
                priceGroupPriority = [userGroupNameForPrice, 'Dolgozó', 'Mindenki'];
            } else {
                priceGroupPriority = [userGroupNameForPrice, 'Mindenki'];
            }
            
            const placeholders = priceGroupPriority.map(() => '?').join(',');
            const [priceRows] = await connection.execute(
                `SELECT price, unit, description, user_group FROM prices 
                 WHERE resource_id = ? AND user_group IN (${placeholders}) 
                 ORDER BY FIELD(user_group, ${placeholders}) LIMIT 1`, 
                [resourceId, ...priceGroupPriority, ...priceGroupPriority]
            );
            logger.info('[DEBUG] Árlekérdezés price-preview:', { priceRows, resourceId, userGroupNameForPrice });
            if (priceRows.length === 0) {
                logger.warn('[DEBUG] NINCS ár a prices táblában! (price-preview)', { resourceId, userGroupNameForPrice });
                return response.status(404).json({ success: false, message: 'Nincs ár meghatározva ehhez az erőforráshoz.' });
            }
            const priceData = priceRows[0];
            let calculatedPrice = 0;
            const unitLower = (priceData.unit || '').toLowerCase();
            
            if (unitLower.includes('óra') || unitLower.includes('hour')) {
                // Óránkénti ár
                calculatedPrice = priceData.price * durationHours;
            } else if (unitLower.includes('alkalom')) {
                // Alkalmanként ár
                calculatedPrice = priceData.price;
            } else if (unitLower.includes('hó') || unitLower.includes('month') || unitLower.includes('havi')) {
                // Havi bérlet - fix ár
                calculatedPrice = priceData.price;
            } else if (unitLower.includes('nap') || unitLower.includes('day') || unitLower.includes('napi')) {
                // Napi bérlet - fix ár
                calculatedPrice = priceData.price;
            } else {
                // Egyéb esetben fix ár (pl. belépőjegy, bérlet, stb.)
                calculatedPrice = priceData.price;
                logger.info('[DEBUG] Ismeretlen egység, fix árat alkalmazunk:', { unit: priceData.unit, price: priceData.price });
            }
            response.json({
                success: true,
                price: Math.round(calculatedPrice),
                currency: 'Ft',
                unit: priceData.unit,
                price_description: priceData.description,
                duration_hours: durationHours.toFixed(1),
                user_group: userGroupNameForPrice
            });
        } catch (error) {
            logger.error('Hiba az ár előnézet lekérdezésekor:', { errorMessage: error.message, stack: error.stack });
            response.status(500).json({ success: false, message: 'Szerverhiba az ár előnézet lekérdezésekor.' });
        } finally {
            if (connection) try { await connection.release(); } catch (e) {}
        }
    }
];

// --- Ár előnézet endpoint ---
exports.pricePreview = async (req, res) => {
  const { resourceId, userGroup } = req.body;
  if (!resourceId || !userGroup) {
    return res.status(400).json({ success: false, message: 'Hiányzó adatok.' });
  }
  let connection;
  try {
    connection = await pool.getConnection();
    const [rows] = await connection.execute(
      `SELECT price FROM prices WHERE resource_id = ? AND (user_group = ? OR user_group = 'Mindenki') ORDER BY FIELD(user_group, ?, 'Mindenki') LIMIT 1`,
      [resourceId, userGroup, userGroup]
    );
    if (rows.length === 0) {
      return res.json({ success: false, message: 'Nincs ár ehhez a pályához/csoporthoz.' });
    }
    return res.json({ success: true, price: rows[0].price });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Szerver hiba.' });
  } finally {
    if (connection) connection.release();
  }
};

// =====================================================================================
// === ÚJ FUNKCIÓ A FOGLALÁS VÉGLEGES TÖRLÉSÉHEZ ===
// =====================================================================================

/**
 * Foglalás végleges törlése (csak adminisztrátorok számára).
 */
exports.deleteBooking = async (req, res) => {
    // A jogosultságot a `hasRole(['admin'])` middleware már ellenőrzi az útvonalnál.
    const { bookingId } = req.params;

    if (!bookingId || isNaN(parseInt(bookingId))) {
        return res.status(400).json({ success: false, message: 'Érvénytelen vagy hiányzó foglalás azonosító.' });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        const [booking] = await connection.execute('SELECT id FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);

        if (booking.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'A megadott azonosítóval nem található foglalás.' });
        }
        
        await connection.execute('DELETE FROM bookings WHERE id = ?', [bookingId]);
        await connection.commit();

        logger.info(`Foglalás (ID: ${bookingId}) sikeresen törölve admin által.`, { adminUserId: req.user.id });
        res.status(200).json({ success: true, message: 'A foglalás sikeresen törölve.' });

    } catch (error) {
        if (connection) await connection.rollback();
        logger.error('Hiba a foglalás adminisztrátori törlésekor:', { bookingId, errorMessage: error.message, stack: error.stack });
        res.status(500).json({ success: false, message: 'Szerverhiba történt a foglalás törlése közben.' });
    } finally {
        if (connection) connection.release();
    }
};

// DELETE /api/bookings/:id (Admin only)
exports.deleteBookingApi = [
    param('id').isInt({ min: 1 }).withMessage('Érvénytelen foglalás azonosító formátum.'),

    async (request, response, next) => {
        const errors = validationResult(request);
        if (!errors.isEmpty()) {
            logger.warn('Érvénytelen foglalás ID a törléshez (express-validator).', {
                bookingIdFromParam: request.params.id,
                errors: errors.array(),
                context: 'ApiController:deleteBookingApi'
            });
            return response.status(400).json({
                success: false,
                message: 'Érvénytelen foglalás azonosító.',
                errors: errors.array()
            });
        }

        const bookingId = parseInt(request.params.id);
        // A jogosultság ellenőrzést a hasRole(['admin']) middleware már elvégezte
        logger.info(`API kérés: DELETE /api/bookings/${bookingId} (foglalás törlése admin által).`, { bookingId, adminUserId: request.user.id, context: 'ApiController:deleteBookingApi' });

        let connection;
        try {
            connection = await pool.getConnection();
            await connection.beginTransaction();
            try {
                const [result] = await connection.execute( 'DELETE FROM bookings WHERE id = ?', [bookingId] );
                if (result.affectedRows === 0) {
                    await connection.rollback();
                    logger.warn(`Törlendő foglalás (ID: ${bookingId}) nem található admin általi törléshez.`, { context: 'ApiController:deleteBookingApi' });
                    return response.status(404).json({ success: false, message: 'Foglalás nem található.' });
                }
                await connection.commit();
                logger.info(`Foglalás (ID: ${bookingId}) sikeresen törölve admin által.`, { adminUserId: request.user.id, context: 'ApiController:deleteBookingApi' });
                response.json({ success: true, message: 'Foglalás törölve.' });
            } catch (transactionError) {
                await connection.rollback();
                logger.error('Foglalás törlési tranzakció hiba (API).', { bookingId, errorMessage: transactionError.message, stack: transactionError.stack, context: 'ApiController:deleteBookingApi' });
                throw transactionError;
            }
        } catch (error) {
            logger.error(`Hiba a foglalás (ID: ${bookingId}) törlésekor admin által.`, { errorMessage: error.message, stack: error.stack, context: 'ApiController:deleteBookingApi' });
            next(error);
        }
        finally { if (connection) { try { await connection.release(); } catch(e) {logger.error("DB connection release error (deleteBookingApi).", { errorMessage: e.message, context: 'ApiController:deleteBookingApi' });} } }
    }
];

// GENERAL IMAGE UPLOAD FOR MANAGER INTERFACE
exports.uploadGeneralImage = async (req, res) => {
    logger.info('POST /api/upload/image - General image upload request', { 
        userId: req.user?.id, 
        context: 'ApiController:uploadGeneralImage' 
    });

    // Check for file validation errors
    if (req.fileValidationError) {
        return res.status(400).json({ 
            success: false, 
            message: req.fileValidationError.message 
        });
    }

    if (!req.file) {
        return res.status(400).json({ 
            success: false, 
            message: 'Nem található feltöltendő fájl.' 
        });
    }

    try {
        // Generate unique filename with timestamp
        const timestamp = Date.now();
        const filename = `gallery-${timestamp}.webp`;
        const thumbnailFilename = `thumb-${timestamp}.webp`;
        
        // Define destination paths (same as admin gallery)
        const galleryPath = path.join(__dirname, '../../public/uploads/gallery');
        const thumbnailPath = path.join(__dirname, '../../public/uploads/gallery/thumbnails');
        
        // Ensure directories exist
        await fs.promises.mkdir(galleryPath, { recursive: true });
        await fs.promises.mkdir(thumbnailPath, { recursive: true });
        
        // Process and save main image
        const savedFilename = await processAndSaveImage(req.file.buffer, galleryPath, filename);
        
        // Create thumbnail (300x300 max)
        await sharp(req.file.buffer)
            .resize(300, 300, { 
                fit: 'inside',
                withoutEnlargement: true 
            })
            .webp({ quality: 80 })
            .toFile(path.join(thumbnailPath, thumbnailFilename));

        const imageUrl = `/uploads/gallery/${savedFilename}`;
        const thumbnailUrl = `/uploads/gallery/thumbnails/${thumbnailFilename}`;

        logger.info('Image and thumbnail uploaded successfully', { 
            filename: savedFilename,
            thumbnailFilename,
            userId: req.user?.id,
            context: 'ApiController:uploadGeneralImage' 
        });

        res.json({
            success: true,
            message: 'Kép sikeresen feltöltve.',
            imageUrl,
            thumbnailUrl
        });

    } catch (error) {
        logger.error('Error uploading general image', { 
            errorMessage: error.message, 
            stack: error.stack,
            userId: req.user?.id,
            context: 'ApiController:uploadGeneralImage' 
        });
        
        res.status(500).json({ 
            success: false, 
            message: 'Hiba történt a kép feltöltésekor.' 
        });
    }
};

// DEBUG logok
console.log('[ApiController DEBUG] Module loaded. Checking exports...');
console.log('[ApiController DEBUG] typeof exports.getReceptionSchedule:', typeof exports.getReceptionSchedule);
console.log('[ApiController DEBUG] typeof exports.handleCheckIn:', typeof exports.handleCheckIn);
