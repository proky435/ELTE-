-- Számlák és számla tételek táblák létrehozása
-- Futtatás: mysql -u root -p elte_sport_site < database_invoices.sql

USE elte_sport_site;

-- Számlák tábla
CREATE TABLE IF NOT EXISTS invoices (
    invoice_id INT AUTO_INCREMENT PRIMARY KEY,
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    user_id INT,
    facility_id INT,
    booking_id INT,
    total_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    issue_date DATE NOT NULL,
    due_date DATE NOT NULL,
    status ENUM('issued', 'paid', 'overdue', 'cancelled') DEFAULT 'issued',
    
    -- Ügyfél adatok (snapshot a számla kiállításakor)
    user_fullname VARCHAR(255),
    user_email VARCHAR(255),
    
    -- Létesítmény adatok (snapshot a számla kiállításakor)
    facility_name VARCHAR(255),
    facility_address TEXT,
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    -- Foreign key constraints
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE SET NULL,
    FOREIGN KEY (facility_id) REFERENCES facilities(facility_id) ON DELETE SET NULL,
    FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE SET NULL,
    
    -- Indexek
    INDEX idx_invoice_number (invoice_number),
    INDEX idx_user_id (user_id),
    INDEX idx_facility_id (facility_id),
    INDEX idx_booking_id (booking_id),
    INDEX idx_status (status),
    INDEX idx_issue_date (issue_date),
    INDEX idx_due_date (due_date)
);

-- Számla tételek tábla
CREATE TABLE IF NOT EXISTS invoice_items (
    item_id INT AUTO_INCREMENT PRIMARY KEY,
    invoice_id INT NOT NULL,
    description TEXT NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    unit_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    total_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Foreign key constraint
    FOREIGN KEY (invoice_id) REFERENCES invoices(invoice_id) ON DELETE CASCADE,
    
    -- Index
    INDEX idx_invoice_id (invoice_id)
);

-- Bookings tábla bővítése fizetési információkkal (ha még nincsenek meg ezek a mezők)
ALTER TABLE bookings 
ADD COLUMN IF NOT EXISTS amount_paid DECIMAL(10,2) DEFAULT NULL COMMENT 'Ténylegesen fizetett összeg',
ADD COLUMN IF NOT EXISTS credit_used DECIMAL(10,2) DEFAULT 0.00 COMMENT 'Felhasznált kredit összege',
ADD COLUMN IF NOT EXISTS discount_amount DECIMAL(10,2) DEFAULT 0.00 COMMENT 'Kedvezmény összege',
ADD COLUMN IF NOT EXISTS discount_type VARCHAR(100) DEFAULT NULL COMMENT 'Kedvezmény típusa',
ADD COLUMN IF NOT EXISTS payment_method ENUM('card', 'credit', 'mixed', 'cash', 'transfer') DEFAULT NULL COMMENT 'Fizetési mód',
ADD COLUMN IF NOT EXISTS transaction_id VARCHAR(255) DEFAULT NULL COMMENT 'Tranzakció azonosító';

-- Indexek hozzáadása a bookings táblához
ALTER TABLE bookings 
ADD INDEX IF NOT EXISTS idx_payment_status (payment_status),
ADD INDEX IF NOT EXISTS idx_amount_paid (amount_paid),
ADD INDEX IF NOT EXISTS idx_transaction_id (transaction_id);

-- Minta adatok beszúrása (opcionális)
-- INSERT INTO invoices (invoice_number, user_id, facility_id, booking_id, total_amount, issue_date, due_date, user_fullname, user_email, facility_name, facility_address) 
-- VALUES ('INV-2025-000001', 1, 1, 1, 5000.00, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 30 DAY), 'Teszt Felhasználó', 'test@example.com', 'ELTE Sport Központ', '1117 Budapest, Pázmány Péter sétány 1/A');

-- INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price)
-- VALUES (1, 'Teniszpálya foglalás - 2025.01.15 10:00-11:00', 1, 5000.00, 5000.00);

COMMIT;
