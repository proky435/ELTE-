// =======================================================
// Fájl: src/main/mainController.js (Véglegesen javított verzió)
// Cél: A hiányzó `updateProfile` funkció hozzáadása, a CSRF token
//      átadásának biztosítása, és a hibás module.exports javítása.
// =======================================================

const fs = require('fs');
const path = require('path');
const pool = require('../../config/db');
const logger = require('../../config/logger');
const { PAGINATION } = require('../../config/constants');
const nodemailer = require('nodemailer');
const validator = require('validator');
const sanitizeHtml = require('sanitize-html');
const { formatDateForDb } = require('../../utils/dateTimeHelpers');
const systemSettings = require('../../services/systemSettingsService');
const { processAndSaveImage } = require('../../middleware/uploadMiddleware');

// GET / - Főoldal
exports.showHome = async (request, response, next) => {
    logger.info('Főoldal kérés érkezett.', { path: request.path, context: 'MainController:showHome' });
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT id, name, slug, address, image_url FROM facilities ORDER BY name ASC');
        logger.debug(`Rendering index with lang: ${response.locals.lang}`, { context: 'MainController:showHome' });
        response.render('main/index', {
            title: 'Kezdőlap', 
            currentPage: 'index', 
            facilities: facilities,
            lang: response.locals.lang,
            isHungarian: response.locals.isHungarian,
            isEnglish: response.locals.isEnglish
        });
    } catch (error) { 
        logger.error("Hiba a főoldal adatainak lekérdezésekor.", { errorMessage: error.message, stack: error.stack, context: 'MainController:showHome' });
        next(error); 
    }
    finally { 
        if (connection) { 
            try { await connection.release(); } 
            catch(e) { logger.error("DB connection release error (showHome).", { errorMessage: e.message, context: 'MainController:showHome' }); } 
        } 
    }
};

// ÁSZF oldal megjelenítése
exports.showAszf = (req, res) => {
    res.render('main/aszf', { 
        title: 'Általános Szerződési Feltételek',
        lang: res.locals.lang,
        isHungarian: res.locals.isHungarian,
        isEnglish: res.locals.isEnglish
    });
};

// Impresszum oldal megjelenítése
exports.showImpresszum = (req, res) => {
    res.render('main/impresszum', { 
        title: 'Impresszum',
        lang: res.locals.lang,
        isHungarian: res.locals.isHungarian,
        isEnglish: res.locals.isEnglish
    });
};

// Adatvédelmi tájékoztató oldal megjelenítése
exports.showAdatvedelem = (req, res) => {
    res.render('main/adatvedelem', { 
        title: 'Adatvédelmi Tájékoztató',
        lang: res.locals.lang,
        isHungarian: res.locals.isHungarian,
        isEnglish: res.locals.isEnglish
    });
};

// Letölthető dokumentumok oldal megjelenítése
exports.showDokumentumok = (req, res) => {
    const hazirendekDir = path.join(__dirname, '..', '..', 'public', 'dokumentumok', 'hazirendek');
    const dokumentumokDir = path.join(__dirname, '..', '..', 'public', 'dokumentumok');
    let hazirendek = [];
    let egyebDokumentumok = [];
    let errorMsg = null;

    try {
        // Házirendek beolvasása
        const hazirendFileNames = fs.readdirSync(hazirendekDir);
        hazirendek = hazirendFileNames.map(file => ({
            name: path.basename(file, path.extname(file)).replace(/-/g, ' '),
            url: `/dokumentumok/hazirendek/${file}`
        }));

        // További dokumentumok beolvasása (csak PDF fájlok)
        const allFiles = fs.readdirSync(dokumentumokDir);
        const pdfFiles = allFiles.filter(file => 
            path.extname(file).toLowerCase() === '.pdf' && 
            fs.statSync(path.join(dokumentumokDir, file)).isFile()
        );
        
        egyebDokumentumok = pdfFiles.map(file => {
            let displayName = path.basename(file, path.extname(file));
            
            // Beszédesebb nevek a dokumentumokhoz
            if (displayName.includes('felelossegvallalo')) {
                displayName = 'Felelősségvállaló Nyilatkozat';
            } else if (displayName.includes('nyilatkozatok-csapat')) {
                displayName = 'Nyilatkozatok - Csapat Sportolók';
            } else if (displayName.includes('nyilatkozatok-egyeni')) {
                displayName = 'Nyilatkozatok - Egyéni Sportolók';
            } else if (displayName.includes('hazirend-elte')) {
                displayName = 'ELTE Sport Kft. Házirend';
            } else {
                displayName = displayName.replace(/-/g, ' ');
            }
            
            return {
                name: displayName,
                url: `/dokumentumok/${file}`
            };
        });

    } catch (error) {
        logger.error("Hiba a dokumentumok mappájának olvasásakor:", error);
        errorMsg = "Hiba történt a dokumentumok listázásakor. Kérjük, próbálja meg később.";
    }
    
    res.render('main/dokumentumok', { 
        title: 'Letölthető Dokumentumok', 
        documents: hazirendek,
        egyebDokumentumok: egyebDokumentumok,
        error: errorMsg,
        lang: res.locals.lang,
        isHungarian: res.locals.isHungarian,
        isEnglish: res.locals.isEnglish
    });
};

// GET /partnereink
exports.showPartners = (request, response) => {
    logger.debug('Partnereink oldal kérés.', { context: 'MainController:showPartners' });
    response.render('main/partnereink', {
        title: 'Partnereink', 
        currentPage: 'partnereink',
        lang: response.locals.lang,
        isHungarian: response.locals.isHungarian,
        isEnglish: response.locals.isEnglish
    });
};

// GET /rolunk
exports.showAbout = (request, response) => {
    logger.debug('Rólunk oldal kérés.', { context: 'MainController:showAbout' });
    response.render('main/rolunk', {
        title: 'Rólunk', 
        currentPage: 'rolunk',
        lang: response.locals.lang,
        isHungarian: response.locals.isHungarian,
        isEnglish: response.locals.isEnglish
    });
};

// GET /kapcsolat
exports.showContact = (request, response) => {
    logger.debug('Kapcsolat oldal kérés.', { context: 'MainController:showContact' });
    response.render('main/kapcsolat', {
        title: 'Kapcsolat', 
        currentPage: 'kapcsolat',
        csrfToken: request.csrfToken(),
        lang: response.locals.lang,
        isHungarian: response.locals.isHungarian,
        isEnglish: response.locals.isEnglish
    });
};

