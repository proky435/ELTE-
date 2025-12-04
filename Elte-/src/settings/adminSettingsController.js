// controllers/admin/adminSettingsController.js

// === Modulok Importálása (Frissített útvonalakkal) ===
// Mivel a fájl a 'src/settings' mappában van, a gyökér eléréséhez '../..' szükséges.
const pool = require('../../config/db');
const logger = require('../../config/logger');
const systemSettings = require('../../services/systemSettingsService');
const { auditLog } = require('../../utils/auditLogger');

// Új funkció az adminisztrátorok kezeléséhez intézményenként szerepkör-alapú hozzáférés-vezérléssel
exports.renderAdminsPage = async (req, res) => {
    let connection;
    let adminsByFacility = [];
    let facilities = [];
    let roles = [];
    let allUsers = [];

    try {
        connection = await pool.getConnection();

        // Adminisztrátorok lekérdezése
        const adminsQuery = `
            SELECT 
                u.id as user_id,
                u.username,
                u.email,
                u.fullname,
                f.id as facility_id,
                f.name as facility_name,
                r.id as role_id,
                r.name as role_name,
                r.description as role_description,
                ufr.assigned_at
            FROM users u
            JOIN user_facility_roles ufr ON u.id = ufr.user_id
            JOIN facilities f ON ufr.facility_id = f.id
            JOIN roles r ON ufr.role_id = r.id
            WHERE r.name IN ('admin', 'super_admin', 'facility_admin')
            ORDER BY f.name, u.fullname, u.username
        `;
        
        const [admins] = await connection.execute(adminsQuery, []);
        
        // Csoportosítás intézményenként
        const facilityMap = new Map();
        
        for (const admin of admins) {
            if (!facilityMap.has(admin.facility_id)) {
                const facilityGroup = {
                    facility: {
                        id: admin.facility_id,
                        name: admin.facility_name
                    },
                    admins: []
                };
                facilityMap.set(admin.facility_id, facilityGroup);
                adminsByFacility.push(facilityGroup);
            }
            
            facilityMap.get(admin.facility_id).admins.push(admin);
        }
        
        // Lekérjük az összes intézményt és szerepkört
        const [facilityRows] = await connection.execute('SELECT id, name FROM facilities ORDER BY name');
        facilities = facilityRows;
        const [roleRows] = await connection.execute('SELECT id, name, description FROM roles WHERE name IN ("admin", "super_admin", "facility_admin") ORDER BY name');
        roles = roleRows;
        
        // Lekérjük az összes felhasználót a dropdown-hoz
        const [usersRows] = await connection.execute('SELECT id, username, email, fullname FROM users WHERE active = 1 ORDER BY fullname, username');
        allUsers = usersRows;

    } catch (error) {
        logger.error('Hiba az adminisztrátorok lekérdezésekor:', { errorMessage: error.message });
    } finally {
        if (connection) connection.release();
    }

    res.render('admin/admins', {
        title: 'Adminisztrátorok',
        current: 'admins',
        username: req.user ? req.user.username : 'Admin',
        csrfToken: req.csrfToken ? req.csrfToken() : '',
        adminsByFacility,
        facilities,
        roles,
        allUsers
    });
};

