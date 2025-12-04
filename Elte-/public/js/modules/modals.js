// publicHU/js/modules/modals.js
// VÉGLEGES, TELJES VERZIÓ, KÖZPONTI ESEMÉNYKEZELÉSSEL

import * as apiClient from './apiClient.js';
import { showToast } from './uiHelpers.js';

// ===================================================================
// Globális Változók
// ===================================================================

let detailModalInstance = null;
let newModalInstance = null;
let confirmationModalInstance = null;

let currentIsLoggedIn = false;
let currentIsAdmin = false;
let currentEventDropInfo = null;
let currentEventResizeInfo = null;
let formToSubmitAfterConfirmation = null;

// ===================================================================
// Segédfüggvények
// ===================================================================

function formatDateTime(dateStr, options = { dateStyle: 'medium', timeStyle: 'short' }) {
    if (!dateStr) return 'N/A';
    try {
        const dateObj = new Date(dateStr);
        if (isNaN(dateObj.getTime())) {
            if (dateStr instanceof Date && !isNaN(dateStr.getTime())) {
                 return new Intl.DateTimeFormat('hu-HU', { ...options, timeZone: 'Europe/Budapest' }).format(dateStr);
            }
            return 'Érvénytelen dátum';
        }
        return new Intl.DateTimeFormat('hu-HU', { ...options, timeZone: 'Europe/Budapest' }).format(dateObj);
    } catch (e) {
        return 'Formázási hiba';
    }
}

const toLocalISOStringForInput = (date) => {
    if (!(date instanceof Date) || isNaN(date.getTime())) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
};

function refetchAllCalendars() {
    if (typeof window.refetchAdminMonthlyCalendar === 'function') window.refetchAdminMonthlyCalendar();
    if (typeof window.refetchCalendarEvents === 'function') window.refetchCalendarEvents();
    if (typeof window.loadDailyScheduleForAdmin === 'function') window.loadDailyScheduleForAdmin();
    if (window.location.pathname.includes('/profil')) {
        setTimeout(() => window.location.reload(), 1500);
    }
}

// ===================================================================
// Fő Funkciók (Exportálva)
// ===================================================================

/**
 * Inicializálja a modális ablakokat.
 */
export function initializeModals(isLoggedIn, isAdmin) {
    currentIsLoggedIn = isLoggedIn;
    currentIsAdmin = isAdmin;

    const detailModalElement = document.getElementById('bookingDetailModal');
    if (detailModalElement) detailModalInstance = new bootstrap.Modal(detailModalElement);

    const newModalElement = document.getElementById('newBookingModal');
    if (newModalElement) newModalInstance = new bootstrap.Modal(newModalElement);
    
    const confirmationModalElement = document.getElementById('confirmationModal');
    if (confirmationModalElement) confirmationModalInstance = new bootstrap.Modal(confirmationModalElement);

    setupCentralizedEventListeners();
}

/**
 * Megjeleníti az Új Foglalás modális ablakot és feltölti adatokkal.
 */
