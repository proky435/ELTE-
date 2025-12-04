-- Add guest customer fields to invoices table for non-registered users
-- This allows creating invoices for walk-in customers at reception

ALTER TABLE `invoices` 
ADD COLUMN `guest_name` VARCHAR(255) NULL COMMENT 'Vendég ügyfél neve (nem regisztrált felhasználók esetén)' AFTER `notes`,
ADD COLUMN `guest_email` VARCHAR(255) NULL COMMENT 'Vendég ügyfél email címe' AFTER `guest_name`,
ADD COLUMN `guest_phone` VARCHAR(50) NULL COMMENT 'Vendég ügyfél telefonszáma' AFTER `guest_email`,
ADD COLUMN `guest_address` TEXT NULL COMMENT 'Vendég ügyfél címe' AFTER `guest_phone`;

-- Make user_id nullable since we can have guest customers without user accounts
ALTER TABLE `invoices` 
MODIFY COLUMN `user_id` int(10) UNSIGNED NULL COMMENT 'A vevő (felhasználó) ID-ja - NULL vendég ügyfelek esetén';

-- Make facility_id nullable since some invoices might not be tied to a specific facility
ALTER TABLE `invoices` 
MODIFY COLUMN `facility_id` int(10) UNSIGNED NULL COMMENT 'Melyik létesítményhez tartozik a számla - NULL ha nem specifikus';

-- Update status enum to include 'pending' which we use in the application
ALTER TABLE `invoices` 
MODIFY COLUMN `status` enum('draft','sent','paid','pending','overdue','cancelled') NOT NULL DEFAULT 'pending' COMMENT 'Számla státusza';

-- Add index for better performance on guest name searches
CREATE INDEX `idx_invoices_guest_name` ON `invoices` (`guest_name`);

-- Add index for invoice number searches (if not already exists)
CREATE INDEX `idx_invoices_invoice_number` ON `invoices` (`invoice_number`);

-- Add index for facility-based queries for receptionists
CREATE INDEX `idx_invoices_facility_status` ON `invoices` (`facility_id`, `status`);
