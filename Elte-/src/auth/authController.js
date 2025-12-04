// =======================================================
// Fájl: src/auth/authController.js (Javított és kommentezett verzió)
// Cél: A CSRF tokenek átadása a nézeteknek (EJS sablonoknak),
//      hogy a formok beküldése sikeres legyen.
// =======================================================

// Alapvető modulok
const bcrypt = require('bcryptjs');
const validator = require('validator');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const pool = require('../../config/db'); 
const logger = require('../../config/logger');
const { SALT_ROUNDS } = require('../../config/constants');
const passport = require('passport');
const { auditLog } = require('../../utils/auditLogger');

// --- Segédfüggvények (E-mail küldés) ---
// Ezek a függvényeid jól működnek, változatlanul hagyjuk őket.
async function sendDevelopmentEmail(options) {
    try {
        let testAccount = await nodemailer.createTestAccount();
        let transporter = nodemailer.createTransport({
            host: "smtp.ethereal.email",
            port: 587,
            secure: false,
            auth: {
                user: testAccount.user,
                pass: testAccount.pass,
            },
            tls: { rejectUnauthorized: false }
        });
        const mailDefaults = {
            from: `"ELTE Sport Kft. Teszt" <${process.env.MAIL_SENDER_ADDRESS || 'noreply@example.com'}>`,
        };
        let info = await transporter.sendMail({ ...mailDefaults, ...options });
        const previewUrl = nodemailer.getTestMessageUrl(info);
        logger.info(`[Fejlesztői Email] Elküldve. Címzett: ${options.to}`, { previewUrl });
        
        if (process.env.NODE_ENV === 'development' && info) {
            console.log(`--------------------------------------------------------------------`);
            console.log(`[ETHEREAL DEV EMAIL PREVIEW URL]: ${previewUrl}`);
            console.log(`--------------------------------------------------------------------`);
        }
        
        return { success: true, previewUrl };
    } catch (error) {
        logger.error('Hiba a fejlesztői Ethereal email küldésekor.', { errorMessage: error.message });
        return { success: false, error };
    }
}

async function sendPasswordResetEmail(email, username, token, req) {
    const resetLink = `${req.protocol}://${req.get('host')}/jelszo-visszaallitas?token=${token}`;
    const mailOptions = {
        to: email,
        subject: "Elfelejtett jelszó visszaállítása (ELTE Sport)",
        text: `Kedves ${username || 'Felhasználó'}!\n\nKattintson az alábbi linkre a jelszó visszaállításához (a link 1 órán át érvényes):\n${resetLink}\n\nÜdvözlettel,\nAz ELTE Sport Csapata`,
        html: `<p>Kedves ${username || 'Felhasználó'}!</p><p>Kattintson <a href="${resetLink}">erre a linkre</a> a jelszó visszaállításához (a link 1 órán át érvényes).</p><p>Üdvözlettel,<br>Az ELTE Sport Csapata</p>`
    };
    return sendDevelopmentEmail(mailOptions);
}


// --- Regisztráció ---
const showRegistrationForm = (request, response) => {
    logger.debug('Regisztrációs oldal megjelenítése kérés.');
    response.render('regisztracio/regisztracio', {
        title: 'Regisztráció',
        currentPage: 'regisztracio',
        formData: {},
        // FONTOS JAVÍTÁS: Átadjuk a CSRF tokent a nézetnek.
        // Enélkül a form beküldésekor a szerver hibát dobna.
        csrfToken: request.csrfToken()
    });
};

