-- Add PDF URL field to news table
ALTER TABLE `news` ADD COLUMN `pdf_url` VARCHAR(255) DEFAULT NULL AFTER `image_url`;

-- Add comment for the new field
ALTER TABLE `news` MODIFY COLUMN `pdf_url` VARCHAR(255) DEFAULT NULL COMMENT 'PDF dokumentum URL (pl. házirendek, mellékletek)';