exports.renderSettingsPage = async (req, res) => {
    const keys = [
        'booking_max_days', 'booking_min_notice', 'booking_cancel_limit',
        'notify_email', 'booking_notif', 'cancel_notif',
        'payment_provider', 'payment_email',
        'maintenance_mode', 'debug_mode',
        'enable_logging', 'log_level',
        'enable_credit_refunds'
    ];
    const settings = await systemSettings.getMany(keys);

    // Lekérdezzük az adminisztrátorokat intézményenként
    let connection;
    let adminsByFacility = [];
    let facilities = [];
    let roles = [];
    let allUsers = [];
    let globalRolesRows = [];

    try {
        connection = await pool.getConnection();

        // Intézmények lekérdezése
        const [facilityRows] = await connection.execute(
            'SELECT id, name, slug FROM facilities ORDER BY name ASC'
        );
        facilities = facilityRows;

        // Szerepkörök lekérdezése (admin jogosultságokkal)
        const [roleRows] = await connection.execute(
            'SELECT id, name, description FROM roles WHERE name IN ("superadmin", "admin", "facility_manager", "editor", "receptionist", "Irodavezető") ORDER BY name ASC'
        );
        roles = roleRows;

        // Adminisztrátorok lekérdezése intézményenként
        const [adminRows] = await connection.execute(`
            SELECT 
                u.id as user_id,
                u.username,
                u.fullname,
                u.email,
                f.id as facility_id,
                f.name as facility_name,
                r.id as role_id,
                r.name as role_name,
                r.description as role_description,
                ufr.assigned_at
            FROM user_facility_roles ufr
            JOIN users u ON ufr.user_id = u.id
            JOIN facilities f ON ufr.facility_id = f.id
            JOIN roles r ON ufr.role_id = r.id
            WHERE r.name IN ('superadmin', 'admin', 'facility_manager', 'editor', 'receptionist', 'Irodavezető')
            ORDER BY f.name ASC, u.fullname ASC
        `);

        // Csoportosítás intézményenként
        adminsByFacility = facilities.map(facility => ({
            facility: facility,
            admins: adminRows.filter(admin => admin.facility_id === facility.id)
        }));

        // Lekérjük az összes felhasználót a dropdown-hoz
        const [usersRows] = await connection.execute('SELECT id, username, email, fullname FROM users WHERE is_active = 1 ORDER BY fullname, username');
        allUsers = usersRows;

        // Lekérjük a globális szerepkörök hozzárendeléseit is
        const [globalRoleResults] = await connection.execute(`
            SELECT 
                u.id as user_id,
                u.username,
                u.fullname,
                u.email,
                r.id as role_id,
                r.name as role_name,
                r.description as role_description,
                ur.assigned_at
            FROM user_roles ur
            JOIN users u ON ur.user_id = u.id
            JOIN roles r ON ur.role_id = r.id
            ORDER BY u.fullname ASC, r.name ASC
        `);
        
        // Assign to the variable that gets passed to template
        globalRolesRows = globalRoleResults;

    } catch (error) {
        logger.error('Hiba az adminisztrátorok lekérdezésekor:', { errorMessage: error.message });
    } finally {
        if (connection) connection.release();
    }

    res.render('admin/settings', {
        title: 'Beállítások',
        current: 'settings',
        username: req.user ? req.user.username : 'Admin',
        csrfToken: req.csrfToken ? req.csrfToken() : '',
        settings,
        adminsByFacility,
        facilities,
        roles,
        allUsers,
        globalRoles: globalRolesRows
    });
};

// Foglalási szabályok mentése
exports.updateBookingRules = async (req, res) => {
    const { max_days, min_notice, cancel_limit } = req.body;
    const errors = [];
    if (!max_days || isNaN(max_days) || max_days < 1 || max_days > 365) errors.push('Max. napok 1-365 között!');
    if (!min_notice || isNaN(min_notice) || min_notice < 0 || min_notice > 168) errors.push('Minimum előzetes idő 0-168 óra!');
    if (!cancel_limit || isNaN(cancel_limit) || cancel_limit < 0 || cancel_limit > 168) errors.push('Lemondási határidő 0-168 óra!');

    if (errors.length) {
        errors.forEach(e => req.flash('error_msg', e));
        return res.redirect('/admin/settings');
    }
    try {
        await systemSettings.set('booking_max_days', max_days, 'Foglalható napok előre');
        await systemSettings.set('booking_min_notice', min_notice, 'Minimum előzetes idő (óra)');
        await systemSettings.set('booking_cancel_limit', cancel_limit, 'Lemondási határidő (óra)');
        req.flash('success_msg', 'Foglalási szabályok sikeresen mentve!');
    } catch (e) {
        req.flash('error_msg', 'Hiba történt a mentés során!');
    }
    res.redirect('/admin/settings');
};

// Értesítések mentése
exports.updateNotifications = async (req, res) => {
    const { notify_email, booking_notif, cancel_notif } = req.body;
    const errors = [];
    if (!notify_email || !/^[^@]+@[^@]+\.[^@]+$/.test(notify_email)) errors.push('Hibás e-mail cím!');
    // booking_notif, cancel_notif lehet checkbox (on vagy undefined)
    const bookingNotifVal = booking_notif ? '1' : '0';
    const cancelNotifVal = cancel_notif ? '1' : '0';
    if (errors.length) {
        errors.forEach(e => req.flash('error_msg', e));
        return res.redirect('/admin/settings');
    }
    try {
        await systemSettings.set('notify_email', notify_email, 'Értesítési e-mail cím');
        await systemSettings.set('booking_notif', bookingNotifVal, 'Foglalás visszaigazolás e-mail');
        await systemSettings.set('cancel_notif', cancelNotifVal, 'Lemondásról értesítés e-mail');
        req.flash('success_msg', 'Értesítési beállítások sikeresen mentve!');
    } catch (e) {
        req.flash('error_msg', 'Hiba történt a mentés során!');
    }
    res.redirect('/admin/settings');
};

