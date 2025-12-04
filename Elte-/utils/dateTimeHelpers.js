// utils/dateTimeHelpers.js

/**
 * Dátumot és időt formáz szerveroldali használatra, magyar lokalizációval.
 * @param {string|Date} dateStringOrObject - A formázandó dátum (string vagy Date objektum).
 * @param {object} options - A toLocaleString metódus options objektuma.
 * @returns {string} A formázott dátum string, vagy 'N/A'/'Érvénytelen dátum' hiba esetén.
 */
function formatServerDateTime(dateStringOrObject, options = { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) {
    if (!dateStringOrObject && dateStringOrObject !== 0) { // Handle 0 timestamp
        // console.warn('formatServerDateTime: Üres dátumot kapott.');
        return 'N/A';
    }
    try {
        const dateObj = new Date(dateStringOrObject);
        if (isNaN(dateObj.getTime())) {
            // Próbáljuk meg másodlagos értelmezéssel, ha az első nem sikerült (pl. ha már Date objektum volt, de valamiért hibás)
            if (dateStringOrObject instanceof Date && !isNaN(dateStringOrObject.getTime())) {
                 return dateStringOrObject.toLocaleString('hu-HU', options);
            }
            console.warn('formatServerDateTime: Érvénytelen dátum:', dateStringOrObject);
            return 'Érvénytelen dátum';
        }
        return dateObj.toLocaleString('hu-HU', options);
    } catch (e) {
        console.error("Hiba a szerveroldali dátum formázásakor:", dateStringOrObject, e);
        return 'Formázási hiba';
    }
}

module.exports = {
    formatServerDateTime
};
