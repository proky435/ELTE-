-- Vendég számlázás támogatása az invoices táblában
-- Futtatás előtt készítsen biztonsági mentést az adatbázisról!
-- Másolja be ezt a kódot a phpMyAdmin SQL fülére és futtassa le

ALTER TABLE `invoices` 
ADD COLUMN `customer_type` ENUM('registered', 'guest') DEFAULT 'registered' AFTER `created_by`,
ADD COLUMN `guest_name` VARCHAR(255) NULL AFTER `customer_type`,
ADD COLUMN `guest_email` VARCHAR(255) NULL AFTER `guest_name`,
ADD COLUMN `guest_phone` VARCHAR(20) NULL AFTER `guest_email`,
ADD COLUMN `guest_address` TEXT NULL AFTER `guest_phone`;

-- Index hozzáadása a keresés optimalizálásához
ALTER TABLE `invoices` ADD INDEX `idx_invoices_customer_type` (`customer_type`);
ALTER TABLE `invoices` ADD INDEX `idx_invoices_guest_name` (`guest_name`);

-- Meglévő számlák frissítése registered típusra
UPDATE `invoices` SET `customer_type` = 'registered' WHERE `customer_type` IS NULL;