// POST /urlap-feldolgozas (Kapcsolat űrlap)
exports.handleContactForm = async (request, response, next) => {
    if (!request.body) { 
        logger.error("request.body undefined a /urlap-feldolgozas POST útvonalon.", { context: 'MainController:handleContactForm' });
        request.flash('error', 'Szerverhiba történt az űrlap feldolgozása közben.');
        return response.status(500).redirect('/kapcsolat'); 
    }
    const { name, email, phone, subject, message, privacy } = request.body;
    logger.info('Kapcsolatfelvételi űrlap feldolgozása.', { name, email, subject, context: 'MainController:handleContactForm' });

    const errors = [];
    if (!name || name.trim() === '') { errors.push('Név kötelező.'); }
    if (!email || !validator.isEmail(email)) { errors.push('Érvényes email kötelező.'); }
    if (!subject || subject.trim() === '') { errors.push('Tárgy kötelező.'); }
    if (!message || message.trim() === '') { errors.push('Üzenet kötelező.'); }
    if (!privacy || privacy !== 'accepted') { errors.push('Adatvédelmi nyilatkozat elfogadása kötelező.'); }

    if (errors.length > 0) {
        logger.warn("Validálási hiba a kapcsolatfelvételi űrlapon.", { errors, formData: request.body, context: 'MainController:handleContactForm' });
        errors.forEach(err => request.flash('error', err));
        return response.status(400).redirect('/kapcsolat');
    }

    logger.info('Kapcsolatfelvételi e-mail küldése...', { to: process.env.ADMIN_EMAIL, from: email, context: 'MainController:handleContactForm' });
    try {
        let testAccount = await nodemailer.createTestAccount();
        let transporter = nodemailer.createTransport({ 
            host: "smtp.ethereal.email", 
            port: 587, 
            secure: false, 
            auth: { user: testAccount.user, pass: testAccount.pass }, 
            tls: { rejectUnauthorized: false } 
        });
        
        const adminEmail = process.env.ADMIN_EMAIL || "admin@example.com";
        const senderName = process.env.MAIL_SENDER_NAME || "Weboldal Kapcsolat";
        const senderAddress = process.env.MAIL_SENDER_ADDRESS || "form@example.com";

        let mailOptions = {
            from: `"${sanitizeHtml(senderName)}" <${sanitizeHtml(senderAddress)}>`, 
            to: adminEmail, 
            replyTo: email,
            subject: `Kapcsolatfelvétel: ${sanitizeHtml(subject)}`,
            text: `Név: ${name}\nEmail: ${email}\nTelefon: ${phone || '-'}\nTárgy: ${subject}\nÜzenet:\n${message}`,
            html: `<p><strong>Név:</strong> ${sanitizeHtml(name)}</p><p><strong>Email:</strong> <a href="mailto:${sanitizeHtml(email)}">${sanitizeHtml(email)}</a></p><p><strong>Telefon:</strong> ${sanitizeHtml(phone || '-')}</p><p><strong>Tárgy:</strong> ${sanitizeHtml(subject)}</p><p><strong>Üzenet:</strong></p><p>${sanitizeHtml(message.replace(/\n/g, '<br>'))}</p>`
        };
        let info = await transporter.sendMail(mailOptions);
        logger.info("Kapcsolatfelvételi e-mail sikeresen elküldve (Ethereal).", { messageId: info.messageId, previewUrl: nodemailer.getTestMessageUrl(info), context: 'MainController:handleContactForm' });
        
        request.flash('success', `Köszönjük, ${sanitizeHtml(name)}! Üzenetét megkaptuk.`);
        response.redirect('/kapcsolat');
    } catch (error) {
        logger.error('Hiba a kapcsolatfelvételi email küldésekor.', { errorMessage: error.message, stack: error.stack, context: 'MainController:handleContactForm' });
        request.flash('error', 'Hiba történt az üzenet elküldése közben. Kérjük, próbálja újra később.');
        response.redirect('/kapcsolat');
    }
};

// GET /sporttelepeink
exports.listFacilitiesPublic = async (request, response, next) => {
    logger.info('Sporttelepeink oldal kérés.', { context: 'MainController:listFacilitiesPublic' });
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT id, name, slug, address, image_url FROM facilities ORDER BY name ASC');
        response.render('main/sporttelepeink', {
            title: 'Sporttelepeink', currentPage: 'sporttelepeink', facilities: facilities,
        });
    } catch (error) { 
        logger.error("Hiba a sporttelepek listázásakor.", { errorMessage: error.message, stack: error.stack, context: 'MainController:listFacilitiesPublic' });
        next(error); 
    }
    finally { 
        if (connection) { 
            try { await connection.release(); } 
            catch(e) { logger.error("DB connection release error (listFacilitiesPublic).", { errorMessage: e.message, context: 'MainController:listFacilitiesPublic' }); } 
        } 
    }
};

// GET /sporttelep/:slug
exports.showFacilityDetails = async (request, response, next) => {
    const facilitySlug = request.params.slug;
    logger.info(`Sporttelep részletek oldal kérés.`, { slug: facilitySlug, context: 'MainController:showFacilityDetails' });
    if (!facilitySlug) { 
        logger.warn("Hiányzó slug a sporttelep részletek kérésnél.", { context: 'MainController:showFacilityDetails' });
        return next();
    }
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT * FROM facilities WHERE slug = ? LIMIT 1', [facilitySlug]);
        if (facilities.length === 0) { 
            logger.warn(`Nem található sporttelep a slug alapján: ${facilitySlug}`, { context: 'MainController:showFacilityDetails' });
            return next();
        } 
        response.render('main/sporttelep_reszletek', {
            title: facilities[0].name, currentPage: 'sporttelepeink', facility: facilities[0],
            lang: response.locals.lang,
            isHungarian: response.locals.isHungarian,
            isEnglish: response.locals.isEnglish
        });
    } catch (error) { 
        logger.error(`Hiba a sporttelep (${facilitySlug}) részleteinek lekérdezésekor.`, { errorMessage: error.message, stack: error.stack, context: 'MainController:showFacilityDetails' });
        next(error); 
    }
    finally { 
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showFacilityDetails).", { errorMessage: e.message, slug: facilitySlug, context: 'MainController:showFacilityDetails' }); } 
        } 
    }
};

// GET /sporttelep/:slug/info
exports.showFacilityInfo = async (request, response, next) => {
    const facilitySlug = request.params.slug;
    logger.info(`Sporttelep info oldal kérés.`, { slug: facilitySlug, context: 'MainController:showFacilityInfo' });
    if (!facilitySlug) { return next(); }
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT id, name, slug, image_url, house_rules_url, events_info, services_info, courses_info FROM facilities WHERE slug = ? LIMIT 1', [facilitySlug]);
        if (facilities.length === 0) { return next(); } 
        response.render('main/sporttelep_info', {
            title: `Infó - ${facilities[0].name}`, currentPage: 'sporttelepeink', facility: facilities[0],
        });
    } catch (error) { 
        logger.error(`Hiba a sporttelep (${facilitySlug}) info adatainak lekérdezésekor.`, { errorMessage: error.message, stack: error.stack, context: 'MainController:showFacilityInfo' });
        next(error); 
    }
    finally { 
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showFacilityInfo).", { errorMessage: e.message, slug: facilitySlug, context: 'MainController:showFacilityInfo' }); } 
        } 
    }
};

// GET /sporttelep/:slug/arak
exports.showFacilityPrices = async (request, response, next) => {
    const facilitySlug = request.params.slug;
    logger.info(`Sporttelep árak oldal kérés.`, { slug: facilitySlug, context: 'MainController:showFacilityPrices' });
    if (!facilitySlug) { return next(); }
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT * FROM facilities WHERE slug = ? LIMIT 1', [facilitySlug]);
        if (facilities.length === 0) { return next(); } 
        const facilityData = facilities[0];
        const [prices] = await connection.execute( `SELECT p.id, p.description, p.price, p.unit, p.user_group, r.name as resource_name, r.type as resource_type, r.id as resource_id FROM prices p JOIN resources r ON p.resource_id = r.id WHERE r.facility_id = ? ORDER BY r.name ASC, p.user_group ASC, p.description ASC`, [facilityData.id]);
        logger.info(`[DEBUG] Átadott árak: ` + JSON.stringify(prices, null, 2));
        const groupedPrices = {};
        prices.forEach(price => {
            const key = `${price.resource_name} (${price.resource_type || 'Ált.'})`;
            if (!groupedPrices[key]) { groupedPrices[key] = []; }
            groupedPrices[key].push(price);
        });
        response.render('main/sporttelep_arak', {
            title: `Árak - ${facilityData.name}`, currentPage: 'sporttelepeink', facility: facilityData, groupedPrices: groupedPrices,
        });
    } catch (error) { 
        logger.error(`Hiba a sporttelep (${facilitySlug}) árainak lekérdezésekor.`, { errorMessage: error.message, stack: error.stack, context: 'MainController:showFacilityPrices' });
        next(error); 
    }
    finally { 
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showFacilityPrices).", { errorMessage: e.message, slug: facilitySlug, context: 'MainController:showFacilityPrices' }); } 
        } 
    }
};

