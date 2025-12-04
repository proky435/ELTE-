// config/logger.js
const winston = require('winston');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

// Log directory path relative to project root
const logDir = path.join(__dirname, '..', 'logs');

// Ensure log directory exists
if (!fs.existsSync(logDir)) {
    try {
        fs.mkdirSync(logDir, { recursive: true });
    } catch (err) {
        console.error('Error creating "logs" directory:', err);
        process.exit(1); // Exit if we can't create log directory
    }
}

// Log levels (npm levels: error, warn, info, http, verbose, debug, silly)
const levels = {
    error: 0,
    warn: 1,
    info: 2,
    http: 3,
    verbose: 4,
    debug: 5,
    silly: 6
};

// Colors for console output
const colors = {
    error: 'red',
    warn: 'yellow',
    info: 'green',
    http: 'magenta',
    debug: 'blue',
    silly: 'grey'
};
winston.addColors(colors);

// Log format definition
const logFormat = winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
    winston.format.errors({ stack: true }),
    winston.format.splat(),
    winston.format.json(), // Add JSON format for better parsing
    winston.format.printf(info => {
        const { timestamp, level, message, context, stack, ...meta } = info;
        let logMessage = `${timestamp} [${level}]`;
        
        if (context) {
            logMessage += ` [${context}]`;
        }
        
        logMessage += `: ${message}`;
        
        // Add metadata if present
        if (Object.keys(meta).length > 0) {
            logMessage += ` ${JSON.stringify(meta)}`;
        }
        
        // Add stack trace for errors
        if (stack) {
            logMessage += `\n${stack}`;
        }
        
        return logMessage;
    })
);

// Console transport format (with colors)
const consoleFormat = winston.format.combine(
    winston.format.colorize(),
    logFormat
);

// Create logger
const logger = winston.createLogger({
    levels,
    format: logFormat,
    defaultMeta: { 
        service: 'elte-sport-site',
        environment: process.env.NODE_ENV || 'development'
    },
    transports: [
        // Console output (for development)
        new winston.transports.Console({
            level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
            format: consoleFormat,
            handleExceptions: true,
            handleRejections: true
        }),
        // File transport for all logs
        new winston.transports.File({
            level: 'info',
            filename: path.join(logDir, 'app.log'),
            maxsize: 5242880, // 5MB
            maxFiles: 5,
            tailable: true,
            handleExceptions: true,
            handleRejections: true,
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.json()
            )
        }),
        // Separate file for errors
        new winston.transports.File({
            level: 'error',
            filename: path.join(logDir, 'error.log'),
            maxsize: 5242880, // 5MB
            maxFiles: 3,
            tailable: true,
            handleExceptions: true,
            handleRejections: true,
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.json()
            )
        })
    ],
    exitOnError: false
});

// Stream for Morgan HTTP logger
logger.stream = {
    write: function(message, encoding) {
        logger.http(message.trim());
    }
};

// Add debug logging in non-production environments
if (process.env.NODE_ENV !== 'production') {
    logger.add(new winston.transports.File({
        level: 'debug',
        filename: path.join(logDir, 'debug.log'),
        maxsize: 5242880, // 5MB
        maxFiles: 1,
        tailable: true,
        format: winston.format.combine(
            winston.format.timestamp(),
            winston.format.json()
        )
    }));
}

// Add uncaught exception handler
process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception:', { error: error.message, stack: error.stack });
    // Give logger time to write before exiting
    setTimeout(() => {
        process.exit(1);
    }, 1000);
});

// Add unhandled rejection handler
process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Rejection:', { 
        reason: reason.message || reason,
        stack: reason.stack,
        promise: promise
    });
});

module.exports = logger;
