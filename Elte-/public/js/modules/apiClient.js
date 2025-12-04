// publicHU/js/modules/apiClient.js
// Kliensoldali API hívások kezelése
import { showGlobalSpinner, hideGlobalSpinner, showToast } from './uiHelpers.js';

/**
 * Segédfüggvény a CSRF token kiolvasásához a meta tag-ből.
 * @returns {string|null} A CSRF token vagy null, ha nem található.
 */
function getCsrfToken() {
    const tokenElement = document.querySelector('meta[name="csrf-token"]');
    return tokenElement ? tokenElement.getAttribute('content') : null;
}

/**
 * Általános fetch API hívás segédfüggvény.
 * Automatikusan hozzáadja a CSRF tokent, kezeli a JSON választ, megjelenít egy globális spinnert,
 * és hiba esetén egy általános Toastify üzenetet is mutat.
 * @param {string} url - A kérés URL-je.
 * @param {object} options - A fetch API options objektuma (method, headers, body stb.).
 * @returns {Promise<object>} A szerver JSON válasza.
 * @throws {Error} Hiba esetén dobja a szerver üzenetét vagy egy általános hibaüzenetet.
 */
async function apiFetch(url, options = {}) {
    showGlobalSpinner(); 

    const csrfToken = getCsrfToken();
    if (!csrfToken && options.method && options.method.toUpperCase() !== 'GET' && !(options.body instanceof FormData)) {
        console.warn(`[apiClient] CSRF token hiányzik a ${options.method || 'GET'} ${url} kéréshez.`);
    }

    const defaultHeaders = {
        'Accept': 'application/json',
    };

    if (csrfToken && options.method && options.method.toUpperCase() !== 'GET') {
        defaultHeaders['CSRF-Token'] = csrfToken;
    }

    options.headers = {
        ...defaultHeaders,
        ...options.headers, 
    };

    if (options.body && !(options.body instanceof FormData)) {
        if (!options.headers['Content-Type']) { 
            options.headers['Content-Type'] = 'application/json';
        }
        if (options.headers['Content-Type'] === 'application/json' && typeof options.body === 'object') {
            options.body = JSON.stringify(options.body);
        }
    } else if (options.body instanceof FormData) {
        delete options.headers['Content-Type'];
    }
    
    try {
        const response = await fetch(url, options);
        let responseData;
        const contentType = response.headers.get("content-type");

        if (contentType && contentType.indexOf("application/json") !== -1) {
            responseData = await response.json();
        } else {
            const textResponse = await response.text();
            responseData = { 
                success: response.ok, 
                message: response.ok ? "A válasz nem JSON formátumú, de a kérés sikeres volt." : (textResponse.substring(0,250) || response.statusText || "Ismeretlen hiba"), 
                status: response.status, 
                data: textResponse 
            };
            if (!response.ok) {
                 console.warn(`[apiClient] API válasz nem JSON (${options.method || 'GET'} ${url}): Státusz: ${response.status}, Válasz (részlet): ${textResponse.substring(0,100)}...`);
            }
        }

        if (!response.ok) {
            const errorMessage = responseData.message || `HTTP hiba! Státusz: ${response.status}`;
            const error = new Error(errorMessage);
            error.status = response.status; 
            error.responseBody = responseData; 
            throw error; 
        }
        return responseData; 
    } catch (error) {
        console.error(`[apiClient] API Hívás Hiba (${options.method || 'GET'} ${url}):`, error.message, error.responseBody || error);
        
        let userFriendlyErrorMessage = 'Hiba történt a kérés feldolgozása során.';
        if (error.status) { 
            userFriendlyErrorMessage = `Hiba (${error.status}): ${error.message || 'Ismeretlen szerverhiba.'}`;
        } else if (error.message && error.message.toLowerCase().includes('failed to fetch')) { 
            userFriendlyErrorMessage = 'Hálózati hiba. Kérjük, ellenőrizze az internetkapcsolatát.';
        } else if (error.message) { 
            userFriendlyErrorMessage = `Hiba: ${error.message}`;
        }
        
        showToast(userFriendlyErrorMessage, 'error', 7000); 
        throw error; 
    } finally {
        hideGlobalSpinner(); 
    }
}

// === Publikus API Hívások ===
export function fetchFacilities() { return apiFetch('/api/facilities'); }
export function fetchSportTypes() { return apiFetch('/api/sport-types'); }
export function fetchResources(params) { 
    let url = '/api/resources';
    if (params) {
        const queryString = (params instanceof URLSearchParams) ? params.toString() : new URLSearchParams(params).toString();
        if (queryString) {
            url += `?${queryString}`;
        }
    }
    return apiFetch(url); 
}
export function fetchBookings(params) { 
    return apiFetch(`/api/bookings?${params.toString()}`); 
}
export async function fetchSportsForFacility(facilitySlugOrId) { 
    if (!facilitySlugOrId) {
        console.warn("[apiClient] fetchSportsForFacility: Helyszín azonosító (slug/ID) hiányzik.");
        return []; 
    }
    return apiFetch(`/api/sports-by-facility/${facilitySlugOrId}`); 
}
export function fetchNewsPaginated(page = 1) {
    return apiFetch(`/api/news-paginated?page=${page}`);
}
// ÚJ: Publikus táblázatos menetrend adatainak lekérése
export function fetchPublicScheduleTable(params) { // params egy URLSearchParams objektum
    return apiFetch(`/api/public-schedule-table?${params.toString()}`);
}
// ÚJ: Foglalás részleteinek lekérése felhasználó által (ha szükséges a modalhoz)
export function fetchBookingDetailsForUser(bookingId) {
    return apiFetch(`/api/bookings/${bookingId}/details-for-user`); // Ezt a végpontot létre kell hozni a szerveren
}


