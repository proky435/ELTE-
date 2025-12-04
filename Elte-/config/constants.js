// config/constants.js

// Jelszó hashelés "sózásának" erőssége
const SALT_ROUNDS = 10;

// Felhasználói csoportok az árakhoz (később ez jöhetne DB-ből is)
const USER_GROUPS = ['Mindenki', 'Diák', 'Alumnus', 'Dolgozó'];

// Oldalanként megjelenítendő elemek száma
const PAGINATION = {
    ADMIN_GALLERY: 12, // Ez volt az ITEMS_PER_PAGE_GALLERY
    ADMIN_BOOKINGS: 15,
    PUBLIC_NEWS: 5,
    PUBLIC_GALLERY: 12 // Csökkentve a jobb tesztelhetőség érdekében
    // Ide jöhetnek majd további lapozási konstansok
};

// Galéria thumbnail méretei
const GALLERY_THUMBNAIL = {
    WIDTH: 200, // Kívánt szélesség pixelben
    HEIGHT: 200, // Kívánt magasság pixelben
    QUALITY: 80, // JPEG minőség (0-100)
    SUBFOLDER: 'thumbnails' // Almappa a feltöltött képek mappáján belül
};

// Exportáljuk a konstansokat
module.exports = {
    SALT_ROUNDS,
    USER_GROUPS,
    PAGINATION,
    GALLERY_THUMBNAIL
};