// GET /sporttelep/:slug/rendezvenyek
exports.showFacilityEvents = async (request, response, next) => {
    const facilitySlug = request.params.slug;
    logger.info(`Sporttelep rendezvények oldal kérés.`, { slug: facilitySlug, context: 'MainController:showFacilityEvents' });
    if (!facilitySlug) { return next(); }
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT id, name, slug, events_info FROM facilities WHERE slug = ? LIMIT 1', [facilitySlug]);
        if (facilities.length === 0) { return next(); } 
        response.render('main/sporttelep_rendezvenyek', {
            title: `Rendezvények - ${facilities[0].name}`, currentPage: 'sporttelepeink', facility: facilities[0],
        });
    } catch (error) { 
        logger.error(`Hiba a sporttelep (${facilitySlug}) rendezvény adatainak lekérdezésekor.`, { errorMessage: error.message, stack: error.stack, context: 'MainController:showFacilityEvents' });
        next(error); 
    }
    finally { 
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showFacilityEvents).", { errorMessage: e.message, slug: facilitySlug, context: 'MainController:showFacilityEvents' }); } 
        } 
    }
};

// GET /sporttelep/:slug/palyak
exports.showFacilityResources = async (request, response, next) => {
    const facilitySlug = request.params.slug;
    logger.info(`Sporttelep pályák/erőforrások oldal kérés.`, { slug: facilitySlug, context: 'MainController:showFacilityResources' });
    if (!facilitySlug) { return next(); }
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT id, name, slug, image_url, house_rules_url FROM facilities WHERE slug = ? LIMIT 1', [facilitySlug]);
        if (facilities.length === 0) { return next(); } 
        const facilityData = facilities[0];
        const [resources] = await connection.execute('SELECT id, name, type, capacity, details, image_url FROM resources WHERE facility_id = ? ORDER BY name ASC', [facilityData.id]);
        response.render('main/sporttelep_palyak', {
            title: `Sportpályák - ${facilityData.name}`, currentPage: 'sporttelepeink', facility: facilityData, resources: resources,
        });
    } catch (error) { 
        logger.error(`Hiba a sporttelep (${facilitySlug}) pályáinak lekérdezésekor.`, { errorMessage: error.message, stack: error.stack, context: 'MainController:showFacilityResources' });
        next(error); 
    }
    finally { 
        if (connection) { 
            try { await connection.release(); } 
            catch (e) { logger.error("DB connection release error (showFacilityResources).", { errorMessage: e.message, slug: facilitySlug, context: 'MainController:showFacilityResources' }); } 
        } 
    }
};

// GET /hirek
exports.listNewsPublic = async (request, response, next) => {
    const page = parseInt(request.query.page) || 1;
    const itemsPerPage = PAGINATION.PUBLIC_NEWS || 10;
    const offset = (page - 1) * itemsPerPage;
    let connection;

    logger.info(`Hírek oldal lekérése (publikus): ${page}. oldal`, { context: 'MainController:listNewsPublic' });
    try {
        connection = await pool.getConnection();
        const [totalResult] = await connection.execute(`SELECT COUNT(*) as total FROM news WHERE is_published = 1 AND publish_date <= NOW()`);
        const totalItems = totalResult[0].total;
        const totalPages = Math.ceil(totalItems / itemsPerPage);
        if (page > totalPages && totalPages > 0) { 
            return response.redirect(`/hirek?page=${totalPages}`); 
        }
        if (page < 1 && totalPages > 0) {
            return response.redirect(`/hirek`); 
        }
        const itemsSql = `SELECT id, title, slug, excerpt, image_url, pdf_url, publish_date FROM news WHERE is_published = 1 AND publish_date <= NOW() ORDER BY publish_date DESC LIMIT ? OFFSET ?`;
        const [newsItems] = await connection.execute(itemsSql, [itemsPerPage, offset]);
        response.render('main/hirek', {
            title: 'Hírek',
            currentPage: 'hirek', 
            newsItems: newsItems,
            totalPages: totalPages,
            page: page,
            lang: response.locals.lang,
            isHungarian: response.locals.isHungarian,
            isEnglish: response.locals.isEnglish
        });
    } catch (error) { 
        logger.error("Hiba a publikus hírek listázásakor.", { errorMessage: error.message, stack: error.stack, page, context: 'MainController:listNewsPublic' });
        next(error); 
    }
    finally { 
        if (connection) { 
            try { await connection.release(); } 
            catch(e) { logger.error("DB connection release error (listNewsPublic).", { errorMessage: e.message, context: 'MainController:listNewsPublic' }); } 
        } 
    }
};

// GET /hirek/:slug
exports.showNewsDetails = async (request, response, next) => {
    const slug = request.params.slug;
    logger.info(`Hír részletek oldal kérés.`, { slug, context: 'MainController:showNewsDetails' });
    if (!slug || !/^[a-z0-9-]+$/.test(slug)) { 
        logger.warn(`Érvénytelen slug formátum a hír részleteknél: ${slug}`, { context: 'MainController:showNewsDetails' });
        return next();
    } 
    let connection;
    try {
        connection = await pool.getConnection();
        const sql = `SELECT n.id, n.title, n.slug, n.content, n.excerpt, n.image_url, n.pdf_url, n.publish_date, n.author_id, u.username as author_username FROM news n LEFT JOIN users u ON n.author_id = u.id WHERE n.slug = ? AND n.is_published = 1 AND n.publish_date <= NOW() LIMIT 1`;
        const [newsItems] = await connection.execute(sql, [slug]);
        if (newsItems.length === 0) { 
            logger.warn(`Nem található hír a slug alapján: ${slug}`, { context: 'MainController:showNewsDetails' });
            return next();
        } 
        response.render('main/hir-reszlet', {
            title: newsItems[0].title, newsItem: newsItems[0],
        });
    } catch (error) { 
        logger.error(`Hiba a hír (${slug}) részleteinek lekérdezésekor.`, { errorMessage: error.message, stack: error.stack, context: 'MainController:showNewsDetails' });
        next(error); 
    }
    finally { 
        if (connection) { 
            try { await connection.release(); } 
            catch(e) { logger.error("DB connection release error (showNewsDetails).", { errorMessage: e.message, slug, context: 'MainController:showNewsDetails' }); } 
        } 
    }
};