// === Felhasználói API Hívások (Bejelentkezés szükséges) ===
export function createBooking(bookingData) { 
    return apiFetch('/api/book', { method: 'POST', body: bookingData }); 
}
export function updateBookingTime(bookingId, timeData) { return apiFetch(`/api/bookings/${bookingId}`, { method: 'PUT', body: timeData }); }
export function cancelBooking(bookingId) { return apiFetch(`/api/bookings/${bookingId}/cancel`, { method: 'POST' }); }
export function fetchBookingPrice(bookingId) { return apiFetch(`/api/bookings/${bookingId}/price`); }
export function simulatePayment(bookingId) { return apiFetch(`/api/bookings/${bookingId}/pay`, { method: 'POST' }); } 
export function initiatePayment(bookingId) { return apiFetch(`/api/stripe/create-checkout-session/${bookingId}`, { method: 'POST' });} 
export function deleteBooking(bookingId) { return apiFetch(`/api/bookings/${bookingId}`, { method: 'DELETE' }); } 
export function fetchBookingPricePreview({ resourceId, start, end }) {
    return apiFetch('/api/booking/price-preview', { method: 'POST', body: { resourceId, start, end } });
}

// === Admin API Hívások (Admin jogosultság szükséges) ===
export function fetchDailySchedule(params) { 
    return apiFetch(`/api/admin/daily-schedule?${params.toString()}`); 
}
/**
 * Feltölt egy ÚJ képet a galériába.
 * @param {FormData} formData Az űrlap adatai (tartalmaznia kell a képfájlt).
 * @returns {Promise<object>} Az API válasza.
 */
export async function uploadGalleryImage(formData) {
    return await apiFetch('/admin/gallery/add', {
        method: 'POST',
        body: formData
    });
}

/**
 * Frissít egy MEGLÉVŐ képet a galériában.
 * @param {string|number} imageId A szerkesztendő kép azonosítója.
 * @param {FormData} formData Az űrlap adatai (tartalmazhat új képet is).
 * @returns {Promise<object>} Az API válasza.
 */
export async function updateGalleryImage(imageId, formData) {
    return apiFetch(`/api/admin/gallery/edit/${imageId}`, {
        method: 'POST',
        body: formData,
    });
}
export function deleteGalleryImage(imageId) { 
    return apiFetch(`/api/admin/gallery/delete/${imageId}`, { method: 'POST' }); 
}
export function markBookingAsPaidByAdmin(bookingId) {
    return apiFetch(`/api/admin/bookings/${bookingId}/markaspaid`, { method: 'POST' });
}
export function fetchMonthlyEvents(paramsString) { 
    return apiFetch(`/api/admin/monthly-events?${paramsString}`);
}


// Egyedi eseményekhez
export function fetchCustomEvents(params) { 
    let url = '/api/admin/custom-events';
    if (params) {
        const queryString = (params instanceof URLSearchParams) ? params.toString() : new URLSearchParams(params).toString();
        if (queryString) {
            url += `?${queryString}`;
        }
    }
    return apiFetch(url); 
}
export function createCustomEvent(eventData) { 
    return apiFetch('/api/admin/custom-events', { method: 'POST', body: eventData }); 
}
export function updateCustomEvent(eventId, eventData) { 
    const numericEventId = String(eventId).replace('custom_', '');
    return apiFetch(`/api/admin/custom-events/${numericEventId}`, { method: 'PUT', body: eventData }); 
}
export function deleteCustomEvent(eventId) { 
    const numericEventId = String(eventId).replace('custom_', '');
    return apiFetch(`/api/admin/custom-events/${numericEventId}`, { method: 'DELETE' }); 
}


// =======================================================
// === JAVÍTÁS: ÚJ RECEPCIÓS FUNKCIÓK HOZZÁADVA ===
// =======================================================
export function fetchReceptionSchedule(params) {
    return apiFetch(`/reception/api/schedule?${params.toString()}`);
}

export function checkInBooking(bookingId) {
    return apiFetch(`/reception/api/check-in/${bookingId}`, { method: 'POST' });
}

export function getProducts(params) { return apiFetch(`/reception/api/products?${new URLSearchParams(params).toString()}`); }
export function sellProducts(saleData) { return apiFetch('/reception/api/sell', { method: 'POST', body: saleData }); }

export function getMessages() { return apiFetch('/reception/api/messages'); }
export function postMessage(messageData) { return apiFetch('/reception/api/messages', { method: 'POST', body: messageData }); }
export function getReceptionSummary(params) { return apiFetch(`/reception/api/summary?${params.toString()}`); }
export function updateInventory(inventoryData) { return apiFetch('/reception/api/inventory', { method: 'POST', body: inventoryData }); }
export function fetchReceptionTabularSchedule(params) { return apiFetch(`/reception/api/tabular-schedule?${params.toString()}`); }
// =======================================================

// === Irodavezetői API Hívások ===
export const fetchManagerSchedule = (params) => {
    const queryString = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiFetch(`/manager/api/schedule${queryString}`);
};

// Manager egyedi események API hívások
export const fetchManagerCustomEvents = (params) => {
    const queryString = params ? `?${params.toString()}` : '';
    return apiFetch(`/manager/api/custom-events${queryString}`);
};

export const createManagerCustomEvent = (eventData) => {
    return apiFetch('/manager/api/custom-events', {
        method: 'POST',
        body: eventData
    });
};

export const updateManagerCustomEvent = (eventId, eventData) => {
    return apiFetch(`/manager/api/custom-events/${eventId}`, {
        method: 'PUT',
        body: eventData
    });
};

export const deleteManagerCustomEvent = (eventId) => {
    return apiFetch(`/manager/api/custom-events/${eventId}`, {
        method: 'DELETE'
    });
};