export function showNewBookingModal(selectionInfo) {
    if (!newModalInstance) {
        console.error("Az új foglalás modális ablak nincs inicializálva.");
        return;
    }

    const form = document.getElementById('newBookingForm');
    if (!form) return;
    form.reset();
    
    const errorContainer = document.getElementById('newBookingErrorContainer');
    if(errorContainer) errorContainer.style.display = 'none';
    
    const { start, end, resource } = selectionInfo;
    
    document.getElementById('bookingResourceName').value = resource ? (resource.title || 'Ismeretlen pálya') : 'Nincs kiválasztva';
    document.getElementById('bookingResourceId').value = resource ? resource.id : '';
    document.getElementById('bookingStartTime').value = toLocalISOStringForInput(start);
    document.getElementById('bookingEndTime').value = toLocalISOStringForInput(end);
    
    const adminUserSelectContainer = document.getElementById('adminUserSelectContainer');
    const userSelect = document.getElementById('bookingUser');
    
    if (userSelect && adminUserSelectContainer) {
        if (currentIsAdmin) {
            adminUserSelectContainer.style.display = 'block';
            userSelect.innerHTML = '<option value="">-- Magamnak (Admin) --</option>';
            const users = window.allUsersForAdminBooking || [];
            users.forEach(user => {
                const option = document.createElement('option');
                option.value = user.id;
                option.textContent = `${user.fullname || user.username} (ID: ${user.id})`;
                userSelect.appendChild(option);
            });
        } else {
            adminUserSelectContainer.style.display = 'none';
        }
    }

    // === ÁR DINAMIKUS MEGJELENÍTÉSE ===
    const priceDisplay = document.getElementById('newBookingPriceDisplay');
    async function updatePriceDisplay() {
        if (!priceDisplay) return;
        const resourceId = document.getElementById('bookingResourceId').value;
        const startTime = document.getElementById('bookingStartTime').value;
        const endTime = document.getElementById('bookingEndTime').value;
        if (!resourceId || !startTime || !endTime) {
            priceDisplay.innerHTML = '<span class="text-muted">Az ár a pálya és az időpont kiválasztása után jelenik meg.</span>';
            return;
        }
        priceDisplay.innerHTML = '<span class="text-muted">Ár számítása...</span>';
        try {
            // CSRF token hozzáadása a headerhez
            const csrfToken = window.csrfToken || document.querySelector('input[name="_csrf"]').value;
            const response = await fetch('/api/booking/price-preview', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'CSRF-Token': csrfToken
                },
                credentials: 'same-origin',
                body: JSON.stringify({ resourceId, start: startTime, end: endTime })
            });
            const data = await response.json();
            if (data.success && data.price !== undefined && data.currency) {
                priceDisplay.innerHTML = `<strong>Fizetendő: ${Number(data.price).toLocaleString('hu-HU')} ${data.currency}</strong>`;
            } else {
                priceDisplay.innerHTML = `<span class="text-danger">${data.message || 'Ár nem elérhető.'}</span>`;
            }
        } catch (err) {
            priceDisplay.innerHTML = '<span class="text-danger">Ár lekérdezési hiba.</span>';
        }
    }
    // Események a mezőkre
    document.getElementById('bookingResourceId').addEventListener('change', updatePriceDisplay);
    document.getElementById('bookingStartTime').addEventListener('change', updatePriceDisplay);
    document.getElementById('bookingEndTime').addEventListener('change', updatePriceDisplay);
    // Modal megnyitásakor is frissítsen
    updatePriceDisplay();
    // === /ÁR DINAMIKUS MEGJELENÍTÉSE ===

    newModalInstance.show();
}

/**
 * Megjeleníti a foglalás részleteit tartalmazó modális ablakot.
 */
