// config/db.js
const mysql = require('mysql2/promise');
require('dotenv').config(); // .env betöltése itt is, hogy biztosan meglegyenek a változók
const logger = require('./logger'); // Winston logger importálása

// Validate required environment variables, but make password optional
const requiredEnvVars = ['DB_HOST', 'DB_USER', 'DB_DATABASE'];
const missingEnvVars = requiredEnvVars.filter(varName => !process.env[varName]);

if (missingEnvVars.length > 0) {
    logger.error('Missing required environment variables:', { missingVars: missingEnvVars });
    throw new Error(`Missing required environment variables: ${missingEnvVars.join(', ')}`);
}

const dbConfig = {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || '', // Make password optional
    database: process.env.DB_DATABASE,
    waitForConnections: true,
    connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT) || 10, // .env-ből olvassa, vagy 10
    queueLimit: 0,
    timezone: process.env.DB_TIMEZONE || '+00:00', // Ajánlott UTC ('+00:00') használata
    // Additional security settings
    ssl: process.env.DB_SSL === 'true' ? {
        rejectUnauthorized: true
    } : undefined,
    // Connection timeout
    connectTimeout: 10000,
    // Enable prepared statements
    namedPlaceholders: true
};

// Pool létrehozása
let pool;
try {
    pool = mysql.createPool(dbConfig);
    logger.info('Adatbázis kapcsolatkészlet (pool) sikeresen létrehozva.', { context: 'DBConfig' });
} catch (error) {
    logger.error('CRITICAL ERROR: Failed to create database connection pool', { 
        errorMessage: error.message, 
        stack: error.stack,
        dbConfigUsed: { ...dbConfig, password: '***' }, // Jelszót ne logoljunk!
        context: 'DBConfig' 
    });
    throw new Error('Failed to initialize database connection pool');
}

// Test database connection on startup
const testConnection = async () => {
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.ping();
        logger.info('Adatbázis kapcsolat sikeresen létrehozva és tesztelve (ping OK).', { context: 'DBConnectionTest' });
    } catch (error) {
        logger.error('DATABASE CONNECTION TEST FAILED', { 
            errorMessage: error.message, 
            code: error.code, // MySQL hibakód
            context: 'DBConnectionTest' 
        });
        throw new Error('Database connection test failed');
    } finally {
        if (connection) {
            try {
                await connection.release();
            } catch (releaseError) {
                logger.error("Error releasing test connection", { 
                    errorMessage: releaseError.message, 
                    context: 'DBConnectionTest' 
                });
            }
        }
    }
};

// Execute connection test
if (pool) {
    testConnection().catch(error => {
        logger.error('Database initialization failed', { error: error.message });
        process.exit(1); // Exit if database connection fails
    });
} else {
    logger.warn('Az adatbázis kapcsolatkészlet (pool) nem jött létre, a kapcsolat tesztelése kihagyva.', { context: 'DBConnectionTest' });
}

// Pool exportálása, hogy máshol is használhassuk
module.exports = pool;
