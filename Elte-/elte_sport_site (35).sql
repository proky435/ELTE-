-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Gép: 127.0.0.1
-- Létrehozás ideje: 2025. Aug 26. 05:03
-- Kiszolgáló verziója: 10.4.32-MariaDB
-- PHP verzió: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Adatbázis: `elte_sport_site`
--

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `audit_logs`
--

CREATE TABLE `audit_logs` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'A műveletet végző felhasználó ID-ja (ha van)',
  `ip_address` varchar(45) DEFAULT NULL COMMENT 'A kérést indító IP cím',
  `action_type` varchar(100) NOT NULL COMMENT 'A művelet típusa (pl. USER_LOGIN_SUCCESS, BOOKING_CREATED)',
  `target_entity_type` varchar(50) DEFAULT NULL COMMENT 'Az érintett entitás típusa (pl. user, booking, facility)',
  `target_entity_id` varchar(255) DEFAULT NULL COMMENT 'Az érintett entitás ID-ja (lehet INT vagy VARCHAR, ha pl. slug)',
  `details` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT 'További részletek JSON formátumban (pl. régi és új értékek)' CHECK (json_valid(`details`)),
  `timestamp` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Audit napló bejegyzések';

--
-- A tábla adatainak kiíratása `audit_logs`
--

INSERT INTO `audit_logs` (`id`, `user_id`, `ip_address`, `action_type`, `target_entity_type`, `target_entity_id`, `details`, `timestamp`) VALUES
(1, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 16:52:21'),
(2, 10, '192.168.100.76', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-05-23 16:52:30'),
(3, NULL, '192.168.100.76', 'USER_LOGOUT_SUCCESS', 'user', NULL, NULL, '2025-05-23 16:52:44'),
(4, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 16:52:49'),
(5, 10, '192.168.100.76', 'ADMIN_MARKED_AS_PAID', 'booking', '255', '{\"for_user_id\":6}', '2025-05-23 17:03:12'),
(6, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 17:28:21'),
(7, 10, '192.168.100.101', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 17:33:26'),
(8, 10, '192.168.100.76', 'ADMIN_BOOKING_CANCELLED', 'booking', '326', '{\"original_status\":\"confirmed\",\"original_payment_status\":\"paid\",\"for_user_id\":10}', '2025-05-23 17:40:39'),
(9, 10, '192.168.100.76', 'ADMIN_BOOKING_DELETED', 'booking', '326', '{\"deleted_booking_data\":{\"user_id\":10,\"resource_id\":16,\"start_time\":\"2025-06-16T05:00:00.000Z\",\"end_time\":\"2025-06-16T08:00:00.000Z\"}}', '2025-05-23 17:40:47'),
(10, 10, '192.168.100.76', 'ADMIN_BOOKING_CANCELLED', 'booking', '287', '{\"original_status\":\"confirmed\",\"original_payment_status\":\"paid\",\"for_user_id\":10}', '2025-05-23 17:41:17'),
(11, 10, '192.168.100.76', 'ADMIN_BOOKING_CANCELLED', 'booking', '262', '{\"original_status\":\"confirmed\",\"original_payment_status\":\"paid\",\"for_user_id\":10}', '2025-05-23 18:15:31'),
(12, 10, '192.168.100.76', 'ADMIN_BOOKING_DELETED', 'booking', '287', '{\"deleted_booking_data\":{\"user_id\":10,\"resource_id\":30,\"start_time\":\"2025-06-11T05:00:00.000Z\",\"end_time\":\"2025-06-11T08:30:00.000Z\"}}', '2025-05-23 18:18:22'),
(13, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 18:22:25'),
(14, 10, '192.168.100.76', 'ADMIN_BOOKING_DELETE_FAIL', 'booking', '287', '{\"reason\":\"Booking not found\"}', '2025-05-23 18:25:25'),
(15, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 18:38:03'),
(16, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 18:51:09'),
(17, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 18:52:03'),
(18, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 18:56:41'),
(19, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 19:01:37'),
(20, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 19:03:40'),
(21, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 19:04:24'),
(22, 10, '192.168.100.76', 'ADMIN_BOOKING_CANCELLED', 'booking', '263', '{\"original_status\":\"confirmed\",\"original_payment_status\":\"paid\",\"for_user_id\":10}', '2025-05-23 19:04:30'),
(23, 10, '192.168.100.76', 'ADMIN_BOOKING_DELETED', 'booking', '263', '{\"deleted_booking_data\":{\"user_id\":10,\"resource_id\":31,\"start_time\":\"2025-06-10T05:00:00.000Z\",\"end_time\":\"2025-06-10T08:00:00.000Z\"}}', '2025-05-23 19:04:32'),
(24, 10, '192.168.100.76', 'ADMIN_BOOKING_CANCELLED', 'booking', '288', '{\"original_status\":\"confirmed\",\"original_payment_status\":\"paid\",\"for_user_id\":10}', '2025-05-23 19:04:57'),
(25, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 19:15:12'),
(26, 10, '192.168.100.76', 'ADMIN_BOOKING_DELETED', 'booking', '262', '{\"deleted_booking_data\":{\"user_id\":10,\"resource_id\":30,\"start_time\":\"2025-06-10T05:00:00.000Z\",\"end_time\":\"2025-06-10T11:30:00.000Z\"}}', '2025-05-23 19:15:21'),
(27, 10, '192.168.100.76', 'ADMIN_BOOKING_CANCELLED', 'booking', '332', '{\"original_status\":\"confirmed\",\"original_payment_status\":\"paid\",\"for_user_id\":10}', '2025-05-23 19:15:24'),
(28, 10, '192.168.100.76', 'USER_LOGIN_FAIL', 'user', '10', '{\"reason\":\"Incorrect password\"}', '2025-05-23 19:15:44'),
(29, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 19:15:49'),
(30, 10, '192.168.100.76', 'ADMIN_BOOKING_DELETED', 'booking', '288', '{\"deleted_booking_data\":{\"user_id\":10,\"resource_id\":30,\"start_time\":\"2025-06-09T10:00:00.000Z\",\"end_time\":\"2025-06-09T13:30:00.000Z\"}}', '2025-05-23 19:15:54'),
(31, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 19:27:20'),
(32, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 19:36:07'),
(33, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 19:48:49'),
(34, 10, '192.168.100.76', 'USER_LOGIN_FAIL', 'user', '10', '{\"reason\":\"Incorrect password\"}', '2025-05-23 19:58:05'),
(35, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-23 19:58:09'),
(36, 10, '192.168.1.14', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-27 20:12:01'),
(37, 10, '192.168.1.14', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-27 20:16:09'),
(38, 10, '192.168.1.14', 'ADMIN_BOOKING_CANCELLED', 'booking', '243', '{\"original_status\":\"confirmed\",\"original_payment_status\":\"paid\",\"for_user_id\":6}', '2025-05-27 20:22:06'),
(39, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-29 09:24:12'),
(40, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-29 09:35:17'),
(41, 10, '192.168.100.76', 'ADMIN_USER_DELETED', 'user', '17', '{\"deleted_user_data\":{\"username\":\"prokyasdasdasd\",\"email\":\"pasdsdassdaroky2003@gmail.com\"}}', '2025-05-29 09:36:46'),
(42, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-29 09:59:59'),
(43, 10, '192.168.100.76', 'USER_LOGIN_FAIL', 'user', '10', '{\"reason\":\"Incorrect password\"}', '2025-05-29 10:01:21'),
(44, 10, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-05-29 10:01:26'),
(45, 6, '192.168.100.76', 'USER_LOGIN_FAIL', 'user', '6', '{\"reason\":\"Incorrect password\"}', '2025-05-29 10:03:28'),
(46, 6, '192.168.100.76', 'USER_LOGIN_SUCCESS', 'user', '6', NULL, '2025-05-29 10:03:32'),
(47, NULL, '192.168.1.223', 'PRICE_CREATED', 'price', '221', '{\"formData\":{\"_csrf\":\"T1SPoZ7M-kvTugCA8_4qm834rfJw07hcZY0Y\",\"facility_id\":\"1\",\"resource_id\":\"38\",\"description\":\"diak\",\"price\":\"20\",\"unit\":\"óra\",\"user_group\":\"Diák\",\"is_active\":\"1\"}}', '2025-07-22 21:32:13'),
(48, 10, '192.168.1.223', 'ADMIN_USER_DELETED', 'user', '33', '{\"deletedUserId\":\"33\"}', '2025-07-22 21:44:32'),
(49, NULL, '192.168.100.39', 'PRICE_CREATED', 'price', '222', '{\"formData\":{\"_csrf\":\"K24EyicT-cUXhthqOaFsSVxPqMisaiplyCOc\",\"facility_id\":\"1\",\"resource_id\":\"39\",\"description\":\"asd\",\"price\":\"1223\",\"unit\":\"óra\",\"user_group\":\"Mindenki\",\"is_active\":\"1\"}}', '2025-07-28 10:39:41'),
(50, 10, '192.168.100.39', 'BOOKING_DELETED', 'booking', '726', '\"Admin VÉGLEG törölte a foglalást.\"', '2025-07-28 10:45:10'),
(51, NULL, '192.168.100.39', 'PRICE_CREATED', 'price', '223', '{\"formData\":{\"_csrf\":\"WyX4fOSP-i3EhxsmO6dhG8FGPRe79rLkYrY4\",\"facility_id\":\"1\",\"resource_id\":\"38\",\"description\":\"alu\",\"price\":\"123\",\"unit\":\"óra\",\"user_group\":\"Alumnus\",\"is_active\":\"1\"}}', '2025-07-28 18:37:44'),
(52, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 16:49:07'),
(53, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 16:54:00'),
(54, 10, '192.168.100.22', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:04:52'),
(55, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:09:23'),
(56, 10, '192.168.100.22', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:12:45'),
(57, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:13:24'),
(58, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:15:24'),
(59, 10, '192.168.100.22', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:18:04'),
(60, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:20:23'),
(61, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:26:36'),
(62, 10, '192.168.100.39', 'GALLERY_IMAGE_DELETE', 'gallery_image', '28', '{\"filename\":\"/uploads/gallery/k__perny__k__p_2025-03-31_125946-1748521032052-444851052.png\"}', '2025-08-01 17:27:41'),
(63, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:30:00'),
(64, 10, '192.168.100.39', 'GALLERY_IMAGE_DELETE', 'gallery_image', '27', '{\"filename\":\"/uploads/gallery/k__perny__k__p_2024-12-24_192449-1748520997487-879810895.png\"}', '2025-08-01 17:30:27'),
(65, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:34:41'),
(66, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 17:48:55'),
(67, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 18:02:28'),
(68, 10, '192.168.100.39', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '42', '{\"filename\":\"gallery-1754071378731-263500820.webp\",\"title\":null,\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-01 18:02:59'),
(69, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 18:08:42'),
(70, 10, '192.168.100.39', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '43', '{\"filename\":\"gallery-1754071876903-403336322.webp\",\"title\":null,\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-01 18:11:17'),
(71, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 18:13:31'),
(72, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 18:20:55'),
(73, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 18:25:14'),
(74, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 18:32:22'),
(75, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 18:35:24'),
(76, 10, '192.168.100.39', 'GALLERY_IMAGE_REPLACE', 'gallery_image', '43', '{\"title\":\"asd\",\"category\":\"asd\",\"imageReplaced\":true,\"originalFileName\":\"KÃ©pernyÅkÃ©p 2025-03-31 130132.png\",\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Kép és adatok frissítése (API)\"}', '2025-08-01 18:35:37'),
(77, 10, '192.168.100.39', 'GALLERY_IMAGE_REPLACE', 'gallery_image', '43', '{\"title\":\"dsa\",\"category\":\"dsa\",\"imageReplaced\":true,\"originalFileName\":\"KÃ©pernyÅkÃ©p 2025-03-31 130156.png\",\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Kép és adatok frissítése (API)\"}', '2025-08-01 18:36:13'),
(78, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 18:41:45'),
(79, 10, '192.168.100.39', 'GALLERY_IMAGE_UPDATE', 'gallery_image', '43', '{\"title\":\"asd\",\"category\":\"asd\",\"imageReplaced\":false,\"originalFileName\":null,\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Csak adatok frissítése (API)\"}', '2025-08-01 18:42:13'),
(80, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 18:56:11'),
(81, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 19:22:56'),
(82, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 19:26:36'),
(83, 10, '192.168.100.39', 'ADMIN_ROLE_REMOVED', 'user_facility_role', '23', '{\"removedUserId\":\"23\",\"removedUserEmail\":\"a@a.com\",\"removedUserName\":\"a\",\"facilityId\":\"1\",\"roleId\":\"6\",\"removedBy\":\"proky\",\"removedByName\":\"\"}', '2025-08-01 19:27:09'),
(84, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 19:33:01'),
(85, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 19:35:03'),
(86, 10, '192.168.100.39', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '14', '{\"assignedUserId\":14,\"assignedUserEmail\":\"pproky2003@gmail.com\",\"facilityId\":\"1\",\"roleId\":\"2\",\"assignedBy\":10}', '2025-08-01 19:35:10'),
(87, 10, '192.168.100.39', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '19', '{\"assignedUserId\":19,\"assignedUserEmail\":\"kliens@kliens.com\",\"facilityId\":\"1\",\"roleId\":\"2\",\"assignedBy\":10}', '2025-08-01 19:38:03'),
(88, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-01 19:40:28'),
(89, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 19:40:31'),
(90, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 19:45:40'),
(91, 10, '192.168.100.39', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '14', '{\"assignedUserId\":14,\"assignedUserEmail\":\"pproky2003@gmail.com\",\"facilityId\":\"2\",\"roleId\":\"2\",\"assignedBy\":10}', '2025-08-01 19:45:57'),
(92, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 19:52:57'),
(93, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 19:58:22'),
(94, NULL, '192.168.100.39', 'BOOKING_MARKED_AS_PAID', 'booking', '755', '{}', '2025-08-01 20:04:36'),
(95, NULL, '192.168.100.39', 'BOOKING_MARKED_AS_PAID', 'booking', '754', '{}', '2025-08-01 20:04:38'),
(96, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-01 20:06:39'),
(97, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-01 20:06:43'),
(98, 31, '192.168.100.39', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '31', '{\"assignedUserId\":31,\"assignedUserEmail\":\"iroda@iroda.com\",\"facilityId\":\"1\",\"roleId\":\"3\",\"assignedBy\":31}', '2025-08-01 20:07:13'),
(99, 31, '192.168.100.39', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '31', '{\"assignedUserId\":31,\"assignedUserEmail\":\"iroda@iroda.com\",\"facilityId\":\"1\",\"roleId\":\"7\",\"assignedBy\":31}', '2025-08-01 20:07:54'),
(100, 31, '192.168.100.39', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '31', '{\"assignedUserId\":31,\"assignedUserEmail\":\"iroda@iroda.com\",\"facilityId\":\"2\",\"roleId\":\"7\",\"assignedBy\":31}', '2025-08-01 20:09:33'),
(102, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 20:19:51'),
(103, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 20:25:20'),
(104, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-01 20:33:51'),
(105, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 20:34:02'),
(106, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-01 20:40:12'),
(107, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-02 14:26:19'),
(108, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-02 17:07:58'),
(109, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 13:22:16'),
(110, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 13:27:26'),
(111, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 13:32:03'),
(112, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 13:34:10'),
(113, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 13:43:49'),
(114, NULL, '192.168.100.39', 'USER_REGISTER_SUCCESS', 'user', '44', NULL, '2025-08-03 20:24:26'),
(115, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '44', NULL, '2025-08-03 20:24:41'),
(116, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '44', NULL, '2025-08-03 20:25:41'),
(117, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '44', NULL, '2025-08-03 20:25:58'),
(118, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 20:26:03'),
(119, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 20:26:32'),
(120, 10, '192.168.100.39', 'ID_VALIDATION_REJECTED', 'user_group_validation', '23', '{\"user_id\":44}', '2025-08-03 20:26:39'),
(121, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 20:27:07'),
(122, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 20:28:23'),
(123, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '44', NULL, '2025-08-03 20:28:31'),
(124, NULL, '192.168.100.39', 'USER_REGISTER_SUCCESS', 'user', '45', NULL, '2025-08-03 20:34:19'),
(125, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '45', NULL, '2025-08-03 20:34:26'),
(126, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '45', NULL, '2025-08-03 20:38:29'),
(127, NULL, '192.168.100.39', 'USER_REGISTER_SUCCESS', 'user', '46', NULL, '2025-08-03 20:39:08'),
(128, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '46', NULL, '2025-08-03 20:39:17'),
(129, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"jjjjj\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 20:41:35'),
(130, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '46', NULL, '2025-08-03 20:41:40'),
(131, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '46', NULL, '2025-08-03 20:42:36'),
(132, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 20:42:42'),
(133, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 20:43:45'),
(134, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '46', NULL, '2025-08-03 20:43:51'),
(135, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '46', NULL, '2025-08-03 20:44:05'),
(136, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 20:44:10'),
(137, 10, '192.168.100.39', 'ID_VALIDATION_APPROVED', 'user_group_validation', '24', '{\"user_id\":46,\"new_group\":\"Diák\"}', '2025-08-03 20:44:21'),
(138, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 20:44:42'),
(139, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"jjjjj\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 20:44:50'),
(140, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '46', NULL, '2025-08-03 20:44:58'),
(141, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '46', NULL, '2025-08-03 20:45:23'),
(142, NULL, '192.168.100.39', 'USER_REGISTER_FAIL', NULL, NULL, '{\"username\":\"jjjjj\",\"email\":\"jjjjj@jjjjj.com\",\"reason\":\"Username or email already exists\"}', '2025-08-03 20:45:53'),
(143, NULL, '192.168.100.39', 'USER_REGISTER_FAIL', NULL, NULL, '{\"username\":\"jjjjj\",\"email\":\"jjjjj@jjjjj.com\",\"reason\":\"Username or email already exists\"}', '2025-08-03 20:46:05'),
(144, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"jjjjj\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 20:46:40'),
(145, NULL, '192.168.100.39', 'USER_REGISTER_SUCCESS', 'user', '47', NULL, '2025-08-03 20:47:33'),
(146, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"jjjjj\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 20:47:38'),
(147, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '47', NULL, '2025-08-03 20:47:43'),
(148, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '47', NULL, '2025-08-03 20:48:04'),
(149, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 20:48:19'),
(150, 10, '192.168.100.39', 'ID_VALIDATION_APPROVED', 'user_group_validation', '25', '{\"user_id\":47,\"new_group\":\"Mindenki\"}', '2025-08-03 20:50:47'),
(151, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '47', NULL, '2025-08-03 21:01:52'),
(152, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '47', NULL, '2025-08-03 21:02:15'),
(153, NULL, '192.168.100.39', 'USER_REGISTER_SUCCESS', 'user', '48', NULL, '2025-08-03 21:02:48'),
(154, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '48', NULL, '2025-08-03 21:02:55'),
(155, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '48', NULL, '2025-08-03 21:03:21'),
(156, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 21:03:29'),
(157, 10, '192.168.100.39', 'ID_VALIDATION_APPROVED', 'user_group_validation', '26', '{\"user_id\":48,\"new_group\":\"Alumnus\"}', '2025-08-03 21:03:37'),
(158, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 21:03:49'),
(159, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '48', NULL, '2025-08-03 21:03:55'),
(160, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '48', NULL, '2025-08-03 21:05:13'),
(161, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 21:05:17'),
(162, NULL, '192.168.100.39', 'PRICE_UPDATED', 'price', '223', '{\"formData\":{\"_csrf\":\"HhaaQ2yd-N1R2HBqy2vila2xy3kCZ8F7wlfA\",\"facility_id\":\"1\",\"resource_id\":\"38\",\"description\":\"alu\",\"price\":\"123\",\"unit\":\"óra\",\"user_group\":\"Alumnus\",\"is_active\":\"1\"}}', '2025-08-03 21:05:44'),
(163, NULL, '192.168.100.39', 'PRICE_UPDATED', 'price', '223', '{\"formData\":{\"_csrf\":\"VOXzAvne-zw2nDj0lNeOEK_i-0FMux3xVTlI\",\"facility_id\":\"1\",\"resource_id\":\"38\",\"description\":\"alu\",\"price\":\"123\",\"unit\":\"óra\",\"user_group\":\"Dolgozó\",\"is_active\":\"1\"}}', '2025-08-03 21:09:34'),
(164, NULL, '192.168.100.39', 'PRICE_UPDATED', 'price', '223', '{\"formData\":{\"_csrf\":\"fvq3J4m7-K9swMEHTGMN2XCGCzIpUe6ROlLg\",\"facility_id\":\"1\",\"resource_id\":\"38\",\"description\":\"alu\",\"price\":\"123\",\"unit\":\"óra\",\"user_group\":\"Alumnus\"}}', '2025-08-03 21:10:34'),
(165, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 21:11:34'),
(166, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '48', NULL, '2025-08-03 21:11:44'),
(167, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '48', NULL, '2025-08-03 21:12:24'),
(168, NULL, '192.168.100.39', 'USER_REGISTER_SUCCESS', 'user', '49', NULL, '2025-08-03 21:13:35'),
(169, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '49', NULL, '2025-08-03 21:13:45'),
(170, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '49', NULL, '2025-08-03 21:14:14'),
(171, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 21:14:23'),
(172, NULL, '192.168.100.39', 'PRICE_UPDATED', 'price', '223', '{\"formData\":{\"_csrf\":\"9xXmEXzX-SHY3Hlw1nBnxqFI8pDTBPcFTVus\",\"facility_id\":\"1\",\"resource_id\":\"38\",\"description\":\"alu\",\"price\":\"30\",\"unit\":\"óra\",\"user_group\":\"Alumnus\"}}', '2025-08-03 21:14:48'),
(173, NULL, '192.168.100.39', 'PRICE_CREATED', 'price', '224', '{\"formData\":{\"_csrf\":\"SBUdiNO3-Ul_JZLH045GyK6rt2iQxQ8MUXeg\",\"facility_id\":\"1\",\"resource_id\":\"38\",\"description\":\"dol\",\"price\":\"40\",\"unit\":\"óra\",\"user_group\":\"Dolgozó\",\"is_active\":\"1\"}}', '2025-08-03 21:15:05'),
(174, 10, '192.168.100.39', 'ID_VALIDATION_APPROVED', 'user_group_validation', '27', '{\"user_id\":49,\"new_group\":\"Dolgozó\"}', '2025-08-03 21:15:17'),
(175, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 21:15:31'),
(176, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"jjjjjjj\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 21:15:35'),
(177, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '49', NULL, '2025-08-03 21:15:41'),
(178, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '49', NULL, '2025-08-03 21:26:23'),
(179, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '49', NULL, '2025-08-03 21:26:44'),
(180, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 21:26:51'),
(181, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 21:27:21'),
(182, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"jjjjjjj\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 21:27:31'),
(183, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"jjjjjjj\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 21:27:35'),
(184, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"jjjjjjj\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 21:27:40'),
(185, NULL, '192.168.100.39', 'USER_REGISTER_SUCCESS', 'user', '50', NULL, '2025-08-03 21:28:44'),
(186, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '50', NULL, '2025-08-03 21:28:48'),
(187, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '50', NULL, '2025-08-03 21:29:09'),
(188, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 21:29:14'),
(189, 10, '192.168.100.39', 'ID_VALIDATION_APPROVED', 'user_group_validation', '28', '{\"user_id\":50,\"new_group\":\"Alumnus\"}', '2025-08-03 21:29:20'),
(190, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 21:29:33'),
(191, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '50', NULL, '2025-08-03 21:29:38'),
(192, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '50', NULL, '2025-08-03 21:47:30'),
(193, NULL, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '50', NULL, '2025-08-03 21:59:21'),
(194, NULL, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '50', NULL, '2025-08-03 21:59:42'),
(195, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 21:59:47'),
(196, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 22:03:47'),
(197, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 22:03:53'),
(198, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 22:07:42'),
(199, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 22:07:48'),
(200, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 22:12:49'),
(201, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 22:40:37'),
(202, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-03 22:40:47'),
(203, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-03 22:49:56'),
(204, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-03 22:55:10'),
(205, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-03 23:00:14'),
(206, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 23:07:53'),
(207, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 23:07:58'),
(208, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-03 23:24:21'),
(209, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-03 23:29:48'),
(210, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-03 23:29:54'),
(211, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-03 23:32:29'),
(212, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-03 23:41:30'),
(213, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-03 23:55:59'),
(214, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"iroda\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-03 23:57:50'),
(215, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-03 23:57:55'),
(216, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 08:36:45'),
(217, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 08:47:21'),
(218, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 09:01:58'),
(219, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 09:05:55'),
(220, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 09:12:28'),
(221, 24, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '24', NULL, '2025-08-04 09:15:13'),
(222, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 09:36:08'),
(223, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 09:38:56'),
(224, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 09:40:36'),
(225, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 09:41:45'),
(226, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 09:42:10'),
(227, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 09:44:57'),
(228, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 10:13:55'),
(229, 31, '192.168.100.39', 'USER_UPDATED', 'user', '24', '{\"username\":\"recepcios_pult\",\"email\":\"recepcios@example.com\",\"fullname\":\"Recepciós Pultos\"}', '2025-08-04 10:15:04'),
(230, 31, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '31', NULL, '2025-08-04 10:18:31'),
(231, 24, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '24', NULL, '2025-08-04 10:18:38'),
(232, 24, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '24', NULL, '2025-08-04 10:20:50'),
(233, 24, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '24', NULL, '2025-08-04 10:23:16'),
(234, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 10:23:21'),
(235, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 10:29:19'),
(236, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 10:32:04'),
(237, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 10:49:34'),
(238, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 10:58:11'),
(239, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 11:08:53'),
(240, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 11:10:02'),
(241, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-04 11:15:49'),
(242, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 12:04:50'),
(243, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 12:12:39'),
(244, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 16:43:36'),
(245, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 17:13:04'),
(246, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 17:24:17'),
(247, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 17:27:48'),
(248, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 17:45:46'),
(249, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 17:47:52'),
(250, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-04 17:49:08'),
(251, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 17:49:13'),
(252, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 17:52:09'),
(253, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-04 17:56:27'),
(254, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:04:14'),
(255, 10, '127.0.0.1', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:08:34'),
(256, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:19:36'),
(257, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:22:14'),
(258, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:24:55'),
(259, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:33:18'),
(260, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:35:09'),
(261, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:36:11'),
(262, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:41:27'),
(263, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:54:29'),
(264, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:57:04'),
(265, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 05:58:14'),
(266, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 06:00:51'),
(267, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 06:03:36'),
(268, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 06:07:10'),
(269, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-05 06:23:59'),
(270, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-05 06:43:37'),
(271, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-05 06:43:48'),
(272, NULL, '192.168.100.39', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-07 10:21:42'),
(273, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-07 10:21:47'),
(274, 10, '192.168.100.22', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-07 10:33:28'),
(275, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-07 10:57:14'),
(276, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-07 10:59:22'),
(277, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-07 10:59:29'),
(278, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-07 11:07:15'),
(279, 10, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-07 11:08:49'),
(280, 31, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-07 11:08:53'),
(281, 31, '192.168.100.39', 'USER_LOGOUT_SUCCESS', 'user', '31', NULL, '2025-08-07 11:13:09'),
(282, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-07 11:13:19'),
(283, 1, '127.0.0.1', 'USER_LOGIN_SUCCESS', 'user', '1', NULL, '2025-08-08 16:16:00'),
(284, 1, '127.0.0.1', 'USER_LOGOUT_SUCCESS', 'user', '1', NULL, '2025-08-08 16:16:27'),
(285, 10, '192.168.100.39', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-08 16:27:36'),
(286, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 18:58:29'),
(287, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 19:02:49'),
(288, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 19:14:09'),
(289, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 19:23:03'),
(290, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 19:27:40'),
(291, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 19:28:40'),
(292, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 19:37:43'),
(293, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 19:44:23'),
(294, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-16 19:45:25'),
(295, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-16 19:45:31'),
(296, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-16 19:50:00'),
(297, 31, '192.168.1.223', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '31', '{\"assignedUserId\":31,\"assignedUserEmail\":\"iroda@iroda.com\",\"facilityId\":\"1\",\"roleId\":\"7\",\"assignedBy\":31}', '2025-08-16 19:50:59'),
(298, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 19:57:48'),
(299, 10, '192.168.1.223', 'USER_CREATED', 'user', '51', '{\"username\":\"felhasznalo\",\"email\":\"felhasznalo@felhasznalo.com\",\"fullname\":\"felhasznalofelhasznalo\"}', '2025-08-16 20:07:39'),
(300, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-16 20:07:58'),
(301, 51, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '51', NULL, '2025-08-16 20:08:03'),
(302, 51, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '51', NULL, '2025-08-16 20:09:30'),
(303, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-16 20:09:40'),
(304, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 20:20:02'),
(305, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 20:22:43'),
(306, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-16 20:23:25'),
(307, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-16 20:23:35'),
(308, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 20:28:12'),
(309, 10, '192.168.1.160', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 20:33:02'),
(310, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 20:34:30'),
(311, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 20:38:35'),
(312, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-16 20:40:21'),
(313, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-17 13:49:56'),
(314, NULL, '192.168.1.223', 'BOOKING_MARKED_AS_PAID', 'booking', '774', '{}', '2025-08-17 13:50:22'),
(315, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-17 16:25:24'),
(316, 24, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '24', NULL, '2025-08-17 16:25:32'),
(317, 10, '192.168.1.14', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-17 16:28:32'),
(318, 24, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '24', NULL, '2025-08-17 16:30:13'),
(319, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-17 16:30:18'),
(320, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-17 17:22:05'),
(321, 51, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '51', NULL, '2025-08-18 12:37:36'),
(322, 51, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '51', NULL, '2025-08-18 12:38:42'),
(323, NULL, '192.168.1.223', 'USER_REGISTER_SUCCESS', 'user', '52', NULL, '2025-08-18 12:39:07'),
(324, NULL, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '52', NULL, '2025-08-18 12:39:11'),
(325, NULL, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '52', NULL, '2025-08-18 12:39:58'),
(326, NULL, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '52', NULL, '2025-08-18 12:45:13'),
(327, 10, '192.168.1.14', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-18 12:59:30'),
(328, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-18 13:15:36'),
(329, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-18 13:39:28'),
(330, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-18 13:39:34'),
(331, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-18 13:41:08'),
(332, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-18 14:02:04'),
(333, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-18 14:04:01'),
(334, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-18 14:04:07'),
(335, NULL, '192.168.1.14', 'USER_LOGIN_SUCCESS', 'user', '52', NULL, '2025-08-18 14:13:23'),
(336, 6, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '6', NULL, '2025-08-18 14:15:42'),
(337, 10, '192.168.1.14', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-18 14:18:35'),
(338, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"prokyprokyproky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-18 14:26:53'),
(339, 53, '192.168.1.223', 'USER_REGISTER_SUCCESS', 'user', '53', NULL, '2025-08-18 14:28:14'),
(340, NULL, '192.168.1.223', 'USER_REGISTER_FAIL', NULL, NULL, '{\"username\":\"asd6\",\"email\":\"asd6@icloude.com\",\"reason\":\"Username or email already exists\"}', '2025-08-18 14:36:56'),
(341, NULL, '192.168.1.223', 'USER_REGISTER_FAIL', NULL, NULL, '{\"username\":\"asd6\",\"email\":\"asd6@icloude.com\",\"reason\":\"Username or email already exists\"}', '2025-08-18 14:37:45'),
(342, NULL, '192.168.1.223', 'USER_REGISTER_SUCCESS', 'user', '54', NULL, '2025-08-18 14:38:44'),
(343, NULL, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '54', NULL, '2025-08-18 14:38:53'),
(344, NULL, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '54', NULL, '2025-08-18 14:39:28'),
(345, NULL, '192.168.1.223', 'USER_REGISTER_FAIL', NULL, NULL, '{\"username\":\"asd6\",\"email\":\"asdassaasd@gmail.com\",\"reason\":\"Username or email already exists\"}', '2025-08-18 14:48:48'),
(346, NULL, '192.168.1.223', 'USER_REGISTER_FAIL', NULL, NULL, '{\"username\":\"asd6\",\"email\":\"asdasdasd@asdasdasd.com\",\"reason\":\"Username or email already exists\"}', '2025-08-18 14:49:38'),
(347, NULL, '192.168.1.223', 'USER_REGISTER_FAIL', NULL, NULL, '{\"username\":\"asd6\",\"email\":\"asdasdasd@asdasdasd.com\",\"reason\":\"Username or email already exists\"}', '2025-08-18 14:52:08'),
(348, NULL, '192.168.1.223', 'USER_REGISTER_FAIL', NULL, NULL, '{\"username\":\"asd6\",\"email\":\"asdasdasd@asdasdasd.com\",\"reason\":\"Username or email already exists\"}', '2025-08-18 14:52:22'),
(349, NULL, '192.168.1.223', 'USER_REGISTER_FAIL', NULL, NULL, '{\"username\":\"asd6\",\"email\":\"asdasdasd@asdasdasd.com\",\"reason\":\"Username or email already exists\"}', '2025-08-18 14:52:39'),
(350, NULL, '192.168.1.223', 'USER_REGISTER_FAIL', NULL, NULL, '{\"username\":\"asd6\",\"email\":\"asdasdasd@asdasdasd.com\",\"reason\":\"Username or email already exists\"}', '2025-08-18 14:53:04'),
(351, 10, '192.168.1.14', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-18 15:03:00'),
(352, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-18 15:08:41'),
(353, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '44', '{\"filename\":\"gallery-1755531497340-234209781.webp\",\"title\":\"asd\",\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-18 15:38:21'),
(354, 10, '192.168.1.223', 'GALLERY_IMAGE_UPDATE', 'gallery_image', '44', '{\"title\":\"asd\",\"category\":\"asd\",\"imageReplaced\":false,\"originalFileName\":null,\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Csak adatok frissítése (API)\"}', '2025-08-18 15:38:35'),
(355, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-18 15:42:07'),
(356, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-18 15:43:49'),
(357, 10, '192.168.1.223', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '54', '{\"assignedUserId\":54,\"assignedUserEmail\":\"asd6@icloude.com\",\"facilityId\":\"1\",\"roleId\":\"6\",\"assignedBy\":10}', '2025-08-18 15:56:46'),
(358, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-18 16:59:15'),
(359, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 15:11:58'),
(360, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 15:52:57'),
(361, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '20', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-19 15:54:53'),
(362, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '20', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-19 15:56:08'),
(363, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '16', NULL, '2025-08-19 15:57:14'),
(364, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '17', NULL, '2025-08-19 15:57:23'),
(365, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '20', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-19 15:57:46'),
(366, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 16:03:08'),
(367, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '20', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-19 16:06:10'),
(368, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '20', '{\"title\":\"matyizgatasok\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-19 16:07:23'),
(369, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 16:08:23'),
(370, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 16:09:26'),
(371, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 16:12:34'),
(372, NULL, '192.168.1.223', 'PRICE_CREATED', 'price', '225', '{\"formData\":{\"_csrf\":\"an2jBswz-JL9TOQatoijjzNZZP-QEYk4WEv8\",\"facility_id\":\"1\",\"resource_id\":\"38\",\"description\":\"sdfsdfsfdsfds\",\"price\":\"1\",\"unit\":\"óra\",\"user_group\":\"Mindenki\",\"is_active\":\"1\"}}', '2025-08-19 16:13:46'),
(373, NULL, '192.168.1.223', 'PRICE_DELETED', 'price', '225', '{\"deletedPriceData\":{\"id\":\"225\"}}', '2025-08-19 16:13:55'),
(374, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 16:15:35'),
(375, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '21', '{\"title\":\"asddsa\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-19 16:17:31'),
(376, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '15', NULL, '2025-08-19 16:20:58'),
(377, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '5', NULL, '2025-08-19 16:21:05'),
(378, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '7', NULL, '2025-08-19 16:21:08'),
(379, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 16:34:22'),
(380, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 16:38:01'),
(381, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '21', '{\"title\":\"asddsa\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-19 16:38:22'),
(382, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '21', '{\"generated\":10,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-19 16:38:33'),
(383, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '21', '{\"generated\":0,\"skipped_conflict\":0,\"skipped_existing\":10}', '2025-08-19 16:38:59'),
(384, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '21', '{\"title\":\"asddsa\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-19 16:40:10'),
(385, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '21', '{\"generated\":10,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-19 16:40:12'),
(386, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 16:47:57'),
(387, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '21', '{\"generated\":10,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-19 16:48:03'),
(388, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '21', '{\"title\":\"asddsa\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-19 16:50:00'),
(389, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '21', '{\"generated\":10,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-19 16:50:03'),
(390, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 16:56:45'),
(391, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-19 16:57:39'),
(392, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '21', '{\"generated\":10,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-19 16:57:49'),
(393, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-20 07:36:34'),
(394, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '21', NULL, '2025-08-20 07:48:09'),
(395, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '24', '{\"title\":\"qwe\",\"resource_id\":\"38\",\"user_id\":\"23\"}', '2025-08-20 07:49:00'),
(396, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-20 07:52:53'),
(397, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '20', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 07:54:48'),
(398, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '24', '{\"title\":\"qwe\",\"resource_id\":\"38\",\"user_id\":\"23\",\"status\":\"active\"}', '2025-08-20 07:55:01'),
(399, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-20 07:56:26'),
(400, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '27', '{\"title\":\"\",\"resource_id\":\"39\",\"user_id\":\"\"}', '2025-08-20 07:57:58'),
(401, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-20 08:03:49'),
(402, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '28', '{\"title\":\"\",\"resource_id\":\"39\",\"user_id\":\"\"}', '2025-08-20 08:04:19'),
(403, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '27', '{\"title\":\"\",\"resource_id\":\"39\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-20 08:04:59'),
(404, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '27', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 08:05:03'),
(405, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '24', '{\"generated\":0,\"skipped_conflict\":13,\"skipped_existing\":0}', '2025-08-20 08:05:07'),
(406, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-20 08:07:39'),
(407, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '24', '{\"generated\":0,\"skipped_conflict\":13,\"skipped_existing\":0}', '2025-08-20 08:17:02'),
(408, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '20', NULL, '2025-08-20 08:17:16'),
(409, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '24', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 08:17:20'),
(410, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '28', NULL, '2025-08-20 08:17:51'),
(411, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '24', NULL, '2025-08-20 08:18:18'),
(412, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '27', NULL, '2025-08-20 08:18:21');
INSERT INTO `audit_logs` (`id`, `user_id`, `ip_address`, `action_type`, `target_entity_type`, `target_entity_id`, `details`, `timestamp`) VALUES
(413, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '29', '{\"title\":\"qwe\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-20 08:18:50'),
(414, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '30', '{\"title\":\"qwe\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-20 08:25:45'),
(415, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-20 08:27:43'),
(416, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '29', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 08:28:06'),
(417, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '30', '{\"generated\":0,\"skipped_conflict\":13,\"skipped_existing\":0}', '2025-08-20 08:28:08'),
(418, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '30', '{\"title\":\"qwe\",\"resource_id\":\"39\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-20 08:31:32'),
(419, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '30', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 08:31:35'),
(420, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-20 08:34:56'),
(421, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '29', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 08:35:41'),
(422, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '31', '{\"title\":\"\",\"resource_id\":\"10\",\"user_id\":\"10\"}', '2025-08-20 08:43:06'),
(423, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '31', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 08:43:13'),
(424, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-20 20:47:16'),
(425, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '31', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 20:47:36'),
(426, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '29', '{\"title\":\"qwe\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-20 20:49:08'),
(427, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '29', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 20:49:11'),
(428, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '29', NULL, '2025-08-20 20:50:04'),
(429, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '30', NULL, '2025-08-20 20:50:07'),
(430, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '31', NULL, '2025-08-20 20:50:13'),
(431, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '32', '{\"title\":\"test\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-20 20:51:06'),
(432, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '32', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 20:53:33'),
(433, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '32', NULL, '2025-08-20 20:56:48'),
(434, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '33', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"\"}', '2025-08-20 20:57:39'),
(435, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '33', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-20 20:57:53'),
(436, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '33', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 20:57:56'),
(437, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '34', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-20 20:59:08'),
(438, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '34', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-20 20:59:19'),
(439, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-20 22:14:43'),
(440, 51, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '51', NULL, '2025-08-20 22:14:48'),
(441, 51, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '51', NULL, '2025-08-21 07:36:00'),
(442, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 07:36:09'),
(443, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 07:43:32'),
(444, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '33', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 07:44:09'),
(445, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '34', NULL, '2025-08-21 07:44:28'),
(446, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '33', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 07:44:50'),
(447, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '33', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 07:44:53'),
(448, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 07:53:43'),
(449, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '33', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 07:54:05'),
(450, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '33', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 07:54:10'),
(451, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '35', '{\"title\":\"\",\"resource_id\":\"39\",\"user_id\":\"10\"}', '2025-08-21 07:55:42'),
(452, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 07:57:40'),
(453, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '35', '{\"title\":\"\",\"resource_id\":\"39\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 07:58:21'),
(454, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '35', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 07:58:24'),
(455, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '33', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 07:58:33'),
(456, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '33', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 07:58:36'),
(457, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '35', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 07:58:39'),
(458, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '36', '{\"title\":\"asd\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-21 08:01:06'),
(459, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '36', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:02:38'),
(460, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 08:09:27'),
(461, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '36', NULL, '2025-08-21 08:10:27'),
(462, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '33', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:10:29'),
(463, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '35', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:10:32'),
(464, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '35', '{\"title\":\"\",\"resource_id\":\"39\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 08:11:03'),
(465, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '35', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:11:05'),
(466, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '33', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 08:11:42'),
(467, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '35', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:11:46'),
(468, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '33', '{\"generated\":15,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:11:50'),
(469, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 08:17:02'),
(470, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '35', '{\"title\":\"\",\"resource_id\":\"39\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 08:17:44'),
(471, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '33', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 08:17:51'),
(472, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '35', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:17:55'),
(473, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '33', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:17:57'),
(474, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '35', '{\"title\":\"\",\"resource_id\":\"39\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 08:20:37'),
(475, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '33', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:21:20'),
(476, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '35', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:22:12'),
(477, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '37', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-21 08:26:45'),
(478, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '37', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:26:55'),
(479, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '37', '{\"title\":\"\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 08:28:45'),
(480, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 08:40:02'),
(481, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '37', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:40:36'),
(482, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '37', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:41:19'),
(483, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '37', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 08:42:14'),
(484, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 09:18:31'),
(485, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"peoky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-21 09:21:07'),
(486, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 09:21:11'),
(487, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '37', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:22:17'),
(488, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 09:26:53'),
(489, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '37', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:27:36'),
(490, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '37', '{\"title\":\"asdasdasdasd\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 09:29:47'),
(491, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '37', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:29:50'),
(492, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 09:36:16'),
(493, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '37', '{\"generated\":14,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:36:44'),
(494, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '35', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:37:22'),
(495, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '35', '{\"title\":\"\",\"resource_id\":\"39\",\"user_id\":\"10\",\"status\":\"inactive\"}', '2025-08-21 09:38:32'),
(496, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '35', NULL, '2025-08-21 09:40:27'),
(497, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '33', NULL, '2025-08-21 09:40:30'),
(498, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_DELETED', 'recurring_booking_series', '37', NULL, '2025-08-21 09:40:33'),
(499, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '38', '{\"title\":\"teszt\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-21 09:42:06'),
(500, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '38', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:42:56'),
(501, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '38', '{\"title\":\"teszt\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 09:44:10'),
(502, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '38', '{\"generated\":19,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:44:22'),
(503, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '38', '{\"title\":\"teszt\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 09:48:50'),
(504, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '38', '{\"generated\":5,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:48:53'),
(505, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 09:49:25'),
(506, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '38', '{\"generated\":5,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:49:51'),
(507, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 09:53:07'),
(508, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '38', '{\"generated\":5,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:53:15'),
(509, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 09:54:16'),
(510, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '38', '{\"generated\":5,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:54:23'),
(511, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '38', '{\"title\":\"teszt\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 09:55:58'),
(512, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '38', '{\"generated\":5,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 09:56:02'),
(513, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '38', '{\"title\":\"teszt\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 10:02:26'),
(514, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '38', '{\"generated\":5,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 10:02:29'),
(515, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '39', '{\"title\":\"teszt2\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-21 10:04:57'),
(516, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '39', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 10:05:02'),
(517, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '39', '{\"title\":\"teszt2\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 10:05:20'),
(518, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '39', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 10:05:23'),
(519, NULL, '192.168.1.223', 'RECURRING_BOOKING_SERIES_UPDATED', 'recurring_booking_series', '39', '{\"title\":\"teszt2\",\"resource_id\":\"38\",\"user_id\":\"10\",\"status\":\"active\"}', '2025-08-21 10:05:49'),
(520, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '39', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 10:05:51'),
(521, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '39', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 10:07:23'),
(522, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '39', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-21 10:07:36'),
(523, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 10:13:36'),
(524, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-21 10:44:07'),
(525, 24, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '24', NULL, '2025-08-21 10:44:15'),
(526, 24, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '24', NULL, '2025-08-21 10:51:19'),
(527, 24, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '24', NULL, '2025-08-21 10:53:08'),
(528, 24, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '24', NULL, '2025-08-21 10:53:59'),
(529, 24, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '24', NULL, '2025-08-21 10:55:27'),
(530, 24, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '24', NULL, '2025-08-21 10:56:26'),
(531, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 10:56:30'),
(532, 24, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '24', NULL, '2025-08-21 11:00:22'),
(533, 24, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '24', NULL, '2025-08-21 11:02:41'),
(534, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-21 11:02:52'),
(535, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-21 12:54:17'),
(536, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-21 12:58:48'),
(537, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-21 13:00:48'),
(538, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-21 13:01:37'),
(539, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-22 05:31:40'),
(540, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-22 05:32:54'),
(541, 51, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '51', NULL, '2025-08-22 05:32:58'),
(542, 51, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '51', NULL, '2025-08-22 05:33:21'),
(543, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-22 05:33:26'),
(544, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-22 05:35:14'),
(545, 10, '127.0.0.1', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-22 05:39:48'),
(546, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-22 17:18:29'),
(547, NULL, '192.168.1.223', 'NEWS_UPDATED', 'news', '16', '{\"title\":\"pistikeasd\",\"slug\":\"pistaaaa\"}', '2025-08-22 17:19:32'),
(548, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-23 05:44:19'),
(549, 10, '192.168.1.223', 'PRODUCT_UPDATED', 'product', '1', '{\"name\":\"nigger\",\"category\":\"Egyéb\",\"price\":\"10\",\"stock_quantity\":\"50\"}', '2025-08-23 05:46:12'),
(550, 10, '192.168.1.223', 'PRODUCT_CREATED', 'product', '5', '{\"name\":\"tegla szelet\",\"category\":\"Üdítő\",\"price\":\"100\",\"stock_quantity\":\"50\"}', '2025-08-23 05:48:22'),
(551, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-23 06:28:05'),
(552, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-23 06:29:17'),
(553, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-23 06:32:23'),
(554, 10, '192.168.1.223', 'USER_UPDATED', 'user', '1', '{\"username\":\"admin_user\",\"email\":\"admin@example.com\",\"fullname\":\"Adminisztrátor\"}', '2025-08-23 06:32:54'),
(557, 10, '192.168.1.223', 'USER_UPDATED', 'user', '6', '{\"username\":\"asd\",\"email\":\"proky200sssssss3@gmail.com\",\"fullname\":\"asdasd\"}', '2025-08-23 06:35:45'),
(558, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-23 06:36:16'),
(559, 6, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '6', NULL, '2025-08-23 06:36:24'),
(560, 6, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '6', NULL, '2025-08-23 06:37:07'),
(561, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-23 06:37:13'),
(562, 10, '192.168.1.223', 'USER_UPDATED', 'user', '6', '{\"username\":\"asd\",\"email\":\"proky200sssssss3@gmail.com\",\"fullname\":\"asdasd\"}', '2025-08-23 06:39:02'),
(563, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-23 06:39:15'),
(564, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"asd\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-23 06:39:23'),
(565, 6, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '6', NULL, '2025-08-23 06:39:29'),
(566, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-23 06:57:32'),
(567, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"asd\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-23 07:00:24'),
(568, 6, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '6', NULL, '2025-08-23 07:00:29'),
(569, 6, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '6', NULL, '2025-08-23 07:02:21'),
(570, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-23 07:02:28'),
(571, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-23 07:03:52'),
(572, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-23 07:05:43'),
(573, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-23 07:05:48'),
(574, 10, '192.168.1.223', 'USER_UPDATED', 'user', '1', '{\"username\":\"admin_user\",\"email\":\"admin@example.com\",\"fullname\":\"Adminisztrátor\"}', '2025-08-23 07:06:18'),
(575, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-23 21:15:06'),
(576, 10, '192.168.1.223', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '15', '{\"assignedUserId\":15,\"assignedUserEmail\":\"asdasddsa@asd.com\",\"facilityId\":\"1\",\"roleId\":\"6\",\"assignedBy\":10}', '2025-08-23 21:19:36'),
(577, 15, '192.168.1.14', 'USER_LOGIN_SUCCESS', 'user', '15', NULL, '2025-08-23 21:31:10'),
(578, 10, '192.168.1.223', 'USER_UPDATED', 'user', '15', '{\"username\":\"pancsika\",\"email\":\"asdasddsa@asd.com\",\"fullname\":\"biribarinom\"}', '2025-08-23 21:33:28'),
(579, 10, '192.168.1.223', 'USER_UPDATED', 'user', '15', '{\"username\":\"pancsika\",\"email\":\"asdasddsa@asd.com\",\"fullname\":\"biribarinom\"}', '2025-08-23 21:34:03'),
(580, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-23 22:40:36'),
(581, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-23 22:40:40'),
(582, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 00:37:04'),
(583, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-24 01:04:19'),
(584, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"n\",\"reason\":\"Missing credentials\"}', '2025-08-24 01:04:26'),
(585, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 01:15:17'),
(586, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-24 01:36:56'),
(587, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 01:37:02'),
(588, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 02:32:31'),
(589, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-24 02:33:31'),
(590, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 03:08:15'),
(591, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-24 03:08:40'),
(592, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 03:11:17'),
(593, 10, '192.168.1.223', 'FACILITY_IMAGE_UPLOAD', 'facilities', NULL, '{\"fileName\":\"facility-listing-1756005116408.png\",\"imageType\":\"listing\",\"fileSize\":425560}', '2025-08-24 03:11:56'),
(594, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-24 03:12:23'),
(595, 10, '192.168.1.223', 'FACILITY_IMAGE_UPLOAD', 'facilities', NULL, '{\"fileName\":\"facility-listing-1756005187189.png\",\"imageType\":\"listing\",\"fileSize\":1009780}', '2025-08-24 03:13:07'),
(596, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-24 03:13:56'),
(597, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 03:18:52'),
(598, 10, '192.168.1.223', 'FACILITY_IMAGE_UPLOAD', 'facilities', NULL, '{\"fileName\":\"facility-listing-1756005543858.png\",\"imageType\":\"listing\",\"fileSize\":1009780}', '2025-08-24 03:19:03'),
(599, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-24 03:19:13'),
(600, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 03:33:05'),
(601, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-24 03:33:18'),
(602, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-24 03:34:11'),
(603, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"\",\"reason\":\"Missing credentials\"}', '2025-08-24 13:25:02'),
(604, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"\",\"reason\":\"Missing credentials\"}', '2025-08-24 13:25:12'),
(605, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"\",\"reason\":\"Missing credentials\"}', '2025-08-24 13:25:17'),
(606, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 13:56:40'),
(607, 10, '192.168.1.223', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '53', '{\"assignedUserId\":53,\"assignedUserEmail\":\"proky@gmail.com\",\"facilityId\":\"1\",\"roleId\":\"3\",\"assignedBy\":10}', '2025-08-24 19:06:13'),
(608, 10, '192.168.1.223', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '10', '{\"assignedUserId\":10,\"assignedUserEmail\":\"proky2003@gmail.com\",\"facilityId\":\"1\",\"roleId\":\"3\",\"assignedBy\":10}', '2025-08-24 19:06:36'),
(609, 10, '192.168.1.223', 'USER_UPDATED', 'user', '53', '{\"username\":\"prokyprokyproky\",\"email\":\"proky@gmail.com\",\"fullname\":\"proky\"}', '2025-08-24 19:08:37'),
(610, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:15:21'),
(611, 10, '192.168.1.223', 'ADMIN_ROLE_REMOVED', 'user_facility_role', '54', '{\"removedUserId\":\"54\",\"removedUserEmail\":\"asd6@icloude.com\",\"removedUserName\":null,\"facilityId\":\"1\",\"roleId\":\"6\",\"removedBy\":\"proky\",\"removedByName\":\"\"}', '2025-08-24 19:15:36'),
(612, 10, '192.168.1.223', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '54', '{\"assignedUserId\":54,\"assignedUserEmail\":\"asd6@icloude.com\",\"facilityId\":\"1\",\"roleId\":\"6\",\"assignedBy\":10}', '2025-08-24 19:15:55'),
(613, 10, '192.168.1.223', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '54', '{\"assignedUserId\":54,\"assignedUserEmail\":\"asd6@icloude.com\",\"facilityId\":\"2\",\"roleId\":\"6\",\"assignedBy\":10}', '2025-08-24 19:16:04'),
(614, 10, '192.168.1.223', 'ADMIN_ROLE_REMOVED', 'user_facility_role', '54', '{\"removedUserId\":\"54\",\"removedUserEmail\":\"asd6@icloude.com\",\"removedUserName\":null,\"facilityId\":\"1\",\"roleId\":\"6\",\"removedBy\":\"proky\",\"removedByName\":\"\"}', '2025-08-24 19:16:11'),
(615, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:23:42'),
(616, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:24:20'),
(617, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:25:09'),
(618, 10, '192.168.1.223', 'GLOBAL_ROLE_ASSIGNED', 'user_role', '54', '{\"assignedUserId\":54,\"assignedUserEmail\":\"asd6@icloude.com\",\"roleId\":\"2\",\"assignedBy\":10}', '2025-08-24 19:25:40'),
(619, 10, '192.168.1.223', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '54', '{\"assignedUserId\":54,\"assignedUserEmail\":\"asd6@icloude.com\",\"facilityId\":\"1\",\"roleId\":\"6\",\"assignedBy\":10}', '2025-08-24 19:26:32'),
(620, 10, '192.168.1.223', 'GLOBAL_ROLE_ASSIGNED', 'user_role', '54', '{\"assignedUserId\":54,\"assignedUserEmail\":\"asd6@icloude.com\",\"roleId\":\"6\",\"assignedBy\":10}', '2025-08-24 19:27:30'),
(621, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:29:41'),
(622, 10, '192.168.1.223', 'ADMIN_ROLE_REMOVED', 'user_facility_role', '6', '{\"removedUserId\":\"6\",\"removedUserEmail\":\"proky200sssssss3@gmail.com\",\"removedUserName\":\"asdasd\",\"facilityId\":\"5\",\"roleId\":\"3\",\"removedBy\":\"proky\",\"removedByName\":\"\"}', '2025-08-24 19:32:37'),
(623, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:36:49'),
(624, 10, '192.168.1.223', 'GLOBAL_ROLE_REMOVED', 'user_role', '54', '{\"removedUserId\":\"54\",\"removedUserEmail\":\"asd6@icloude.com\",\"removedUserName\":null,\"roleId\":\"2\",\"removedBy\":\"proky\"}', '2025-08-24 19:38:52'),
(625, 10, '192.168.1.223', 'GLOBAL_ROLE_REMOVED', 'user_role', '54', '{\"removedUserId\":\"54\",\"removedUserEmail\":\"asd6@icloude.com\",\"removedUserName\":null,\"roleId\":\"6\",\"removedBy\":\"proky\"}', '2025-08-24 19:39:00'),
(626, 10, '192.168.1.223', 'GLOBAL_ROLE_ASSIGNED', 'user_role', '54', '{\"assignedUserId\":54,\"assignedUserEmail\":\"asd6@icloude.com\",\"roleId\":\"6\",\"assignedBy\":10}', '2025-08-24 19:39:28'),
(627, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:44:48'),
(628, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:51:07'),
(629, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:51:59'),
(630, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:55:20'),
(631, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 19:57:49'),
(632, 10, '192.168.1.223', 'USER_UPDATED', 'user', '1', '{\"username\":\"admin_user\",\"email\":\"admin@example.com\",\"fullname\":\"Adminisztrátor\"}', '2025-08-24 19:58:06'),
(633, 10, '192.168.1.223', 'USER_UPDATED', 'user', '1', '{\"username\":\"admin_user\",\"email\":\"admin@example.com\",\"fullname\":\"Adminisztrátor\"}', '2025-08-24 19:58:22'),
(636, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 20:11:21'),
(637, 10, '192.168.1.223', 'ADMIN_ROLE_REMOVED', 'user_facility_role', '10', '{\"removedUserId\":\"10\",\"removedUserEmail\":\"proky2003@gmail.com\",\"removedUserName\":\"proky b\",\"facilityId\":\"1\",\"roleId\":\"3\",\"removedBy\":\"proky\",\"removedByName\":\"\"}', '2025-08-24 20:11:46'),
(638, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 20:12:59'),
(639, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 20:13:14'),
(640, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-24 20:14:38'),
(641, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-24 20:14:43'),
(642, 31, '192.168.1.223', 'GLOBAL_ROLE_REMOVED', 'user_role', '31', '{\"removedUserId\":\"31\",\"removedUserEmail\":\"iroda@iroda.com\",\"removedUserName\":\"iroda\",\"roleId\":\"2\",\"removedBy\":\"iroda\"}', '2025-08-24 20:17:22'),
(643, 31, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '31', NULL, '2025-08-24 20:17:55'),
(644, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 20:18:00'),
(647, 10, '192.168.1.223', 'GLOBAL_ROLE_REMOVED', 'user_role', '10', '{\"removedUserId\":\"10\",\"removedUserEmail\":\"proky2003@gmail.com\",\"removedUserName\":\"proky b\",\"roleId\":\"2\",\"removedBy\":\"proky\"}', '2025-08-24 20:19:49'),
(648, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-24 20:20:25'),
(649, NULL, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '32', NULL, '2025-08-24 20:20:34'),
(650, NULL, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '32', NULL, '2025-08-24 20:20:46'),
(651, 15, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '15', NULL, '2025-08-24 20:20:52'),
(652, 15, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '15', NULL, '2025-08-24 20:23:48'),
(653, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 20:23:53'),
(654, 10, '192.168.1.223', 'ADMIN_ROLE_ASSIGNED', 'user_facility_role', '10', '{\"assignedUserId\":10,\"assignedUserEmail\":\"proky2003@gmail.com\",\"facilityId\":\"1\",\"roleId\":\"3\",\"assignedBy\":10}', '2025-08-24 20:26:06'),
(655, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 20:32:16'),
(656, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 20:34:28'),
(657, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 20:44:57'),
(658, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-24 21:48:46'),
(659, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 21:49:03'),
(660, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-24 21:51:38'),
(661, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"iroda\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-24 21:51:43'),
(662, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"iroda\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-24 21:51:51'),
(663, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-24 21:52:02'),
(664, 31, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '31', NULL, '2025-08-24 22:03:55'),
(665, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 22:04:03'),
(666, 10, '192.168.1.223', 'USER_UPDATED', 'user', '6', '{\"username\":\"asd\",\"email\":\"proky200sssssss3@gmail.com\",\"fullname\":\"asdasd\"}', '2025-08-24 22:05:36'),
(667, 10, '192.168.1.223', 'USER_UPDATED', 'user', '6', '{\"username\":\"asd\",\"email\":\"proky200sssssss3@gmail.com\",\"fullname\":\"asdasd\"}', '2025-08-24 22:05:58'),
(668, 10, '192.168.1.223', 'USER_UPDATED', 'user', '6', '{\"username\":\"asd\",\"email\":\"proky200sssssss3@gmail.com\",\"fullname\":\"asdasd\"}', '2025-08-24 22:06:26'),
(669, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-24 22:06:36'),
(670, 6, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '6', NULL, '2025-08-24 22:06:43'),
(671, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 22:10:52'),
(672, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 22:14:50'),
(673, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 22:29:47'),
(675, 10, '192.168.1.223', 'USER_UPDATED', 'user', '15', '{\"username\":\"pancsika\",\"email\":\"asdasddsa@asd.com\",\"fullname\":\"biribarinom\"}', '2025-08-24 22:32:35'),
(676, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-24 22:32:49'),
(677, 15, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '15', NULL, '2025-08-24 22:32:58'),
(678, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 22:49:19'),
(679, 10, '192.168.1.223', 'USER_UPDATED', 'user', '14', '{\"username\":\"kiskuksi\",\"email\":\"pproky2003@gmail.com\",\"fullname\":\"kiskuksi\"}', '2025-08-24 22:50:57'),
(680, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-24 22:51:05'),
(681, 14, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '14', NULL, '2025-08-24 22:51:10'),
(682, 14, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '14', NULL, '2025-08-24 22:53:59'),
(683, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"kiskuksi\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-24 22:54:55'),
(684, 14, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '14', NULL, '2025-08-24 22:55:05'),
(685, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-24 23:04:46'),
(686, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 23:04:50'),
(687, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-24 23:13:53'),
(688, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-24 23:14:48'),
(689, 31, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '31', NULL, '2025-08-24 23:14:55'),
(690, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 12:14:05'),
(691, 10, '192.168.1.223', 'USER_LOGOUT_SUCCESS', 'user', '10', NULL, '2025-08-25 12:18:08'),
(692, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-25 12:18:14'),
(693, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 12:18:19'),
(694, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 12:34:15'),
(695, NULL, '192.168.1.223', 'NEWS_UPDATED', 'news', '24', '{\"title\":\"Erzsike\",\"slug\":\"erzsike\"}', '2025-08-25 12:34:58'),
(696, NULL, '192.168.1.223', 'NEWS_UPDATED', 'news', '24', '{\"title\":\"Erzsike\",\"slug\":\"erzsike\"}', '2025-08-25 12:37:02'),
(697, NULL, '192.168.1.223', 'NEWS_UPDATED', 'news', '24', '{\"title\":\"Erzsike\",\"slug\":\"erzsike\"}', '2025-08-25 12:38:52'),
(698, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 12:41:23'),
(699, NULL, '192.168.1.223', 'NEWS_UPDATED', 'news', '24', '{\"title\":\"Erzsike\",\"slug\":\"erzsike\"}', '2025-08-25 12:41:42'),
(700, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 12:44:48'),
(701, 10, '192.168.1.223', 'FACILITY_IMAGE_UPLOAD', 'facilities', NULL, '{\"imageType\":\"listing\",\"fileSize\":106}', '2025-08-25 12:45:06'),
(702, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-25 12:45:32'),
(703, 10, '192.168.1.223', 'FACILITY_IMAGE_UPLOAD', 'facilities', NULL, '{\"imageType\":\"listing\",\"fileSize\":72}', '2025-08-25 12:51:09'),
(704, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-25 12:51:17'),
(705, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 13:01:44'),
(706, NULL, '192.168.1.223', 'NEWS_UPDATED', 'news', '24', '{\"title\":\"Erzsike\",\"slug\":\"erzsike\"}', '2025-08-25 13:03:41'),
(707, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 13:09:45'),
(708, NULL, '192.168.1.223', 'NEWS_UPDATED', 'news', '24', '{\"title\":\"Erzsike\",\"slug\":\"erzsike\"}', '2025-08-25 13:10:05'),
(709, NULL, '192.168.1.223', 'NEWS_UPDATED', 'news', '23', '{\"title\":\"Pancsika part 2\",\"slug\":\"pancsika-part-2\"}', '2025-08-25 13:11:29'),
(710, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 13:18:29'),
(711, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 13:26:58'),
(712, 10, '192.168.1.223', 'FACILITY_HOUSE_RULES_PDF_UPLOAD', 'facilities', NULL, '{\"fileName\":\"hazirend-eltesportkft.pdf\",\"pdfUrl\":\"/dokumentumok/hazirendek/hazirend-hazirend-eltesportkft-1756128471129.pdf\",\"fileSize\":146360}', '2025-08-25 13:27:51'),
(713, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '5', '{\"name\":\"Vízisporttelep\",\"slug\":\"vizisporttelep\"}', '2025-08-25 13:28:17'),
(714, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-25 13:35:38'),
(715, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-25 13:36:13'),
(716, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '3', '{\"name\":\"Mérnök Utca\",\"slug\":\"mernok-utca\"}', '2025-08-25 13:38:34'),
(717, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-25 13:39:23'),
(718, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-25 13:42:05'),
(719, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '2', '{\"name\":\"Bogdánfy U. 10./B\",\"slug\":\"bogdanfy-b\"}', '2025-08-25 13:42:54'),
(720, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '3', '{\"name\":\"Mérnök Utca\",\"slug\":\"mernok-utca\"}', '2025-08-25 13:43:01'),
(721, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '4', '{\"name\":\"Tüskecsarnok\",\"slug\":\"tuskecsarnok\"}', '2025-08-25 13:43:11'),
(722, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '5', '{\"name\":\"Vízisporttelep\",\"slug\":\"vizisporttelep\"}', '2025-08-25 13:43:21'),
(723, 10, '192.168.1.223', 'FACILITY_UPDATED', 'facility', '1', '{\"name\":\"Bogdanfy 10/A\",\"slug\":\"bogdanfy-a\"}', '2025-08-25 13:48:41'),
(724, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 16:29:04'),
(725, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '45', '{\"filename\":\"gallery-1756139674820-419261019.webp\",\"title\":\"asd\",\"category\":\"asd\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 16:34:36'),
(726, 10, '192.168.1.223', 'GALLERY_IMAGE_DELETE', 'gallery_image', '45', '{\"filename\":\"/uploads/gallery/gallery-1756139674820-419261019.webp\"}', '2025-08-25 17:11:43'),
(727, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 17:28:30'),
(728, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '46', '{\"filename\":\"gallery-1756142972947-105653252.webp\",\"title\":null,\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 17:29:33'),
(729, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 17:33:10'),
(730, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '47', '{\"filename\":\"gallery-1756143301538-40566571.webp\",\"title\":null,\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 17:35:03'),
(731, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 17:37:02'),
(732, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '48', '{\"filename\":\"gallery-1756143500702-907061480.webp\",\"title\":null,\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 17:38:20'),
(733, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 17:40:54'),
(734, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 17:42:09'),
(735, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 17:43:43'),
(736, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 17:44:26'),
(737, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '49', '{\"filename\":\"gallery-1756143890656-482843020.webp\",\"title\":null,\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 17:44:50'),
(738, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 17:47:47'),
(739, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 17:52:10'),
(740, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '50', '{\"filename\":\"gallery-1756144369479-235962454.webp\",\"title\":null,\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 17:52:49'),
(741, 10, '192.168.1.223', 'GALLERY_IMAGE_DELETE', 'gallery_image', '50', '{\"filename\":\"/uploads/gallery/gallery-1756144369479-235962454.webp\"}', '2025-08-25 17:52:56'),
(742, 10, '192.168.1.223', 'GALLERY_IMAGE_DELETE', 'gallery_image', '49', '{\"filename\":\"/uploads/gallery/gallery-1756143890656-482843020.webp\"}', '2025-08-25 17:52:59'),
(743, 10, '192.168.1.223', 'GALLERY_IMAGE_DELETE', 'gallery_image', '48', '{\"filename\":\"/uploads/gallery/gallery-1756143500702-907061480.webp\"}', '2025-08-25 17:53:01'),
(744, 10, '192.168.1.223', 'GALLERY_IMAGE_DELETE', 'gallery_image', '47', '{\"filename\":\"/uploads/gallery/gallery-1756143301538-40566571.webp\"}', '2025-08-25 17:53:04'),
(745, 10, '192.168.1.223', 'GALLERY_IMAGE_DELETE', 'gallery_image', '46', '{\"filename\":\"/uploads/gallery/gallery-1756142972947-105653252.webp\"}', '2025-08-25 17:53:06'),
(746, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '51', '{\"filename\":\"gallery-1756144756933-120696095.webp\",\"title\":null,\"category\":\"bogdanfy-a\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 17:59:17'),
(747, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '52', '{\"filename\":\"gallery-1756144799717-105664275.webp\",\"title\":null,\"category\":\"bogdanfy-a\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:00:00'),
(748, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '53', '{\"filename\":\"gallery-1756144814363-762761243.webp\",\"title\":null,\"category\":\"bogdanfy-a\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:00:14'),
(749, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '54', '{\"filename\":\"gallery-1756144828227-517279972.webp\",\"title\":null,\"category\":\"bogdanfy-a\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:00:28'),
(750, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '55', '{\"filename\":\"gallery-1756144841830-505312503.webp\",\"title\":null,\"category\":\"bogdanfy-a\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:00:42'),
(751, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '56', '{\"filename\":\"gallery-1756144855311-969533738.webp\",\"title\":null,\"category\":\"bogdanfy-a\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:00:55'),
(752, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '57', '{\"filename\":\"gallery-1756144873185-885218688.webp\",\"title\":null,\"category\":\"bogdanfy-a\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:01:13'),
(753, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '58', '{\"filename\":\"gallery-1756144918159-47952971.webp\",\"title\":null,\"category\":\"bogdanfy-a\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:01:58'),
(754, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '59', '{\"filename\":\"gallery-1756144931352-983964031.webp\",\"title\":null,\"category\":\"bogdanfy-a\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:02:12'),
(755, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '60', '{\"filename\":\"gallery-1756144981016-463253322.webp\",\"title\":null,\"category\":\"bogdanfy-b\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:03:02'),
(756, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '61', '{\"filename\":\"gallery-1756144994724-905498158.webp\",\"title\":null,\"category\":\"bogdanfy-b\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:03:15'),
(757, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '62', '{\"filename\":\"gallery-1756145011534-894027737.webp\",\"title\":null,\"category\":\"bogdanfy-b\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:03:32'),
(758, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '63', '{\"filename\":\"gallery-1756145036684-600308443.webp\",\"title\":null,\"category\":\"bogdanfy-b\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:03:57'),
(759, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '64', '{\"filename\":\"gallery-1756145054412-633314457.webp\",\"title\":null,\"category\":\"bogdanfy-b\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:04:15');
INSERT INTO `audit_logs` (`id`, `user_id`, `ip_address`, `action_type`, `target_entity_type`, `target_entity_id`, `details`, `timestamp`) VALUES
(760, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '65', '{\"filename\":\"gallery-1756145069318-62044550.webp\",\"title\":null,\"category\":\"bogdanfy-b\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:04:29'),
(761, 10, '192.168.1.223', 'GALLERY_IMAGE_UPDATE', 'gallery_image', '65', '{\"title\":\"\",\"category\":\"bogdánfy-b\",\"imageReplaced\":false,\"originalFileName\":null,\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Csak adatok frissítése (API)\"}', '2025-08-25 18:05:06'),
(762, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '66', '{\"filename\":\"gallery-1756145154711-637171376.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:05:54'),
(763, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '67', '{\"filename\":\"gallery-1756145176138-96853737.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:06:16'),
(764, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '68', '{\"filename\":\"gallery-1756145192398-580386415.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:06:32'),
(765, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '69', '{\"filename\":\"gallery-1756145327194-524055963.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:08:47'),
(766, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '70', '{\"filename\":\"gallery-1756145344241-759265772.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:09:04'),
(767, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '71', '{\"filename\":\"gallery-1756145360056-302282920.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:09:20'),
(768, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '72', '{\"filename\":\"gallery-1756145388331-957637416.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:09:48'),
(769, 10, '192.168.1.223', 'GALLERY_IMAGE_REPLACE', 'gallery_image', '71', '{\"title\":\"\",\"category\":\"mernok-utca\",\"imageReplaced\":true,\"originalFileName\":\"mernokutca-06.jpg\",\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Kép és adatok frissítése (API)\"}', '2025-08-25 18:10:05'),
(770, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '73', '{\"filename\":\"gallery-1756145813212-116400075.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:16:53'),
(771, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '74', '{\"filename\":\"gallery-1756145826508-824398550.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:17:06'),
(772, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '75', '{\"filename\":\"gallery-1756145864277-45103614.webp\",\"title\":null,\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:17:44'),
(773, 10, '192.168.1.223', 'GALLERY_IMAGE_REPLACE', 'gallery_image', '74', '{\"title\":\"\",\"category\":\"mernok-utca\",\"imageReplaced\":true,\"originalFileName\":\"mernokutca-12.jpg\",\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Kép és adatok frissítése (API)\"}', '2025-08-25 18:18:06'),
(774, 10, '192.168.1.223', 'GALLERY_IMAGE_UPDATE', 'gallery_image', '75', '{\"title\":\"\",\"category\":\"mernok-utca\",\"imageReplaced\":false,\"originalFileName\":null,\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Csak adatok frissítése (API)\"}', '2025-08-25 18:18:19'),
(775, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '76', '{\"filename\":\"gallery-1756145930675-248090460.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:18:50'),
(776, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '77', '{\"filename\":\"gallery-1756145951792-4670548.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:19:11'),
(777, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '78', '{\"filename\":\"gallery-1756145966237-548807635.webp\",\"title\":null,\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:19:26'),
(778, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '79', '{\"filename\":\"gallery-1756145983482-279727018.webp\",\"title\":null,\"category\":null,\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:19:43'),
(779, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 18:27:18'),
(780, 10, '192.168.1.223', 'GALLERY_IMAGE_UPDATE', 'gallery_image', '78', '{\"title\":\"\",\"category\":\"mernok-utca\",\"imageReplaced\":false,\"originalFileName\":null,\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Csak adatok frissítése (API)\"}', '2025-08-25 18:27:59'),
(781, 10, '192.168.1.223', 'GALLERY_IMAGE_UPDATE', 'gallery_image', '79', '{\"title\":\"\",\"category\":\"mernok-utca\",\"imageReplaced\":false,\"originalFileName\":null,\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Csak adatok frissítése (API)\"}', '2025-08-25 18:28:05'),
(782, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '80', '{\"filename\":\"gallery-1756147262132-908191332.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:41:02'),
(783, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '81', '{\"filename\":\"gallery-1756147282454-962932686.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:41:22'),
(784, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '82', '{\"filename\":\"gallery-1756147303463-530966365.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:41:43'),
(785, 10, '192.168.1.223', 'GALLERY_IMAGE_REPLACE', 'gallery_image', '82', '{\"title\":\"\",\"category\":\"mernok-utca\",\"imageReplaced\":true,\"originalFileName\":\"mernokutca-16.jpg\",\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Kép és adatok frissítése (API)\"}', '2025-08-25 18:42:01'),
(786, 10, '192.168.1.223', 'GALLERY_IMAGE_UPLOAD', 'gallery_image', '83', '{\"filename\":\"gallery-1756147340310-159682628.webp\",\"title\":null,\"category\":\"mernok-utca\",\"uploadedBy\":\"proky\",\"uploadedByName\":\"\"}', '2025-08-25 18:42:20'),
(787, 10, '192.168.1.223', 'GALLERY_IMAGE_REPLACE', 'gallery_image', '82', '{\"title\":\"\",\"category\":\"mernok-utca\",\"imageReplaced\":true,\"originalFileName\":\"mernokutca-17.jpg\",\"updatedBy\":\"proky\",\"updatedByName\":\"\",\"updateType\":\"Kép és adatok frissítése (API)\"}', '2025-08-25 18:46:24'),
(788, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 22:23:23'),
(789, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 22:35:13'),
(790, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:04:18'),
(791, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:10:59'),
(792, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:11:59'),
(793, NULL, '192.168.1.223', 'USER_LOGIN_FAIL', NULL, NULL, '{\"username\":\"proky\",\"reason\":\"Hibás felhasználónév vagy jelszó.\"}', '2025-08-25 23:13:46'),
(794, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:13:53'),
(795, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:14:22'),
(796, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:15:09'),
(797, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:22:41'),
(798, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:24:52'),
(799, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:39:05'),
(800, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:46:14'),
(801, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:49:39'),
(802, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:51:59'),
(803, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-25 23:55:18'),
(804, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 00:01:20'),
(805, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 00:17:13'),
(806, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 00:19:25'),
(807, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 00:31:15'),
(808, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 00:48:34'),
(809, NULL, '192.168.1.223', 'BOOKING_MARKED_AS_PAID', 'booking', '1594', '{}', '2025-08-26 00:49:03'),
(810, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 00:51:44'),
(811, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 00:53:17'),
(812, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 00:57:50'),
(813, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 01:08:01'),
(814, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 01:11:30'),
(815, NULL, '192.168.1.223', 'BOOKING_MARKED_AS_PAID', 'booking', '1598', '{}', '2025-08-26 01:17:41'),
(816, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 01:24:04'),
(817, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 01:29:36'),
(818, NULL, '192.168.1.223', 'BOOKING_MARKED_AS_PAID', 'booking', '1600', '{}', '2025-08-26 01:29:46'),
(819, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 01:34:45'),
(820, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '40', '{\"title\":\"arazastezst\",\"resource_id\":\"38\",\"user_id\":\"10\"}', '2025-08-26 01:38:35'),
(821, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '40', '{\"generated\":5,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-26 01:38:39'),
(822, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 01:51:40'),
(823, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 01:56:47'),
(824, NULL, '192.168.1.223', 'BOOKING_MARKED_AS_PAID', 'booking', '1607', '{}', '2025-08-26 02:02:18'),
(825, NULL, '192.168.1.223', 'BOOKING_MARKED_AS_PAID', 'booking', '1623', '{}', '2025-08-26 02:02:20'),
(826, NULL, '192.168.1.223', 'BOOKING_MARKED_AS_PAID', 'booking', '1608', '{}', '2025-08-26 02:02:21'),
(827, NULL, '192.168.1.223', 'BOOKING_MARKED_AS_PAID', 'booking', '1610', '{}', '2025-08-26 02:02:23'),
(828, 10, '192.168.1.223', 'RECURRING_BOOKING_SERIES_CREATED', 'recurring_booking_series', '41', '{\"title\":\"dsa\",\"resource_id\":\"39\",\"user_id\":\"10\"}', '2025-08-26 02:04:25'),
(829, NULL, '192.168.1.223', 'RECURRING_INSTANCES_GENERATED', 'recurring_booking_series', '41', '{\"generated\":13,\"skipped_conflict\":0,\"skipped_existing\":0}', '2025-08-26 02:04:30'),
(830, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 02:30:16'),
(831, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 02:36:20'),
(832, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 02:41:35'),
(833, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 02:43:32'),
(834, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 02:45:47'),
(835, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 02:48:08'),
(836, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 02:50:14'),
(837, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 02:52:33'),
(838, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 02:53:53'),
(839, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 02:57:45'),
(840, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 03:01:03'),
(841, 10, '192.168.1.223', 'USER_LOGIN_SUCCESS', 'user', '10', NULL, '2025-08-26 03:02:27');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `bookings`
--

CREATE TABLE `bookings` (
  `id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'Foglaló felhasználó ID-ja (lehet NULL vendég esetén)',
  `resource_id` int(10) UNSIGNED NOT NULL COMMENT 'Foglalt erőforrás ID-ja',
  `start_time` datetime NOT NULL,
  `end_time` datetime NOT NULL,
  `status` enum('pending_user_confirmation','confirmed','cancelled','pending_admin_approval') NOT NULL DEFAULT 'confirmed' COMMENT 'Foglalás státusza',
  `notes` text DEFAULT NULL COMMENT 'Felhasználó megjegyzése a foglaláshoz',
  `guest_name` varchar(100) DEFAULT NULL COMMENT 'Vendég neve, ha nem regisztrált felhasználó',
  `final_price` int(10) UNSIGNED DEFAULT NULL COMMENT 'A foglalás végleges, kiszámított ára a létrehozáskor',
  `payment_status` enum('pending_payment','paid','cancelled_unpaid','cancelled_paid','expired_unpaid','failed','refund_pending','refunded') NOT NULL DEFAULT 'pending_payment',
  `payment_deadline` datetime DEFAULT NULL,
  `checked_in_at` datetime DEFAULT NULL COMMENT 'Becsekkolás időpontja',
  `payment_intent_id` varchar(255) DEFAULT NULL,
  `payment_method` varchar(50) DEFAULT NULL COMMENT 'Használt fizetési mód',
  `payment_gateway_response` text DEFAULT NULL COMMENT 'Fizetési szolgáltató válasza (JSON)',
  `paid_at` datetime DEFAULT NULL,
  `created_by` int(10) UNSIGNED DEFAULT NULL COMMENT 'Foglalást létrehozó felhasználó (ha admin hozza létre másnak)',
  `updated_by` int(10) UNSIGNED DEFAULT NULL COMMENT 'Foglalást utoljára módosító felhasználó',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp() COMMENT 'Foglalás rögzítésének ideje',
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `upcoming_reminder_sent_at` datetime DEFAULT NULL,
  `payment_due_reminder_sent_at` datetime DEFAULT NULL,
  `recurring_booking_series_id` int(10) UNSIGNED DEFAULT NULL,
  `amount_paid` decimal(10,2) DEFAULT NULL COMMENT 'Ténylegesen fizetett összeg',
  `credit_used` decimal(10,2) DEFAULT 0.00 COMMENT 'Felhasznált kredit összege',
  `discount_amount` decimal(10,2) DEFAULT 0.00 COMMENT 'Kedvezmény összege',
  `discount_type` varchar(100) DEFAULT NULL COMMENT 'Kedvezmény típusa',
  `transaction_id` varchar(255) DEFAULT NULL COMMENT 'Tranzakció azonosító'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Pálya és terem foglalások';

--
-- A tábla adatainak kiíratása `bookings`
--

INSERT INTO `bookings` (`id`, `user_id`, `resource_id`, `start_time`, `end_time`, `status`, `notes`, `guest_name`, `final_price`, `payment_status`, `payment_deadline`, `checked_in_at`, `payment_intent_id`, `payment_method`, `payment_gateway_response`, `paid_at`, `created_by`, `updated_by`, `created_at`, `updated_at`, `upcoming_reminder_sent_at`, `payment_due_reminder_sent_at`, `recurring_booking_series_id`, `amount_paid`, `credit_used`, `discount_amount`, `discount_type`, `transaction_id`) VALUES
(1607, 10, 38, '2025-08-28 05:30:00', '2025-08-28 07:00:00', 'confirmed', NULL, NULL, 45, 'paid', NULL, NULL, NULL, NULL, NULL, '2025-08-26 04:02:18', 10, NULL, '2025-08-26 01:36:47', '2025-08-26 02:02:18', NULL, NULL, NULL, NULL, 0.00, 0.00, NULL, NULL),
(1608, 10, 39, '2025-08-28 05:30:00', '2025-08-28 07:30:00', 'confirmed', NULL, NULL, 40, 'paid', NULL, NULL, NULL, NULL, NULL, '2025-08-26 04:02:21', 10, NULL, '2025-08-26 01:36:48', '2025-08-26 02:02:21', NULL, NULL, NULL, NULL, 0.00, 0.00, NULL, NULL),
(1609, 10, 38, '2025-08-28 09:00:00', '2025-08-28 11:00:00', 'cancelled', NULL, NULL, 60, 'cancelled_unpaid', NULL, NULL, NULL, NULL, NULL, NULL, 10, NULL, '2025-08-26 01:36:50', '2025-08-26 02:01:21', NULL, NULL, NULL, NULL, 0.00, 0.00, NULL, NULL),
(1610, 10, 39, '2025-08-28 09:00:00', '2025-08-28 11:00:00', 'confirmed', NULL, NULL, 40, 'paid', NULL, NULL, NULL, NULL, NULL, '2025-08-26 04:02:23', 10, NULL, '2025-08-26 01:36:52', '2025-08-26 02:02:23', NULL, NULL, NULL, NULL, 0.00, 0.00, NULL, NULL),
(1611, 10, 38, '2025-08-28 13:30:00', '2025-08-28 16:00:00', 'cancelled', NULL, NULL, 75, 'cancelled_paid', NULL, NULL, NULL, NULL, NULL, NULL, 10, NULL, '2025-08-26 01:36:54', '2025-08-26 02:01:06', NULL, NULL, NULL, NULL, 0.00, 0.00, NULL, NULL),
(1612, 10, 39, '2025-08-28 13:30:00', '2025-08-28 16:00:00', 'cancelled', NULL, NULL, 50, 'cancelled_paid', NULL, NULL, NULL, NULL, NULL, NULL, 10, NULL, '2025-08-26 01:36:56', '2025-08-26 02:01:13', NULL, NULL, NULL, NULL, 0.00, 0.00, NULL, NULL),
(1618, 10, 38, '2025-09-01 08:00:00', '2025-09-01 10:00:00', 'confirmed', 'Ismétlődő: arazastezst', NULL, 60, 'paid', '2025-08-31 08:00:00', NULL, NULL, NULL, NULL, '2025-08-26 03:59:50', NULL, NULL, '2025-08-25 23:38:39', '2025-08-26 01:59:50', NULL, NULL, 40, NULL, 0.00, 0.00, NULL, NULL),
(1619, 10, 38, '2025-09-08 08:00:00', '2025-09-08 10:00:00', 'confirmed', 'Ismétlődő: arazastezst', NULL, 60, 'paid', '2025-09-07 08:00:00', NULL, NULL, NULL, NULL, '2025-08-26 03:59:50', NULL, NULL, '2025-08-25 23:38:39', '2025-08-26 01:59:50', NULL, NULL, 40, NULL, 0.00, 0.00, NULL, NULL),
(1620, 10, 38, '2025-09-15 08:00:00', '2025-09-15 10:00:00', 'confirmed', 'Ismétlődő: arazastezst', NULL, 60, 'paid', '2025-09-14 08:00:00', NULL, NULL, NULL, NULL, '2025-08-26 03:59:50', NULL, NULL, '2025-08-25 23:38:39', '2025-08-26 01:59:50', NULL, NULL, 40, NULL, 0.00, 0.00, NULL, NULL),
(1621, 10, 38, '2025-09-22 08:00:00', '2025-09-22 10:00:00', 'confirmed', 'Ismétlődő: arazastezst', NULL, 60, 'paid', '2025-09-21 08:00:00', NULL, NULL, NULL, NULL, '2025-08-26 03:59:50', NULL, NULL, '2025-08-25 23:38:39', '2025-08-26 01:59:50', NULL, NULL, 40, NULL, 0.00, 0.00, NULL, NULL),
(1622, 10, 38, '2025-09-29 08:00:00', '2025-09-29 10:00:00', 'confirmed', 'Ismétlődő: arazastezst', NULL, 60, 'paid', '2025-09-28 08:00:00', NULL, NULL, NULL, NULL, '2025-08-26 03:59:50', NULL, NULL, '2025-08-25 23:38:39', '2025-08-26 01:59:50', NULL, NULL, 40, NULL, 0.00, 0.00, NULL, NULL),
(1623, 10, 38, '2025-08-28 08:00:00', '2025-08-28 10:30:00', 'confirmed', NULL, NULL, 75, 'paid', NULL, NULL, NULL, NULL, NULL, '2025-08-26 04:02:20', 10, NULL, '2025-08-26 02:02:09', '2025-08-26 02:02:20', NULL, NULL, NULL, NULL, 0.00, 0.00, NULL, NULL),
(1624, 10, 39, '2025-08-28 07:30:00', '2025-08-28 09:00:00', 'confirmed', NULL, NULL, 30, 'pending_payment', NULL, NULL, NULL, NULL, NULL, NULL, 10, NULL, '2025-08-26 02:02:34', '2025-08-26 02:02:34', NULL, NULL, NULL, NULL, 0.00, 0.00, NULL, NULL),
(1625, 10, 38, '2025-08-28 07:00:00', '2025-08-28 08:00:00', 'confirmed', NULL, NULL, 30, 'pending_payment', NULL, NULL, NULL, NULL, NULL, NULL, 10, NULL, '2025-08-26 02:02:36', '2025-08-26 02:02:36', NULL, NULL, NULL, NULL, 0.00, 0.00, NULL, NULL),
(1639, 10, 39, '2025-09-01 08:00:00', '2025-09-01 10:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-08-31 08:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1640, 10, 39, '2025-09-08 08:00:00', '2025-09-08 10:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-09-07 08:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1641, 10, 39, '2025-09-15 08:00:00', '2025-09-15 10:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-09-14 08:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1642, 10, 39, '2025-09-22 08:00:00', '2025-09-22 10:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-09-21 08:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1643, 10, 39, '2025-09-29 08:00:00', '2025-09-29 10:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-09-28 08:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1644, 10, 39, '2025-10-06 08:00:00', '2025-10-06 10:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-10-05 08:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1645, 10, 39, '2025-10-13 08:00:00', '2025-10-13 10:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-10-12 08:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1646, 10, 39, '2025-10-20 08:00:00', '2025-10-20 10:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-10-19 08:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1647, 10, 39, '2025-10-27 09:00:00', '2025-10-27 11:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-10-26 09:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1648, 10, 39, '2025-11-03 09:00:00', '2025-11-03 11:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-11-02 09:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1649, 10, 39, '2025-11-10 09:00:00', '2025-11-10 11:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-11-09 09:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1650, 10, 39, '2025-11-17 09:00:00', '2025-11-17 11:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-11-16 09:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1651, 10, 39, '2025-11-24 09:00:00', '2025-11-24 11:00:00', 'confirmed', 'Ismétlődő: dsa', NULL, 2446, 'pending_payment', '2025-11-23 09:00:00', NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2025-08-26 00:04:30', '2025-08-26 00:04:30', NULL, NULL, 41, NULL, 0.00, 0.00, NULL, NULL),
(1652, 10, 39, '2025-08-27 05:00:00', '2025-08-27 20:00:00', 'confirmed', NULL, NULL, 300, 'pending_payment', NULL, NULL, NULL, NULL, NULL, NULL, 10, NULL, '2025-08-26 02:15:17', '2025-08-26 02:15:17', NULL, NULL, NULL, NULL, 0.00, 0.00, NULL, NULL);

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `customer_notes`
--

CREATE TABLE `customer_notes` (
  `id` int(11) NOT NULL,
  `customer_profile_id` int(11) NOT NULL,
  `staff_user_id` int(11) NOT NULL,
  `note_type` enum('general','complaint','compliment','special_request','follow_up') DEFAULT 'general',
  `note_content` text NOT NULL,
  `is_important` tinyint(1) DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci;

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `customer_profiles`
--

CREATE TABLE `customer_profiles` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `facility_id` int(11) NOT NULL,
  `customer_category` enum('regular','vip','student','corporate','other') DEFAULT 'regular',
  `total_bookings` int(11) DEFAULT 0,
  `total_spent` decimal(10,2) DEFAULT 0.00,
  `last_visit_date` date DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci;

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `custom_events`
--

CREATE TABLE `custom_events` (
  `id` int(10) UNSIGNED NOT NULL,
  `facility_id` int(10) UNSIGNED NOT NULL COMMENT 'Melyik létesítményhez tartozik',
  `title` varchar(255) NOT NULL COMMENT 'Esemény címe',
  `description` text DEFAULT NULL COMMENT 'Esemény leírása',
  `start_time` datetime NOT NULL COMMENT 'Kezdés időpontja (UTC)',
  `end_time` datetime NOT NULL COMMENT 'Befejezés időpontja (UTC)',
  `all_day` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Egész napos esemény-e',
  `background_color` varchar(20) DEFAULT '#3788d8' COMMENT 'Háttérszín (pl. hex kód)',
  `text_color` varchar(20) DEFAULT '#ffffff' COMMENT 'Szövegszín (pl. hex kód)',
  `type` varchar(50) DEFAULT 'custom' COMMENT 'Megkülönböztető típus, pl. custom, championship, maintenance',
  `is_public` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Publikus esemény-e (megjelenik-e a neve)',
  `created_by` int(10) UNSIGNED DEFAULT NULL COMMENT 'Létrehozó admin ID-ja',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Adminisztrátorok által létrehozott egyedi események';

--
-- A tábla adatainak kiíratása `custom_events`
--

INSERT INTO `custom_events` (`id`, `facility_id`, `title`, `description`, `start_time`, `end_time`, `all_day`, `background_color`, `text_color`, `type`, `is_public`, `created_by`, `created_at`, `updated_at`) VALUES
(9, 1, 'tesztelek', NULL, '2025-06-02 09:00:00', '2025-06-02 17:00:00', 0, '#ff0000', '#ffffff', 'custom', 0, 10, '2025-05-31 08:48:36', '2025-06-19 10:57:01'),
(11, 1, 'asd', NULL, '2025-06-02 10:00:00', '2025-06-02 13:00:00', 0, '#ff0000', '#ffffff', 'custom', 0, 10, '2025-06-02 19:54:53', '2025-06-03 20:05:46'),
(12, 1, 'ciganySzumo', NULL, '2025-06-03 14:00:00', '2025-06-03 18:00:00', 0, '#fb00ff', '#fafafa', 'custom', 0, 10, '2025-06-02 19:56:39', '2025-06-02 19:59:20'),
(13, 1, 'asdasdasdasdadaaaaaaaaaaaa', NULL, '2025-06-04 10:00:00', '2025-06-04 11:00:00', 0, '#5cb85c', '#ffffff', 'custom', 0, 10, '2025-06-02 20:48:35', '2025-06-02 20:48:35'),
(14, 1, 'dsa', NULL, '2025-06-04 10:00:00', '2025-06-04 14:00:00', 0, '#5cb85c', '#ffffff', 'custom', 0, 10, '2025-06-03 22:44:11', '2025-06-03 22:44:11'),
(15, 2, 'Tesztelek', NULL, '2025-06-04 22:00:00', '2025-06-04 23:00:00', 1, '#5cb85c', '#ffffff', 'custom', 0, 10, '2025-06-04 21:47:27', '2025-06-04 21:47:27'),
(16, 2, 'pista cigany bemutatoja', NULL, '2025-06-05 16:00:00', '2025-06-05 17:00:00', 0, '#b75ca7', '#ffffff', 'custom', 0, 10, '2025-06-05 15:07:06', '2025-06-05 15:09:49'),
(18, 2, 'asd', NULL, '2025-06-05 05:00:00', '2025-06-05 17:00:00', 0, '#5cb85c', '#ffffff', 'custom', 0, 10, '2025-06-05 15:13:34', '2025-06-05 15:13:34'),
(21, 3, 'tobb', NULL, '2025-06-06 10:00:00', '2025-06-06 13:00:00', 0, '#5cb85c', '#ffffff', 'custom', 1, 10, '2025-06-05 18:14:03', '2025-06-05 18:19:52'),
(23, 3, 'asd', NULL, '2025-06-05 06:00:00', '2025-06-05 13:00:00', 0, '#5cb85c', '#ffffff', 'custom', 1, 10, '2025-06-05 18:28:40', '2025-06-05 18:55:11'),
(25, 3, 'pista', NULL, '2025-06-07 08:00:00', '2025-06-07 13:00:00', 0, '#5cb85c', '#ffffff', 'custom', 1, 10, '2025-06-05 21:22:51', '2025-06-05 21:22:51'),
(26, 3, 'asd', NULL, '2025-06-05 22:00:00', '2025-06-05 23:00:00', 0, '#5cb85c', '#ffffff', 'custom', 0, 10, '2025-06-05 21:34:52', '2025-06-05 21:34:52'),
(27, 3, 'proky asd', NULL, '2025-06-07 08:00:00', '2025-06-07 12:00:00', 0, '#5cb85c', '#ffffff', 'custom', 1, 10, '2025-06-05 22:27:16', '2025-06-08 16:13:26'),
(28, 3, 'csira', NULL, '2025-06-10 09:00:00', '2025-06-10 13:00:00', 0, '#5cb85c', '#ffffff', 'custom', 0, 10, '2025-06-08 16:22:15', '2025-06-08 16:22:15'),
(29, 2, 'cigany oktatas', NULL, '2025-06-08 07:30:00', '2025-06-08 10:00:00', 0, '#d800f5', '#ffffff', 'custom', 1, 10, '2025-06-08 18:03:35', '2025-06-08 18:03:35'),
(30, 2, 'macska aldas', NULL, '2025-06-08 05:00:00', '2025-06-08 19:30:00', 1, '#ff0040', '#ffffff', 'custom', 0, 10, '2025-06-08 18:04:49', '2025-06-08 18:05:15'),
(31, 1, 'asd', NULL, '2025-06-28 13:00:00', '2025-06-28 14:00:00', 0, '#ff0000', '#ffffff', 'custom', 1, 10, '2025-06-19 12:16:58', '2025-06-19 13:22:39'),
(32, 1, 'privi', 'szereles', '2025-06-28 15:00:00', '2025-06-28 17:00:00', 0, '#b75c9f', '#ffffff', 'custom', 0, 10, '2025-06-19 13:06:43', '2025-06-19 13:22:01'),
(33, 1, 'csicskaetetes', NULL, '2025-06-19 13:00:00', '2025-06-19 18:00:00', 0, '#5cb7b1', '#ffffff', 'custom', 1, 10, '2025-06-19 21:29:30', '2025-06-19 21:30:43'),
(34, 1, 'asd', NULL, '2025-07-05 12:00:00', '2025-07-05 17:00:00', 0, '#5cb85c', '#ffffff', 'custom', 1, 10, '2025-07-05 15:46:13', '2025-07-05 16:08:34'),
(35, 2, 'Proky', NULL, '2025-07-06 12:00:00', '2025-07-06 15:00:00', 0, '#5cb85c', '#ffffff', 'custom', 1, 10, '2025-07-06 18:20:01', '2025-07-06 18:49:30'),
(36, 1, 'dsa', NULL, '2025-07-17 10:00:00', '2025-07-17 12:00:00', 0, '#5cb85c', '#ffffff', 'custom', 1, 10, '2025-07-15 16:55:45', '2025-07-15 16:55:45'),
(37, 1, 'dsasad', NULL, '2025-07-17 20:00:00', '2025-07-17 20:30:00', 0, '#5cb85c', '#ffffff', 'custom', 1, 10, '2025-07-15 17:04:02', '2025-07-15 17:05:58'),
(38, 2, 'sad', 'ad', '2025-08-05 18:00:00', '2025-08-06 19:00:00', 0, '#0088ff', '#ffffff', 'custom', 1, 31, '2025-08-03 23:37:24', '2025-08-04 08:40:25'),
(39, 2, 'vvffsfs', NULL, '2025-08-04 09:00:00', '2025-08-04 10:00:00', 0, '#5cb85c', '#ffffff', 'custom', 1, 31, '2025-08-04 08:37:43', '2025-08-04 08:37:43'),
(40, 2, 'qweqeqweqwewq', '', '2025-08-06 15:00:00', '2025-08-06 16:00:00', 0, '#5cb85c', '#ffffff', 'custom', 1, 31, '2025-08-04 08:38:16', '2025-08-04 08:47:34');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `custom_event_resources`
--

CREATE TABLE `custom_event_resources` (
  `event_id` int(10) UNSIGNED NOT NULL COMMENT 'Egyedi esemény ID-ja (FK)',
  `resource_id` int(10) UNSIGNED NOT NULL COMMENT 'Erőforrás ID-ja (FK)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Egyedi események és erőforrások kapcsolótáblája';

--
-- A tábla adatainak kiíratása `custom_event_resources`
--

INSERT INTO `custom_event_resources` (`event_id`, `resource_id`) VALUES
(27, 14),
(27, 30),
(28, 14),
(28, 16),
(28, 30),
(29, 6),
(29, 7),
(30, 5),
(34, 38),
(34, 39),
(35, 5),
(35, 6),
(35, 7),
(35, 8),
(35, 9),
(35, 10),
(36, 38),
(36, 39),
(37, 38),
(39, 6),
(39, 7),
(40, 7),
(40, 10);

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `daily_events`
--

CREATE TABLE `daily_events` (
  `id` int(11) NOT NULL,
  `facility_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `event_type` enum('incident','maintenance','visitor','delivery','cleaning','security','other') NOT NULL,
  `event_time` datetime NOT NULL,
  `description` text NOT NULL,
  `priority` enum('low','medium','high','urgent') DEFAULT 'medium',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci;

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `facilities`
--

CREATE TABLE `facilities` (
  `id` int(10) UNSIGNED NOT NULL,
  `name` varchar(100) NOT NULL COMMENT 'Sporttelep neve (pl. Bogdánfy U. 10./A)',
  `slug` varchar(100) NOT NULL COMMENT 'URL-barát név (pl. bogdanfy-a)',
  `address` varchar(255) DEFAULT NULL COMMENT 'Cím',
  `description` text DEFAULT NULL COMMENT 'Rövid leírás (opcionális)',
  `image_url` varchar(255) DEFAULT NULL,
  `contact_person` varchar(100) DEFAULT NULL COMMENT 'Telephelyvezető/Kontakt neve',
  `contact_email` varchar(100) DEFAULT NULL COMMENT 'Kontakt email',
  `reception_phone` varchar(100) DEFAULT NULL COMMENT 'Porta/Recepció telefonszáma',
  `transport_info` text DEFAULT NULL COMMENT 'Megközelítés (tömegközl.)',
  `parking_details` text DEFAULT NULL COMMENT 'Részletes parkolási infó',
  `phone` varchar(50) DEFAULT NULL COMMENT 'Központi telefonszám',
  `email` varchar(100) DEFAULT NULL COMMENT 'Központi email cím',
  `opening_hours` text DEFAULT NULL COMMENT 'Nyitvatartás szövegesen vagy JSON',
  `parking_info` text DEFAULT NULL COMMENT 'Parkolási információk',
  `map_embed_url` text DEFAULT NULL COMMENT 'Google Maps beágyazási URL',
  `house_rules_url` varchar(255) DEFAULT NULL COMMENT 'Házirend URL (letöltés)',
  `events_info` text DEFAULT NULL COMMENT 'Rendezvényekkel kapcsolatos infók (HTML lehet)',
  `services_info` text DEFAULT NULL COMMENT 'Egyéb szolgáltatások infói (HTML lehet)',
  `courses_info` text DEFAULT NULL COMMENT 'Tanfolyamokkal kapcsolatos infók (HTML lehet)',
  `price_notes` text DEFAULT NULL COMMENT 'Árakhoz tartozó megjegyzések (HTML lehet)',
  `hero_image_url` varchar(255) DEFAULT NULL COMMENT 'Hero szekció háttérkép URL',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Sportlétesítmények';

--
-- A tábla adatainak kiíratása `facilities`
--

INSERT INTO `facilities` (`id`, `name`, `slug`, `address`, `description`, `image_url`, `contact_person`, `contact_email`, `reception_phone`, `transport_info`, `parking_details`, `phone`, `email`, `opening_hours`, `parking_info`, `map_embed_url`, `house_rules_url`, `events_info`, `services_info`, `courses_info`, `price_notes`, `hero_image_url`, `created_at`, `updated_at`) VALUES
(1, 'Bogdanfy 10/A', 'bogdanfy-a', '1117 Budapest, Magyar Tudósok Körútja 7.', 'Az ELTE központi sportlétesítménye a Lágymányosi Campus mellett. Széleskörű sportolási lehetőségekkel, kültéri és fedett pályákkal várjuk vendégeinket.', '/images/facilities/A/bogdanfy-10a.png', 'Lukács Erika (Telephelyvezető)', 'bogdanfy@eltesport.hu', '+36 20 111 2233 asd', 'Villamos (Budafoki út/Szerémi sor): 1, 17, 41, 47, 48, 56\r\nBusz (Petőfi híd, budai hídfő): 153, 154, 212\r\nMetró: M4 (Újbuda-központ, kb 10 perc séta) asdasd', '<p>A sporttelep területén korlátozott számban díjmentes parkolóhelyek állnak rendelkezésre érkezési sorrendben. Kérjük, vegyék figyelembe, hogy a környező utcák fizetőövezethez tartoznak!</p>', '+36-1 / 209-0618 asd', 'bogdanfy@eltesport.hu', 'Hétfő-Péntek: 07:00 - 22:00\r\nSzombat-Vasárnap: 08:00 - 21:00\r\n(Ünnepnapokon eltérő lehet)\r\nasdasd', 'Ingyenes, korlátozott számú parkolóhely a telepen. asd', '<iframe src=\"https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d258.07047533057744!2d19.057685473192958!3d47.47414426726035!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x4741ddab93c05033%3A0xa4ed16235d95ee7d!2sELTE%20Sport%20Kft%20Bogd%C3%A1nfy%20%C3%BAti%20sporttelep!5e0!3m2!1shu!2shu!4v1756133364338!5m2!1shu!2shu\" width=\"600\" height=\"450\" style=\"border:0;\" allowfullscreen=\"\" loading=\"lazy\" referrerpolicy=\"no-referrer-when-downgrade\"></iframe>', '/dokumentumok/hazirendek/hazirend-bogdanfy10A.jpg', '<h3>Rendezvények</h3>\r\n<p>Sporttelepünk kiválóan alkalmas kültéri céges és egyetemi sportrendezvények, családi napok lebonyolítására. Fedett pályáink korlátozottan vehetők igénybe rendezvényekhez.</p>\r\n<ul>\r\n<li>Műfüves pálya bérlés</li>\r\n<li>Teniszversenyek</li>\r\n<li>Csapatépítők</li>\r\n<li>asdasd</li>\r\n</ul>\r\n<p>Kérje egyedi ajánlatunkat emailben! asdasd</p>\r\n<p><img class=\"w-full h-auto mt-4 rounded-lg\" src=\"/images/facilities/A/bogdanfy10a-O.png\" alt=\"Rendezvény helyszín\" width=\"800\" height=\"600\"></p>', '<h3>Szolgáltatásaink</h3>\r\n<ul>\r\n<li>Büfé (időszakos nyitvatartással)</li>\r\n<li>Felújított öltözők és zuhanyzók</li>\r\n<li>Értékmegőrző szekrények (saját lakattal)</li>\r\n<li>Teniszütő és labda bérlés (korlátozottan)</li>\r\n<li>Parkolás asdasd</li>\r\n</ul>', '<h3>Tanfolyamok és Edzések</h3>\r\n<p>Telephelyünkön számos BEAC szakosztály és partner egyesület tart edzéseket.</p>\r\n<ul>\r\n<li>Teniszoktatás (gyerek, felnőtt - BEAC / Partnerek)</li>\r\n<li>Labdarúgás (BEAC utánpótlás)</li>\r\n<li>Egyetemi testnevelés kurzusok</li>\r\n</ul>\r\n<p>Érdeklődjön a részletekről a szakosztályoknál vagy a központi elérhetőségeinken. asdasd</p>', '<p><strong>Fontos:</strong> A bérletek névre szólóak. asd asdasd</p>', '/images/facilities/A/bogdanfy10a-O2.png', '2025-04-08 15:38:07', '2025-08-25 21:45:28'),
(2, 'Bogdánfy U. 10./B', 'bogdanfy-b', '1117 Budapest, Bogdánfy Ödön utca 10/B', 'A XI. kerületben található, jól megközelíthető sporttelepünk elsősorban terem- és küzdősportoknak, valamint labdarúgásnak ad otthont.', '/images/facilities/B/bogdanfy-10b.png', 'Rottenbiller Krisztina\n(Telephelyvezető)', ' iroda@eltesport.hu', '+36 20 545 1477', '1-es villamos: Infopark megálló\n4-6 villamos: Petőfi híd, budai hídfő', '<p>Az Infopark mélygarázsában vagy a környező utcákban lehetséges a parkolás (fizetős).</p>', '+36-1-XXX-BBBB', 'bogdanfy@eltesport.hu', 'Minden nap: 06:00 - 23:00', 'Korlátozott parkolási lehetőség az Infopark területén', '<iframe src=\"https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2696.8144331937706!2d19.054633177335578!3d47.47404547117797!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x4741ddab93c05033%3A0xa4ed16235d95ee7d!2sELTE%20Sport%20Kft%20Bogd%C3%A1nfy%20%C3%BAti%20sporttelep!5e0!3m2!1shu!2shu!4v1756133046167!5m2!1shu!2shu\" width=\"600\" height=\"450\" style=\"border:0;\" allowfullscreen=\"\" loading=\"lazy\" referrerpolicy=\"no-referrer-when-downgrade\"></iframe>', '/dokumentumok/hazirendek/hazirend-bogdanfy10B.jpg', '<h3>Rendezv&eacute;nyek</h3>\n<p>Rendezv&eacute;nyhelysz&iacute;nk&eacute;nt kiv&aacute;l&oacute;an alkalmas sportnapok, csal&aacute;di napok, c&eacute;ges rendezv&eacute;nyek, csapat&eacute;p&iacute;tő tr&eacute;ningek, konferenci&aacute;k, ki&aacute;ll&iacute;t&aacute;sok, term&eacute;kbemutat&oacute;k lebonyol&iacute;t&aacute;s&aacute;ra.</p>\n<p>Mind a szabadt&eacute;ri ter&uuml;letek &ndash; mind a fedett csarnokban l&eacute;vő sportp&aacute;ly&aacute;k nagys&aacute;ga, illetve az azokhoz kapcsol&oacute;d&oacute; &ouml;lt&ouml;zők, folyos&oacute;k, alkalmass&aacute; teszik a l&eacute;tes&iacute;tm&eacute;nyt kisebb-nagyobb, ak&aacute;r n&eacute;h&aacute;ny sz&aacute;z fős rendezv&eacute;ny megtart&aacute;s&aacute;ra...</p>\n<h3>Aj&aacute;nlatunk a rendezv&eacute;nyek alatti &eacute;tkez&eacute;sre</h3>\n<p>Az &eacute;p&uuml;letben műk&ouml;dő b&uuml;f&eacute; ig&eacute;ny szerint v&aacute;llalja hideg-meleg &aacute;ll&oacute;fogad&aacute;s, b&uuml;f&eacute;rendszerű &eacute;tkeztet&eacute;s stb. biztos&iacute;t&aacute;s&aacute;t...</p>\n<p>A rendezv&eacute;nyekkel kapcsolatos szolg&aacute;ltat&aacute;sokra minden esetben a konkr&eacute;t ig&eacute;nyek egyeztet&eacute;se ut&aacute;n tudunk &aacute;raj&aacute;nlatot adni.</p>\n<p>Szolg&aacute;ltat&aacute;sainkr&oacute;l bővebb t&aacute;j&eacute;koztat&aacute;st kaphatnak a [Telefonsz&aacute;m] telefonsz&aacute;mon, vagy a [Email C&iacute;m] e-mail c&iacute;men.</p>', '<h3>Animáció</h3>\n<p>Vállaljuk rendezvények, sportnapok megszervezését, lebonyolítását...</p>\n<h3>Nyári táborozási lehetőségek</h3>\n<p>Oktatási intézmények (óvodák, iskolák) nyári, sportolással egybekötött táboraihoz...</p>\n<h3>Reklámfelület bérbeadása</h3>\n<p>A Sportlétesítmény nagysága, napi forgalma... Lehetőség van csomagár kialakítására is...</p>\n<h3>Parkolás</h3>\n<p>A Sportlétesítmény területén 24 órás őrzött parkoló...</p>\n<ul>\n<li>Óra díj (minden megkezdett óra) – 200,-Ft</li>\n<li>Napi díj (08:00-20:00) – 1.000,- Ft</li>\n<li>Éjszakai díj (20:00 – 08:00) – 1.500,- Ft</li>\n<li>Havi díj – 15.600,- Ft</li>\n</ul>\n<p> </p>', '<p><strong>Kosárlabda</strong></p>\r\n<p>A Bogdánfy úti sportlétesítmény parkettás pályáján tart rendszeres edzést a <strong>KOKEC SE</strong>...</p>\r\n<p>Az érdeklődők bővebb tájékoztatást kaphatnak <strong>Mocsai László</strong> vezető edzőtől...</p>\r\n<p><strong>Triatlon</strong></p>\r\n<p>Az ELTE Bogdánfy úti Sporttelepén működik a <strong>POLYTHLON Klub</strong>...</p>\r\n<p>Bővebb tájékoztatás:<br>Borosnyay Virág: [Telefonszám]<br>Molnár Tamás: [Telefonszám]<br>Email: polythlonklub@gmail.com<br>Honlap: <a href=\"http://polythlon.hu/\" target=\"_blank\" rel=\"noopener noreferrer\">http://polythlon.hu/</a></p>', NULL, '/kepek/sporttelep_hero_placeholder.jpg', '2025-04-08 15:38:07', '2025-08-25 15:33:07'),
(3, 'Mérnök Utca', 'mernok-utca', '1119 Budapest, Mérnök utca 35.', 'A XI. kerületben található, jól megközelíthető sporttelepünk elsősorban terem- és küzdősportoknak, valamint labdarúgásnak ad otthont.', '/images/facilities/M/mernok.png', 'mernok@eltesport.hu', 'mernok@elte.hu', '+36 20 281 4542', 'Busz: 7, 114, 213, 214 (Fehérvári út)\r\nVillamos: 17, 41, 47, 48, 56 (Fehérvári út)', '<p>A sporttelepnek nincs saját zárt parkolója. A parkolás a környező utcákban lehetséges, a KRESZ szabályainak megfelelően, jellemzően díjmentesen.</p>', '+36 1 463 1192', 'mernok@eltesport.hu', 'Hétfő-Péntek: 08:00 - 22:00\r\nSzombat-Vasárnap: 09:00 - 20:00 (foglaltság szerint)', 'Utcán, általában ingyenes.', '<iframe src=\"https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2697.3125037255813!2d19.036899177279246!3d47.46433939778934!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x4741ddbc97257be5%3A0xccb3e300f6af2c89!2sM%C3%A9rn%C3%B6k%20utcai%20sporttelep!5e0!3m2!1shu!2shu!4v1745915568824!5m2!1shu!2shu\" width=\"600\" height=\"450\" style=\"border:0;\" allowfullscreen=\"\" loading=\"lazy\" referrerpolicy=\"no-referrer-when-downgrade\" width=\"600\" height=\"450\" style=\"border:0;\" allowfullscreen=\"\" loading=\"lazy\" referrerpolicy=\"no-referrer-when-downgrade\"></iframe>', '/dokumentumok/hazirendek/mernok-utca-hazirend.jpg', '<h3>Rendezvények</h3>\r\n<p>Kisebb sportrendezvények, edzőtáborok, baráti mérkőzések számára bérelhetők pályáink és termeink. Terem kapacitás: kb. 50-80 fő.</p>', '<h3>Szolgáltatások</h3>\r\n<ul>\r\n<li>Világítással ellátott műfüves pálya</li>\r\n<li>Parkettás tornaterem</li>\r\n<li>Tatami borítású küzdősport terem</li>\r\n<li>Tükrös táncterem</li>\r\n<li>Asztalitenisz</li>\r\n<li>Öltözők, zuhanyzók</li>\r\n</ul>', '<h3>Tanfolyamok</h3>\r\n<p>Különböző partner egyesületek tartanak itt küzdősport, tánc és egyéb edzéseket. Érdeklődjön az elérhetőségeinken vagy az egyesületeknél!</p>', '<p>Terembérleti díjakért és a műfüves pálya áraiért keresse kollégáinkat a megadott elérhetőségeken!</p>', '/kepek/sporttelep_hero_placeholder.jpg', '2025-04-08 15:38:07', '2025-08-25 14:55:07'),
(4, 'Tüskecsarnok', 'tuskecsarnok', '1117 Budapest, Magyar tudósok körútja 7.', 'Az ELTE Lágymányosi Campusán található sportkomplexum fitneszteremmel és fallabda pályákkal. A nagy csarnokot a Tüskecsarnok üzemelteti.', '/images/facilities/T/tuskecsarnok.png', 'Rottenbiller Krisztina\n(Telephelyvezető)', 'iroda@eltesport.hu', '+36 1 464 8010', 'Villamos: 4, 6 (Petőfi híd, budai hídfő)\r\nBusz: 153, 154\r\nMetró: M4 (Újbuda-központ vagy Móricz Zs. körtér)', '<p>A Tüskecsarnok mélygarázsa használható díj ellenében, az első óra ingyenes. További információ a Tüske honlapján.</p>', '+36 1 464 8000', 'info@tuskecsarnok.hu', 'Fitneszterem és Fallabda:\r\nHétfő-Vasárnap: 06:00 - 22:00', 'Mélygarázs (1 óra ingyenes).', '<iframe src=\"https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2697.3125037255813!2d19.036899177279246!3d47.46433939778934!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x4741ddabd588c201%3A0x72ae0196ec154a55!2sT%C3%BCskecsarnok%20Uszoda!5e0!3m2!1shu!2shu!4v1745915672282!5m2!1shu!2shu\" width=\"600\" height=\"450\" style=\"border:0;\" allowfullscreen=\"\" loading=\"lazy\" referrerpolicy=\"no-referrer-when-downgrade\"></iframe>', '/dokumentumok/hazirendek/hazirend-hazirend-eltesportkft-1756128471129.pdf', '<p>Az ELTE Sport Kft. által üzemeltetett termek nem alkalmasak külső rendezvényekre. A Tüskecsarnok fő épületében megrendezhető eseményekről a Tüske honlapján tájékozódhat.</p>', '<ul>\r\n<li>Modern, jól felszerelt fitneszterem</li>\r\n<li>Fallabda pályák</li>\r\n<li>Klimatizált öltözők és zuhanyzók</li>\r\n<li>Értékmegőrzők</li>\r\n<li>Büfé a csarnokban</li>\r\n</ul>', '<h3>Tanfolyamok és Edzések</h3>\r\n<p>Csoportos órák széles választéka (Spinning, TRX, Jóga, stb.) és személyi edzés lehetőségek. Aktuális órarend és információk a recepción és a honlapon.</p>', '<p>A fitneszterem és fallabda pályák bérleteiről és napi jegyeiről az Árak fül alatt tájékozódhat.</p>', '/kepek/sporttelep_hero_placeholder.jpg', '2025-04-08 15:38:07', '2025-08-25 14:56:50'),
(5, 'Vízisporttelep', 'vizisporttelep', '1237 Budapest, Vízisport utca 48.', 'Csepel szigetén, a Ráckevei-Soroksári Duna-ág (RSD) partján található vízitelepünk kajak, kenu és sárkányhajó bérlési, valamint tárolási lehetőséggel.', '/images/facilities/V/vizisporttelep.png', 'Kissné Kaponya Krisztina (Gondnokság)', 'vizi@elte.hu', '+36 30 868 0310, +36 20 570 2300', 'HÉV: H6 (Soroksár felső vagy Soroksár Hősök tere megálló)\r\nBusz: 66, 66B, 166 (Vízisport utca megálló)', '<p>A sporttelep mellett közvetlenül, illetve a Vízisport utcában díjmentes parkolási lehetőség áll rendelkezésre.</p>', '+36 70 335 5273', 'vizisporttelep@eltesport.hu', 'SZEZONÁLIS (kb. Április 15 - Október 15)\r\nHétfő-Péntek: 08:00 - 20:00\r\nSzombat-Vasárnap: 09:00 - 19:00\r\n(Időjárásfüggő!)', 'Díjmentes parkolás a telep mellett.', '<iframe src=\"https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2699.2981608558857!2d19.091114077277933!3d47.42562920045582!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x4741e8012b82eba1%3A0xb2abe2fbb4963197!2sELTE%20Vizisporttelep!5e0!3m2!1shu!2shu!4v1745915835347!5m2!1shu!2shu\" width=\"600\" height=\"450\" style=\"border:0;\" allowfullscreen=\"\" loading=\"lazy\" referrerpolicy=\"no-referrer-when-downgrade\"></iframe>', '/dokumentumok/hazirendek/vizisporttelep-hazirend.jpg', '<h3>Rendezvények</h3>\r\n<p>Kiváló helyszín csapatépítő sárkányhajózáshoz, evezős programokhoz, kisebb szabadtéri rendezvényekhez, bográcsozáshoz. Kérje egyedi ajánlatunkat!</p>', '<h3>Szolgáltatások</h3>\r\n<ul>\r\n<li>Kajak bérlés (túra, verseny)</li>\r\n<li>Kenu bérlés (3-4 fős)</li>\r\n<li>Sárkányhajó bérlés (csapatoknak, min. 10 fő)</li>\r\n<li>Hajótárolás (korlátozott számban)</li>\r\n<li>Öltözők, vizesblokk</li>\r\n<li>Bográcsozó hely</li>\r\n<li>Sólya</li>\r\n</ul>', '<h3>Tanfolyamok és Edzések</h3>\r\n<p>Nyári táborok, kajak-kenu edzések kezdőknek és haladóknak. Érdeklődjön az elérhetőségeinken!</p>', '<p>Bérlési díjak órára vagy napra. Hajótárolás havi díjas. Pontos árakért keresse kollégáinkat vagy nézze meg az Árak fület.</p>', '/kepek/sporttelep_hero_placeholder.jpg', '2025-04-08 15:38:07', '2025-08-25 14:59:12');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `gallery_images`
--

CREATE TABLE `gallery_images` (
  `id` int(10) UNSIGNED NOT NULL,
  `image_url` varchar(255) NOT NULL COMMENT 'Kép fájl elérési útja/neve a szerveren',
  `thumbnail_url` varchar(255) DEFAULT NULL COMMENT 'Kisméretű bélyegkép URL-je (opcionális)',
  `title` varchar(150) DEFAULT NULL COMMENT 'Kép címe/leírása (opcionális)',
  `category` varchar(50) DEFAULT NULL COMMENT 'Kategória (szűréshez, pl. bogdanfy-a, rendezvenyek, tenisz)',
  `uploaded_at` timestamp NOT NULL DEFAULT current_timestamp() COMMENT 'Feltöltés időpontja'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Galériában megjelenő képek';

--
-- A tábla adatainak kiíratása `gallery_images`
--

INSERT INTO `gallery_images` (`id`, `image_url`, `thumbnail_url`, `title`, `category`, `uploaded_at`) VALUES
(51, '/uploads/gallery/gallery-1756144756933-120696095.webp', '/uploads/gallery/thumbnails/gallery-1756144756933-120696095.webp', NULL, 'bogdanfy-a', '2025-08-25 17:59:17'),
(52, '/uploads/gallery/gallery-1756144799717-105664275.webp', '/uploads/gallery/thumbnails/gallery-1756144799717-105664275.webp', NULL, 'bogdanfy-a', '2025-08-25 18:00:00'),
(53, '/uploads/gallery/gallery-1756144814363-762761243.webp', '/uploads/gallery/thumbnails/gallery-1756144814363-762761243.webp', NULL, 'bogdanfy-a', '2025-08-25 18:00:14'),
(54, '/uploads/gallery/gallery-1756144828227-517279972.webp', '/uploads/gallery/thumbnails/gallery-1756144828227-517279972.webp', NULL, 'bogdanfy-a', '2025-08-25 18:00:28'),
(55, '/uploads/gallery/gallery-1756144841830-505312503.webp', '/uploads/gallery/thumbnails/gallery-1756144841830-505312503.webp', NULL, 'bogdanfy-a', '2025-08-25 18:00:42'),
(56, '/uploads/gallery/gallery-1756144855311-969533738.webp', '/uploads/gallery/thumbnails/gallery-1756144855311-969533738.webp', NULL, 'bogdanfy-a', '2025-08-25 18:00:55'),
(57, '/uploads/gallery/gallery-1756144873185-885218688.webp', '/uploads/gallery/thumbnails/gallery-1756144873185-885218688.webp', NULL, 'bogdanfy-a', '2025-08-25 18:01:13'),
(58, '/uploads/gallery/gallery-1756144918159-47952971.webp', '/uploads/gallery/thumbnails/gallery-1756144918159-47952971.webp', NULL, 'bogdanfy-a', '2025-08-25 18:01:58'),
(59, '/uploads/gallery/gallery-1756144931352-983964031.webp', '/uploads/gallery/thumbnails/gallery-1756144931352-983964031.webp', NULL, 'bogdanfy-a', '2025-08-25 18:02:12'),
(60, '/uploads/gallery/gallery-1756144981016-463253322.webp', '/uploads/gallery/thumbnails/gallery-1756144981016-463253322.webp', NULL, 'bogdanfy-b', '2025-08-25 18:03:02'),
(61, '/uploads/gallery/gallery-1756144994724-905498158.webp', '/uploads/gallery/thumbnails/gallery-1756144994724-905498158.webp', NULL, 'bogdanfy-b', '2025-08-25 18:03:15'),
(62, '/uploads/gallery/gallery-1756145011534-894027737.webp', '/uploads/gallery/thumbnails/gallery-1756145011534-894027737.webp', NULL, 'bogdanfy-b', '2025-08-25 18:03:32'),
(63, '/uploads/gallery/gallery-1756145036684-600308443.webp', '/uploads/gallery/thumbnails/gallery-1756145036684-600308443.webp', NULL, 'bogdanfy-b', '2025-08-25 18:03:57'),
(64, '/uploads/gallery/gallery-1756145054412-633314457.webp', '/uploads/gallery/thumbnails/gallery-1756145054412-633314457.webp', NULL, 'bogdanfy-b', '2025-08-25 18:04:15'),
(65, '/uploads/gallery/gallery-1756145069318-62044550.webp', '/uploads/gallery/thumbnails/gallery-1756145069318-62044550.webp', '', 'bogdánfy-b', '2025-08-25 18:04:29'),
(66, '/uploads/gallery/gallery-1756145154711-637171376.webp', '/uploads/gallery/thumbnails/gallery-1756145154711-637171376.webp', NULL, 'mernok-utca', '2025-08-25 18:05:54'),
(67, '/uploads/gallery/gallery-1756145176138-96853737.webp', '/uploads/gallery/thumbnails/gallery-1756145176138-96853737.webp', NULL, 'mernok-utca', '2025-08-25 18:06:16'),
(68, '/uploads/gallery/gallery-1756145192398-580386415.webp', '/uploads/gallery/thumbnails/gallery-1756145192398-580386415.webp', NULL, 'mernok-utca', '2025-08-25 18:06:32'),
(69, '/uploads/gallery/gallery-1756145327194-524055963.webp', '/uploads/gallery/thumbnails/gallery-1756145327194-524055963.webp', NULL, 'mernok-utca', '2025-08-25 18:08:47'),
(70, '/uploads/gallery/gallery-1756145344241-759265772.webp', '/uploads/gallery/thumbnails/gallery-1756145344241-759265772.webp', NULL, 'mernok-utca', '2025-08-25 18:09:04'),
(71, '/uploads/gallery/gallery-1756145404937.webp', '/uploads/gallery/thumbnails/gallery-1756145404937.webp', '', 'mernok-utca', '2025-08-25 18:09:20'),
(72, '/uploads/gallery/gallery-1756145388331-957637416.webp', '/uploads/gallery/thumbnails/gallery-1756145388331-957637416.webp', NULL, 'mernok-utca', '2025-08-25 18:09:48'),
(73, '/uploads/gallery/gallery-1756145813212-116400075.webp', '/uploads/gallery/thumbnails/gallery-1756145813212-116400075.webp', NULL, 'mernok-utca', '2025-08-25 18:16:53'),
(74, '/uploads/gallery/gallery-1756145886274.webp', '/uploads/gallery/thumbnails/gallery-1756145886274.webp', '', 'mernok-utca', '2025-08-25 18:17:06'),
(75, '/uploads/gallery/gallery-1756145864277-45103614.webp', '/uploads/gallery/thumbnails/gallery-1756145864277-45103614.webp', '', 'mernok-utca', '2025-08-25 18:17:44'),
(76, '/uploads/gallery/gallery-1756145930675-248090460.webp', '/uploads/gallery/thumbnails/gallery-1756145930675-248090460.webp', NULL, 'mernok-utca', '2025-08-25 18:18:50'),
(77, '/uploads/gallery/gallery-1756145951792-4670548.webp', '/uploads/gallery/thumbnails/gallery-1756145951792-4670548.webp', NULL, 'mernok-utca', '2025-08-25 18:19:11'),
(78, '/uploads/gallery/gallery-1756145966237-548807635.webp', '/uploads/gallery/thumbnails/gallery-1756145966237-548807635.webp', '', 'mernok-utca', '2025-08-25 18:19:26'),
(79, '/uploads/gallery/gallery-1756145983482-279727018.webp', '/uploads/gallery/thumbnails/gallery-1756145983482-279727018.webp', '', 'mernok-utca', '2025-08-25 18:19:43'),
(80, '/uploads/gallery/gallery-1756147262132-908191332.webp', '/uploads/gallery/thumbnails/gallery-1756147262132-908191332.webp', NULL, 'mernok-utca', '2025-08-25 18:41:02'),
(81, '/uploads/gallery/gallery-1756147282454-962932686.webp', '/uploads/gallery/thumbnails/gallery-1756147282454-962932686.webp', NULL, 'mernok-utca', '2025-08-25 18:41:22'),
(82, '/uploads/gallery/gallery-1756147584074.webp', '/uploads/gallery/thumbnails/gallery-1756147584074.webp', '', 'mernok-utca', '2025-08-25 18:41:43'),
(83, '/uploads/gallery/gallery-1756147340310-159682628.webp', '/uploads/gallery/thumbnails/gallery-1756147340310-159682628.webp', NULL, 'mernok-utca', '2025-08-25 18:42:20');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `inventory_logs`
--

CREATE TABLE `inventory_logs` (
  `id` int(10) UNSIGNED NOT NULL,
  `product_id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL COMMENT 'Leltározást végző felhasználó ID-ja',
  `facility_id` int(10) UNSIGNED NOT NULL,
  `old_quantity` int(11) NOT NULL COMMENT 'Régi készlet a leltár előtt',
  `new_quantity` int(11) NOT NULL COMMENT 'Új, rögzített készlet',
  `change_reason` varchar(255) DEFAULT 'Leltár' COMMENT 'Változás oka (pl. Leltár, Sérült termék, Bevételezés)',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Leltározási és készletváltozási napló';

--
-- A tábla adatainak kiíratása `inventory_logs`
--

INSERT INTO `inventory_logs` (`id`, `product_id`, `user_id`, `facility_id`, `old_quantity`, `new_quantity`, `change_reason`, `created_at`) VALUES
(1, 1, 24, 1, 3, 6, 'Leltár', '2025-07-04 18:00:41');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `invoices`
--

CREATE TABLE `invoices` (
  `id` int(10) UNSIGNED NOT NULL,
  `facility_id` int(10) UNSIGNED NOT NULL COMMENT 'Melyik létesítményhez tartozik a számla',
  `user_id` int(10) UNSIGNED NOT NULL COMMENT 'A vevő (felhasználó) ID-ja',
  `booking_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'Kapcsolódó foglalás ID-ja (ha van)',
  `recurring_booking_series_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'Kapcsolódó bérlet ID-ja (ha van)',
  `invoice_number` varchar(50) NOT NULL COMMENT 'A számla egyedi sorszáma',
  `issue_date` date NOT NULL COMMENT 'Kiállítás dátuma',
  `due_date` date NOT NULL COMMENT 'Fizetési határidő',
  `total_amount` decimal(10,2) NOT NULL COMMENT 'A számla végösszege',
  `status` enum('draft','sent','paid','overdue','cancelled') NOT NULL DEFAULT 'draft' COMMENT 'Számla státusza',
  `notes` text DEFAULT NULL COMMENT 'Megjegyzések a számlához',
  `created_by` int(10) UNSIGNED NOT NULL COMMENT 'A számlát kiállító irodavezető/admin ID-ja',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Számlák és nyugták adatai';

--
-- A tábla adatainak kiíratása `invoices`
--

INSERT INTO `invoices` (`id`, `facility_id`, `user_id`, `booking_id`, `recurring_booking_series_id`, `invoice_number`, `issue_date`, `due_date`, `total_amount`, `status`, `notes`, `created_by`, `created_at`, `updated_at`) VALUES
(2, 1, 19, NULL, NULL, 'SZAM-2025-00002', '2025-07-28', '2025-08-05', 14808.00, 'paid', 'asd', 31, '2025-07-28 13:28:16', '2025-07-28 13:28:16'),
(3, 1, 13, NULL, NULL, 'SZAM-2025-00003', '2025-07-28', '2025-08-05', 1.00, 'draft', '', 31, '2025-07-28 13:32:28', '2025-07-28 13:32:28'),
(4, 1, 10, 1622, NULL, 'INV-2025-000001', '2025-08-26', '2025-09-25', 60.00, 'sent', NULL, 10, '2025-08-26 03:02:40', '2025-08-26 03:02:40');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `invoice_items`
--

CREATE TABLE `invoice_items` (
  `id` int(10) UNSIGNED NOT NULL,
  `invoice_id` int(10) UNSIGNED NOT NULL COMMENT 'Melyik számlához tartozik a tétel',
  `description` varchar(255) NOT NULL COMMENT 'Tétel leírása (pl. Teniszpálya bérlés)',
  `quantity` int(11) NOT NULL DEFAULT 1 COMMENT 'Mennyiség',
  `unit_price` decimal(10,2) NOT NULL COMMENT 'Egységár',
  `total_price` decimal(10,2) NOT NULL COMMENT 'Teljes ár (mennyiség * egységár)',
  `product_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'Kapcsolódó termék ID-ja (ha van)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Számlatételek';

--
-- A tábla adatainak kiíratása `invoice_items`
--

INSERT INTO `invoice_items` (`id`, `invoice_id`, `description`, `quantity`, `unit_price`, `total_price`, `product_id`) VALUES
(3, 2, 'asdfghj', 12, 1234.00, 14808.00, NULL),
(4, 3, 'asd', 1, 1.00, 1.00, NULL),
(5, 4, 'asd foglalás - 2025. 09. 29. 10:00 - 12:00', 1, 60.00, 60.00, NULL);

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `news`
--

CREATE TABLE `news` (
  `id` int(10) UNSIGNED NOT NULL,
  `title` varchar(255) NOT NULL,
  `slug` varchar(255) NOT NULL,
  `excerpt` text DEFAULT NULL,
  `content` mediumtext NOT NULL,
  `image_url` varchar(255) DEFAULT NULL,
  `pdf_url` varchar(255) DEFAULT NULL COMMENT 'PDF dokumentum URL (pl. házirendek, mellékletek)',
  `publish_date` datetime NOT NULL DEFAULT current_timestamp(),
  `author_id` int(10) UNSIGNED DEFAULT NULL,
  `is_published` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci;

--
-- A tábla adatainak kiíratása `news`
--

INSERT INTO `news` (`id`, `title`, `slug`, `excerpt`, `content`, `image_url`, `pdf_url`, `publish_date`, `author_id`, `is_published`, `created_at`, `updated_at`) VALUES
(9, 'Újraindulnak az edzések a Mérnök utcában!', 'ujraindulnak-az-edzesek-a-mernok-utcaban', 'Hosszú szünet után szeptembertől újra teljes kapacitással várja a sportolni vágyókat a Mérnök utcai sportközpont...', '<p>Hosszú szünet után szeptembertől újra teljes kapacitással várja a sportolni vágyókat a Mérnök utcai sportközpont.</p><p>Felújítottuk a küzdősport termet és a tánctermet is, valamint új gépekkel bővült a kondipark. Az őszi órarend elérhető a honlapon. Várunk minden régi és új sportolót!</p>', '/kepek/mernok_palyak2.jpg', NULL, '2025-04-08 10:00:00', 1, 1, '2025-04-09 12:15:56', '2025-04-09 12:15:56'),
(10, 'Nyílt Nap a Vízisporttelepen - Próbáld ki a sárkányhajót!', 'nyilt-nap-vizisporttelep-sarkanyhajo', 'Szeretettel várunk minden érdeklődőt április utolsó szombatján a Vízisporttelepen! Lehetőség lesz kipróbálni a kajakot, kenut és a sárkányhajózást is...', '<p>Szeretettel várunk minden érdeklődőt április utolsó szombatján a Vízisporttelepen! Lehetőség lesz kipróbálni a kajakot, kenut és a sárkányhajózást is tapasztalt oktatóink segítségével.</p><ul><li>Időpont: 2025. április 26., 10:00 - 16:00</li><li>Helyszín: ELTE Vízisporttelep, 1237 Bp., Vízisport utca 48.</li><li>A részvétel ingyenes, de előzetes regisztráció ajánlott a sárkányhajózáshoz.</li></ul><p>További információ és regisztráció: <a href=\"mailto:vizisporttelep@eltesport.hu\">vizisporttelep@eltesport.hu</a></p>', '/kepek/vizisport_hero_placeholder.jpg', NULL, '2025-04-05 15:30:00', 1, 1, '2025-04-09 12:15:56', '2025-04-09 12:15:56'),
(11, 'Karbantartás a Bogdánfy úti Teniszpályákon', 'karbantartas-bogdanfy-tenisz', 'Tájékoztatjuk kedves vendégeinket, hogy május elején a salakos teniszpályákon karbantartást végzünk...', '<p>Tájékoztatjuk kedves vendégeinket, hogy május 5. és 7. között (hétfőtől szerdáig) a Bogdánfy U. 10./A sporttelepen található salakos teniszpályák karbantartás miatt zárva tartanak. A fedett és a műanyag pályák továbbra is használhatók lesznek. Megértésüket köszönjük!</p>', NULL, NULL, '2025-04-09 06:15:00', 1, 1, '2025-04-09 12:15:56', '2025-04-11 19:00:57'),
(16, 'pistikeasd', 'pistaaaa', 'pistike', '<p>pistike</p>', 'pistikepistike', NULL, '2025-04-09 13:52:00', 1, 1, '2025-04-09 13:52:58', '2025-08-22 17:19:32'),
(19, 'MamaSzítának Speciálba', 'mamaszitaa', 'asd', 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Nulla eu elit a massa tempus venenatis aliquam vel lorem. Suspendisse vel dictum tortor. Integer id quam blandit, congue erat vitae, porttitor massa. Proin auctor a massa in pretium. Vestibulum mattis eros ut justo interdum semper a vel nibh. Duis blandit laoreet leo non gravida. Maecenas volutpat, elit at fermentum maximus, ex odio aliquet ante, in dictum est odio sed nunc. Donec viverra ex ut dolor rhoncus, et tincidunt neque aliquam. Integer venenatis, nisl ut malesuada ullamcorper, nisi risus convallis sem, sit amet lacinia leo metus nec enim. Morbi velit ex, gravida nec elit et, mattis imperdiet arcu. Aenean nec lectus non sem sodales vestibulum in vitae magna. Phasellus augue nisl, luctus et diam vel, accumsan sodales neque. Fusce ultrices tellus fringilla, posuere ante nec, lobortis sapien.\r\n\r\nPraesent facilisis consectetur erat, sollicitudin ullamcorper felis interdum quis. Aenean sit amet felis ullamcorper, imperdiet odio quis, aliquam massa. Donec et sagittis orci. Aenean in erat et dui vehicula porta faucibus eu metus. Ut non velit sem. Pellentesque aliquam consequat neque, non finibus erat gravida id. Cras tristique eleifend quam eget blandit. Quisque nec sapien dictum, pulvinar sem eu, feugiat justo. Donec vulputate quis metus vel sagittis. Praesent egestas nunc at felis fermentum dignissim. Sed eget lectus fermentum, mollis mauris id, sagittis dui. Aliquam dictum tincidunt est, ultrices sollicitudin nunc venenatis a. Phasellus eu pellentesque urna. Quisque eu aliquet purus.\r\n\r\nDonec nibh diam, tristique at diam sit amet, fermentum accumsan elit. Phasellus mauris eros, lacinia a felis non, pretium tempor tortor. Suspendisse potenti. Nam eleifend purus nec mollis facilisis. Aenean mollis lectus quis nisi lacinia, tempor convallis orci euismod. Proin mattis, erat non malesuada consectetur, turpis sem tempus nisi, sit amet sagittis ex purus vel sem. Quisque pellentesque metus diam, sit amet egestas metus mollis imperdiet. Suspendisse feugiat et tortor dapibus dignissim. Nam eget mi ut massa consequat ullamcorper at nec est. Quisque mattis, turpis a sollicitudin tempus, nibh massa sodales tortor, vitae imperdiet nisi ex sed velit. Nullam sed elit eget odio pellentesque vehicula. Morbi semper viverra odio congue elementum. Praesent rhoncus risus eget metus tristique tempor.\r\n\r\nIn id nulla luctus, fermentum elit dictum, tristique mi. Etiam suscipit nunc sed pharetra condimentum. Aenean molestie justo sed elit scelerisque varius. Proin viverra mi eget tellus posuere, quis congue felis porttitor. Aliquam vehicula tincidunt risus. Praesent nec nulla sapien. Sed blandit justo libero, sit amet tincidunt velit lacinia ut. Sed consequat arcu at justo blandit, et elementum enim faucibus. Aliquam nec feugiat purus.\r\n\r\nInteger ultricies lorem quam, sollicitudin accumsan nulla blandit nec. Curabitur molestie mollis arcu sit amet malesuada. Sed consectetur purus et ex pulvinar gravida. Pellentesque in pretium turpis, a mattis sapien. In feugiat, tellus vel interdum tempor, dui erat hendrerit massa, ac faucibus leo libero at ligula. Praesent eget viverra nibh. Vivamus finibus dolor sit amet sapien convallis congue.\r\n\r\nFusce pulvinar ullamcorper ultrices. Nunc tellus metus, ullamcorper eget nulla in, varius iaculis nibh. Suspendisse sollicitudin diam eget pharetra rutrum. Donec luctus euismod pharetra. Nullam.', NULL, NULL, '2025-04-12 19:26:00', 1, 1, '2025-04-12 19:28:16', '2025-04-12 19:30:01'),
(20, 'proba', 'proba', 'asd', '<h2>Ez egy H2 Címsor</h2>\r\n<p>Ez egy normál bekezdés <strong>vastagított</strong> és <em>dőlt</em> szöveggel.</p>\r\n<p>Ez egy link az ELTE oldalára: <a href=\"https://www.elte.hu\" target=\"_blank\">ELTE Honlap</a>.</p>\r\n<p>Ez egy potenciálisan veszélyes link (a \'javascript:\' részt el kellene távolítania): <a>Kattints Ide Veszélyesen</a></p>\r\n<h3>Alcímsor (H3)</h3>\r\n<p>Lista következik:</p>\r\n<ul>\r\n<li>Első listaelem</li>\r\n<li>Második listaelem <code>kóddal</code></li>\r\n</ul>\r\n<blockquote>Ez egy idézet blokk. Jól kell megjelennie.</blockquote>\r\n<p>Kép beillesztése (ha engedélyezve van az \'img\' tag és a \'src\' attribútum):</p>\r\n<p><img src=\"/kepek/logo_placeholder.png\" alt=\"Teszt kép leírása\" /> &lt;%-- Cseréld le egy létező kép elérési útjára, ha van --%&gt;</p>\r\n<hr />\r\n<p>Ez egy bekezdés inline stílussal (ha a \'style\' attribútum engedélyezve van p-re).</p>\r\n<p><strong>Az alábbiaknak NEM szabadna megjelenniük vagy működniük:</strong></p>\r\n<p>Ez a gomb nem csinálhat semmit</p>\r\n<p>&lt;button&gt;&lt;/button&gt;<img src=\"/kepek/nemletezo.png\" alt=\"Hibás kép\" /> test%3C/option%3E%3Cimg%20src=x%20onerror=alert(1)/%3E</p>', NULL, NULL, '2025-04-14 18:12:00', 10, 1, '2025-04-14 20:12:32', '2025-06-02 21:11:51'),
(23, 'Pancsika part 2', 'pancsika-part-2', 'Pancsika kalandjai part 2', '<p>A Pancsika kalandjai part 2 </p>\r\n<p><strong>Eleje</strong></p>\r\n<p><strong>Közepe</strong></p>\r\n<p><strong>Vége</strong></p>', NULL, '/dokumentumok/news/news-bizonyitvanyok-1756127482730.pdf', '2025-05-21 15:55:00', 10, 1, '2025-05-21 20:00:48', '2025-08-25 13:11:29'),
(24, 'Erzsike', 'erzsike', NULL, '<p>Erszukeasdasdasdas</p>', '/images/news/news-1756125698685.webp', '/dokumentumok/news/news-BeiratkozasiLap 2024-1756127402753.pdf', '2025-06-01 23:09:00', 10, 1, '2025-06-02 21:10:08', '2025-08-25 23:42:50');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `password_resets`
--

CREATE TABLE `password_resets` (
  `id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL COMMENT 'Felhasználó ID-ja',
  `token` varchar(64) NOT NULL COMMENT 'Visszaállító token (NEM HASH-ELT!)',
  `expires_at` timestamp NULL DEFAULT NULL,
  `used_at` timestamp NULL DEFAULT NULL COMMENT 'Mikor használták fel a tokent',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Jelszó visszaállító kérések';

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `permissions`
--

CREATE TABLE `permissions` (
  `id` int(10) UNSIGNED NOT NULL,
  `name` varchar(100) NOT NULL COMMENT 'Jogosultság neve (pl. manage_users, edit_all_bookings, create_news)',
  `description` varchar(255) DEFAULT NULL COMMENT 'Jogosultság leírása',
  `category` varchar(50) DEFAULT 'general' COMMENT 'Jogosultság kategóriája (pl. users, bookings, content)',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Alkalmazásbeli jogosultságok';

--
-- A tábla adatainak kiíratása `permissions`
--

INSERT INTO `permissions` (`id`, `name`, `description`, `category`, `created_at`) VALUES
(1, 'view_admin_dashboard', 'Admin vezérlőpult megtekintése', 'admin_general', '2025-05-23 16:52:02'),
(2, 'manage_users', 'Felhasználók kezelése (létrehozás, szerkesztés, törlés)', 'users', '2025-05-23 16:52:02'),
(3, 'view_all_users', 'Összes felhasználó adatainak megtekintése', 'users', '2025-05-23 16:52:02'),
(4, 'edit_user_roles', 'Felhasználói szerepkörök módosítása', 'users', '2025-05-23 16:52:02'),
(5, 'manage_facilities', 'Létesítmények kezelése', 'facilities', '2025-05-23 16:52:02'),
(6, 'manage_resources', 'Erőforrások (pályák, termek) kezelése', 'resources', '2025-05-23 16:52:02'),
(7, 'manage_prices', 'Árak kezelése', 'prices', '2025-05-23 16:52:02'),
(8, 'manage_all_bookings', 'Minden foglalás kezelése (létrehozás, szerkesztés, törlés)', 'bookings', '2025-05-23 16:52:02'),
(9, 'view_all_bookings', 'Minden foglalás megtekintése', 'bookings', '2025-05-23 16:52:02'),
(10, 'cancel_any_booking', 'Bármely foglalás lemondása', 'bookings', '2025-05-23 16:52:02'),
(11, 'mark_any_booking_paid', 'Bármely foglalás fizetettnek jelölése', 'bookings', '2025-05-23 16:52:02'),
(12, 'manage_news', 'Hírek kezelése', 'content', '2025-05-23 16:52:02'),
(13, 'manage_gallery', 'Galéria kezelése', 'content', '2025-05-23 16:52:02'),
(14, 'manage_custom_events', 'Egyedi naptári események kezelése', 'schedule', '2025-05-23 16:52:02'),
(15, 'view_audit_logs', 'Audit napló megtekintése', 'system', '2025-05-23 16:52:02');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `prices`
--

CREATE TABLE `prices` (
  `id` int(10) UNSIGNED NOT NULL,
  `resource_id` int(10) UNSIGNED NOT NULL COMMENT 'Melyik erőforráshoz tartozik',
  `description` varchar(100) DEFAULT NULL COMMENT 'Ár leírása (pl. időszak, kedvezmény)',
  `price` int(10) UNSIGNED NOT NULL COMMENT 'Az ár összege',
  `unit` varchar(50) NOT NULL COMMENT 'Mértékegység (pl. Ft / óra)',
  `user_group` varchar(50) NOT NULL DEFAULT 'Mindenki' COMMENT 'Kire vonatkozik (ELTE, Külsős, Diák, Mindenki...)',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Erőforrásokhoz tartozó árak';

--
-- A tábla adatainak kiíratása `prices`
--

INSERT INTO `prices` (`id`, `resource_id`, `description`, `price`, `unit`, `user_group`, `created_at`, `updated_at`) VALUES
(29, 5, 'Hétköznap 07:00-16:00', 3500, 'Ft / óra', 'Mindenki', '2025-04-24 16:03:48', '2025-04-24 16:03:48'),
(30, 5, 'Hétköznap 16:00-22:00', 5500, 'Ft / óra', 'Mindenki', '2025-04-24 16:03:48', '2025-04-24 16:03:48'),
(31, 5, 'Hétvége (egész nap)', 5500, 'Ft / óra', 'Mindenki', '2025-04-24 16:03:48', '2025-04-24 16:03:48'),
(32, 5, 'ELTE Diák/Dolgozó H-P 07:00-16:00', 2500, 'Ft / óra', 'Dolgozó', '2025-04-24 16:03:48', '2025-07-21 15:01:32'),
(33, 6, 'Hétköznap 07:00-16:00', 8000, 'Ft / óra', 'Mindenki', '2025-04-24 16:03:48', '2025-04-24 16:03:48'),
(34, 6, 'Hétköznap 16:00-22:00', 12200, 'Ft / óra', 'Mindenki', '2025-04-24 16:03:48', '2025-04-24 16:03:48'),
(35, 6, 'Hétvége (egész nap)', 12200, 'Ft / óra', 'Mindenki', '2025-04-24 16:03:48', '2025-04-24 16:03:48'),
(36, 7, 'Havi bérlet', 8000, 'Ft / hó / fő', 'Dolgozó', '2025-04-24 16:03:48', '2025-07-21 15:01:32'),
(37, 7, 'Havi bérlet', 12000, 'Ft / hó / fő', 'Mindenki', '2025-04-24 16:03:48', '2025-07-21 15:01:32'),
(38, 7, 'Napi jegy', 1500, 'Ft / alkalom', 'Mindenki', '2025-04-24 16:03:48', '2025-04-24 16:03:48'),
(39, 8, 'Világítás nélkül', 15000, 'Ft / óra', 'Mindenki', '2025-04-24 16:03:48', '2025-04-24 16:03:48'),
(40, 8, 'Világítással', 20000, 'Ft / óra', 'Mindenki', '2025-04-24 16:03:48', '2025-04-24 16:03:48'),
(61, 6, 'Műfű A(1/3) H-P 07-16', 8000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(62, 6, 'Műfű A(1/3) H-P 16-22', 12200, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(63, 6, 'Műfű A(1/3) Hétvége', 12200, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(64, 5, 'Műfű Egész Pálya H-P 07-16', 18800, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(65, 5, 'Műfű Egész Pálya H-P 16-22', 30000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(66, 5, 'Műfű Egész Pálya Hétvége', 30000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(67, 9, 'Strandröplabda', 4000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(68, 10, 'Kézilabdapálya (műa.)', 6001, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-05-01 09:29:48'),
(70, 12, 'Műfüves Focipálya Este (Vill.)', 20000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(71, 12, 'Műfüves Focipálya Nappal', 15000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(72, 13, 'Tornaterem', 7000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(73, 14, 'Küzdősport terem (tatami)', 5000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(74, 15, 'Táncterem (tükrös)', 6000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(75, 16, 'Asztalitenisz', 1500, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(76, 17, 'Fitneszterem Havi Bérlet', 8000, 'Ft / hó / fő', 'Dolgozó', '2025-04-25 13:09:48', '2025-07-21 15:01:32'),
(77, 17, 'Fitneszterem Havi Bérlet', 12000, 'Ft / hó / fő', 'Mindenki', '2025-04-25 13:09:48', '2025-07-21 15:01:32'),
(78, 17, 'Fitneszterem Napi Jegy', 1500, 'Ft / alkalom', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(79, 18, 'Fallabda pálya H-P 07-16', 3000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(80, 18, 'Fallabda pálya H-P 16-22', 4000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(81, 18, 'Fallabda pálya Hétvége', 4000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(82, 19, 'Kajak bérlés (egyes)', 2000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(83, 20, 'Kenubérlés (4 fős)', 3000, 'Ft / óra', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(84, 21, 'Sárkányhajó bérlés (csapat)', 15000, 'Ft / alkalom', 'Mindenki', '2025-04-25 13:09:48', '2025-04-25 13:09:48'),
(102, 12, 'Műfüves Foci Este (Vill.)', 20000, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(103, 12, 'Műfüves Foci Nappal', 15000, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(104, 13, 'Tornaterem', 7000, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(105, 13, 'Tornaterem ELTE', 5000, 'Ft / óra', 'Dolgozó', '2025-04-29 08:07:48', '2025-07-21 15:01:32'),
(106, 14, 'Küzdősport terem (tatami)', 5000, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(107, 15, 'Táncterem (tükrös)', 6000, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(108, 16, 'Asztalitenisz', 1500, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(109, 17, 'Fitneszterem Havi Bérlet', 8000, 'Ft / hó / fő', 'Dolgozó', '2025-04-29 08:07:48', '2025-07-21 15:01:32'),
(110, 17, 'Fitneszterem Havi Bérlet', 12000, 'Ft / hó / fő', 'Mindenki', '2025-04-29 08:07:48', '2025-07-21 15:01:32'),
(111, 17, 'Fitneszterem Napi Jegy', 1500, 'Ft / alkalom', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(112, 18, 'Fallabda pálya H-P 07-16', 3000, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(113, 18, 'Fallabda pálya H-P 16-22', 4000, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(114, 18, 'Fallabda pálya Hétvége', 4000, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(115, 19, 'Kajak bérlés (egyes)', 2000, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(116, 20, 'Kenubérlés (4 fős)', 3000, 'Ft / óra', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(117, 21, 'Sárkányhajó bérlés (csapat)', 15000, 'Ft / alkalom', 'Mindenki', '2025-04-29 08:07:48', '2025-04-29 08:07:48'),
(129, 33, 'Tollaslabda óradíj', 2500, 'Ft / óra', 'Mindenki', '2025-05-12 19:58:04', '2025-05-12 19:58:04'),
(130, 33, 'Tollaslabda ELTE kedvezmény', 1800, 'Ft / óra', 'Dolgozó', '2025-05-12 19:58:04', '2025-07-21 15:01:32'),
(131, 34, 'Jógaterem bérlés (90p)', 6000, 'Ft / alkalom', 'Mindenki', '2025-05-12 19:58:04', '2025-05-12 19:58:04'),
(134, 16, 'Asztalitenisz ELTE Diák', 1000, 'Ft / óra', 'Diák', '2025-05-12 19:58:04', '2025-05-15 21:26:35'),
(135, 17, 'Fitneszterem Havi Bérlet (ELTE Dolgozó)', 7000, 'Ft / hó / fő', 'Dolgozó', '2025-05-12 19:58:04', '2025-07-21 15:01:32'),
(136, 6, 'ELTE Diák/Dolgozó H-P 07-16', 6000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(137, 6, 'ELTE Diák/Dolgozó H-P 16-22', 9000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(138, 6, 'ELTE Diák/Dolgozó Hétvége', 9000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(139, 6, 'Diák H-P 07-16', 7000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(140, 6, 'Diák H-P 16-22', 10000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(141, 6, 'Diák Hétvége', 10000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(142, 5, 'ELTE Diák/Dolgozó H-P 16-22', 22000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(143, 5, 'ELTE Diák/Dolgozó Hétvége', 22000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(144, 5, 'Diák H-P 07-16', 15000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(145, 5, 'Diák H-P 16-22', 25000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(146, 5, 'Diák Hétvége', 25000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(147, 8, 'ELTE Világítás nélkül', 12000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(148, 8, 'ELTE Világítással', 16000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(149, 8, 'Diák Világítás nélkül', 13000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(150, 8, 'Diák Világítással', 18000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(151, 9, 'ELTE Strandröplabda', 3000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(152, 9, 'Diák Strandröplabda', 3500, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(153, 10, 'ELTE Kézilabdapálya', 4500, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(154, 10, 'Diák Kézilabdapálya', 5000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(155, 12, 'ELTE Műfüves Foci Nappal', 12000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(156, 12, 'ELTE Műfüves Foci Este (Vill.)', 16000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(157, 12, 'Diák Műfüves Foci Nappal', 13000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(158, 12, 'Diák Műfüves Foci Este (Vill.)', 18000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(159, 13, 'Diák Tornaterem', 6000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(160, 13, 'ELTE Dolgozó Tornaterem', 4500, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(161, 14, 'ELTE Küzdősport terem', 3500, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(162, 14, 'Diák Küzdősport terem', 4000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(163, 15, 'ELTE Táncterem', 4500, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(164, 15, 'Diák Táncterem', 5000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(165, 16, 'ELTE Asztalitenisz', 800, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(166, 16, 'ELTE Dolgozó Asztalitenisz', 900, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(167, 17, 'Fitneszterem Havi Bérlet (Diák)', 10000, 'Ft / hó / fő', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(168, 18, 'ELTE Fallabda pálya H-P 07-16', 2000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(169, 18, 'ELTE Fallabda pálya H-P 16-22', 3000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(170, 18, 'ELTE Fallabda pálya Hétvége', 3000, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(171, 18, 'Diák Fallabda pálya H-P 07-16', 2500, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(172, 18, 'Diák Fallabda pálya H-P 16-22', 3500, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(173, 18, 'Diák Fallabda pálya Hétvége', 3500, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(174, 19, 'ELTE Kajak bérlés (egyes)', 1500, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(175, 19, 'Diák Kajak bérlés (egyes)', 1800, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(176, 20, 'ELTE Kenubérlés (4 fős)', 2200, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(177, 20, 'Diák Kenubérlés (4 fős)', 2500, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(178, 21, 'ELTE Sárkányhajó bérlés (csapat)', 12000, 'Ft / alkalom', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(179, 33, 'Diák Tollaslabda', 2000, 'Ft / óra', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(180, 33, 'ELTE Dolgozó Tollaslabda', 1700, 'Ft / óra', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(181, 34, 'ELTE Jógaterem bérlés (90p)', 4500, 'Ft / alkalom', 'Dolgozó', '2025-05-15 21:42:07', '2025-07-21 15:01:32'),
(182, 34, 'Diák Jógaterem bérlés (90p)', 5000, 'Ft / alkalom', 'Diák', '2025-05-15 21:42:07', '2025-05-15 21:42:07'),
(185, 30, NULL, 987654321, 'Ft / óra', 'Mindenki', '2025-05-15 21:45:06', '2025-05-15 21:45:06'),
(186, 30, NULL, 123456789, 'Ft / óra', 'Diák', '2025-05-15 21:45:33', '2025-05-15 21:45:33'),
(187, 30, NULL, 543216789, 'Ft / óra', 'Dolgozó', '2025-05-15 21:45:55', '2025-07-21 15:01:32'),
(188, 30, NULL, 678954321, 'Ft / óra', 'Mindenki', '2025-05-15 21:46:14', '2025-07-21 15:01:32'),
(212, 39, 'Sima', 20, 'óra', 'Mindenki', '2025-07-04 17:50:41', '2025-07-04 17:50:41'),
(217, 34, 'kulsos', 200, 'óra', 'Mindenki', '2025-07-18 18:22:27', '2025-07-21 15:01:32'),
(218, 34, 'alui', 3333, 'óra', 'Alumnus', '2025-07-18 18:22:46', '2025-07-18 18:22:46'),
(220, 38, 'sima', 10, 'óra', 'Mindenki', '2025-07-22 19:33:47', '2025-07-22 19:33:47'),
(221, 38, 'diak', 20, 'óra', 'Diák', '2025-07-22 21:32:13', '2025-07-22 21:32:13'),
(222, 39, 'asd', 1223, 'óra', 'Mindenki', '2025-07-28 10:39:41', '2025-07-28 10:39:41'),
(223, 38, 'alu', 30, 'óra', 'Alumnus', '2025-07-28 18:37:43', '2025-08-03 21:14:48'),
(224, 38, 'dol', 40, 'óra', 'Dolgozó', '2025-08-03 21:15:05', '2025-08-03 21:15:05');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `products`
--

CREATE TABLE `products` (
  `id` int(10) UNSIGNED NOT NULL,
  `facility_id` int(10) UNSIGNED NOT NULL COMMENT 'Melyik létesítményhez tartozik a készlet',
  `name` varchar(100) NOT NULL COMMENT 'Termék neve',
  `category` varchar(100) DEFAULT 'Egyéb' COMMENT 'Termék kategóriája (pl. Üdítő, Nasi, Felszerelés)',
  `description` text DEFAULT NULL COMMENT 'Termék leírása',
  `price` int(10) UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Eladási ár (Ft)',
  `stock_quantity` int(11) NOT NULL DEFAULT 0 COMMENT 'Raktárkészlet (db)',
  `is_active` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'Értékesíthető-e a termék',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Értékesíthető termékek (pl. büfé, sporteszköz)';

--
-- A tábla adatainak kiíratása `products`
--

INSERT INTO `products` (`id`, `facility_id`, `name`, `category`, `description`, `price`, `stock_quantity`, `is_active`, `created_at`, `updated_at`) VALUES
(1, 1, 'nigger', 'Egyéb', NULL, 10, 50, 1, '2025-07-03 10:09:13', '2025-08-23 05:46:12'),
(2, 5, 'Ciganyt', 'Egyéb', NULL, 1, 20, 1, '2025-07-03 21:52:00', '2025-07-03 21:52:00'),
(3, 1, 'fütyi', 'Nasi', NULL, 10, 8, 1, '2025-07-04 17:23:22', '2025-07-04 17:24:49'),
(4, 1, 'Andrew tate', 'Pistike', NULL, 10, 0, 1, '2025-07-28 10:22:31', '2025-08-21 11:01:32'),
(5, 1, 'tegla szelet', 'Üdítő', NULL, 100, 50, 1, '2025-08-23 05:48:22', '2025-08-23 05:48:22');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `product_sales`
--

CREATE TABLE `product_sales` (
  `id` int(10) UNSIGNED NOT NULL,
  `product_id` int(10) UNSIGNED NOT NULL COMMENT 'Eladott termék ID-ja',
  `receptionist_id` int(10) UNSIGNED NOT NULL COMMENT 'Értékesítést végző recepciós ID-ja',
  `customer_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'Vásárló ID-ja (ha regisztrált felhasználó)',
  `quantity` int(11) NOT NULL DEFAULT 1 COMMENT 'Eladott mennyiség',
  `unit_price` int(10) UNSIGNED NOT NULL COMMENT 'Eladási egységár a tranzakció pillanatában',
  `total_price` int(10) UNSIGNED NOT NULL COMMENT 'Teljes fizetett összeg (mennyiség * egységár)',
  `payment_method` varchar(50) DEFAULT 'cash' COMMENT 'Fizetési mód (pl. cash, card)',
  `sale_timestamp` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Termék eladási tranzakciók';

--
-- A tábla adatainak kiíratása `product_sales`
--

INSERT INTO `product_sales` (`id`, `product_id`, `receptionist_id`, `customer_id`, `quantity`, `unit_price`, `total_price`, `payment_method`, `sale_timestamp`) VALUES
(1, 1, 24, NULL, 5, 10, 50, 'cash', '2025-07-04 16:32:58'),
(2, 3, 24, NULL, 2, 10, 20, 'cash', '2025-07-04 17:24:49'),
(3, 1, 24, NULL, 2, 10, 20, 'cash', '2025-07-04 17:24:49'),
(4, 1, 10, NULL, 3, 10, 30, 'cash', '2025-07-28 10:49:21'),
(5, 1, 10, NULL, 3, 10, 30, 'cash', '2025-07-28 10:50:44'),
(6, 4, 24, NULL, 2, 10, 20, 'cash', '2025-08-21 11:01:32');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `reception_messages`
--

CREATE TABLE `reception_messages` (
  `id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL COMMENT 'A felhasználó, aki a bejegyzést írta',
  `facility_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'Melyik létesítményre vonatkozik (NULL = globális)',
  `message` text NOT NULL COMMENT 'Az üzenet tartalma',
  `is_pinned` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Kiemelt üzenet-e',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Recepciós üzenőfal bejegyzések';

--
-- A tábla adatainak kiíratása `reception_messages`
--

INSERT INTO `reception_messages` (`id`, `user_id`, `facility_id`, `message`, `is_pinned`, `created_at`) VALUES
(1, 24, NULL, 'asd', 0, '2025-07-04 16:49:49'),
(2, 24, NULL, 'asdfghj hzthzujhgbjzhgbjhmnb hjhhjhjn\n\n\n\n\n\n\n\n\n\n\n\n\nfcvdffvcsdfsv', 0, '2025-07-04 16:51:59'),
(3, 10, NULL, 'asd', 0, '2025-08-17 14:02:55'),
(4, 10, NULL, 'adssasda', 0, '2025-08-17 14:03:07'),
(5, 10, NULL, 'ads', 0, '2025-08-17 14:03:09'),
(6, 10, NULL, 'asd\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\nasd', 0, '2025-08-17 14:03:16');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `recurring_booking_series`
--

CREATE TABLE `recurring_booking_series` (
  `id` int(10) UNSIGNED NOT NULL,
  `resource_id` int(10) UNSIGNED NOT NULL COMMENT 'Melyik erőforráshoz (pálya/terem) tartozik a sorozat',
  `user_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'Melyik felhasználóhoz kötött a sorozat (pl. bérlet esetén), lehet NULL ha általános',
  `title` varchar(255) DEFAULT NULL COMMENT 'A sorozat neve/címe (pl. Hétfő esti foci)',
  `day_of_week` tinyint(1) UNSIGNED NOT NULL COMMENT 'A hét napja, amikor az esemény ismétlődik (0=Vasárnap, 1=Hétfő, ..., 6=Szombat - JavaScript getDay() kompatibilis)',
  `slot_start_time` time NOT NULL COMMENT 'Az idősáv kezdete (pl. 18:00:00)',
  `slot_end_time` time NOT NULL COMMENT 'Az idősáv vége (pl. 20:00:00)',
  `series_start_date` date NOT NULL COMMENT 'A sorozat első lehetséges dátuma (ettől a naptól kezdve érvényes)',
  `series_end_date` date NOT NULL COMMENT 'A sorozat utolsó lehetséges dátuma (eddig a napig érvényes)',
  `recurrence_frequency` enum('weekly','biweekly') NOT NULL DEFAULT 'weekly' COMMENT 'Ismétlődés gyakorisága: weekly (heti), biweekly (kétheti)',
  `status` enum('active','inactive','ended') NOT NULL DEFAULT 'active' COMMENT 'A sorozat státusza (aktív, inaktív, lejárt)',
  `notes` text DEFAULT NULL COMMENT 'Adminisztrátori megjegyzések a sorozathoz',
  `created_by_admin_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'A sorozatot létrehozó adminisztrátor ID-ja',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `price` int(10) UNSIGNED DEFAULT NULL,
  `user_group` varchar(50) DEFAULT 'Mindenki'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Ismétlődő foglalási sorozatok definíciói';

--
-- A tábla adatainak kiíratása `recurring_booking_series`
--

INSERT INTO `recurring_booking_series` (`id`, `resource_id`, `user_id`, `title`, `day_of_week`, `slot_start_time`, `slot_end_time`, `series_start_date`, `series_end_date`, `recurrence_frequency`, `status`, `notes`, `created_by_admin_id`, `created_at`, `updated_at`, `price`, `user_group`) VALUES
(40, 38, 10, 'arazastezst', 1, '10:00:00', '12:00:00', '2025-09-01', '2025-09-30', 'weekly', 'active', '', 10, '2025-08-26 01:38:35', '2025-08-26 01:38:39', 300, 'Alumnus'),
(41, 39, 10, 'dsa', 1, '10:00:00', '12:00:00', '2025-09-01', '2025-11-26', 'weekly', 'active', '', 10, '2025-08-26 02:04:25', '2025-08-26 02:04:30', 31798, 'Mindenki');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `resources`
--

CREATE TABLE `resources` (
  `id` int(10) UNSIGNED NOT NULL,
  `facility_id` int(10) UNSIGNED NOT NULL COMMENT 'Melyik létesítményhez tartozik',
  `name` varchar(100) NOT NULL COMMENT 'Erőforrás neve (pl. 1-es Teniszpálya, Műfű A (1/3))',
  `type` varchar(50) DEFAULT NULL COMMENT 'Típus (pl. tenisz, foci, terem, szauna)',
  `capacity` int(11) DEFAULT NULL COMMENT 'Befogadóképesség (ha releváns)',
  `details` text DEFAULT NULL,
  `image_url` varchar(255) DEFAULT NULL,
  `booking_unit_minutes` int(11) NOT NULL DEFAULT 60 COMMENT 'Foglalási egység (perc)',
  `notes` text DEFAULT NULL COMMENT 'Megjegyzések az erőforráshoz',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Foglalható erőforrások (pályák, termek)';

--
-- A tábla adatainak kiíratása `resources`
--

INSERT INTO `resources` (`id`, `facility_id`, `name`, `type`, `capacity`, `details`, `image_url`, `booking_unit_minutes`, `notes`, `created_at`, `updated_at`) VALUES
(5, 2, 'Műfű - Egész pálya', 'foci', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(6, 2, 'Műfű - A (1/3 pálya)', 'foci', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(7, 2, 'Műfű - B (1/3 pálya)', 'foci', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(8, 2, 'Műfű - C (1/3 pálya)', 'foci', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(9, 2, 'Strandröplabda pálya', 'strandröplabda', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(10, 2, 'Kézilabdapálya (műanyag)', 'kézilabda', 3, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-06-26 18:45:16'),
(12, 3, 'Műfüves labdarugó pálya', 'foci', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(13, 3, 'Tornaterem (parketta)', 'terem', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(14, 3, 'Küzdősport terem (tatami)', 'terem', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(15, 3, 'Táncterem (tükrös)', 'terem', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(16, 3, 'Asztalitenisz 1', 'asztalitenisz', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(17, 4, 'Edzőterem (fitnesz)', 'fitnesz', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(18, 4, 'Fallabda pálya 1', 'fallabda', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(19, 5, 'Kajak 1-es bérlés', 'kajak_berles', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(20, 5, 'Kenu 4-es bérlés', 'kenu_berles', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(21, 5, 'Sárkányhajó bérlés', 'sarkanyhajo', NULL, NULL, NULL, 60, NULL, '2025-04-08 15:40:53', '2025-04-08 15:40:53'),
(30, 3, 'Asztalitenisz 2 (Mérnök)', 'asztalitenisz', 4, 'Profi asztal, jó megvilágítás.', '/img/resources/pingpong_mernok.jpg', 60, NULL, '2025-05-12 19:49:40', '2025-05-12 19:49:40'),
(31, 4, 'Fallabda pálya 2 (Tüske)', 'fallabda', 2, 'Verseny minőségű fallabda pálya.', '/img/resources/fallabda_tuske2.jpg', 60, NULL, '2025-05-12 19:49:40', '2025-05-12 19:49:40'),
(33, 3, 'Tollaslabda Pálya 1 (Mérnök)', 'tollaslabda', 4, 'Parkettás pálya, háló biztosított.', '/img/resources/tollas_placeholder.jpg', 60, NULL, '2025-05-12 19:58:04', '2025-05-12 19:58:04'),
(34, 4, 'Jógaterem (Tüske)', 'terem', 20, 'Tágas, világos terem jóga és egyéb csoportos órákhoz.', '/img/resources/joga_terem_placeholder.jpg', 90, 'Matracot hozz magaddal!', '2025-05-12 19:58:04', '2025-05-12 19:58:04'),
(38, 1, 'asd', 'foci', 69, NULL, '/images/facilities/A/bogdanfy10a-O.png', 60, NULL, '2025-06-26 18:46:19', '2025-08-21 15:24:23'),
(39, 1, 'Asddsa', 'Foci', NULL, NULL, NULL, 60, NULL, '2025-06-26 20:18:30', '2025-06-26 20:18:30');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `roles`
--

CREATE TABLE `roles` (
  `id` int(10) UNSIGNED NOT NULL,
  `name` varchar(50) NOT NULL COMMENT 'Szerepkör neve (pl. superadmin, facility_manager, editor)',
  `description` varchar(255) DEFAULT NULL COMMENT 'Szerepkör leírása',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Felhasználói szerepkörök';

--
-- A tábla adatainak kiíratása `roles`
--

INSERT INTO `roles` (`id`, `name`, `description`, `created_at`, `updated_at`) VALUES
(1, 'superadmin', 'Minden jogosultsággal rendelkező adminisztrátor', '2025-05-23 16:52:02', '2025-05-23 16:52:02'),
(2, 'admin', 'Általános adminisztrátori jogosultságok', '2025-05-23 16:52:02', '2025-05-23 16:52:02'),
(3, 'facility_manager', 'Egy vagy több létesítmény kezelője', '2025-05-23 16:52:02', '2025-05-23 16:52:02'),
(4, 'editor', 'Tartalomszerkesztő (pl. hírek, oldalak)', '2025-05-23 16:52:02', '2025-05-23 16:52:02'),
(5, 'user', 'Regisztrált felhasználó', '2025-05-23 16:52:02', '2025-05-23 16:52:02'),
(6, 'receptionist', 'Recepciós, kezelheti a napi foglalásokat és a becsekkolást.', '2025-06-08 19:16:17', '2025-06-08 19:16:17'),
(7, 'Irodavezető', 'Egy adott sporttelep irodavezetője. Kezeli a telephely erőforrásait, árait, eseményeit.', '2025-06-10 09:52:08', '2025-06-10 09:52:08'),
(8, 'Ügyvezető', 'Minden sporttelep felett álló vezető, teljes rálátással.', '2025-06-10 09:52:08', '2025-06-10 09:52:08');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `role_permissions`
--

CREATE TABLE `role_permissions` (
  `role_id` int(10) UNSIGNED NOT NULL,
  `permission_id` int(10) UNSIGNED NOT NULL,
  `assigned_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Szerepkörökhöz rendelt jogosultságok';

--
-- A tábla adatainak kiíratása `role_permissions`
--

INSERT INTO `role_permissions` (`role_id`, `permission_id`, `assigned_at`) VALUES
(1, 1, '2025-05-23 16:52:02'),
(1, 2, '2025-05-23 16:52:02'),
(1, 3, '2025-05-23 16:52:02'),
(1, 4, '2025-05-23 16:52:02'),
(1, 5, '2025-05-23 16:52:02'),
(1, 6, '2025-05-23 16:52:02'),
(1, 7, '2025-05-23 16:52:02'),
(1, 8, '2025-05-23 16:52:02'),
(1, 9, '2025-05-23 16:52:02'),
(1, 10, '2025-05-23 16:52:02'),
(1, 11, '2025-05-23 16:52:02'),
(1, 12, '2025-05-23 16:52:02'),
(1, 13, '2025-05-23 16:52:02'),
(1, 14, '2025-05-23 16:52:02'),
(1, 15, '2025-05-23 16:52:02'),
(2, 1, '2025-05-23 16:52:02'),
(2, 2, '2025-05-23 16:52:02'),
(2, 3, '2025-05-23 16:52:02'),
(2, 5, '2025-05-23 16:52:02'),
(2, 6, '2025-05-23 16:52:02'),
(2, 7, '2025-05-23 16:52:02'),
(2, 8, '2025-05-23 16:52:02'),
(2, 9, '2025-05-23 16:52:02'),
(2, 10, '2025-05-23 16:52:02'),
(2, 11, '2025-05-23 16:52:02'),
(2, 12, '2025-05-23 16:52:02'),
(2, 13, '2025-05-23 16:52:02'),
(2, 14, '2025-05-23 16:52:02');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `shift_handovers`
--

CREATE TABLE `shift_handovers` (
  `id` int(11) NOT NULL,
  `facility_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `shift_type` enum('morning','afternoon','evening','night') NOT NULL,
  `handover_type` enum('start','end','break') NOT NULL,
  `handover_details` text DEFAULT NULL,
  `cash_amount` decimal(10,2) DEFAULT NULL,
  `keys_handed` tinyint(1) DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci;

--
-- A tábla adatainak kiíratása `shift_handovers`
--

INSERT INTO `shift_handovers` (`id`, `facility_id`, `user_id`, `shift_type`, `handover_type`, `handover_details`, `cash_amount`, `keys_handed`, `created_at`) VALUES
(1, 1, 24, 'afternoon', 'start', '', 2100.00, 0, '2025-08-04 09:18:42'),
(2, 1, 24, 'morning', 'start', '', -0.14, 0, '2025-08-04 09:18:55'),
(3, 2, 31, 'afternoon', 'start', '', 20111.00, 0, '2025-08-04 10:15:44'),
(4, 2, 31, 'afternoon', 'end', '', NULL, 0, '2025-08-04 10:17:53'),
(5, 1, 24, 'morning', '', '', NULL, 0, '2025-08-04 10:22:49'),
(6, 2, 31, 'morning', 'start', '', 0.01, 0, '2025-08-04 11:11:10'),
(7, 2, 10, 'afternoon', 'start', 'x', NULL, 0, '2025-08-04 12:06:03');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `shift_replacements`
--

CREATE TABLE `shift_replacements` (
  `id` int(11) NOT NULL,
  `original_schedule_id` int(11) NOT NULL,
  `replacement_user_id` int(11) NOT NULL,
  `reason` enum('sick','vacation','emergency','training','other') NOT NULL,
  `replacement_notes` text DEFAULT NULL,
  `approved_by` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci;

--
-- A tábla adatainak kiíratása `shift_replacements`
--

INSERT INTO `shift_replacements` (`id`, `original_schedule_id`, `replacement_user_id`, `reason`, `replacement_notes`, `approved_by`, `created_at`) VALUES
(1, 1, 32, '', NULL, 31, '2025-08-04 10:58:35');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `staff_attendance`
--

CREATE TABLE `staff_attendance` (
  `id` int(11) NOT NULL,
  `schedule_id` int(11) NOT NULL,
  `check_in_time` datetime DEFAULT NULL,
  `check_out_time` datetime DEFAULT NULL,
  `break_start_time` datetime DEFAULT NULL,
  `break_end_time` datetime DEFAULT NULL,
  `overtime_minutes` int(11) DEFAULT 0,
  `notes` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci;

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `staff_schedules`
--

CREATE TABLE `staff_schedules` (
  `id` int(11) NOT NULL,
  `facility_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `schedule_date` date NOT NULL,
  `shift_start` time NOT NULL,
  `shift_end` time NOT NULL,
  `shift_type` enum('morning','afternoon','evening','night','split') NOT NULL,
  `position` enum('reception','maintenance','cleaning','security','manager','trainer') NOT NULL,
  `status` enum('scheduled','confirmed','in_progress','completed','absent','sick','replaced') DEFAULT 'scheduled',
  `notes` text DEFAULT NULL,
  `created_by` int(11) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci;

--
-- A tábla adatainak kiíratása `staff_schedules`
--

INSERT INTO `staff_schedules` (`id`, `facility_id`, `user_id`, `schedule_date`, `shift_start`, `shift_end`, `shift_type`, `position`, `status`, `notes`, `created_by`, `created_at`, `updated_at`) VALUES
(1, 2, 31, '2025-08-04', '10:00:00', '11:00:00', 'morning', '', 'replaced', '', 31, '2025-08-04 10:34:50', '2025-08-04 10:58:35');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `system_settings`
--

CREATE TABLE `system_settings` (
  `key` varchar(100) NOT NULL,
  `value` text NOT NULL,
  `description` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- A tábla adatainak kiíratása `system_settings`
--

INSERT INTO `system_settings` (`key`, `value`, `description`) VALUES
('booking_cancel_limit', '32', 'Lemondási határidő (óra)'),
('booking_max_days', '30', 'Foglalható napok előre'),
('booking_min_notice', '2', 'Minimum előzetes idő (óra)'),
('booking_notif', '1', 'Foglalás visszaigazolás e-mail'),
('cancel_notif', '1', 'Lemondásról értesítés e-mail'),
('debug_mode', 'on', 'Debug mód'),
('enable_credit_refunds', 'false', 'Kredit visszatérítések engedélyezése'),
('enable_logging', '0', 'Rendszeresemények naplózása'),
('log_level', 'info', 'Logolás szintje'),
('maintenance_mode', 'on', 'Karbantartási mód'),
('notify_email', 'admin@example.com', 'Értesítési e-mail cím'),
('payment_email', 'admin@example.com', 'Számlázási e-mail'),
('payment_provider', 'barion', 'Fizetési szolgáltató');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `users`
--

CREATE TABLE `users` (
  `id` int(10) UNSIGNED NOT NULL,
  `username` varchar(50) NOT NULL,
  `fullname` varchar(100) DEFAULT NULL,
  `email` varchar(100) NOT NULL,
  `password_hash` varchar(60) NOT NULL,
  `is_admin` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Adminisztrátori jogosultság (elavult lehet az RBAC miatt, de meghagyva)',
  `user_group` varchar(50) DEFAULT 'Mindenki' COMMENT 'Felhasználói csoport (pl. ELTE, Diák, Külsős)',
  `group_valid_until` date DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'Aktív-e a felhasználói fiók',
  `last_login_at` timestamp NULL DEFAULT NULL COMMENT 'Utolsó bejelentkezés időpontja',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci;

--
-- A tábla adatainak kiíratása `users`
--

INSERT INTO `users` (`id`, `username`, `fullname`, `email`, `password_hash`, `is_admin`, `user_group`, `group_valid_until`, `is_active`, `last_login_at`, `created_at`, `updated_at`) VALUES
(1, 'admin_user', 'Adminisztrátor', 'admin@example.com', '$2b$10$GoCqd5PAtiY6DLIPiak5FeU64wMQSReWyGH0cQAD9grzEvNmdt5La', 0, NULL, NULL, 1, NULL, '2025-04-08 19:39:37', '2025-08-24 19:58:22'),
(6, 'asd', 'asdasd', 'proky200sssssss3@gmail.com', '$2b$10$0jfkVrRjwpVqas/.aAWdTemEAorrgqZ1B52H.d55oFmOKeYziL1/W', 0, NULL, '2026-01-21', 1, NULL, '2025-04-08 19:41:40', '2025-08-24 22:06:26'),
(10, 'proky', 'proky b', 'proky2003@gmail.com', '$2b$10$gAK05H.ltUqirXIfbuUTjOJ5e8lcb1D7ekBhZuucazN4Swre21cgm', 0, 'Alumnus', '2026-01-28', 1, NULL, '2025-04-14 09:58:26', '2025-07-28 18:32:56'),
(13, 'prokyasdaasd', 'asddasaaaa', 'proky2asdasdas003@gmail.com', '$2b$10$DTm61a477SsusYtBbW5lUOYvXh6audfn.Jy3NTx5NNDxbYpFznfIq', 0, 'Mindenki', NULL, 1, NULL, '2025-04-23 13:26:36', '2025-05-29 10:32:18'),
(14, 'kiskuksi', 'kiskuksi', 'pproky2003@gmail.com', '$2b$10$EqYr2T57vA2aBs2g/S7vB..APK9T6Q/l0g6MzLF6nfj6AIID.A1xe', 0, NULL, NULL, 1, NULL, '2025-04-23 18:09:16', '2025-08-24 22:50:57'),
(15, 'pancsika', 'biribarinom', 'asdasddsa@asd.com', '$2b$10$1AzTm8Ie6JR6Yz51ua.bdOoTBisgTERC.QBk03kYGCbSigEt2Ob1G', 0, NULL, NULL, 1, NULL, '2025-04-28 16:58:05', '2025-08-24 22:32:35'),
(16, 'pistaasd', 'asdasdasdasdsadasds', 'prokyasdsadasdasdsadasdasd2003@gmail.com', '$2b$10$QeFUsnMC7zT6Mzn0VSItPOlXOCloBIfcQMybBHmiYbnkFKR1lSDHu', 0, 'Mindenki', NULL, 1, NULL, '2025-05-01 08:56:14', '2025-05-23 16:36:00'),
(19, 'kliens', NULL, 'kliens@kliens.com', '$2b$10$dLHAjDzEHIoi9eF7msz74.igrgOmDf7OLH.cr/JiEjBJglZkcCZoy', 0, 'Mindenki', NULL, 1, NULL, '2025-05-07 16:14:38', '2025-05-23 16:36:00'),
(24, 'recepcios_pult', 'Recepciós Pultos', 'recepcios@example.com', '$2b$10$iOi2H4v8S7gMI1fhluk.FORhS3LAEHPNpZh372cl3dEhXXyVhHeku', 0, NULL, NULL, 1, NULL, '2025-06-09 20:18:03', '2025-08-04 10:15:04'),
(25, 'ugyvezeto_janos', 'Ügyvezető János', 'ugyvezeto@example.com', '$2b$10$iOi2H4v8S7gMI1fhluk.FORhS3LAEHPNpZh372cl3dEhXXyVhHeku', 0, 'Mindenki', NULL, 1, NULL, '2025-06-10 11:18:06', '2025-06-10 16:55:47'),
(27, 'irodavezeto_anna', 'Irodavezető Anna', 'irodavezeto@example.com', '$2b$10$iOi2H4v8S7gMI1fhluk.FORhS3LAEHPNpZh372cl3dEhXXyVhHeku', 0, 'Mindenki', NULL, 1, NULL, '2025-06-10 16:54:44', '2025-06-10 16:56:42'),
(29, 'sima_user_gizi', 'Sima User Gizella', 'sima@example.com', '$2b$10$iOi2H4v8S7gMI1fhluk.FORhS3LAEHPNpZh372cl3dEhXXyVhHeku', 0, 'Mindenki', NULL, 1, NULL, '2025-06-10 16:54:44', '2025-06-10 16:56:45'),
(30, 'reci', 'recireci', 'reci@reci.com', '$2b$10$KlHTGcz81WaG1GcVx4d5weXDDru/SIlDQIIvCS4vTznzHH72zJHsO', 0, 'Mindenki', NULL, 1, NULL, '2025-07-03 09:13:19', '2025-07-21 15:16:57'),
(31, 'iroda', 'iroda', 'iroda@iroda.com', '$2b$10$AzBPR4L/mo7DxKP1LuJJ..lpI3GZtX3SbK5JwrPkjC1nwCx7GokMe', 0, 'Mindenki', NULL, 1, NULL, '2025-07-05 18:23:56', '2025-07-21 15:16:57'),
(51, 'felhasznalo', 'felhasznalofelhasznalo', 'felhasznalo@felhasznalo.com', '$2b$10$vHkPqv8JZHuUP6ZMr.h./uL72VaQU2dBVZK7RkxGLrnZ7xOXWZKBy', 0, 'Dolgozó', '2026-01-21', 1, NULL, '2025-08-16 20:07:39', '2025-08-20 22:14:21'),
(53, 'prokyprokyproky', 'proky', 'proky@gmail.com', '$2b$10$FSWDzJZqRxuVy3af.h4anO0le0T2nPOEb0xJ6qDOzFSIY/CZc/2SC', 0, NULL, NULL, 1, NULL, '2025-08-18 14:28:14', '2025-08-24 19:08:37');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `user_credits`
--

CREATE TABLE `user_credits` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL COMMENT 'Felhasználó ID',
  `amount` decimal(10,2) NOT NULL COMMENT 'Kredit összeg (pozitív: jóváírás, negatív: felhasználás)',
  `transaction_type` enum('refund','usage','adjustment','bonus') NOT NULL DEFAULT 'refund' COMMENT 'Tranzakció típusa',
  `reference_type` varchar(50) DEFAULT NULL COMMENT 'Hivatkozás típusa (booking, recurring_booking, manual)',
  `reference_id` varchar(100) DEFAULT NULL COMMENT 'Hivatkozás ID (booking_id, series_id, stb.)',
  `description` varchar(255) DEFAULT NULL COMMENT 'Tranzakció leírása',
  `created_by` int(10) UNSIGNED DEFAULT NULL COMMENT 'Ki hozta létre (admin/manager)',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `expires_at` timestamp NULL DEFAULT NULL COMMENT 'Kredit lejárati ideje (opcionális)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Felhasználói kredit tranzakciók';

--
-- A tábla adatainak kiíratása `user_credits`
--

INSERT INTO `user_credits` (`id`, `user_id`, `amount`, `transaction_type`, `reference_type`, `reference_id`, `description`, `created_by`, `created_at`, `expires_at`) VALUES
(1, 10, 20.00, 'refund', 'booking', '1578', 'Foglalás lemondása miatti visszatérítés', 10, '2025-08-26 01:03:23', NULL),
(2, 10, 60.00, 'refund', 'booking', '1597', 'Felhasználó által lemondott foglalás visszatérítése', 10, '2025-08-26 01:18:54', NULL),
(3, 10, 30.00, 'refund', 'booking', '1599', 'Felhasználó által lemondott foglalás visszatérítése', 10, '2025-08-26 01:30:03', NULL),
(4, 10, -75.00, 'usage', 'booking_payment', '1611', 'Fizetés foglaláshoz: asd', 10, '2025-08-26 01:40:07', NULL),
(5, 10, -35.00, 'usage', 'booking_payment', '1612', 'Fizetés foglaláshoz: Asddsa', 10, '2025-08-26 02:00:21', NULL),
(6, 10, 75.00, 'refund', 'booking', '1611', 'Felhasználó által lemondott foglalás visszatérítése', 10, '2025-08-26 02:01:06', NULL),
(7, 10, 50.00, 'refund', 'booking', '1612', 'Felhasználó által lemondott foglalás visszatérítése', 10, '2025-08-26 02:01:13', NULL);

-- --------------------------------------------------------

--
-- A nézet helyettes szerkezete `user_credit_balances`
-- (Lásd alább az aktuális nézetet)
--
CREATE TABLE `user_credit_balances` (
`user_id` int(10) unsigned
,`username` varchar(50)
,`fullname` varchar(100)
,`email` varchar(100)
,`total_credits` decimal(32,2)
,`available_credits` decimal(32,2)
,`expired_credits` decimal(32,2)
,`transaction_count` bigint(21)
,`last_transaction_at` timestamp
);

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `user_facility_roles`
--

CREATE TABLE `user_facility_roles` (
  `user_id` int(10) UNSIGNED NOT NULL,
  `facility_id` int(10) UNSIGNED NOT NULL,
  `role_id` int(10) UNSIGNED NOT NULL,
  `assigned_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Felhasználók telephelyekhez kötött szerepkörei';

--
-- A tábla adatainak kiíratása `user_facility_roles`
--

INSERT INTO `user_facility_roles` (`user_id`, `facility_id`, `role_id`, `assigned_at`) VALUES
(6, 1, 1, '2025-08-24 22:06:26'),
(6, 2, 1, '2025-08-24 22:06:26'),
(6, 3, 1, '2025-08-24 22:06:26'),
(6, 4, 1, '2025-08-24 22:06:26'),
(6, 5, 1, '2025-08-24 22:06:26'),
(10, 1, 1, '2025-07-18 18:39:39'),
(10, 1, 3, '2025-08-24 20:26:06'),
(10, 2, 1, '2025-07-18 18:39:39'),
(10, 3, 1, '2025-07-18 18:39:39'),
(10, 4, 1, '2025-07-18 18:39:39'),
(10, 5, 1, '2025-07-18 18:39:39'),
(14, 1, 1, '2025-08-24 22:50:57'),
(14, 2, 1, '2025-08-24 22:50:57'),
(14, 3, 1, '2025-08-24 22:50:57'),
(14, 4, 1, '2025-08-24 22:50:57'),
(14, 5, 1, '2025-08-24 22:50:57'),
(15, 1, 3, '2025-08-24 22:32:35'),
(15, 2, 3, '2025-08-24 22:32:35'),
(15, 3, 3, '2025-08-24 22:32:35'),
(15, 4, 3, '2025-08-24 22:32:35'),
(15, 5, 3, '2025-08-24 22:32:35'),
(24, 1, 6, '2025-08-04 10:15:04'),
(24, 2, 6, '2025-08-04 10:15:04'),
(24, 4, 6, '2025-08-04 10:15:04'),
(30, 5, 6, '2025-07-03 09:25:24'),
(31, 1, 7, '2025-08-16 19:50:59'),
(31, 2, 7, '2025-08-01 20:09:33');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `user_group_validations`
--

CREATE TABLE `user_group_validations` (
  `id` int(11) NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `image_path` varchar(255) NOT NULL,
  `status` enum('pending','approved','rejected') DEFAULT 'pending',
  `uploaded_at` datetime DEFAULT current_timestamp(),
  `validated_by` int(10) UNSIGNED DEFAULT NULL,
  `validated_at` datetime DEFAULT NULL,
  `group_type` enum('diak','dolgozo','alumni','vendeg') DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- A tábla adatainak kiíratása `user_group_validations`
--

INSERT INTO `user_group_validations` (`id`, `user_id`, `image_path`, `status`, `uploaded_at`, `validated_by`, `validated_at`, `group_type`) VALUES
(18, 10, '/uploads/id_cards/user-10-idcard-1753727370719.webp', 'approved', '2025-07-28 20:29:31', NULL, NULL, 'alumni');

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `user_roles`
--

CREATE TABLE `user_roles` (
  `user_id` int(10) UNSIGNED NOT NULL,
  `role_id` int(10) UNSIGNED NOT NULL,
  `assigned_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Felhasználókhoz rendelt szerepkörök';

--
-- A tábla adatainak kiíratása `user_roles`
--

INSERT INTO `user_roles` (`user_id`, `role_id`, `assigned_at`) VALUES
(1, 5, '2025-08-24 19:58:22'),
(6, 1, '2025-08-24 22:06:26'),
(6, 5, '2025-08-24 22:06:26'),
(10, 1, '2025-07-18 18:39:39'),
(10, 2, '2025-08-24 20:23:42'),
(10, 3, '2025-07-18 18:39:39'),
(10, 4, '2025-07-18 18:39:39'),
(10, 5, '2025-07-18 18:39:39'),
(10, 6, '2025-07-18 18:39:39'),
(10, 7, '2025-07-18 18:39:39'),
(10, 8, '2025-07-18 18:39:39'),
(13, 5, '2025-06-10 09:33:28'),
(14, 1, '2025-08-24 22:50:57'),
(14, 5, '2025-08-24 22:50:57'),
(15, 3, '2025-08-24 22:32:35'),
(15, 5, '2025-08-24 22:32:35'),
(16, 5, '2025-06-10 09:33:28'),
(19, 5, '2025-06-26 19:49:10'),
(24, 6, '2025-08-04 10:15:04'),
(25, 8, '2025-06-10 16:54:44'),
(27, 5, '2025-06-10 16:54:44'),
(29, 5, '2025-06-10 16:54:44'),
(30, 6, '2025-07-03 09:25:24'),
(31, 7, '2025-07-05 18:23:56'),
(51, 5, '2025-08-16 20:07:39'),
(53, 5, '2025-08-24 19:08:37');

-- --------------------------------------------------------

--
-- Nézet szerkezete `user_credit_balances`
--
DROP TABLE IF EXISTS `user_credit_balances`;

CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `user_credit_balances`  AS SELECT `u`.`id` AS `user_id`, `u`.`username` AS `username`, `u`.`fullname` AS `fullname`, `u`.`email` AS `email`, coalesce(sum(`uc`.`amount`),0) AS `total_credits`, coalesce(sum(case when `uc`.`expires_at` is null or `uc`.`expires_at` > current_timestamp() then `uc`.`amount` else 0 end),0) AS `available_credits`, coalesce(sum(case when `uc`.`expires_at` is not null and `uc`.`expires_at` <= current_timestamp() then `uc`.`amount` else 0 end),0) AS `expired_credits`, count(`uc`.`id`) AS `transaction_count`, max(`uc`.`created_at`) AS `last_transaction_at` FROM (`users` `u` left join `user_credits` `uc` on(`u`.`id` = `uc`.`user_id`)) WHERE `u`.`is_active` = 1 GROUP BY `u`.`id`, `u`.`username`, `u`.`fullname`, `u`.`email` ;

--
-- Indexek a kiírt táblákhoz
--

--
-- A tábla indexei `audit_logs`
--
ALTER TABLE `audit_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_audit_user_id` (`user_id`),
  ADD KEY `idx_audit_action_type` (`action_type`),
  ADD KEY `idx_audit_timestamp` (`timestamp`),
  ADD KEY `idx_audit_logs_timestamp_action` (`timestamp`,`action_type`),
  ADD KEY `idx_audit_logs_user_timestamp` (`user_id`,`timestamp`);

--
-- A tábla indexei `bookings`
--
ALTER TABLE `bookings`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id_idx` (`user_id`),
  ADD KEY `resource_id_idx` (`resource_id`),
  ADD KEY `start_time_idx` (`start_time`),
  ADD KEY `end_time_idx` (`end_time`),
  ADD KEY `fk_booking_created_by_idx` (`created_by`),
  ADD KEY `fk_booking_updated_by_idx` (`updated_by`),
  ADD KEY `fk_booking_recurring_series` (`recurring_booking_series_id`),
  ADD KEY `idx_resource_start_time` (`resource_id`,`start_time`),
  ADD KEY `idx_status_start_time` (`status`,`start_time`),
  ADD KEY `idx_payment_created` (`payment_status`,`created_at`),
  ADD KEY `idx_bookings_resource_start_time` (`resource_id`,`start_time`),
  ADD KEY `idx_bookings_status_start_time` (`status`,`start_time`),
  ADD KEY `idx_bookings_payment_created` (`payment_status`,`created_at`),
  ADD KEY `idx_bookings_user_start_time` (`user_id`,`start_time`),
  ADD KEY `idx_payment_status` (`payment_status`),
  ADD KEY `idx_amount_paid` (`amount_paid`),
  ADD KEY `idx_transaction_id` (`transaction_id`);

--
-- A tábla indexei `customer_notes`
--
ALTER TABLE `customer_notes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_customer_notes_profile` (`customer_profile_id`);

--
-- A tábla indexei `customer_profiles`
--
ALTER TABLE `customer_profiles`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_customer_profiles_user_facility` (`user_id`,`facility_id`);

--
-- A tábla indexei `custom_events`
--
ALTER TABLE `custom_events`
  ADD PRIMARY KEY (`id`),
  ADD KEY `facility_id_custom_event` (`facility_id`),
  ADD KEY `fk_custom_event_created_by` (`created_by`),
  ADD KEY `idx_facility_start_time` (`facility_id`,`start_time`),
  ADD KEY `idx_custom_events_facility_start_time` (`facility_id`,`start_time`);

--
-- A tábla indexei `custom_event_resources`
--
ALTER TABLE `custom_event_resources`
  ADD PRIMARY KEY (`event_id`,`resource_id`),
  ADD KEY `fk_cere_event_id_idx` (`event_id`),
  ADD KEY `fk_cere_resource_id_idx` (`resource_id`);

--
-- A tábla indexei `daily_events`
--
ALTER TABLE `daily_events`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_daily_events_facility_date` (`facility_id`,`event_time`);

--
-- A tábla indexei `facilities`
--
ALTER TABLE `facilities`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `slug_uq` (`slug`),
  ADD KEY `slug_idx` (`slug`);

--
-- A tábla indexei `gallery_images`
--
ALTER TABLE `gallery_images`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_gallery_category` (`category`);

--
-- A tábla indexei `inventory_logs`
--
ALTER TABLE `inventory_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_inventory_product` (`product_id`),
  ADD KEY `idx_inventory_user` (`user_id`),
  ADD KEY `idx_inventory_facility` (`facility_id`);

--
-- A tábla indexei `invoices`
--
ALTER TABLE `invoices`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_invoice_number` (`invoice_number`),
  ADD KEY `idx_invoices_facility_id` (`facility_id`),
  ADD KEY `idx_invoices_user_id` (`user_id`),
  ADD KEY `idx_invoices_booking_id` (`booking_id`),
  ADD KEY `idx_invoices_recurring_id` (`recurring_booking_series_id`),
  ADD KEY `fk_invoices_created_by` (`created_by`);

--
-- A tábla indexei `invoice_items`
--
ALTER TABLE `invoice_items`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_invoice_items_invoice_id` (`invoice_id`);

--
-- A tábla indexei `news`
--
ALTER TABLE `news`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `slug_uq` (`slug`),
  ADD KEY `slug_idx` (`slug`),
  ADD KEY `publish_date_idx` (`publish_date`),
  ADD KEY `fk_news_author` (`author_id`);

--
-- A tábla indexei `password_resets`
--
ALTER TABLE `password_resets`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `token_uq` (`token`),
  ADD KEY `user_id_idx` (`user_id`),
  ADD KEY `token_idx` (`token`);

--
-- A tábla indexei `permissions`
--
ALTER TABLE `permissions`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_permission_name` (`name`);

--
-- A tábla indexei `prices`
--
ALTER TABLE `prices`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_prices_resource_id_idx` (`resource_id`),
  ADD KEY `idx_prices_resource_user_group` (`resource_id`,`user_group`);

--
-- A tábla indexei `products`
--
ALTER TABLE `products`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_product_facility` (`facility_id`);

--
-- A tábla indexei `product_sales`
--
ALTER TABLE `product_sales`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_sale_product` (`product_id`),
  ADD KEY `idx_sale_receptionist` (`receptionist_id`),
  ADD KEY `idx_sale_customer` (`customer_id`);

--
-- A tábla indexei `reception_messages`
--
ALTER TABLE `reception_messages`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_message_facility` (`facility_id`),
  ADD KEY `fk_message_user` (`user_id`);

--
-- A tábla indexei `recurring_booking_series`
--
ALTER TABLE `recurring_booking_series`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_recurring_resource_id` (`resource_id`),
  ADD KEY `idx_recurring_user_id` (`user_id`),
  ADD KEY `idx_recurring_created_by_admin_id` (`created_by_admin_id`),
  ADD KEY `idx_recurring_series_resource_status` (`resource_id`,`status`),
  ADD KEY `idx_recurring_series_user_status` (`user_id`,`status`),
  ADD KEY `idx_recurring_series_dates` (`series_start_date`,`series_end_date`);

--
-- A tábla indexei `resources`
--
ALTER TABLE `resources`
  ADD PRIMARY KEY (`id`),
  ADD KEY `facility_id_idx` (`facility_id`),
  ADD KEY `idx_resources_facility_type` (`facility_id`,`type`);

--
-- A tábla indexei `roles`
--
ALTER TABLE `roles`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_role_name` (`name`);

--
-- A tábla indexei `role_permissions`
--
ALTER TABLE `role_permissions`
  ADD PRIMARY KEY (`role_id`,`permission_id`),
  ADD KEY `fk_role_permissions_permission` (`permission_id`);

--
-- A tábla indexei `shift_handovers`
--
ALTER TABLE `shift_handovers`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_shift_handovers_facility_date` (`facility_id`,`created_at`);

--
-- A tábla indexei `shift_replacements`
--
ALTER TABLE `shift_replacements`
  ADD PRIMARY KEY (`id`);

--
-- A tábla indexei `staff_attendance`
--
ALTER TABLE `staff_attendance`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_staff_attendance_schedule` (`schedule_id`);

--
-- A tábla indexei `staff_schedules`
--
ALTER TABLE `staff_schedules`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_staff_schedules_facility_date` (`facility_id`,`schedule_date`),
  ADD KEY `idx_facility_date` (`facility_id`,`schedule_date`);

--
-- A tábla indexei `system_settings`
--
ALTER TABLE `system_settings`
  ADD PRIMARY KEY (`key`);

--
-- A tábla indexei `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `username_uq` (`username`),
  ADD UNIQUE KEY `email_uq` (`email`),
  ADD KEY `email_idx` (`email`),
  ADD KEY `idx_users_active_group` (`is_active`,`user_group`),
  ADD KEY `idx_users_email` (`email`),
  ADD KEY `idx_users_fullname` (`fullname`);

--
-- A tábla indexei `user_credits`
--
ALTER TABLE `user_credits`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_user_credits_user_id` (`user_id`),
  ADD KEY `idx_user_credits_type` (`transaction_type`),
  ADD KEY `idx_user_credits_reference` (`reference_type`,`reference_id`),
  ADD KEY `idx_user_credits_created_at` (`created_at`),
  ADD KEY `fk_user_credits_created_by` (`created_by`),
  ADD KEY `idx_user_credits_active` (`user_id`,`expires_at`,`created_at`);

--
-- A tábla indexei `user_facility_roles`
--
ALTER TABLE `user_facility_roles`
  ADD PRIMARY KEY (`user_id`,`facility_id`,`role_id`),
  ADD KEY `fk_ufr_user` (`user_id`),
  ADD KEY `fk_ufr_facility` (`facility_id`),
  ADD KEY `fk_ufr_role` (`role_id`),
  ADD KEY `idx_user_facility` (`user_id`,`facility_id`),
  ADD KEY `idx_user_facility_roles_user_facility` (`user_id`,`facility_id`),
  ADD KEY `idx_user_facility_roles_facility_role` (`facility_id`,`role_id`);

--
-- A tábla indexei `user_group_validations`
--
ALTER TABLE `user_group_validations`
  ADD PRIMARY KEY (`id`),
  ADD KEY `validated_by` (`validated_by`),
  ADD KEY `idx_user_group_validations_status` (`status`),
  ADD KEY `idx_user_group_validations_user_id` (`user_id`);

--
-- A tábla indexei `user_roles`
--
ALTER TABLE `user_roles`
  ADD PRIMARY KEY (`user_id`,`role_id`),
  ADD KEY `fk_user_roles_role` (`role_id`);

--
-- A kiírt táblák AUTO_INCREMENT értéke
--

--
-- AUTO_INCREMENT a táblához `audit_logs`
--
ALTER TABLE `audit_logs`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=842;

--
-- AUTO_INCREMENT a táblához `bookings`
--
ALTER TABLE `bookings`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=1653;

--
-- AUTO_INCREMENT a táblához `customer_notes`
--
ALTER TABLE `customer_notes`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `customer_profiles`
--
ALTER TABLE `customer_profiles`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `custom_events`
--
ALTER TABLE `custom_events`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=41;

--
-- AUTO_INCREMENT a táblához `daily_events`
--
ALTER TABLE `daily_events`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `facilities`
--
ALTER TABLE `facilities`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=39;

--
-- AUTO_INCREMENT a táblához `gallery_images`
--
ALTER TABLE `gallery_images`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=85;

--
-- AUTO_INCREMENT a táblához `inventory_logs`
--
ALTER TABLE `inventory_logs`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT a táblához `invoices`
--
ALTER TABLE `invoices`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT a táblához `invoice_items`
--
ALTER TABLE `invoice_items`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT a táblához `news`
--
ALTER TABLE `news`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=25;

--
-- AUTO_INCREMENT a táblához `password_resets`
--
ALTER TABLE `password_resets`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=65;

--
-- AUTO_INCREMENT a táblához `permissions`
--
ALTER TABLE `permissions`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=16;

--
-- AUTO_INCREMENT a táblához `prices`
--
ALTER TABLE `prices`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=226;

--
-- AUTO_INCREMENT a táblához `products`
--
ALTER TABLE `products`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT a táblához `product_sales`
--
ALTER TABLE `product_sales`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=7;

--
-- AUTO_INCREMENT a táblához `reception_messages`
--
ALTER TABLE `reception_messages`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=7;

--
-- AUTO_INCREMENT a táblához `recurring_booking_series`
--
ALTER TABLE `recurring_booking_series`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=42;

--
-- AUTO_INCREMENT a táblához `resources`
--
ALTER TABLE `resources`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=40;

--
-- AUTO_INCREMENT a táblához `roles`
--
ALTER TABLE `roles`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=10;

--
-- AUTO_INCREMENT a táblához `shift_handovers`
--
ALTER TABLE `shift_handovers`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=8;

--
-- AUTO_INCREMENT a táblához `shift_replacements`
--
ALTER TABLE `shift_replacements`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT a táblához `staff_attendance`
--
ALTER TABLE `staff_attendance`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `staff_schedules`
--
ALTER TABLE `staff_schedules`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT a táblához `users`
--
ALTER TABLE `users`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=55;

--
-- AUTO_INCREMENT a táblához `user_credits`
--
ALTER TABLE `user_credits`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=8;

--
-- AUTO_INCREMENT a táblához `user_group_validations`
--
ALTER TABLE `user_group_validations`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=29;

--
-- Megkötések a kiírt táblákhoz
--

--
-- Megkötések a táblához `audit_logs`
--
ALTER TABLE `audit_logs`
  ADD CONSTRAINT `fk_audit_log_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Megkötések a táblához `bookings`
--
ALTER TABLE `bookings`
  ADD CONSTRAINT `fk_booking_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_booking_recurring_series` FOREIGN KEY (`recurring_booking_series_id`) REFERENCES `recurring_booking_series` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_booking_resource` FOREIGN KEY (`resource_id`) REFERENCES `resources` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_booking_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_booking_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `custom_events`
--
ALTER TABLE `custom_events`
  ADD CONSTRAINT `fk_custom_event_created_by_ref` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_custom_event_facility_id` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `custom_event_resources`
--
ALTER TABLE `custom_event_resources`
  ADD CONSTRAINT `fk_cere_event_id` FOREIGN KEY (`event_id`) REFERENCES `custom_events` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_cere_resource_id` FOREIGN KEY (`resource_id`) REFERENCES `resources` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `inventory_logs`
--
ALTER TABLE `inventory_logs`
  ADD CONSTRAINT `fk_inventory_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_inventory_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_inventory_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON UPDATE CASCADE;

--
-- Megkötések a táblához `invoices`
--
ALTER TABLE `invoices`
  ADD CONSTRAINT `fk_invoices_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE NO ACTION,
  ADD CONSTRAINT `fk_invoices_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_invoices_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Megkötések a táblához `invoice_items`
--
ALTER TABLE `invoice_items`
  ADD CONSTRAINT `fk_invoice_items_invoice` FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`id`) ON DELETE CASCADE;

--
-- Megkötések a táblához `news`
--
ALTER TABLE `news`
  ADD CONSTRAINT `fk_news_author` FOREIGN KEY (`author_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Megkötések a táblához `password_resets`
--
ALTER TABLE `password_resets`
  ADD CONSTRAINT `fk_password_reset_user_plain` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `prices`
--
ALTER TABLE `prices`
  ADD CONSTRAINT `fk_prices_resource_id` FOREIGN KEY (`resource_id`) REFERENCES `resources` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `products`
--
ALTER TABLE `products`
  ADD CONSTRAINT `fk_product_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `product_sales`
--
ALTER TABLE `product_sales`
  ADD CONSTRAINT `fk_sale_customer` FOREIGN KEY (`customer_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_sale_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_sale_receptionist` FOREIGN KEY (`receptionist_id`) REFERENCES `users` (`id`) ON UPDATE CASCADE;

--
-- Megkötések a táblához `reception_messages`
--
ALTER TABLE `reception_messages`
  ADD CONSTRAINT `fk_message_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_message_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `recurring_booking_series`
--
ALTER TABLE `recurring_booking_series`
  ADD CONSTRAINT `fk_recurring_series_admin` FOREIGN KEY (`created_by_admin_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_recurring_series_resource` FOREIGN KEY (`resource_id`) REFERENCES `resources` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_recurring_series_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

--
-- Megkötések a táblához `resources`
--
ALTER TABLE `resources`
  ADD CONSTRAINT `fk_resource_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `role_permissions`
--
ALTER TABLE `role_permissions`
  ADD CONSTRAINT `fk_role_permissions_permission` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_role_permissions_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `user_credits`
--
ALTER TABLE `user_credits`
  ADD CONSTRAINT `fk_user_credits_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_user_credits_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `user_facility_roles`
--
ALTER TABLE `user_facility_roles`
  ADD CONSTRAINT `fk_ufr_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_ufr_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_ufr_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

--
-- Megkötések a táblához `user_group_validations`
--
ALTER TABLE `user_group_validations`
  ADD CONSTRAINT `fk_ugv_userid` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `user_group_validations_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `user_group_validations_ibfk_2` FOREIGN KEY (`validated_by`) REFERENCES `users` (`id`);

--
-- Megkötések a táblához `user_roles`
--
ALTER TABLE `user_roles`
  ADD CONSTRAINT `fk_user_roles_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_user_roles_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
