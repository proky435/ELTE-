// publicHU/js/modules/api.js
// API kliens modul

/**
 * API kliens a szerverrel való kommunikációhoz
 */
export const api = {
    /**
     * Sportágak lekérése egy helyszínhez
     * @param {string} facilitySlug - A helyszín azonosítója
     * @returns {Promise<Array>} A sportágak listája
     */
    async fetchSportsForFacility(facilitySlug) {
        try {
            const response = await fetch(`/api/sports?facility=${facilitySlug}`);
            if (!response.ok) throw new Error('Hiba a sportágak lekérésekor');
            return await response.json();
        } catch (error) {
            console.error('API hiba:', error);
            throw error;
        }
    },

    /**
     * Erőforrások lekérése szűrési paraméterekkel
     * @param {URLSearchParams} params - Szűrési paraméterek
     * @returns {Promise<Array>} Az erőforrások listája
     */
    async fetchResources(params) {
        try {
            const response = await fetch(`/api/resources?${params.toString()}`);
            if (!response.ok) throw new Error('Hiba az erőforrások lekérésekor');
            return await response.json();
        } catch (error) {
            console.error('API hiba:', error);
            throw error;
        }
    },

    /**
     * Foglalás árának lekérése
     * @param {string} bookingId - A foglalás azonosítója
     * @returns {Promise<Object>} A foglalás ára és pénzneme
     */
    async fetchBookingPrice(bookingId) {
        try {
            const response = await fetch(`/api/bookings/${bookingId}/price`);
            if (!response.ok) throw new Error('Hiba az ár lekérésekor');
            return await response.json();
        } catch (error) {
            console.error('API hiba:', error);
            throw error;
        }
    },

    /**
     * Fizetés szimulálása
     * @param {string} bookingId - A foglalás azonosítója
     * @returns {Promise<Object>} A fizetés eredménye
     */
    async simulatePayment(bookingId) {
        try {
            const response = await fetch(`/api/bookings/${bookingId}/pay`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                }
            });
            if (!response.ok) throw new Error('Hiba a fizetés során');
            return await response.json();
        } catch (error) {
            console.error('API hiba:', error);
            throw error;
        }
    }
};
