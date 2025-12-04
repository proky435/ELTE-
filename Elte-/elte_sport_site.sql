-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Gép: 127.0.0.1
-- Létrehozás ideje: 2025. Dec 04. 23:50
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

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `custom_event_resources`
--

CREATE TABLE `custom_event_resources` (
  `event_id` int(10) UNSIGNED NOT NULL COMMENT 'Egyedi esemény ID-ja (FK)',
  `resource_id` int(10) UNSIGNED NOT NULL COMMENT 'Erőforrás ID-ja (FK)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Egyedi események és erőforrások kapcsolótáblája';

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

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `invoices`
--

CREATE TABLE `invoices` (
  `id` int(10) UNSIGNED NOT NULL,
  `facility_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'Melyik létesítményhez tartozik a számla - NULL ha nem specifikus',
  `user_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'A vevő (felhasználó) ID-ja - NULL vendég ügyfelek esetén',
  `booking_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'Kapcsolódó foglalás ID-ja (ha van)',
  `recurring_booking_series_id` int(10) UNSIGNED DEFAULT NULL COMMENT 'Kapcsolódó bérlet ID-ja (ha van)',
  `invoice_number` varchar(50) NOT NULL COMMENT 'A számla egyedi sorszáma',
  `issue_date` date NOT NULL COMMENT 'Kiállítás dátuma',
  `due_date` date NOT NULL COMMENT 'Fizetési határidő',
  `total_amount` decimal(10,2) NOT NULL COMMENT 'A számla végösszege',
  `status` enum('draft','sent','paid','pending','overdue','cancelled') NOT NULL DEFAULT 'pending' COMMENT 'Számla státusza',
  `notes` text DEFAULT NULL COMMENT 'Megjegyzések a számlához',
  `guest_name` varchar(255) DEFAULT NULL COMMENT 'Vendég ügyfél neve (nem regisztrált felhasználók esetén)',
  `guest_email` varchar(255) DEFAULT NULL COMMENT 'Vendég ügyfél email címe',
  `guest_phone` varchar(50) DEFAULT NULL COMMENT 'Vendég ügyfél telefonszáma',
  `guest_address` text DEFAULT NULL COMMENT 'Vendég ügyfél címe',
  `created_by` int(10) UNSIGNED NOT NULL COMMENT 'A számlát kiállító irodavezető/admin ID-ja',
  `customer_type` enum('registered','guest') DEFAULT 'registered',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Számlák és nyugták adatai';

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

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `role_permissions`
--

CREATE TABLE `role_permissions` (
  `role_id` int(10) UNSIGNED NOT NULL,
  `permission_id` int(10) UNSIGNED NOT NULL,
  `assigned_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Szerepkörökhöz rendelt jogosultságok';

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

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `system_settings`
--

CREATE TABLE `system_settings` (
  `key` varchar(100) NOT NULL,
  `value` text NOT NULL,
  `description` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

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

-- --------------------------------------------------------

--
-- Tábla szerkezet ehhez a táblához `user_roles`
--

CREATE TABLE `user_roles` (
  `user_id` int(10) UNSIGNED NOT NULL,
  `role_id` int(10) UNSIGNED NOT NULL,
  `assigned_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_hungarian_ci COMMENT='Felhasználókhoz rendelt szerepkörök';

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
  ADD KEY `fk_invoices_created_by` (`created_by`),
  ADD KEY `idx_invoices_guest_name` (`guest_name`),
  ADD KEY `idx_invoices_invoice_number` (`invoice_number`),
  ADD KEY `idx_invoices_facility_status` (`facility_id`,`status`),
  ADD KEY `idx_invoices_customer_type` (`customer_type`);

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
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `bookings`
--
ALTER TABLE `bookings`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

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
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `daily_events`
--
ALTER TABLE `daily_events`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `facilities`
--
ALTER TABLE `facilities`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `gallery_images`
--
ALTER TABLE `gallery_images`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `inventory_logs`
--
ALTER TABLE `inventory_logs`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `invoices`
--
ALTER TABLE `invoices`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `invoice_items`
--
ALTER TABLE `invoice_items`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `news`
--
ALTER TABLE `news`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `password_resets`
--
ALTER TABLE `password_resets`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `permissions`
--
ALTER TABLE `permissions`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `prices`
--
ALTER TABLE `prices`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `products`
--
ALTER TABLE `products`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `product_sales`
--
ALTER TABLE `product_sales`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `reception_messages`
--
ALTER TABLE `reception_messages`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `recurring_booking_series`
--
ALTER TABLE `recurring_booking_series`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `resources`
--
ALTER TABLE `resources`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `roles`
--
ALTER TABLE `roles`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `shift_handovers`
--
ALTER TABLE `shift_handovers`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `shift_replacements`
--
ALTER TABLE `shift_replacements`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `staff_attendance`
--
ALTER TABLE `staff_attendance`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `staff_schedules`
--
ALTER TABLE `staff_schedules`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `users`
--
ALTER TABLE `users`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `user_credits`
--
ALTER TABLE `user_credits`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT a táblához `user_group_validations`
--
ALTER TABLE `user_group_validations`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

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