export function showBookingDetailsModal(event) {
    if (!detailModalInstance) return;

    const props = event.extendedProps || {};
    const numericId = props.booking_actual_id || String(event.id).replace(/booking_|custom_/g, '');

    document.getElementById('detailBookingId').value = numericId;
    document.getElementById('detailResourceName').textContent = props.resourceName || props.resource_name || 'N/A';
    document.getElementById('detailFacilityName').textContent = props.facilityName || props.facility_name || 'N/A';
    document.getElementById('detailStartTime').textContent = formatDateTime(event.start);
    document.getElementById('detailEndTime').textContent = formatDateTime(event.end);
    // Vendég foglalások kezelése
    if (props.guest_name) {
        document.getElementById('detailUsername').textContent = `${props.guest_name} (vendég részére)`;
    } else {
        document.getElementById('detailUsername').textContent = (props.isOwn || currentIsAdmin) ? (props.fullname || props.username || '(Ismeretlen)') : '(Más felhasználó)';
    }
    document.getElementById('detailStatus').textContent = props.status ? (props.status.charAt(0).toUpperCase() + props.status.slice(1)) : 'Ismeretlen';
    
    // === ÁR MEGJELENÍTÉSE ===
    const priceDisplay = document.getElementById('bookingPriceDisplay');
    if (priceDisplay) {
        // Először próbáljuk a props-ból
        if (props.price !== undefined && props.price !== null && props.currency) {
            priceDisplay.classList.remove('d-none');
            document.getElementById('priceAmountDetail').innerHTML = `${Number(props.price).toLocaleString('hu-HU')} ${props.currency}`;
        } else {
            // Ha nincs ár a props-ban, dinamikusan lekérdezzük
            fetchBookingPrice(numericId, event.start, event.end, props.resource_id || props.resourceId);
        }
    }
    // === /ÁR MEGJELENÍTÉSE ===
    
    const payBtn = document.getElementById('payBookingBtn');
    const cancelBtn = document.getElementById('cancelBookingBtn');
    const deleteBtn = document.getElementById('deleteBookingBtn');
    const markPaidBtn = document.getElementById('markAsPaidBtnModal');
    const cancelDisabledMsg = document.getElementById('cancelDisabledMessage');
    
    [payBtn, cancelBtn, deleteBtn, markPaidBtn].forEach(btn => {
        if(btn) {
            btn.style.display = 'none';
            btn.dataset.bookingId = numericId;
        }
    });
    if(cancelDisabledMsg) cancelDisabledMsg.style.display = 'none';

    const bookingStartTime = new Date(event.start);
    const isWithin24Hours = (new Date(bookingStartTime.getTime() - (24 * 60 * 60 * 1000))) < new Date();
    
    const canCancel = currentIsLoggedIn && props.isOwn && props.status !== 'cancelled' && (!isWithin24Hours || currentIsAdmin);
    if (canCancel && cancelBtn) {
        cancelBtn.style.display = 'inline-block';
    } else if (cancelDisabledMsg) {
        if(props.status === 'cancelled') {
            cancelDisabledMsg.textContent = "Ez a foglalás már le lett mondva.";
            cancelDisabledMsg.style.display = 'block';
        } else if (isWithin24Hours && !currentIsAdmin && props.isOwn) {
            // (Törlöm vagy kikommentezem azt a részt, ahol a cancelDisabledMsg.textContent = "A foglalás a kezdés előtt 24 órán belül már nem mondható le online." vagy hasonló szöveget ír ki, illetve a cancelDisabledMsg.style.display = 'block' logikát, ami ezt automatikusan mutatja. A cancelDisabledMsg csak akkor jelenjen meg, ha a backend tiltja a lemondást.)
        }
    }

    if (currentIsAdmin && deleteBtn) {
        deleteBtn.style.display = 'inline-block';
    }
    
    if (props.isOwn && props.status !== 'cancelled' && props.payment_status !== 'paid' && payBtn) {
        payBtn.style.display = 'inline-block';
        payBtn.onclick = function() {
            window.location.href = `/fizetes/${numericId}`;
        };
    } else if (payBtn) {
        payBtn.style.display = 'none';
        payBtn.onclick = null;
    }
    
    if (currentIsAdmin && props.status !== 'cancelled' && props.payment_status !== 'paid' && markPaidBtn) {
        markPaidBtn.style.display = 'inline-block';
    }
    
    // Lemondás gomb logikája
    if (cancelBtn) {
        // A gomb csak akkor legyen rejtve, ha a foglalás már lemondott, vagy a felhasználó nem jogosult
        const canCancel = currentIsLoggedIn && props.isOwn && props.status !== 'cancelled';
        cancelBtn.style.display = canCancel ? 'inline-block' : 'none';
        if (canCancel) {
            cancelBtn.onclick = () => {
                showConfirmationModalForEvent('cancel', numericId, 'booking');
            };
        } else {
            cancelBtn.onclick = null;
        }
    }
    
    detailModalInstance.show();
}

/**
 * Megjeleníti a megerősítő modális ablakot.
 */
export function showConfirmationModalForEvent(action, data, eventType = 'booking') {
    if (!confirmationModalInstance) {
        console.error('[MODALS] A megerősítő modális ablak nincs inicializálva!');
        return;
    }

    let label = 'Megerősítés';
    let body = 'Biztosan végrehajtja a műveletet?';
    let entityId = null;

    if (action === 'cancel' || action === 'delete') {
        entityId = data;
        label = action === 'cancel' ? 'Foglalás Lemondása' : 'Végleges Törlés';
        body = action === 'cancel' ? `Biztosan le szeretné mondani a(z) ${entityId} azonosítójú foglalást?` : `<strong>FIGYELEM!</strong><br>Biztosan VÉGLEG törli a(z) ${entityId} azonosítójú elemet?`;
    } else if (action === 'drop' || action === 'resize') {
        label = action === 'drop' ? 'Esemény Áthelyezése' : 'Esemény Átméretezése';
        body = action === 'drop' ? 'Biztosan áthelyezi az eseményt az új időpontra?' : 'Biztosan módosítja az esemény időtartamát?';
        currentEventDropInfo = action === 'drop' ? data : null;
        currentEventResizeInfo = action === 'resize' ? data : null;
        entityId = data.event.id.replace(/booking_|custom_/g, '');
    } else if (action === 'submit-form') {
        label = data.dataset.confirmTitle || 'Művelet Megerősítése';
        body = data.dataset.confirmMessage || 'Biztosan végrehajtja a műveletet?';
        formToSubmitAfterConfirmation = data;
        entityId = null;
    }
    
    document.getElementById('confirmationModalLabel').textContent = label;
    document.getElementById('confirmationModalBody').innerHTML = body;
    
    const confirmBtn = document.getElementById('confirmActionBtn');
    if(confirmBtn) {
        confirmBtn.dataset.action = action;
        confirmBtn.dataset.entityId = entityId;
        confirmBtn.dataset.eventType = eventType;
    }

    confirmationModalInstance.show();
}