const handleRegistration = async (request, response, next) => {
    const { username, fullname, email, password, password_confirm, terms } = request.body;
    logger.info('Regisztrációs kísérlet.', { username, email });

    const errors = [];
    if (!username || !email || !password || !password_confirm) { errors.push('Minden csillaggal jelölt mező kitöltése kötelező!'); }
    if (!terms || terms !== 'accepted') { errors.push('Az ÁSZF és Adatvédelmi tájékoztató elfogadása kötelező!'); }
    if (email && !validator.isEmail(email)) { errors.push('Érvénytelen email cím formátum!'); }
    const usernameRegex = /^[a-zA-Z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ_-]{3,50}$/;
    if (username && !usernameRegex.test(username)) { errors.push('A felhasználónév csak betűket (ékezetes is), számokat, _ és - jelet tartalmazhat (3-50 karakter)!'); }
    if (password !== password_confirm) { errors.push('A két jelszó nem egyezik!'); }
    if (password && password.length < 8) { errors.push('A jelszónak legalább 8 karakter hosszúnak kell lennie!'); }
    
    if (errors.length > 0) {
        errors.forEach(err => request.flash('error', err));
        return response.status(400).render('regisztracio/regisztracio', {
            title: 'Regisztráció', currentPage: 'regisztracio',
            formData: request.body,
            // Hiba esetén is át kell adni a tokent, hogy az újrapróbálkozás működjön.
            csrfToken: request.csrfToken()
        });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [existingUsers] = await connection.execute('SELECT id FROM users WHERE username = ? OR email = ? LIMIT 1', [username, email]);
        if (existingUsers.length > 0) {
            await auditLog({
                ip: request.ip,
                actionType: 'USER_REGISTER_FAIL',
                details: { username, email, reason: 'Username or email already exists' }
            });
            request.flash('error', 'A megadott felhasználónév vagy email cím már foglalt!');
            return response.status(409).render('regisztracio/regisztracio', {
                title: 'Regisztráció', currentPage: 'regisztracio',
                formData: request.body,
                csrfToken: request.csrfToken()
            });
        }

        const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
        
        // Tranzakció kezdése
        await connection.beginTransaction();
        
        // Felhasználó létrehozása
        const [insertResult] = await connection.execute(
            'INSERT INTO users (username, fullname, email, password_hash, user_group) VALUES (?, ?, ?, ?, ?)', 
            [username, fullname || null, email, hashedPassword, 'Mindenki']
        );
        
        // Alapértelmezett "user" szerepkör hozzáadása (role_id = 5)
        await connection.execute(
            'INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)',
            [insertResult.insertId, 5] // 5 = 'user' szerepkör az adatbázisban
        );
        
        await connection.commit();
        logger.info(`Új felhasználó sikeresen regisztrált alapértelmezett szerepkörrel: ${username}`, { userId: insertResult.insertId });

        await auditLog({
            userId: insertResult.insertId,
            ip: request.ip,
            actionType: 'USER_REGISTER_SUCCESS',
            targetType: 'user',
            targetId: insertResult.insertId
        });

        request.flash('success_msg', 'Sikeres regisztráció! Most már bejelentkezhetsz.');
        response.redirect('/bejelentkezes');

    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                logger.error('Rollback hiba a regisztráció során:', { rollbackError: rollbackError.message });
            }
        }
        logger.error('Regisztrációs hiba (DB).', { errorMessage: error.message });
        next(error);
    } finally {
        if (connection) { await connection.release(); }
    }
};


// --- Bejelentkezés ---
const showLoginForm = (request, response) => {
    logger.debug('Bejelentkezési oldal megjelenítése kérés.');
    response.render('regisztracio/bejelentkezes', {
        title: 'Bejelentkezés', 
        currentPage: 'bejelentkezes',
        // FONTOS JAVÍTÁS: Átadjuk a CSRF tokent a nézetnek.
        csrfToken: request.csrfToken()
    });
};

