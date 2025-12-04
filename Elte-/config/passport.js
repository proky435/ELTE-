// config/passport.js
const LocalStrategy = require('passport-local').Strategy;
const bcrypt = require('bcryptjs');
const pool = require('./db');
const logger = require('./logger');

module.exports = function(passport) {
    passport.use(new LocalStrategy(
        async (username, password, done) => {
            logger.debug('Passport LocalStrategy attempt:', { username });
            let connection;
            try {
                connection = await pool.getConnection();
                
                const [users] = await connection.execute(
                    'SELECT id, username, fullname, password_hash FROM users WHERE username = ?', 
                    [username]
                );

                if (users.length === 0) {
                    return done(null, false, { message: 'Hibás felhasználónév vagy jelszó.' });
                }

                const user = users[0];
                const isMatch = await bcrypt.compare(password, user.password_hash);

                if (isMatch) {
                    const [roles] = await connection.execute(
                        `SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`,
                        [user.id]
                    );
                    
                    const [facilityRoles] = await connection.execute(
                        `SELECT ufr.facility_id, r.name as role FROM roles r JOIN user_facility_roles ufr ON r.id = ufr.role_id WHERE ufr.user_id = ?`,
                        [user.id]
                    );

                    const userProfile = {
                        id: user.id,
                        username: user.username,
                        fullname: user.fullname,
                        roles: roles.map(r => r.name), 
                        facilityRoles: facilityRoles
                    };
                    
                    logger.debug('Login successful, user profile created:', userProfile);
                    return done(null, userProfile);
                } else {
                    return done(null, false, { message: 'Hibás felhasználónév vagy jelszó.' });
                }
            } catch (err) {
                logger.error('Error in Passport LocalStrategy:', err);
                return done(err);
            } finally {
                if (connection) connection.release();
            }
        }
    ));

    passport.serializeUser((user, done) => {
        done(null, user.id);
    });

    passport.deserializeUser(async (id, done) => {
        let connection;
        try {
            connection = await pool.getConnection();
            const [users] = await connection.execute('SELECT id, username, fullname FROM users WHERE id = ?', [id]);
            if (users.length === 0) {
                return done(null, false);
            }

            const user = users[0];
            const [globalRoles] = await connection.execute(`SELECT r.name FROM roles r JOIN user_roles ur ON r.id = ur.role_id WHERE ur.user_id = ?`, [id]);
            const [facilityRoles] = await connection.execute(`SELECT ufr.facility_id, r.name as role FROM roles r JOIN user_facility_roles ufr ON r.id = ufr.role_id WHERE ufr.user_id = ?`, [id]);
            
            user.roles = globalRoles.map(r => r.name);
            user.globalRoles = globalRoles.map(r => r.name); // API kompatibilitás
            user.facilityRoles = facilityRoles;
            
            // Admin jogosultság ellenőrzés
            user.is_admin = user.roles.includes('admin');
            
            // =======================================================
            // === DIAGNOSZTIKAI KIÍRATÁS ===
            // =======================================================
            // Ez a sor minden oldalbetöltéskor kiírja a konzolra a felhasználó adatait.
            logger.info('Bejelentkezett felhasználó adatai (deserializeUser):', { 
                userId: user.id, 
                username: user.username,
                globalRoles: user.globalRoles, 
                facilityRoles: user.facilityRoles 
            });
            // =======================================================
            
            return done(null, user);
        } catch (err) {
            logger.error('Error in Passport deserializeUser:', err);
            return done(err, null);
        } finally {
            if (connection) connection.release();
        }
    });
};