// ===================================================================
// KÖZPONTI ESEMÉNYKEZELŐK
// ===================================================================

let isListenerSetup = false;
function setupCentralizedEventListeners() {
    if (isListenerSetup) return; // Ne állítsuk be többször
    isListenerSetup = true;
    
    document.body.addEventListener('submit', async function(event) {
        if (event.target.matches('#newBookingForm')) {
            event.preventDefault();
            const form = event.target;
            const submitButton = form.querySelector('button[type="submit"]');
            const errorContainer = document.getElementById('newBookingErrorContainer');

            submitButton.disabled = true;
            submitButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Foglalás...';
            if(errorContainer) errorContainer.style.display = 'none';
        
            try {
                const formData = new FormData(form);
                const bookingData = Object.fromEntries(formData.entries());

                bookingData.start = new Date(bookingData.start).toISOString();
                bookingData.end = new Date(bookingData.end).toISOString();
                
                if (!bookingData.resourceId) throw new Error('Kérjük, válasszon pályát/termet!');
                
                const result = await apiClient.createBooking(bookingData);
                showToast(result.message || "Foglalás sikeresen rögzítve!", 'success');
                
                if (newModalInstance) newModalInstance.hide();
                
                if (typeof window.refetchAdminMonthlyCalendar === 'function') window.refetchAdminMonthlyCalendar();
                else if (typeof refetchCalendarEvents === 'function') refetchCalendarEvents();
                else if (typeof window.loadDailyScheduleForAdmin === 'function') window.loadDailyScheduleForAdmin();
        
            } catch (error) {
                const errorMessage = (error.responseBody && error.responseBody.message) ? error.responseBody.message : (error.message || 'Ismeretlen hiba történt.');
                if (errorContainer) {
                    errorContainer.textContent = `Hiba: ${errorMessage}`;
                    errorContainer.style.display = 'block';
                } else {
                    showToast(`Hiba: ${errorMessage}`, 'error');
                }
            } finally {
                submitButton.disabled = false;
                submitButton.textContent = 'Foglalás rögzítése';
            }
        }
    });

    document.body.addEventListener('click', async function(event) {
        const button = event.target.closest('button');
        if (!button) return;

        const bookingId = button.dataset.bookingId;
        
        if (button.id === 'cancelBookingBtn' || button.id === 'deleteBookingBtn') {
            event.preventDefault();
            const action = button.id === 'cancelBookingBtn' ? 'cancel' : 'delete';
            showConfirmationModalForEvent(action, bookingId, 'booking');
        } 
        else if (button.id === 'markAsPaidBtnModal') {
            event.preventDefault();
            if (!bookingId) return showToast("Hiba: Foglalás azonosító hiányzik.", 'error');
            
            button.disabled = true;
            try {
                const result = await apiClient.markBookingAsPaidByAdmin(bookingId);
                showToast(result.message || "Sikeresen fizetettnek jelölve!", 'success');
                if (detailModalInstance) detailModalInstance.hide();
                refetchAllCalendars();
            } catch (err) {
                showToast(err.message || "Hiba a fizetettnek jelöléskor.", 'error');
            } finally {
                button.disabled = false;
            }
        }
        else if (button.id === 'confirmActionBtn') {
            event.preventDefault();
            
            const action = button.dataset.action;
            const entityId = button.dataset.entityId;
            const eventType = button.dataset.eventType;
            
            const originalButtonHTML = button.innerHTML;
            button.disabled = true; button.innerHTML = `<span class="spinner-border spinner-border-sm"></span>...`;

            try {
                let resultMessage = '';
                if (action === 'cancel') {
                    resultMessage = (await apiClient.cancelBooking(entityId)).message;
                } else if (action === 'delete') {
                    resultMessage = (await apiClient.deleteBooking(entityId)).message;
                } else if (action === 'drop' && currentEventDropInfo) {
                    const { event } = currentEventDropInfo;
                    const result = await apiClient.updateBookingTime(entityId, { start: event.start, end: event.end });
                    resultMessage = result.message;
                } else if (action === 'resize' && currentEventResizeInfo) {
                    const { event } = currentEventResizeInfo;
                    const result = await apiClient.updateBookingTime(entityId, { start: event.start, end: event.end });
                    resultMessage = result.message;
                } else if (action === 'submit-form' && formToSubmitAfterConfirmation) {
                    formToSubmitAfterConfirmation.submit();
                    return;
                } else {
                    throw new Error('Ismeretlen megerősítő művelet.');
                }
                
                showToast(resultMessage || 'Művelet sikeres!', 'success');

                if (confirmationModalInstance) confirmationModalInstance.hide();
                if (detailModalInstance) detailModalInstance.hide();
                
                refetchAllCalendars();

            } catch (error) {
                showToast(error.message || 'Ismeretlen hiba történt.', 'error');
                if (action === 'drop' && currentEventDropInfo) currentEventDropInfo.revert();
                if (action === 'resize' && currentEventResizeInfo) currentEventResizeInfo.revert();
            } finally {
                button.disabled = false; button.innerHTML = originalButtonHTML;
                currentEventDropInfo = null; currentEventResizeInfo = null;
                formToSubmitAfterConfirmation = null;
            }
        }
    });
}