// Fizetési beállítások mentése
exports.updatePaymentSettings = async (req, res) => {
    const { payment_provider, payment_email } = req.body;
    const errors = [];
    if (!payment_provider) errors.push('Fizetési szolgáltató kötelező!');
    if (!payment_email || !/^[^@]+@[^@]+\.[^@]+$/.test(payment_email)) errors.push('Hibás számlázási e-mail!');
    if (errors.length) {
        errors.forEach(e => req.flash('error_msg', e));
        return res.redirect('/admin/settings');
    }
    try {
        await systemSettings.set('payment_provider', payment_provider, 'Fizetési szolgáltató');
        await systemSettings.set('payment_email', payment_email, 'Számlázási e-mail');
        req.flash('success_msg', 'Fizetési beállítások sikeresen mentve!');
    } catch (e) {
        req.flash('error_msg', 'Hiba történt a mentés során!');
    }
    res.redirect('/admin/settings');
};

// Rendszer beállítások mentése
exports.updateSystemSettings = async (req, res) => {
    const { maintenance_mode, debug_mode } = req.body;
    // maintenance_mode: 'on' vagy 'off', debug_mode: 'on' vagy undefined
    const maintVal = maintenance_mode === 'on' ? 'on' : 'off';
    const debugVal = debug_mode ? 'on' : 'off';
    try {
        await systemSettings.set('maintenance_mode', maintVal, 'Karbantartási mód');
        await systemSettings.set('debug_mode', debugVal, 'Debug mód');
        req.flash('success_msg', 'Rendszer beállítások sikeresen mentve!');
    } catch (e) {
        req.flash('error_msg', 'Hiba történt a mentés során!');
    }
    res.redirect('/admin/settings');
};



// === ÁTHELYEZETT FUNKCIÓ ===
// Ez a funkció korábban a facilityController.js-ben volt.
// A jobb szervezettség érdekében áthelyeztük ide, mert a beállítások oldal logikájához tartozik.
exports.updateFacilityFromSettings = async (req, res, next) => {
    const { defaultFacilityId } = req.body;
    try {
        await systemSettings.updateSetting('defaultFacilityId', defaultFacilityId);
        
        audit.log(req.user.id, 'update', 'system_settings', 'defaultFacilityId', `Alapértelmezett létesítmény módosítva erre: ${defaultFacilityId}`, req.ip);

        req.flash('success_msg', 'Alapértelmezett létesítmény sikeresen beállítva.');
        res.redirect('/admin/settings');
    } catch (error) {
        logger.error(`Hiba az alapértelmezett létesítmény beállításakor: ${error.message}`);
        next(error);
    }
};


// Logolás beállítások mentése
exports.updateLoggingSettings = async (req, res) => {
    const { enable_logging, log_level } = req.body;
    // enable_logging: 'on' vagy undefined, log_level: info/warning/error/debug
    const enableVal = enable_logging ? '1' : '0';
    const logLevelVal = log_level || 'info';
    try {
        await systemSettings.set('enable_logging', enableVal, 'Rendszeresemények naplózása');
        await systemSettings.set('log_level', logLevelVal, 'Logolás szintje');
        req.flash('success_msg', 'Logolás beállítások sikeresen mentve!');
    } catch (e) {
        req.flash('error_msg', 'Hiba történt a mentés során!');
    }
    res.redirect('/admin/settings');
};

// =================================================================
// === ADMINISZTRÁTOR KEZELÉS ===
// =================================================================