// GET /galeria
exports.showGalleryPublic = async (request, response, next) => {
    const page = parseInt(request.query.page) || 1;
    const categoryFilter = request.query.category || null;
    logger.info('Galéria oldal kérés (publikus).', { page, category: categoryFilter, context: 'MainController:showGalleryPublic' });
    const itemsPerPage = PAGINATION.PUBLIC_GALLERY;
    const offset = (page - 1) * itemsPerPage;
    let connection;
    try {
        connection = await pool.getConnection();
        let whereClause = ' WHERE 1=1 '; const countParams = []; const itemsParams = [];
        if (categoryFilter && categoryFilter !== 'all' && categoryFilter !== '') { whereClause += ` AND category = ? `; countParams.push(categoryFilter); itemsParams.push(categoryFilter); }
        const countSql = `SELECT COUNT(*) as total FROM gallery_images ${whereClause}`;
        const [totalResult] = await connection.execute(countSql, countParams);
        const totalItems = totalResult[0].total; const totalPages = Math.ceil(totalItems / itemsPerPage);
        if (page > totalPages && totalPages > 0) { 
            return response.redirect(`/galeria?category=${categoryFilter || ''}&page=${totalPages}`); 
        }
        if (page < 1 && totalPages > 0) { 
            return response.redirect(`/galeria?category=${categoryFilter || ''}`); 
        }
        const itemsSql = `SELECT id, image_url, thumbnail_url, title, category FROM gallery_images ${whereClause} ORDER BY uploaded_at DESC LIMIT ? OFFSET ?`;
        itemsParams.push(itemsPerPage, offset);
        const [images] = await connection.execute(itemsSql, itemsParams);
        const [categoryRows] = await connection.execute("SELECT DISTINCT category FROM gallery_images WHERE category IS NOT NULL AND category != '' ORDER BY category ASC");
        const categories = categoryRows.map(row => row.category);
        response.render('main/galeria', {
            title: 'Galéria',
            currentPage: page, 
            images: images,
            categories: categories,
            activeCategory: categoryFilter,
            totalPages: totalPages,
            lang: response.locals.lang,
            isHungarian: response.locals.isHungarian,
            isEnglish: response.locals.isEnglish
        });
    } catch (error) { 
        logger.error("Hiba a publikus galéria listázásakor.", { errorMessage: error.message, stack: error.stack, context: 'MainController:showGalleryPublic' });
        next(error); 
    }
    finally { 
        if (connection) { 
            try { await connection.release(); } 
            catch(e) { logger.error("DB connection release error (showGalleryPublic).", { errorMessage: e.message, context: 'MainController:showGalleryPublic' }); } 
        } 
    }
};

// GET /profil - Felhasználói profil oldal
exports.showUserProfile = async (request, response, next) => {
    const userId = request.user.id;
    logger.info('Profil oldal kérés.', { userId, context: 'MainController:showUserProfile' });

    let connection;
    try {
        connection = await pool.getConnection();
        const [userRows] = await connection.execute(
            'SELECT id, username, fullname, email, created_at, user_group, group_valid_until FROM users WHERE id = ?',
            [userId]
        );

        // Kredit egyenleg lekérdezése
        const creditsController = require('../credits/creditsController');
        const creditBalance = await creditsController.getUserCreditBalance(userId);

        if (userRows.length === 0) {
            logger.error(`Nem található felhasználó a profil oldalhoz (ID: ${userId}). Kijelentkeztetés...`);
            request.logout((err) => {
                if (err) return next(err);
                request.flash('error', 'Hiba történt a profil betöltésekor. Kérjük, jelentkezzen be újra.');
                response.redirect('/bejelentkezes');
            });
            return;
        }
        const user = userRows[0];
        
        const [bookingsRows] = await connection.execute(
            `SELECT b.id, b.start_time, b.end_time, b.status, b.payment_status, b.payment_deadline,
                    b.recurring_booking_series_id,
                    r.name as resource_name, f.name as facility_name 
             FROM bookings b
             JOIN resources r ON b.resource_id = r.id
             JOIN facilities f ON r.facility_id = f.id
             WHERE b.user_id = ?
             ORDER BY b.start_time DESC`,
            [userId]
        );
        
        const now = new Date();
        const upcomingBookings = [];
        const pastBookings = [];
        bookingsRows.forEach(booking => {
            const bookingStartTime = new Date(booking.start_time);
            const modificationCancellationDeadline = new Date(bookingStartTime.getTime() - (24 * 60 * 60 * 1000));
            if (booking.status !== 'cancelled' && new Date(booking.end_time) >= now) {
                upcomingBookings.push({
                    ...booking,
                    isCancellable: request.user.isAdmin || now < modificationCancellationDeadline,
                    isPayable: booking.payment_status === 'pending_payment' && (!booking.payment_deadline || now < new Date(booking.payment_deadline)),
                    isWithin24Hours: now >= modificationCancellationDeadline && !request.user.isAdmin
                });
            } else {
                pastBookings.push(booking);
            }
        });

        let cancelLimit = 24;
        try {
            const setting = await systemSettings.get('booking_cancel_limit');
            if (setting && !isNaN(parseInt(setting))) cancelLimit = parseInt(setting);
        } catch (e) { /* fallback 24 */ }

        const [recurringSeriesRows] = await connection.execute(
            `SELECT s.*, r.name as resource_name, f.name as facility_name
             FROM recurring_booking_series s
             JOIN resources r ON s.resource_id = r.id
             JOIN facilities f ON r.facility_id = f.id
             WHERE s.user_id = ?
             ORDER BY s.series_start_date DESC`,
            [userId]
        );
        let recurringSeries = [];
        if (recurringSeriesRows.length > 0) {
            const seriesIds = recurringSeriesRows.map(s => s.id);
            const [statusRows] = await connection.query(
                `SELECT recurring_booking_series_id as series_id, payment_status, COUNT(*) as count
                 FROM bookings
                 WHERE recurring_booking_series_id IN (${seriesIds.map(() => '?').join(',')})
                 GROUP BY recurring_booking_series_id, payment_status`,
                seriesIds
            );
            const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
            const [futureRows] = await connection.query(
                `SELECT recurring_booking_series_id as series_id, COUNT(*) as count
                 FROM bookings
                 WHERE recurring_booking_series_id IN (${seriesIds.map(() => '?').join(',')})
                   AND end_time > ? AND status != 'cancelled'
                 GROUP BY recurring_booking_series_id`,
                [...seriesIds, nowStr]
            );
            const [futureInstanceRows] = await connection.query(
                `SELECT * FROM bookings
                 WHERE recurring_booking_series_id IN (${seriesIds.map(() => '?').join(',')})
                   AND end_time > ? AND status != 'cancelled'
                 ORDER BY start_time ASC`,
                [...seriesIds, nowStr]
            );
            const [priceRows] = await connection.query(
                `SELECT resource_id, user_group, price FROM prices`);
            recurringSeries = recurringSeriesRows.map(series => {
                const rows = statusRows.filter(r => r.series_id === series.id);
                let payment_status_agg = 'none';
                let pendingCount = 0;
                if (rows.length === 0) {
                    payment_status_agg = 'none';
                } else if (rows.length === 1) {
                    payment_status_agg = rows[0].payment_status;
                    if (rows[0].payment_status === 'pending_payment') pendingCount = rows[0].count;
                } else {
                    const allPaid = rows.length === 1 && rows[0].payment_status === 'paid';
                    if (allPaid) payment_status_agg = 'paid';
                    else if (rows.some(r => r.payment_status === 'pending_payment')) payment_status_agg = 'pending_payment';
                    else if (rows.some(r => r.payment_status === 'expired_unpaid')) payment_status_agg = 'expired_unpaid';
                    else payment_status_agg = 'mixed';
                    const pendingRow = rows.find(r => r.payment_status === 'pending_payment');
                    if (pendingRow) pendingCount = pendingRow.count;
                }
                let price = null;
                let totalPrice = 0;
                if (series.resource_id && series.user_group) {
                    const found = priceRows.find(p => p.resource_id === series.resource_id && p.user_group === series.user_group) ||
                                  priceRows.find(p => p.resource_id === series.resource_id && p.user_group === 'Mindenki');
                    if (found) price = found.price;
                }
                const futureRow = futureRows.find(r => r.series_id === series.id);
                const remainingCount = futureRow ? futureRow.count : 0;
                const futureInstances = futureInstanceRows.filter(b => b.recurring_booking_series_id === series.id);
                
                // Összesített ár számítás a fizetésre váró alkalmakhoz
                const pendingInstances = futureInstances.filter(inst => inst.payment_status === 'pending_payment');
                totalPrice = pendingInstances.reduce((sum, inst) => sum + (inst.final_price || 0), 0);
                return {
                    ...series,
                    payment_status_agg,
                    price,
                    totalPrice,
                    pendingCount,
                    remainingCount,
                    futureInstances
                };
            });
        }

        const recurringUpcoming = {};
        const uniqueUpcoming = [];
        upcomingBookings.forEach(booking => {
            if (booking.recurring_booking_series_id) {
                if (!recurringUpcoming[booking.recurring_booking_series_id]) {
                    recurringUpcoming[booking.recurring_booking_series_id] = [];
                }
                recurringUpcoming[booking.recurring_booking_series_id].push(booking);
            } else {
                uniqueUpcoming.push(booking);
            }
        });

        const [pendingRows] = await pool.execute('SELECT * FROM user_group_validations WHERE user_id = ? AND status = "pending" ORDER BY uploaded_at DESC LIMIT 1', [userId]);
        const pendingValidation = pendingRows.length ? pendingRows[0] : null;
        const [checkedRows] = await pool.execute('SELECT * FROM user_group_validations WHERE user_id = ? AND status IN ("approved", "rejected") ORDER BY uploaded_at DESC LIMIT 5', [userId]);

        // Felhasználói számlák lekérése
        const [userInvoices] = await pool.query(
            `SELECT i.*, 
                   f.name as facility_name,
                   b.id as booking_id, b.start_time, b.end_time,
                   r.name as resource_name
            FROM invoices i
            LEFT JOIN bookings b ON i.booking_id = b.id
            LEFT JOIN resources r ON b.resource_id = r.id
            LEFT JOIN facilities f ON r.facility_id = f.id
            WHERE i.user_id = ?
            ORDER BY i.created_at DESC
            LIMIT 10`,
            [userId]
        );

        response.render('main/profil', {
            title: 'Profilom',
            currentPage: 'profil',
            user: user,
            upcomingBookings: upcomingBookings,
            pastBookings: pastBookings,
            isAdmin: request.user.is_admin,
            cancelLimit,
            recurringSeries,
            recurringUpcoming,
            uniqueUpcoming,
            pendingValidation,
            checkedValidations: checkedRows,
            creditBalance: creditBalance,
            userInvoices: userInvoices,
            csrfToken: request.csrfToken(),
        });
    } catch (error) {
        logger.error("Hiba a profil oldal adatainak lekérdezésekor.", { userId, errorMessage: error.message });
        next(error);
    } finally {
        if (connection) { await connection.release(); }
    }
};