// ===================================================================
// SEGÉDFÜGGVÉNYEK
// ===================================================================

/**
 * Dinamikusan lekérdezi és megjeleníti a foglalás árát
 */
async function fetchBookingPrice(bookingId, startTime, endTime, resourceId) {
    const priceDisplay = document.getElementById('bookingPriceDisplay');
    const priceAmountDetail = document.getElementById('priceAmountDetail');
    
    if (!priceDisplay || !priceAmountDetail) return;
    
    try {
        // Betöltés állapot megjelenítése
        priceDisplay.classList.remove('d-none');
        priceAmountDetail.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>Számítás...';
        
        // Ha nincs resourceId, próbáljuk lekérdezni a booking adataiból
        if (!resourceId) {
            console.warn('[fetchBookingPrice] Nincs resourceId, próbáljuk lekérdezni a booking adataiból');
            try {
                const bookingResponse = await fetch(`/api/bookings/${bookingId}`);
                const bookingData = await bookingResponse.json();
                if (bookingData.success && bookingData.booking) {
                    resourceId = bookingData.booking.resource_id;
                    // Ha van final_price a booking adatokban, használjuk azt
                    if (bookingData.booking.final_price !== undefined && bookingData.booking.final_price !== null) {
                        priceAmountDetail.innerHTML = `${Number(bookingData.booking.final_price).toLocaleString('hu-HU')} Ft`;
                        return;
                    }
                }
                if (!resourceId) {
                    priceAmountDetail.innerHTML = 'Ár információ nem elérhető';
                    return;
                }
            } catch (err) {
                console.error('[fetchBookingPrice] Hiba a booking adatok lekérdezésekor:', err);
                priceAmountDetail.innerHTML = 'Ár információ nem elérhető';
                return;
            }
        }
        
        // CSRF token lekérése
        const csrfToken = window.csrfToken || document.querySelector('input[name="_csrf"]')?.value;
        
        const response = await fetch('/api/booking/price-preview', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'CSRF-Token': csrfToken
            },
            credentials: 'same-origin',
            body: JSON.stringify({ 
                resourceId: resourceId, 
                start: startTime, 
                end: endTime 
            })
        });
        
        const data = await response.json();
        
        if (data.success && data.price !== undefined && data.currency) {
            priceAmountDetail.innerHTML = `${Number(data.price).toLocaleString('hu-HU')} ${data.currency}`;
        } else {
            priceAmountDetail.innerHTML = data.message || 'Ár nem számítható';
        }
        
    } catch (error) {
        console.error('[fetchBookingPrice] Hiba az ár lekérdezésekor:', error);
        priceAmountDetail.innerHTML = 'Ár lekérdezési hiba';
    }
}
