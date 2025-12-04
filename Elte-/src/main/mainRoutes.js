// =======================================================
// Fájl: src/main/mainRoutes.js (Véglegesen javított verzió)
// Cél: A /profil útvonal CSRF védelmének beállítása.
// =======================================================

const express = require('express');
const router = express.Router();
const csrf = require('csurf');

// === Controller és Middleware importok ===
const mainController = require('./mainController'); 
const authController = require('../auth/authController'); 
const { isLoggedIn } = require('../../middleware/authMiddleware'); // A te meglévő middleware-ed használata
const { uploadIdCardImageMiddleware, validateIdCardType } = require('../../middleware/uploadMiddleware');

// =======================================================
// === CSRF Védelem Beállítása ehhez a Routerhez ===
// =======================================================
const csrfProtection = csrf({ cookie: true });

// Beágyazott hibakezelő, ami csak a CSRF hibákat kapja el.
// Ez biztosítja, hogy a rate limiter helyesen számolja a sikertelen kéréseket.
function handleCsrfError(err, req, res, next) {
    if (err.code === 'EBADCSRFTOKEN') {
        console.log(`Helyi CSRF hiba elkapva a(z) ${req.path} útvonalon.`);
        res.status(403).send('Hiba: Érvénytelen biztonsági token.');
    } else {
        // Ha más típusú hiba történt, továbbadjuk a globális hibakezelőnek.
        next(err);
    }
}

// =======================================================
// === Útvonalak Definíciója ===
// =======================================================

// --- Publikus útvonalak (nem igényelnek bejelentkezést vagy CSRF tokent) ---
router.get('/', mainController.showHome);
router.get('/partnereink', mainController.showPartners);
router.get('/rolunk', mainController.showAbout);
router.get('/kapcsolat', mainController.showContact);
router.get('/sporttelepeink', mainController.listFacilitiesPublic);
router.get('/sporttelep/:slug', mainController.showFacilityDetails);
router.get('/sporttelep/:slug/info', mainController.showFacilityInfo);
router.get('/sporttelep/:slug/arak', mainController.showFacilityPrices);
router.get('/sporttelep/:slug/rendezvenyek', mainController.showFacilityEvents);
router.get('/sporttelep/:slug/palyak', mainController.showFacilityResources);
router.get('/hirek', mainController.listNewsPublic);
router.get('/hirek/:slug', mainController.showNewsDetails);
router.get('/palyafoglalas', mainController.showPublicBookingTablePage);
router.get('/galeria', mainController.showGalleryPublic);
router.get('/aszf', mainController.showAszf);
router.get('/impresszum', mainController.showImpresszum);
router.get('/adatvedelem', mainController.showAdatvedelem);
router.get('/dokumentumok', mainController.showDokumentumok);

// --- Form beküldés (publikus, de CSRF védelmet igényel) ---
// A csrfProtection-t a controller elé kell helyezni.
router.post('/urlap-feldolgozas', csrfProtection, handleCsrfError, mainController.handleContactForm);


// --- Védett útvonalak (bejelentkezés és CSRF védelem szükséges) ---

// Profil oldal megjelenítése
// A csrfProtection itt generálja a tokent, amit a controllernek át kell adnia a nézetnek.
router.get('/profil', isLoggedIn, csrfProtection, mainController.showUserProfile);

// FONTOS JAVÍTÁS: Profil adatok módosítása (POST kérés)
// Hozzáadtuk a hiányzó POST útvonalat a megfelelő middleware-ekkel.
router.post('/profil', 
    isLoggedIn,         // 1. Felhasználó be van-e jelentkezve?
    csrfProtection,     // 2. Van-e érvényes CSRF token?
    handleCsrfError,    // 3. Mi történjen, ha nincs token? -> 403 hiba
    mainController.updateProfile // 4. Csak ha minden rendben, fut le a controller
);

// Jelszó módosító oldal megjelenítése
router.get('/profil/jelszo-modositas', isLoggedIn, csrfProtection, mainController.showPasswordChangeForm);

// Jelszó módosítása (POST kérés)
router.post('/profil/jelszo-modositas', isLoggedIn, csrfProtection, handleCsrfError, authController.handleProfilePasswordChange);

// Igazolványkép feltöltése
router.post('/profil/igazolvany-feltoltes', 
    isLoggedIn, 
    uploadIdCardImageMiddleware.single('id_card_image'), // A Multer-nek a CSRF előtt kell lefutnia
    csrfProtection, 
    handleCsrfError, 
    mainController.uploadIdCard
);

// Fizetési útvonalak
router.get('/fizetes/:bookingId', isLoggedIn, csrfProtection, mainController.showPaymentPage);
router.post('/fizetes/:bookingId/pay', isLoggedIn, csrfProtection, handleCsrfError, mainController.handlePayment);
router.post('/fizetes/recurring/:seriesId/pay', isLoggedIn, csrfProtection, handleCsrfError, mainController.handleRecurringSeriesPayment);
router.post('/fizetes/recurring/:seriesId/pay-all', isLoggedIn, csrfProtection, handleCsrfError, mainController.handleRecurringSeriesPaymentAll);
router.get('/fizetes/recurring/:seriesId', isLoggedIn, csrfProtection, mainController.showRecurringPaymentPage);


// A fájl végén lévő, kikommentezett részeket eltávolítottam a tisztább kód érdekében.
module.exports = router;