// Adminisztrátor hozzáadása intézményhez szerepkörrel
exports.addAdministrator = async (req, res) => {
    const connection = await pool.getConnection();
    
    try {
        await connection.beginTransaction();
        
        const { user_id, facility_id, role_id } = req.body;
        
        // Validáció
        if (!user_id || !facility_id || !role_id) {
            await connection.rollback();
            req.flash('error', 'Minden mező kitöltése kötelező.');
            return res.redirect('/admin/settings');
        }
        
        // Felhasználó adatainak lekérése
        const [userRows] = await connection.execute(
            'SELECT id, username, email FROM users WHERE id = ? AND is_active = 1',
            [user_id]
        );
        
        if (userRows.length === 0) {
            await connection.rollback();
            req.flash('error', 'A kiválasztott felhasználó nem található vagy nem aktív.');
            return res.redirect('/admin/settings');
        }
        
        const user = userRows[0];
        
        // Ellenőrizzük, hogy már van-e ilyen szerepkör hozzárendelve
        const [existingRows] = await connection.execute(
            'SELECT user_id FROM user_facility_roles WHERE user_id = ? AND facility_id = ? AND role_id = ?',
            [user.id, facility_id, role_id]
        );
        
        if (existingRows.length > 0) {
            await connection.rollback();
            req.flash('error', 'Ez a felhasználó már rendelkezik ezzel a szerepkörrel ezen az intézményen.');
            return res.redirect('/admin/settings');
        }
        
        // Szerepkör hozzáadása
        await connection.execute(
            'INSERT INTO user_facility_roles (user_id, facility_id, role_id, assigned_at) VALUES (?, ?, ?, NOW())',
            [user.id, facility_id, role_id]
        );
        
        // Audit log
        await auditLog({
            userId: req.user.id,
            ip: req.ip,
            actionType: 'ADMIN_ROLE_ASSIGNED',
            targetType: 'user_facility_role',
            targetId: user.id,
            details: {
                assignedUserId: user.id,
                assignedUserEmail: user.email,
                facilityId: facility_id,
                roleId: role_id,
                assignedBy: req.user.id
            }
        });

        await connection.commit();
        req.flash('success', `Adminisztrátor szerepkör sikeresen hozzárendelve: ${user.email}`);
        
    } catch (error) {
        await connection.rollback();
        logger.error('Hiba az adminisztrátor hozzáadásakor:', { errorMessage: error.message });
        req.flash('error', 'Hiba történt az adminisztrátor hozzáadásakor.');
    } finally {
        connection.release();
    }
    
    res.redirect('/admin/settings');
};

// Adminisztrátor eltávolítása intézményből
exports.removeAdministrator = async (req, res) => {
    const { user_id, facility_id, role_id } = req.body;
    let connection;
    
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        
        // Lekérdezzük a felhasználó adatait az audit loghoz
        const [userRows] = await connection.execute(
            'SELECT username, fullname, email FROM users WHERE id = ?',
            [user_id]
        );
        
        if (userRows.length === 0) {
            req.flash('error', 'Nem található felhasználó.');
            return res.redirect('/admin/settings');
        }
        
        const user = userRows[0];
        
        // Eltávolítjuk a szerepkört
        const [result] = await connection.execute(
            'DELETE FROM user_facility_roles WHERE user_id = ? AND facility_id = ? AND role_id = ?',
            [user_id, facility_id, role_id]
        );
        
        if (result.affectedRows === 0) {
            req.flash('error', 'Nem található ilyen szerepkör hozzárendelés.');
            return res.redirect('/admin/settings');
        }
        
        await connection.commit();
        
        // Audit log
        await auditLog({
            userId: req.user.id,
            ip: req.ip,
            actionType: 'ADMIN_ROLE_REMOVED',
            targetType: 'user_facility_role',
            targetId: user_id,
            details: {
                removedUserId: user_id,
                removedUserEmail: user.email,
                removedUserName: user.fullname,
                facilityId: facility_id,
                roleId: role_id,
                removedBy: req.user.username || req.user.email,
                removedByName: `${req.user.first_name || ''} ${req.user.last_name || ''}`.trim()
            }
        });
        
        req.flash('success', `Adminisztrátori szerepkör sikeresen eltávolítva: ${user.fullname || user.username} (${user.email})`);
        
    } catch (error) {
        if (connection) await connection.rollback();
        logger.error('Hiba az adminisztrátor eltávolításakor:', { errorMessage: error.message });
        req.flash('error', 'Hiba történt az adminisztrátor eltávolításakor.');
    } finally {
        if (connection) connection.release();
    }
    
    res.redirect('/admin/settings');
};

// Kredit beállítások mentése
exports.updateCreditSettings = async (req, res) => {
    const { enable_credit_refunds } = req.body;
    
    try {
        await systemSettings.set('enable_credit_refunds', enable_credit_refunds === 'on' ? 'true' : 'false', 'Kredit visszatérítések engedélyezése');
        req.flash('success_msg', 'Kredit beállítások sikeresen mentve!');
    } catch (e) {
        req.flash('error_msg', 'Hiba történt a mentés során!');
        logger.error('Hiba a kredit beállítások mentésekor:', e);
    }
    
    res.redirect('/admin/settings');
};