const handleLogin = async (req, res, next) => {
    passport.authenticate('local', async (err, user, info) => {
        if (err) { return next(err); }
        if (!user) {
            await auditLog({
                ip: req.ip,
                actionType: 'USER_LOGIN_FAIL',
                details: { username: req.body.username, reason: info.message }
            });
            req.flash('error_msg', info.message || 'Hiba a bejelentkezés során.');
            return res.redirect('/bejelentkezes');
        }
        
        req.logIn(user, async (err) => {
            if (err) { return next(err); }
            
            const globalRoles = user.roles || [];
            const facilityRoles = user.facilityRoles || [];
            
            await auditLog({
                userId: user.id,
                ip: req.ip,
                actionType: 'USER_LOGIN_SUCCESS',
                targetType: 'user',
                targetId: user.id
            });

            logger.info(`Sikeres bejelentkezés: User #${user.id} (${user.username}), Globális szerepkörök: [${globalRoles.join(', ')}]`);
            
            let redirectUrl = '/profil'; // Alapértelmezett átirányítás

            if (globalRoles.includes('superadmin') || globalRoles.includes('admin') || globalRoles.includes('Ügyvezető')) {
                redirectUrl = '/admin';
            } 
            else if (facilityRoles.some(fr => fr.role === 'Irodavezető')) {
                redirectUrl = '/admin';
            } 
            else if (globalRoles.includes('receptionist')) {
                redirectUrl = '/reception';
            }
            
            req.flash('success_msg', `Üdvözlünk újra, ${user.fullname || user.username}!`);
            return res.redirect(redirectUrl);
        });
    })(req, res, next);
};


// --- Kijelentkezés ---
const handleLogout = (req, res, next) => {
    const user = req.user;
    req.logout(async (err) => {
        if (err) { return next(err); }
        
        if (user) {
            await auditLog({
                userId: user.id,
                ip: req.ip,
                actionType: 'USER_LOGOUT_SUCCESS',
                targetType: 'user',
                targetId: user.id
            });
        }

        req.flash('success_msg', 'Sikeresen kijelentkeztél.');
        res.redirect('/bejelentkezes');
    });
};


// --- Jelszó-visszaállítás ---
const showForgotPasswordForm = (request, response) => {
    response.render('regisztracio/elfelejtett-jelszo', {
        title: 'Elfelejtett Jelszó', currentPage: 'elfelejtett-jelszo',
        // FONTOS JAVÍTÁS: Átadjuk a CSRF tokent a nézetnek.
        csrfToken: request.csrfToken()
    });
};

const handleForgotPassword = async (request, response, next) => {
    const { email } = request.body;
    logger.info('Elfelejtett jelszó kérelem érkezett.', { email, context: 'AuthController:handleForgotPassword' });
    
    if (!request.body) {
        logger.error("request.body undefined a /elfelejtett-jelszo POST útvonalon.", { context: 'AuthController:handleForgotPassword' });
        request.flash('error', 'Szerverhiba történt.');
        return response.status(500).redirect('/elfelejtett-jelszo');
    }

    if (!email || !validator.isEmail(email)) {
       logger.warn('Érvénytelen e-mail cím az elfelejtett jelszó kérésnél.', { emailProvided: email, context: 'AuthController:handleForgotPassword' });
       request.flash('error', 'Kérjük, érvényes email címet adjon meg!');
       return response.status(400).redirect('/elfelejtett-jelszo');
    }

    let messageToUser = `Ha létezik fiók ezzel az email címmel (${email}), emailt küldtünk a jelszó visszaállítási utasításokkal. Ellenőrizze a SPAM mappát is!`;
    let connection;
    try {
        connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT id, username FROM users WHERE email = ? LIMIT 1', [email]);

        if (users.length > 0) {
            const user = users[0];
            const token = crypto.randomBytes(32).toString('hex');
            const expiresAt = new Date(Date.now() + 3600000); 

            await connection.beginTransaction();
            try {
                await connection.execute('DELETE FROM password_resets WHERE user_id = ?', [user.id]);
                await connection.execute('INSERT INTO password_resets (user_id, token, expires_at) VALUES (?, ?, ?)', [user.id, token, expiresAt]);
                await connection.commit();
                logger.info(`Jelszó visszaállító token generálva és adatbázisba mentve.`, { userId: user.id, email, context: 'AuthController:handleForgotPassword' });

                await auditLog({
                    userId: user.id,
                    ip: request.ip,
                    actionType: 'PASSWORD_RESET_REQUEST',
                    targetType: 'user',
                    targetId: user.id
                });

                const emailResult = await sendPasswordResetEmail(email, user.username, token, request);
                if (emailResult.success && emailResult.previewUrl && process.env.NODE_ENV === 'development') {
                    messageToUser += ` (Fejlesztői infó: Ethereal link a konzolon.)`;
                } else if (!emailResult.success) {
                    logger.error("Hiba a jelszó-visszaállító e-mail küldésekor (de a token mentve).", { email, userId: user.id, error: emailResult.error, context: 'AuthController:handleForgotPassword' });
                }
            } catch (dbError) {
                if (connection.connection._fatalError) { 
                    logger.error('Adatbázis kapcsolat elveszett a tranzakció közben (handleForgotPassword).', { errorMessage: dbError.message, context: 'AuthController:handleForgotPassword' }); 
                } else { 
                    await connection.rollback(); 
                }
                logger.error("DB hiba a jelszó reset token mentésekor.", { errorMessage: dbError.message, stack: dbError.stack, email, userId: user.id, context: 'AuthController:handleForgotPassword' });
                throw dbError;
            }
        } else {
            logger.info(`Elfelejtett jelszó kérés: Email cím nem található az adatbázisban.`, { email, context: 'AuthController:handleForgotPassword' });
        }
        request.flash('info', messageToUser);
        response.redirect(`/elfelejtett-jelszo`);

    } catch (error) {
        logger.error('Hiba az elfelejtett jelszó folyamatban.', { errorMessage: error.message, stack: error.stack, email, context: 'AuthController:handleForgotPassword' });
        request.flash('error', 'Hiba történt a jelszó-visszaállítási kérelem feldolgozása közben.');
        return response.redirect('/elfelejtett-jelszo');
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (handleForgotPassword).", { errorMessage: e.message, context: 'AuthController:handleForgotPassword' }); } }
    }
};

