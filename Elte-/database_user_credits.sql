-- User Credits System
-- Felhasználói kredit rendszer lemondott foglalások visszatérítésére

CREATE TABLE `user_credits` (
  `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` int(10) UNSIGNED NOT NULL COMMENT 'Felhasználó ID',
  `amount` decimal(10,2) NOT NULL COMMENT 'Kredit összeg (pozitív: jóváírás, negatív: felhasználás)',
  `transaction_type` enum('refund','usage','adjustment','bonus') NOT NULL DEFAULT 'refund' COMMENT 'Tranzakció típusa',
  `reference_type` varchar(50) DEFAULT NULL COMMENT 'Hivatkozás típusa (booking, recurring_booking, manual)',
  `reference_id` varchar(100) DEFAULT NULL COMMENT 'Hivatkozás ID (booking_id, series_id, stb.)',
  `description` varchar(255) DEFAULT NULL COMMENT 'Tranzakció leírása',
  `created_by` int(10) UNSIGNED DEFAULT NULL COMMENT 'Ki hozta létre (admin/manager)',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `expires_at` timestamp NULL DEFAULT NULL COMMENT 'Kredit lejárati ideje (opcionális)',
  PRIMARY KEY (`id`),
  KEY `idx_user_credits_user_id` (`user_id`),
  KEY `idx_user_credits_type` (`transaction_type`),
  KEY `idx_user_credits_reference` (`reference_type`, `reference_id`),
  KEY `idx_user_credits_created_at` (`created_at`),
  CONSTRAINT `fk_user_credits_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_user_credits_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Felhasználói kredit tranzakciók';

-- User Credits Balance View
-- Nézet a felhasználók aktuális kredit egyenlegéhez
CREATE VIEW `user_credit_balances` AS
SELECT 
    u.id as user_id,
    u.username,
    u.fullname,
    u.email,
    COALESCE(SUM(uc.amount), 0) as total_credits,
    COALESCE(SUM(CASE WHEN uc.expires_at IS NULL OR uc.expires_at > NOW() THEN uc.amount ELSE 0 END), 0) as available_credits,
    COALESCE(SUM(CASE WHEN uc.expires_at IS NOT NULL AND uc.expires_at <= NOW() THEN uc.amount ELSE 0 END), 0) as expired_credits,
    COUNT(uc.id) as transaction_count,
    MAX(uc.created_at) as last_transaction_at
FROM users u
LEFT JOIN user_credits uc ON u.id = uc.user_id
WHERE u.is_active = 1
GROUP BY u.id, u.username, u.fullname, u.email;

-- Index a gyorsabb lekérdezésekhez
CREATE INDEX `idx_user_credits_active` ON `user_credits` (`user_id`, `expires_at`, `created_at`);
