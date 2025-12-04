-- =======================================================
-- Adatbázis Teljesítmény Optimalizálás - Kompozit Indexek
-- Létrehozva: 2025-08-17
-- Cél: Gyakori lekérdezési minták optimalizálása
-- =======================================================

-- 1. BOOKINGS TÁBLA INDEXEK
-- Erőforrás és időpont alapú lekérdezések (leggyakoribb)
CREATE INDEX IF NOT EXISTS idx_bookings_resource_start_time 
ON bookings (resource_id, start_time);

-- Státusz és időpont alapú szűrések
CREATE INDEX IF NOT EXISTS idx_bookings_status_start_time 
ON bookings (status, start_time);

-- Fizetési státusz és létrehozás dátuma alapú riportok
CREATE INDEX IF NOT EXISTS idx_bookings_payment_created 
ON bookings (payment_status, created_at);

-- Felhasználó foglalásai időrend szerint
CREATE INDEX IF NOT EXISTS idx_bookings_user_start_time 
ON bookings (user_id, start_time);

-- Napi foglalások gyors lekérdezése
CREATE INDEX IF NOT EXISTS idx_bookings_date_status 
ON bookings (DATE(start_time), status);

-- 2. CUSTOM_EVENTS TÁBLA INDEXEK
-- Létesítmény és időpont alapú események
CREATE INDEX IF NOT EXISTS idx_custom_events_facility_start_time 
ON custom_events (facility_id, start_time);

-- Esemény típus és dátum alapú szűrés
CREATE INDEX IF NOT EXISTS idx_custom_events_type_date 
ON custom_events (event_type, DATE(start_time));

-- 3. USERS TÁBLA INDEXEK
-- Aktív felhasználók keresése
CREATE INDEX IF NOT EXISTS idx_users_active_group 
ON users (is_active, user_group);

-- Email alapú keresés (egyedi, de gyorsítás céljából)
CREATE INDEX IF NOT EXISTS idx_users_email 
ON users (email);

-- Teljes név alapú keresés
CREATE INDEX IF NOT EXISTS idx_users_fullname 
ON users (fullname);

-- 4. RESOURCES TÁBLA INDEXEK
-- Létesítmény alapú erőforrások
CREATE INDEX IF NOT EXISTS idx_resources_facility_active 
ON resources (facility_id, is_active);

-- Erőforrás típus és létesítmény
CREATE INDEX IF NOT EXISTS idx_resources_type_facility 
ON resources (resource_type, facility_id);

-- 5. PRICES TÁBLA INDEXEK
-- Erőforrás és felhasználói csoport alapú árak
CREATE INDEX IF NOT EXISTS idx_prices_resource_user_group 
ON prices (resource_id, user_group);

-- Érvényesség és erőforrás
CREATE INDEX IF NOT EXISTS idx_prices_valid_resource 
ON prices (valid_from, valid_to, resource_id);

-- 6. USER_FACILITY_ROLES TÁBLA INDEXEK
-- Felhasználó szerepkörök létesítményenként
CREATE INDEX IF NOT EXISTS idx_user_facility_roles_user_facility 
ON user_facility_roles (user_id, facility_id);

-- Létesítmény alapú szerepkörök
CREATE INDEX IF NOT EXISTS idx_user_facility_roles_facility_role 
ON user_facility_roles (facility_id, role);

-- 7. RECURRING_BOOKING_SERIES TÁBLA INDEXEK
-- Aktív bérletek erőforrás szerint
CREATE INDEX IF NOT EXISTS idx_recurring_series_resource_status 
ON recurring_booking_series (resource_id, status);

-- Felhasználó bérletek
CREATE INDEX IF NOT EXISTS idx_recurring_series_user_status 
ON recurring_booking_series (user_id, status);

-- Bérlet időszak
CREATE INDEX IF NOT EXISTS idx_recurring_series_dates 
ON recurring_booking_series (series_start_date, series_end_date);

-- 8. AUDIT_LOGS TÁBLA INDEXEK
-- Időrend szerinti audit naplók
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp_action 
ON audit_logs (timestamp, action_type);

-- Felhasználó műveletek
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_timestamp 
ON audit_logs (user_id, timestamp);

-- 9. PRODUCT_SALES TÁBLA INDEXEK (ha létezik)
-- Eladási dátum és termék
CREATE INDEX IF NOT EXISTS idx_product_sales_date_product 
ON product_sales (sale_date, product_id);

-- Felhasználó vásárlások
CREATE INDEX IF NOT EXISTS idx_product_sales_user_date 
ON product_sales (user_id, sale_date);

-- 10. SESSIONS TÁBLA INDEXEK (ha létezik)
-- Lejárat alapú tisztítás
CREATE INDEX IF NOT EXISTS idx_sessions_expires 
ON sessions (expires);

-- =======================================================
-- TELJESÍTMÉNY ELEMZÉS LEKÉRDEZÉSEK
-- =======================================================

-- Indexek használatának ellenőrzése
-- EXPLAIN SELECT * FROM bookings WHERE resource_id = 1 AND start_time >= '2025-01-01';

-- Lassú lekérdezések azonosítása
-- SELECT * FROM information_schema.processlist WHERE time > 1;

-- Index hatékonyság mérése
-- SHOW INDEX FROM bookings;

-- =======================================================
-- KARBANTARTÁSI PARANCSOK
-- =======================================================

-- Táblák optimalizálása az új indexek után
OPTIMIZE TABLE bookings;
OPTIMIZE TABLE custom_events;
OPTIMIZE TABLE users;
OPTIMIZE TABLE resources;
OPTIMIZE TABLE prices;
OPTIMIZE TABLE user_facility_roles;
OPTIMIZE TABLE recurring_booking_series;
OPTIMIZE TABLE audit_logs;

-- Táblák elemzése a query optimizer számára
ANALYZE TABLE bookings;
ANALYZE TABLE custom_events;
ANALYZE TABLE users;
ANALYZE TABLE resources;
ANALYZE TABLE prices;

-- =======================================================
-- MONITORING LEKÉRDEZÉSEK
-- =======================================================

-- Index használat statisztikák
SELECT 
    TABLE_NAME,
    INDEX_NAME,
    SEQ_IN_INDEX,
    COLUMN_NAME,
    CARDINALITY
FROM information_schema.STATISTICS 
WHERE TABLE_SCHEMA = DATABASE()
ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX;

-- Tábla méretek ellenőrzése
SELECT 
    TABLE_NAME,
    ROUND(((DATA_LENGTH + INDEX_LENGTH) / 1024 / 1024), 2) AS 'Size (MB)',
    TABLE_ROWS
FROM information_schema.TABLES 
WHERE TABLE_SCHEMA = DATABASE()
ORDER BY (DATA_LENGTH + INDEX_LENGTH) DESC;