// =======================================================
// === HOZZÁADOTT FUNKCIÓ KEZDETE ===
// =======================================================
/**
 * Feldolgozza a profiladatok módosítását.
 * Ez a hiányzó funkció, ami a szerver összeomlását okozta.
 */
exports.updateProfile = async (req, res, next) => {
    const userId = req.user.id;
    const { fullname, email, phone, address } = req.body;
    logger.info(`Profil frissítési kísérlet.`, { userId, fullname, email });

    if (!fullname || !email) {
        req.flash('error_msg', 'A név és az email cím kitöltése kötelező.');
        return res.redirect('/profil');
    }
    if (!validator.isEmail(email)) {
        req.flash('error_msg', 'Érvénytelen email formátum.');
        return res.redirect('/profil');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [existingUsers] = await connection.execute(
            'SELECT id FROM users WHERE email = ? AND id != ?',
            [email, userId]
        );

        if (existingUsers.length > 0) {
            req.flash('error_msg', 'Ez az email cím már foglalt egy másik felhasználó által.');
            return res.redirect('/profil');
        }

        await connection.execute(
            'UPDATE users SET fullname = ?, email = ?, phone = ?, address = ? WHERE id = ?',
            [fullname, email, phone || null, address || null, userId]
        );

        logger.info(`Felhasználó (ID: ${userId}) profilja sikeresen frissítve.`);
        req.flash('success_msg', 'Profil sikeresen frissítve.');
        res.redirect('/profil');

    } catch (error) {
        logger.error('Hiba a profil frissítésekor.', { errorMessage: error.message, userId });
        next(error);
    } finally {
        if (connection) {
            await connection.release();
        }
    }
};
// =======================================================
// === HOZZÁADOTT FUNKCIÓ VÉGE ===
// =======================================================


// GET /profil/jelszo-modositas - Jelszó módosító űrlap
exports.showPasswordChangeForm = async (request, response, next) => {
    logger.debug('Profil jelszómódosító űrlap kérés.', { userId: request.user.id, context: 'MainController:showPasswordChangeForm' });
    try {
        response.render('main/profil_jelszo_modositas', {
            title: 'Jelszó Módosítása',
            currentPage: 'profil', 
            csrfToken: request.csrfToken()
        });
    } catch (error) {
        logger.error("Hiba a jelszó módosító űrlap megjelenítésekor.", { userId: request.user.id, errorMessage: error.message, stack: error.stack, context: 'MainController:showPasswordChangeForm' });
        next(error);
    }
};