const showResetPasswordForm = async (request, response, next) => {
    const token = request.query.token;
    logger.debug('Jelszó visszaállító oldal megjelenítése kérés.', { token, context: 'AuthController:showResetPasswordForm' });
    
    if (!token) {
        logger.warn('Hiányzó token a jelszó visszaállító oldal kérésénél.', { context: 'AuthController:showResetPasswordForm' });
        request.flash('error', 'Hiányzó vagy érvénytelen visszaállító link.');
        return response.status(400).redirect('/bejelentkezes');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [resetRequests] = await connection.execute(
            'SELECT user_id, expires_at FROM password_resets WHERE token = ? LIMIT 1', [token]
        );

        if (resetRequests.length > 0 && new Date(resetRequests[0].expires_at) > new Date()) {
            logger.debug('Érvényes jelszó visszaállító token, oldal renderelése.', { token, userId: resetRequests[0].user_id, context: 'AuthController:showResetPasswordForm' });
            response.render('regisztracio/jelszo-visszaallitas', {
                title: 'Új Jelszó Beállítása', 
                token: token,
                // FONTOS JAVÍTÁS: Átadjuk a CSRF tokent a nézetnek.
                csrfToken: request.csrfToken()
            });
        } else {
            logger.warn('Érvénytelen vagy lejárt jelszó visszaállító token kísérlet.', { token, dbResult: resetRequests, context: 'AuthController:showResetPasswordForm' });
            request.flash('error', 'A jelszó visszaállító link érvénytelen vagy lejárt. Kérj újat!');
            response.status(400).redirect('/elfelejtett-jelszo');
        }
    } catch (error) {
        logger.error('Hiba a jelszó visszaállító token ellenőrzésekor.', { errorMessage: error.message, stack: error.stack, token, context: 'AuthController:showResetPasswordForm' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (showResetPasswordForm).", { errorMessage: e.message, context: 'AuthController:showResetPasswordForm' }); } }
    }
};

const handleResetPassword = async (request, response, next) => {
    const { token, password, password_confirm } = request.body;
    logger.info('Jelszó visszaállítási kérelem feldolgozása (POST).', { tokenProvided: !!token, context: 'AuthController:handleResetPassword' });
    
    if (!request.body) { 
        logger.error("request.body undefined a /jelszo-visszaallitas POST útvonalon.", { context: 'AuthController:handleResetPassword' });
        return next(new Error('Szerverhiba: Hiányzó kérés törzs.')); 
    }

    const errors = [];
    if (!token) { errors.push('Hiányzó visszaállító token.'); }
    if (!password || !password_confirm) { errors.push('Mindkét jelszó mező kitöltése kötelező.'); }
    if (password !== password_confirm) { errors.push('A két új jelszó nem egyezik.'); }
    if (password && password.length < 8) { errors.push('Az új jelszó túl rövid (min 8 karakter).'); }

    if (errors.length > 0) {
        logger.warn('Jelszó visszaállítási validációs hiba.', { errors, token, context: 'AuthController:handleResetPassword' });
        errors.forEach(err => request.flash('error', err));
         return response.status(400).render('regisztracio/jelszo-visszaallitas', {
             title: 'Új Jelszó Beállítása', 
             token: token,
             csrfToken: request.csrfToken()
         });
    }

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();
        logger.debug('Tranzakció indítva (jelszó reset POST).', { context: 'AuthController:handleResetPassword' });

        try {
            const [resetRequests] = await connection.execute(
                'SELECT user_id, expires_at FROM password_resets WHERE token = ? LIMIT 1 FOR UPDATE', [token]
            );

            if (resetRequests.length === 0 || new Date(resetRequests[0].expires_at) <= new Date()) {
                await connection.rollback();
                logger.warn('Jelszó visszaállítási kísérlet érvénytelen/lejárt tokennel (POST).', { token, context: 'AuthController:handleResetPassword' });
                request.flash('error', 'A jelszó visszaállító link érvénytelen vagy lejárt. Kérj újat!');
                return response.status(400).redirect('/elfelejtett-jelszo');
            }

            const userId = resetRequests[0].user_id;
            const newHashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

            const [updateResult] = await connection.execute(
                'UPDATE users SET password_hash = ? WHERE id = ?', [newHashedPassword, userId]
            );
            if (updateResult.affectedRows === 0) {
                await connection.rollback();
                logger.error(`Felhasználó (ID: ${userId}) nem található a jelszófrissítéshez (handleResetPassword).`, { context: 'AuthController:handleResetPassword' });
                request.flash('error', 'Hiba történt a jelszó frissítésekor. Kérjük, próbálja újra.');
                return response.status(500).redirect('/elfelejtett-jelszo');
            }

            await connection.execute('DELETE FROM password_resets WHERE token = ?', [token]);
            await connection.commit();
            logger.info(`Jelszó sikeresen visszaállítva (token alapján).`, { userId, context: 'AuthController:handleResetPassword' });

            await auditLog({
                userId: userId,
                ip: request.ip,
                actionType: 'PASSWORD_RESET_SUCCESS',
                targetType: 'user',
                targetId: userId
            });

            request.flash('success', 'Jelszó sikeresen visszaállítva! Most már bejelentkezhet az új jelszóval.');
            response.redirect('/bejelentkezes');

        } catch (transactionError) {
            await connection.rollback();
            logger.error('Hiba a jelszó-visszaállítási tranzakción belül.', { errorMessage: transactionError.message, stack: transactionError.stack, token, context: 'AuthController:handleResetPassword' });
            request.flash('error', 'Váratlan hiba történt a jelszó visszaállítása közben. Kérjük, próbálja újra.');
            response.status(500).redirect('/elfelejtett-jelszo');
        }
    } catch (error) {
        logger.error('Hiba a jelszó visszaállítása során (POST).', { errorMessage: error.message, stack: error.stack, token, context: 'AuthController:handleResetPassword' });
        next(error);
    } finally {
        if (connection) { try { await connection.release(); } catch (e) { logger.error("DB connection release error (handleResetPassword).", { errorMessage: e.message, context: 'AuthController:handleResetPassword' }); } }
    }
};

const handleProfilePasswordChange = async (request, response, next) => {
    const userId = request.session.userId;
    logger.info('Profil oldali jelszómódosítási kérelem.', { userId, context: 'AuthController:handleProfilePasswordChange' });

    if (!userId) { 
        logger.warn('Jelszómódosítási kísérlet bejelentkezés nélkül.', { context: 'AuthController:handleProfilePasswordChange' });
        request.flash('error', 'A jelszómódosításhoz bejelentkezés szükséges.');
        return response.redirect('/bejelentkezes');
    }

    const { current_password, new_password, new_password_confirm } = request.body;

    if (!current_password || !new_password || !new_password_confirm) {
        request.flash('error', 'Minden mező kitöltése kötelező!');
        return response.redirect('/profil/jelszo-modositas');
    }
    if (new_password.length < 8) {
        request.flash('error', 'Az új jelszónak legalább 8 karakter hosszúnak kell lennie!');
        return response.redirect('/profil/jelszo-modositas');
    }
    if (new_password !== new_password_confirm) {
        request.flash('error', 'Az új jelszavak nem egyeznek!');
        return response.redirect('/profil/jelszo-modositas');
    }

    let connection;
    try {
        connection = await pool.getConnection();
        const [users] = await connection.execute('SELECT password_hash FROM users WHERE id = ?', [userId]);
        if (users.length === 0) {
            logger.error("Nem található felhasználó a session ID alapján profil jelszómódosításkor.", { userId, context: 'AuthController:handleProfilePasswordChange' });
            request.flash('error', 'Hiba történt, kérjük, próbálja újra. (Felhasználó nem található)');
            return response.redirect('/profil/jelszo-modositas');
        }
        const user = users[0];
        const isMatch = await bcrypt.compare(current_password, user.password_hash);
        if (!isMatch) {
            logger.warn('Helytelen jelenlegi jelszó profil jelszómódosításkor.', { userId, context: 'AuthController:handleProfilePasswordChange' });
            request.flash('error', 'A jelenlegi jelszó helytelen!');
            return response.redirect('/profil/jelszo-modositas');
        }

        const newHashedPassword = await bcrypt.hash(new_password, SALT_ROUNDS);
        await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [newHashedPassword, userId]);
        
        await auditLog({
            userId: userId,
            ip: request.ip,
            actionType: 'PASSWORD_CHANGE_SUCCESS',
            targetType: 'user',
            targetId: userId
        });

        logger.info(`Felhasználó (ID: ${userId}) jelszava sikeresen módosítva a profil oldalon.`, { context: 'AuthController:handleProfilePasswordChange' });
        
        request.flash('success', 'Jelszó sikeresen módosítva! Kérjük, jelentkezzen be újra az új jelszóval.');
        
        request.session.destroy(err => {
            if (err) {
                logger.error("Session törlési hiba jelszómódosítás után (profil).", { errorMessage: err.message, stack: err.stack, userId, context: 'AuthController:handleProfilePasswordChange' });
            }
            response.clearCookie(process.env.SESSION_COOKIE_NAME || 'connect.sid', { path: '/' });
            response.redirect('/bejelentkezes');
        });

    } catch (error) {
        logger.error("Hiba a profil oldali jelszó módosítása során.", { errorMessage: error.message, stack: error.stack, userId, context: 'AuthController:handleProfilePasswordChange' });
        request.flash('error', 'Hiba történt a jelszó módosítása közben.');
        response.redirect('/profil/jelszo-modositas');
    } finally {
        if (connection) {
            try { await connection.release(); } catch (e) { logger.error("DB connection release error (handleProfilePasswordChange).", { errorMessage: e.message, context: 'AuthController:handleProfilePasswordChange' }); }
        }
    }
};


// --- Exportálás ---
module.exports = {
    showRegistrationForm,
    handleRegistration,
    showLoginForm,
    handleLogin,
    handleLogout,
    showForgotPasswordForm,
    handleForgotPassword,
    showResetPasswordForm,
    handleResetPassword,
    handleProfilePasswordChange,
    sendDevelopmentEmail
};