// GET /fizetes/:bookingId - Fizetési oldal
exports.showPaymentPage = async (request, response, next) => {
    const bookingId = parseInt(request.params.bookingId, 10);
    logger.info(`[showPaymentPage] GET /fizetes/${bookingId} user=${request.user ? request.user.id : 'N/A'}`);
    if (!bookingId) {
        logger.warn(`[showPaymentPage] Invalid bookingId`);
        return response.render('main/payment', { error: 'Érvénytelen foglalás azonosító.', booking: null, csrfToken: request.csrfToken() });
    }
    let connection;
    try {
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT b.*, u.user_group, r.name as resource_name, f.name as facility_name
             FROM bookings b
             JOIN users u ON b.user_id = u.id
             JOIN resources r ON b.resource_id = r.id
             JOIN facilities f ON r.facility_id = f.id
             WHERE b.id = ?`,
            [bookingId]
        );
        if (!rows.length) {
            logger.warn(`[showPaymentPage] Booking not found: ${bookingId}`);
            return response.render('main/payment', { error: 'A foglalás nem található.', booking: null, csrfToken: request.csrfToken() });
        }
        const booking = rows[0];
        if (!request.user || booking.user_id !== request.user.id || booking.status === 'cancelled' || booking.payment_status === 'paid') {
            logger.warn(`[showPaymentPage] Forbidden: user=${request.user ? request.user.id : 'N/A'}, booking.user_id=${booking.user_id}, status=${booking.status}, payment_status=${booking.payment_status}`);
            return response.render('main/payment', { error: 'Ehhez a foglaláshoz nem indítható fizetés.', booking: null, csrfToken: request.csrfToken() });
        }
        const startTime = new Date(booking.start_time);
        const endTime = new Date(booking.end_time);
        const durationHours = (endTime - startTime) / (1000 * 60 * 60);
        const userGroupNameForPrice = booking.user_group || 'Mindenki';
        const [priceRows] = await connection.execute(
            `SELECT price, unit FROM prices WHERE resource_id = ? AND (user_group = ? OR user_group = 'Mindenki') ORDER BY FIELD(user_group, ?, 'Mindenki') LIMIT 1`,
            [booking.resource_id, userGroupNameForPrice, userGroupNameForPrice]
        );
        logger.info(`[DEBUG] Árlekérdezés eredménye:`, { priceRows, resource_id: booking.resource_id, user_group: userGroupNameForPrice });
        if (priceRows.length > 0) {
            const priceData = priceRows[0];
            booking.price = priceData.unit.toLowerCase().includes('óra')
                ? Math.round(priceData.price * durationHours)
                : priceData.price;
        } else {
            logger.warn(`[DEBUG] NINCS ár a prices táblában!`, { resource_id: booking.resource_id, user_group: userGroupNameForPrice });
            booking.price = null;
        }
        // Kredit egyenleg lekérdezése
        const creditsController = require('../credits/creditsController');
        const creditBalance = await creditsController.getUserCreditBalance(request.user.id);

        logger.info(`[showPaymentPage] Render payment page for bookingId=${bookingId}, user=${request.user.id}`);
        response.render('main/payment', { 
            error: null, 
            booking, 
            creditBalance: creditBalance,
            csrfToken: request.csrfToken() 
        });
    } catch (err) {
        logger.error(`[showPaymentPage] Exception: ${err.message}`);
        next(err);
    } finally {
        if (connection) try { await connection.release(); } catch (e) {}
    }
};

// POST /fizetes/:bookingId/pay - Fizetés feldolgozása
exports.handlePayment = async (request, response, next) => {
    const bookingId = parseInt(request.params.bookingId, 10);
    let connection;
    try {
        connection = await pool.getConnection();
        const [rows] = await connection.execute(
            `SELECT b.*, u.user_group, r.name as resource_name, f.name as facility_name
             FROM bookings b
             JOIN users u ON b.user_id = u.id
             JOIN resources r ON b.resource_id = r.id
             JOIN facilities f ON r.facility_id = f.id
             WHERE b.id = ?`,
            [bookingId]
        );
        if (!rows.length) {
            logger.warn(`[handlePayment] Booking not found: ${bookingId}`);
            return response.render('main/payment', { error: 'A foglalás nem található.', booking: null, csrfToken: request.csrfToken() });
        }
        const booking = rows[0];
        if (!request.user || booking.user_id !== request.user.id || booking.status === 'cancelled' || booking.payment_status === 'paid') {
            logger.warn(`[handlePayment] Forbidden: user=${request.user ? request.user.id : 'N/A'}, booking.user_id=${booking.user_id}, status=${booking.status}, payment_status=${booking.payment_status}`);
            return response.render('main/payment', { error: 'Ehhez a foglaláshoz nem indítható fizetés.', booking: null, csrfToken: request.csrfToken() });
        }
        const { cardNumber, cardExpiry, cardCVC, use_credit } = request.body;
        
        // Kredit felhasználás ellenőrzése
        let creditUsed = 0;
        let remainingAmount = booking.final_price || 0;
        
        if (use_credit === '1') {
            // Kredit egyenleg lekérése
            const creditsController = require('../credits/creditsController');
            const creditBalance = await creditsController.getUserCreditBalance(request.user.id);
            
            if (creditBalance && creditBalance.available_credits > 0) {
                creditUsed = Math.min(creditBalance.available_credits, remainingAmount);
                remainingAmount = remainingAmount - creditUsed;
                
                // Kredit levonása
                if (creditUsed > 0) {
                    await creditsController.useCredit(request.user.id, creditUsed, 'booking_payment', bookingId, `Fizetés foglaláshoz: ${booking.resource_name}`, request.user.id);
                    logger.info(`[handlePayment] Used ${creditUsed} Ft credit for booking ${bookingId}, remaining: ${remainingAmount} Ft`);
                }
            }
        }
        
        // Ha maradt fizetendő összeg, akkor kártyás fizetés szükséges
        if (remainingAmount > 0) {
            if (!cardNumber || !cardExpiry || !cardCVC) {
                logger.warn(`[handlePayment] Missing card fields for remaining amount: ${remainingAmount} Ft`);
                return response.render('main/payment', { 
                    error: 'A fennmaradó összeghez kártyaadatok szükségesek!', 
                    booking, 
                    creditBalance: await require('../credits/creditsController').getUserCreditBalance(request.user.id),
                    csrfToken: request.csrfToken() 
                });
            }
        }
        
        await connection.execute('UPDATE bookings SET payment_status = ? WHERE id = ?', ['paid', bookingId]);
        booking.payment_status = 'paid';
        
        // Automatikus számla generálás
        try {
            const { autoGenerateInvoiceForBooking } = require('../invoices/invoiceController');
            await autoGenerateInvoiceForBooking(bookingId, request.user.id);
        } catch (invoiceError) {
            console.error('Hiba az automatikus számla generálásakor:', invoiceError);
            // Ne állítsuk le a fizetési folyamatot, csak loggoljuk a hibát
        }
        const startTime = new Date(booking.start_time);
        const endTime = new Date(booking.end_time);
        const durationHours = (endTime - startTime) / (1000 * 60 * 60);
        const userGroupNameForPrice = booking.user_group || 'Mindenki';
        const [priceRows] = await connection.execute(
            `SELECT price, unit FROM prices WHERE resource_id = ? AND (user_group = ? OR user_group = 'Mindenki') ORDER BY FIELD(user_group, ?, 'Mindenki') LIMIT 1`,
            [booking.resource_id, userGroupNameForPrice, userGroupNameForPrice]
        );
        if (priceRows.length > 0) {
            const priceData = priceRows[0];
            booking.price = priceData.unit.toLowerCase().includes('óra')
                ? Math.round(priceData.price * durationHours)
                : priceData.price;
        } else {
            booking.price = null;
        }
        logger.info(`[handlePayment] Payment success for bookingId=${bookingId}, user=${request.user.id}`);
        return response.render('main/payment', { error: null, booking, paymentSuccess: true, csrfToken: request.csrfToken() });
    } catch (err) {
        logger.error(`[handlePayment] Exception: ${err.message}`);
        return response.render('main/payment', { error: 'Váratlan hiba történt a fizetés során.', booking: null, csrfToken: request.csrfToken() });
    } finally {
        if (connection) try { await connection.release(); } catch (e) {}
    }
};

// POST /fizetes/recurring/:seriesId/pay - Ismétlődő sorozat összes példányának fizetése
exports.handleRecurringSeriesPayment = async (request, response, next) => {
    const seriesId = parseInt(request.params.seriesId, 10);
    const userId = request.user.id;
    const { cardNumber, cardExpiry, cardCVC } = request.body;
    if (!seriesId) {
        return response.status(400).render('main/payment', { error: 'Érvénytelen sorozat azonosító.', recurring: null, booking: null, csrfToken: request.csrfToken() });
    }
    let connection;
    try {
        connection = await pool.getConnection();
        const [seriesRows] = await connection.execute(
            'SELECT * FROM recurring_booking_series WHERE id = ? AND user_id = ?',
            [seriesId, userId]
        );
        if (!seriesRows.length) {
            return response.status(403).render('main/payment', { error: 'Nincs jogosultságod ehhez a sorozathoz.', recurring: null, booking: null, csrfToken: request.csrfToken() });
        }
        if (!cardNumber || !cardExpiry || !cardCVC) {
            return response.render('main/payment', { error: 'Kérjük, töltsd ki a kártyaadatokat!', recurring: null, booking: null, csrfToken: request.csrfToken() });
        }
        const [updateResult] = await connection.execute(
            `UPDATE bookings SET payment_status = 'paid', paid_at = NOW(), updated_at = NOW()
             WHERE recurring_booking_series_id = ? AND user_id = ? AND payment_status != 'paid'`,
            [seriesId, userId]
        );
        
        // Automatikus konszolidált számla generálás az újonnan kifizetett foglalásokhoz
        if (updateResult.affectedRows > 0) {
            try {
                const { autoGenerateConsolidatedInvoiceForSeries } = require('../invoices/invoiceController');
                
                // Lekérjük az újonnan kifizetett foglalások ID-jait
                const [paidBookings] = await connection.execute(
                    `SELECT id FROM bookings 
                     WHERE recurring_booking_series_id = ? AND user_id = ? AND payment_status = 'paid' 
                     AND paid_at >= DATE_SUB(NOW(), INTERVAL 1 MINUTE)`,
                    [seriesId, userId]
                );
                
                // Konszolidált számla generálás az összes újonnan kifizetett foglaláshoz
                const bookingIds = paidBookings.map(booking => booking.id);
                if (bookingIds.length > 0) {
                    await autoGenerateConsolidatedInvoiceForSeries(bookingIds, request.user.id);
                }
            } catch (invoiceError) {
                console.error('Hiba az automatikus konszolidált számla generálásakor (sorozatfoglalás):', invoiceError);
                // Ne állítsuk le a fizetési folyamatot, csak loggoljuk a hibát
            }
        }
        const [seriesRows2] = await connection.execute(
            `SELECT s.*, r.name as resource_name, f.name as facility_name
             FROM recurring_booking_series s
             JOIN resources r ON s.resource_id = r.id
             JOIN facilities f ON r.facility_id = f.id
             WHERE s.id = ? AND s.user_id = ?`,
            [seriesId, userId]
        );
        const series = seriesRows2[0];
        response.render('main/payment', {
            error: null,
            recurring: series ? { ...series, pendingInstances: [], pricePerOccasion: null, total: null } : null,
            booking: null,
            paymentSuccess: true,
            csrfToken: request.csrfToken()
        });
    } catch (err) {
        return next(err);
    } finally {
        if (connection) try { await connection.release(); } catch (e) {}
    }
};

// POST /fizetes/recurring/:seriesId/pay-all - Sorozat összes alkalmának egyben fizetése
exports.handleRecurringSeriesPaymentAll = async (request, response, next) => {
    const seriesId = parseInt(request.params.seriesId, 10);
    const userId = request.user.id;
    
    if (!seriesId) {
        return response.status(400).json({ success: false, message: 'Érvénytelen sorozat azonosító.' });
    }
    
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        
        // Ellenőrizzük, hogy a sorozat a felhasználóé-e
        const [seriesRows] = await connection.execute(
            'SELECT * FROM recurring_booking_series WHERE id = ? AND user_id = ?',
            [seriesId, userId]
        );
        
        if (!seriesRows.length) {
            await connection.rollback();
            return response.status(403).json({ success: false, message: 'Nincs jogosultságod ehhez a sorozathoz.' });
        }
        
        // Lekérjük a fizetésre váró alkalmakat
        const [pendingBookings] = await connection.execute(
            `SELECT id, price FROM bookings 
             WHERE recurring_booking_series_id = ? AND user_id = ? 
             AND payment_status = 'pending_payment' AND status != 'cancelled'`,
            [seriesId, userId]
        );
        
        if (pendingBookings.length === 0) {
            await connection.rollback();
            return response.status(400).json({ success: false, message: 'Nincs fizetésre váró alkalom.' });
        }
        
        // Számítsuk ki az összesített árat
        const totalPrice = pendingBookings.reduce((sum, booking) => sum + (booking.price || 0), 0);
        
        // Frissítsük az összes fizetésre váró alkalmat
        const [updateResult] = await connection.execute(
            `UPDATE bookings SET 
             payment_status = 'paid', 
             paid_at = NOW(), 
             updated_at = NOW()
             WHERE recurring_booking_series_id = ? AND user_id = ? 
             AND payment_status = 'pending_payment' AND status != 'cancelled'`,
            [seriesId, userId]
        );
        
        // Automatikus konszolidált számla generálás az újonnan kifizetett foglalásokhoz
        if (updateResult.affectedRows > 0) {
            try {
                const { autoGenerateConsolidatedInvoiceForSeries } = require('../invoices/invoiceController');
                
                // Konszolidált számla generálás az összes újonnan kifizetett foglaláshoz
                const bookingIds = pendingBookings.map(booking => booking.id);
                if (bookingIds.length > 0) {
                    await autoGenerateConsolidatedInvoiceForSeries(bookingIds, request.user.id);
                }
            } catch (invoiceError) {
                console.error('Hiba az automatikus konszolidált számla generálásakor (sorozatfoglalás összes kifizetése):', invoiceError);
                // Ne állítsuk le a fizetési folyamatot, csak loggoljuk a hibát
            }
        }
        
        await connection.commit();
        
        logger.info(`Sorozat összes alkalmának fizetése sikeres. Sorozat ID: ${seriesId}, Felhasználó: ${userId}, Alkalmak száma: ${pendingBookings.length}, Összeg: ${totalPrice} Ft`);
        
        response.json({ 
            success: true, 
            message: `${pendingBookings.length} alkalom sikeresen kifizetve.`,
            totalPrice: totalPrice,
            paidCount: updateResult.affectedRows
        });
        
    } catch (error) {
        if (connection) {
            try { await connection.rollback(); } catch (rbError) { 
                logger.error("Rollback hiba (handleRecurringSeriesPaymentAll).", { errorMessage: rbError.message }); 
            }
        }
        logger.error("Hiba a sorozat összes alkalmának fizetésekor.", { seriesId, userId, errorMessage: error.message, stack: error.stack });
        response.status(500).json({ success: false, message: 'Fizetési hiba történt.' });
    } finally {
        if (connection) {
            try { await connection.release(); } catch (e) { 
                logger.error("DB conn release error (handleRecurringSeriesPaymentAll).", { errorMessage: e.message }); 
            }
        }
    }
};

// GET /fizetes/recurring/:seriesId - Ismétlődő sorozat fizetési oldal
exports.showRecurringPaymentPage = async (request, response, next) => {
    const seriesId = parseInt(request.params.seriesId, 10);
    const userId = request.user.id;
    if (!seriesId) {
        return response.render('main/payment', { error: 'Érvénytelen sorozat azonosító.', recurring: null, booking: null, csrfToken: request.csrfToken() });
    }
    let connection;
    try {
        connection = await pool.getConnection();
        const [seriesRows] = await connection.execute(
            `SELECT s.*, r.name as resource_name, f.name as facility_name
             FROM recurring_booking_series s
             JOIN resources r ON s.resource_id = r.id
             JOIN facilities f ON r.facility_id = f.id
             WHERE s.id = ? AND s.user_id = ?`,
            [seriesId, userId]
        );
        if (!seriesRows.length) {
            return response.render('main/payment', { error: 'A sorozat nem található vagy nem a tiéd.', recurring: null, booking: null, csrfToken: request.csrfToken() });
        }
        const series = seriesRows[0];
        const [pendingRows] = await connection.execute(
            `SELECT * FROM bookings WHERE recurring_booking_series_id = ? AND user_id = ? AND payment_status = 'pending_payment'`,
            [seriesId, userId]
        );
        if (!pendingRows.length) {
            return response.render('main/payment', { error: 'Nincs fizetésre váró alkalom ebben a sorozatban.', recurring: null, booking: null, csrfToken: request.csrfToken() });
        }
        
        // Használjuk a már mentett árakat a bookings táblából
        let total = 0;
        let pricePerOccasion = null;
        
        // Összegezzük a final_price mezőket
        for (const booking of pendingRows) {
            if (booking.final_price) {
                total += parseFloat(booking.final_price);
                if (!pricePerOccasion) {
                    pricePerOccasion = parseFloat(booking.final_price);
                }
            }
        }
        
        // Ha nincs final_price mentve, akkor használjuk a sorozat price mezőjét
        if (total === 0 && series.price) {
            total = parseFloat(series.price);
            pricePerOccasion = total / pendingRows.length;
        }

        // Kredit egyenleg lekérdezése
        const creditsController = require('../credits/creditsController');
        const creditBalance = await creditsController.getUserCreditBalance(userId);

        logger.info(`[showRecurringPaymentPage] Rendering payment page - total: ${total}, creditBalance: ${creditBalance ? creditBalance.available_credits : 'null'}`);
        
        response.render('main/payment', {
            error: null,
            recurring: {
                ...series,
                pendingInstances: pendingRows,
                pricePerOccasion,
                total
            },
            booking: null,
            creditBalance: creditBalance,
            csrfToken: request.csrfToken()
        });
    } catch (err) {
        return next(err);
    } finally {
        if (connection) try { await connection.release(); } catch (e) {}
    }
};


// =======================================================
// === BIZTONSÁGOS FÁJLFELTÖLTÉS FUNKCIÓ ===
// =======================================================




// =======================================================
// === BIZTONSÁGOS FÁJLFELTÖLTÉS PRIVÁT MAPPÁBA ===
// =======================================================
exports.uploadIdCard = async (req, res, next) => {
    try {
        if (req.fileValidationError) {
            req.flash('error', req.fileValidationError.message);
            return res.redirect('/profil');
        }
        if (!req.file) {
            req.flash('error', 'Nem töltöttél fel fájlt.');
            return res.redirect('/profil');
        }

        const [existingRows] = await pool.execute('SELECT id FROM user_group_validations WHERE user_id = ? AND status IN ("pending", "approved")', [req.user.id]);
        if (existingRows.length > 0) {
            req.flash('error_msg', 'Már van ellenőrzés alatt álló vagy jóváhagyott igazolványképed.');
            return res.redirect('/profil');
        }

        const userId = req.user.id;
        const newFilename = `user-${userId}-idcard-${Date.now()}.webp`;
        
        // JAVÍTÁS: A mentési útvonal most már a projekt gyökerében lévő 'private_uploads' mappára mutat.
        const destinationPath = path.join(__dirname, '..', '..', 'private_uploads', 'id_cards');

        await processAndSaveImage(req.file.buffer, destinationPath, newFilename);

       

        // JAVÍTÁS: Az adatbázisba már csak a fájlnevet mentjük!
        const imagePathForDb = newFilename; 
        
        // Konvertáljuk a frontend értékeket az adatbázis enum formátumára
        const groupTypeMap = {
            'Diák': 'diak',
            'Alumnus': 'alumni', 
            'Dolgozó': 'dolgozo',
            'Vendég': 'vendeg'
        };
        const frontendGroupType = req.body.group_type || 'Diák';
        const groupType = groupTypeMap[frontendGroupType] || 'diak';

        await pool.execute(
            'INSERT INTO user_group_validations (user_id, image_path, group_type, status) VALUES (?, ?, ?, ?)',
            [userId, imagePathForDb, groupType, 'pending']
        );

        req.flash('success', 'Igazolvány sikeresen feltöltve, ellenőrzésre vár.');
        res.redirect('/profil');

    } catch (err) {
        logger.error("Hiba az igazolvány feltöltése során:", { errorMessage: err.message, userId: req.user.id });
        req.flash('error', 'Hiba történt a fájl feldolgozása közben.');
        res.redirect('/profil');
    }
};





// Publikus, táblázatos pályafoglalási oldal megjelenítése
exports.showPublicBookingTablePage = async (request, response, next) => {
    logger.info('Publikus táblázatos pályafoglalási oldal kérése.');
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilities] = await connection.execute('SELECT id, name, slug FROM facilities ORDER BY name ASC');
        const [users] = await connection.execute('SELECT id, username, fullname FROM users WHERE is_active = 1 ORDER BY fullname ASC, username ASC');

        // Felhasználói szerepkörök lekérdezése
        let userRoles = [];
        if (request.user && request.user.id) {
            const [roleRows] = await connection.execute(
                'SELECT r.name FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = ?',
                [request.user.id]
            );
            userRoles = roleRows.map(row => row.name);
        }

        response.render('main/public_booking_table', { 
            title: 'Pályafoglalás - Táblázat',
            current: 'booking_table', 
            facilities: facilities,
            users: users,
            user: request.user || null,
            userRoles: userRoles
        });
    } catch (error) {
        logger.error("Hiba a publikus táblázatos pályafoglalási oldal megjelenítésekor.", { errorMessage: error.message, stack: error.stack, context: 'MainController:showPublicBookingTablePage' });
        next(error);
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { logger.error("DB connection release error (showPublicBookingTablePage).", { errorMessage: e.message }); }
        }
    }
};

// API VÉGPONT: Sportágak lekérdezése helyszín alapján
exports.getSportsByFacility = async (request, response, next) => {
    const facilitySlug = request.params.facilitySlug;
    logger.http(`API kérés: Sportágak lekérdezése a(z) ${facilitySlug} létesítményhez.`);
    let connection;
    try {
        connection = await pool.getConnection();
        const [facilityRows] = await connection.execute('SELECT id FROM facilities WHERE slug = ?', [facilitySlug]);
        if (facilityRows.length === 0) {
            logger.warn(`Nem található létesítmény a '${facilitySlug}' slug alapján.`);
            return response.status(404).json([]); 
        }
        const facilityId = facilityRows[0].id;

        const [sportsRows] = await connection.execute(
            "SELECT DISTINCT type FROM resources WHERE facility_id = ? AND type IS NOT NULL AND type != '' ORDER BY type ASC",
            [facilityId]
        );
        response.json(sportsRows.map(row => row.type));
    } catch (error) {
        logger.error(`Hiba a sportágak API lekérdezésekor (${facilitySlug}).`, { errorMessage: error.message, stack: error.stack });
        response.status(500).json({ message: "Hiba történt a sportágak lekérdezésekor." });
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { logger.error("DB connection release error (getSportsByFacility).", { errorMessage: e.message }); }
        }
    }
};

// A `module.exports` blokk már nem szükséges, mivel a `exports.functionName` szintaxist használjuk.
// Az előző hibás blokkot eltávolítottuk.
