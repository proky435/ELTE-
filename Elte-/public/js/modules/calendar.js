// publicHU/js/modules/calendar.js
import * as apiClient from './apiClient.js';
import {
    showNewBookingModal,
    showBookingDetailsModal,
    showConfirmationModalForEvent
} from './modals.js';
import { showToast } from './uiHelpers.js';

let calendarInstance = null;
let currentAdminStatusForCalendar = false;
let currentUserId = null; // Hozzáadva a felhasználó ID-jának tárolásához

/**
 * Segédfüggvény idő formázásához HH:mm formátumra.
 */
function formatTimeOnly(dateInput) {
    let dateObj;
    if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
        dateObj = dateInput;
    } else {
        dateObj = new Date(dateInput);
    }
    if (!(dateObj instanceof Date) || isNaN(dateObj.getTime())) {
        return '??:??';
    }
    return `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`;
}

export function initializeCalendar(calendarEl, loadingEl, sportagSelect, helyszinSelect, isLoggedIn, isAdmin) {
    if (!calendarEl) {
        console.warn("Naptár elem (#calendar) nem található, inicializálás kihagyva.");
        return;
    }
    if (typeof FullCalendar === 'undefined') {
        console.error("FullCalendar könyvtár nincs betöltve! Ellenőrizd a HTML <head> részt.");
        if (calendarEl) {
            calendarEl.innerHTML = '<div class="alert alert-danger">Hiba: Naptár könyvtár nem töltődött be.</div>';
        }
        return;
    }
    currentAdminStatusForCalendar = isAdmin;
    // Felhasználó ID beolvasása a body data attribútumából
    const userIdData = document.body.dataset.userId;
    currentUserId = userIdData ? parseInt(userIdData, 10) : null;


    const calendarOptions = {
        initialView: 'timeGridWeek',
        headerToolbar: {
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek'
        },
        locale: 'hu',
        timeZone: 'Europe/Budapest',
        buttonText: {
            today: 'Ma',
            month: 'Hónap',
            week: 'Hét',
            day: 'Nap',
            list: 'Lista'
        },
        allDaySlot: false,
        firstDay: 1, // Hétfő
        slotMinTime: "07:00:00",
        slotMaxTime: "22:00:00",
        slotDuration: "00:30:00",
        slotLabelInterval: "00:30:00",
        nowIndicator: true,
        height: 'auto',

        loading: function(isLoading) {
            if (loadingEl) { loadingEl.style.display = isLoading ? 'flex' : 'none'; }
        },

        events: async function(fetchInfo, successCallback, failureCallback) {
            const helyszinElement = document.getElementById('select-helyszin');
            const helyszinId = helyszinElement ? helyszinElement.value : '';

            if (!helyszinId) {
                successCallback([]); // Üres tömb, ha nincs helyszín kiválasztva
                return;
            }

            const params = new URLSearchParams({
                facility_id: helyszinId,
                start: fetchInfo.start.toISOString(),
                end: fetchInfo.end.toISOString()
            });

            try {
                // A getBookings-t hívjuk, ami a szerverről lekéri az összes szükséges adatot.
                const data = await apiClient.getBookings(params);

                // =======================================================
                // === JAVÍTÁS LÉNYEGE ITT KEZDŐDIK ===
                // =======================================================
                const processedEvents = data.bookings.map(booking => {
                    // Létrehozunk egy új extendedProps objektumot, ami MINDEN szükséges adatot tartalmaz.
                    const extendedProps = {
                        booking_actual_id: booking.id,
                        isOwn: currentUserId === booking.user_id, // Ellenőrizzük, hogy a saját foglalás-e
                        username: booking.user_username,
                        fullname: booking.user_fullname,
                        status: booking.status,
                        payment_status: booking.payment_status,
                        // Itt adjuk hozzá a hiányzó neveket!
                        resourceName: booking.resource_name,
                        facilityName: booking.facility_name,
                        type: 'booking' // Egyértelműen jelezzük, hogy ez egy foglalás
                    };

                    // Színkódolás az állapotok alapján (a te logikád alapján)
                    let eventBackgroundColor = 'var(--fc-event-default-bg-color)';
                    let eventBorderColor = 'var(--fc-event-default-border-color)';
                    let classNamesArray = ['fc-event-default-style'];

                    if (extendedProps.status === 'cancelled') {
                        eventBackgroundColor = 'var(--fc-event-cancelled-bg-color)';
                        eventBorderColor = 'var(--fc-event-cancelled-border-color)';
                        classNamesArray.push('fc-event-cancelled');
                    } else if (extendedProps.payment_status === 'paid') {
                        eventBackgroundColor = 'var(--fc-event-paid-bg-color)';
                        eventBorderColor = 'var(--fc-event-paid-border-color)';
                        classNamesArray.push('fc-event-paid');
                    } else if (extendedProps.payment_status === 'pending_payment') {
                        eventBackgroundColor = 'var(--fc-event-pending-bg-color)';
                        eventBorderColor = 'var(--fc-event-pending-border-color)';
                        classNamesArray.push('fc-event-pending-payment');
                    } else if (extendedProps.payment_status === 'expired_unpaid') {
                        eventBackgroundColor = 'var(--fc-event-expired-bg-color)';
                        eventBorderColor = 'var(--fc-event-expired-border-color)';
                        classNamesArray.push('fc-event-expired');
                    }
                    
                    // Visszaadjuk a teljes, helyes adatokkal feltöltött esemény objektumot.
                    return {
                        id: `booking_${booking.id}`,
                        title: booking.user_fullname || booking.user_username,
                        start: booking.start_time,
                        end: booking.end_time,
                        backgroundColor: eventBackgroundColor,
                        borderColor: eventBorderColor,
                        extendedProps: extendedProps, // A javított, teljes extendedProps objektumot használjuk
                        classNames: classNamesArray.filter(Boolean)
                    };
                });
                
                // =======================================================
                // === JAVÍTÁS LÉNYEGE ITT ÉR VÉGET ===
                // =======================================================

                successCallback(processedEvents);
            } catch (error) {
                failureCallback(error);
                console.error('Hiba események lekérésekor (calendar.js):', error);
                showToast('Hiba történt a naptár adatainak betöltésekor.', 'error');
            }
        },
        
        selectable: true,
        editable: isLoggedIn && currentAdminStatusForCalendar,
        selectConstraint: "businessHours",
        eventConstraint: "businessHours",

        select: async function(selectionInfo) {
            const helyszin = helyszinSelect ? helyszinSelect.value : '';
            if (!helyszin) {
                showToast("Kérjük, először válasszon helyszínt a foglaláshoz!", 'warning', 4000);
                if (calendarInstance) calendarInstance.unselect();
                return;
            }

            if (!isLoggedIn) {
                showToast("A foglaláshoz kérjük, jelentkezzen be!", 'error');
                if (calendarInstance) calendarInstance.unselect();
                return;
            }
            const facilitySlug = helyszin;
            const sportType = sportagSelect ? sportagSelect.value : '';
            const resourceSelectElement = document.getElementById('select-resource');
            const preSelectedResourceId = resourceSelectElement ? resourceSelectElement.value : null;
            
            const params = new URLSearchParams();
            if (facilitySlug) params.append('facility', facilitySlug); 
            if (sportType) params.append('sportType', sportType);
            
            try {
                const resources = await apiClient.fetchResources(params); 
                if (!resources || resources.length === 0) {
                    throw new Error("Nincsenek foglalható pályák/termek a kiválasztott fő szűrőkkel.");
                }
                showNewBookingModal(selectionInfo, resources, preSelectedResourceId, window.allUsersForAdminBooking || []);
            } catch (error) {
                console.error("Hiba az erőforrások lekérésekor select eseményben (calendar.js):", error);
                if (calendarInstance) calendarInstance.unselect();
            }
        },
        
        eventClick: function(info) {
            info.jsEvent.preventDefault(); 
            if (info.event.extendedProps && info.event.extendedProps.type === 'custom_event') {
                showToast(`Esemény: ${info.event.title}${info.event.extendedProps.description ? ' - ' + info.event.extendedProps.description.substring(0,50) + '...' : ''}`, 'info', 4000);
            } else if (info.event.extendedProps && info.event.extendedProps.type === 'booking') {
                showBookingDetailsModal(info.event);
            } else { 
                showBookingDetailsModal(info.event); 
            }
        },
        eventDrop: function(info) { 
            const props = info.event.extendedProps || {};
            if (props.type === 'custom_event' && !currentAdminStatusForCalendar) { 
                showToast("Nincs jogosultsága ennek az egyedi eseménynek a módosításához!", 'error');
                info.revert();
                return;
            }
            if (props.type === 'booking' && !props.isOwn && !currentAdminStatusForCalendar) {
                showToast("Nincs jogosultsága ennek a foglalásnak a módosításához!", 'error');
                info.revert();
                return;
            }
            showConfirmationModalForEvent('drop', info);
        },
        eventResize: function(info) { 
            const props = info.event.extendedProps || {};
            if (props.type === 'custom_event' && !currentAdminStatusForCalendar) {
                showToast("Nincs jogosultsága ennek az egyedi eseménynek a módosításához!", 'error');
                info.revert();
                return;
            }
             if (props.type === 'booking' && !props.isOwn && !currentAdminStatusForCalendar) {
                showToast("Nincs jogosultsága ennek a foglalásnak a módosításához!", 'error');
                info.revert();
                return;
            }
            showConfirmationModalForEvent('resize', info);
        },
        
        eventContent: function(arg) { 
            const props = arg.event.extendedProps || {};
            let arrayOfDomNodes = [];
            // Visszaállítva a standard Date metódusok használatára az időformázáshoz
            let eventTimeText = '';
            if (arg.event.start) {
                eventTimeText = arg.event.start.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Budapest' });
                if (arg.event.end && !arg.event.allDay) { 
                    eventTimeText += ' - ' + arg.event.end.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Budapest' });
                }
            }
        
            let timeEl = document.createElement('div');
            timeEl.classList.add('fc-event-time', 'small');
            if (!arg.event.allDay) { 
                timeEl.innerHTML = eventTimeText; 
                arrayOfDomNodes.push(timeEl);
            }
        
            let titleEl = document.createElement('div');
            titleEl.classList.add('fc-event-title', 'fw-bold');
            
            if (props.type === 'custom_event') {
                titleEl.innerHTML = `<i class="fas fa-star fa-fw me-1" style="opacity:0.8;"></i>${arg.event.title}`;
            } else {
                titleEl.innerHTML = arg.event.title; 
            }
            arrayOfDomNodes.push(titleEl);

            if (props.type === 'booking') {
                const durationMinutes = (arg.event.end && arg.event.start) ? (arg.event.end.getTime() - arg.event.start.getTime()) / 60000 : 0;
                let statusIconHtml = '';
                if (props.payment_status === 'pending_payment' && (props.isOwn || currentAdminStatusForCalendar)) {
                    const iconClass = (document.documentElement.getAttribute('data-bs-theme') === 'dark') ? 'text-light-emphasis' : 'text-warning';
                    statusIconHtml = `<i class="fas fa-hourglass-half fa-fw ${iconClass}" title="Fizetésre vár"></i>`;
                } else if (props.payment_status === 'expired_unpaid') {
                    statusIconHtml = `<i class="fas fa-times-circle fa-fw text-muted" title="Lejárt, nem fizetett"></i>`;
                }
                
                if (durationMinutes > 45 || arg.view.type === 'listWeek') { 
                    let paymentStatusEl = document.createElement('div');
                    paymentStatusEl.classList.add('fc-event-status-text', 'small', 'fst-italic', 'mt-1');
                    if (props.payment_status === 'pending_payment' && (props.isOwn || currentAdminStatusForCalendar)) {
                        paymentStatusEl.innerHTML = statusIconHtml + ' Fizetésre vár';
                        arrayOfDomNodes.push(paymentStatusEl);
                    } else if (props.payment_status === 'expired_unpaid') {
                        paymentStatusEl.innerHTML = statusIconHtml + ' Lejárt';
                        arrayOfDomNodes.push(paymentStatusEl);
                    }
                } else if (statusIconHtml) { 
                    let paymentIconEl = document.createElement('span');
                    paymentIconEl.classList.add('fc-event-status-icon', 'ms-1');
                    paymentIconEl.innerHTML = statusIconHtml;
                    arrayOfDomNodes.push(paymentIconEl);
                }
            } else if (props.type === 'custom_event' && props.description) {
                 const durationMinutes = (arg.event.end && arg.event.start) ? (arg.event.end.getTime() - arg.event.start.getTime()) / 60000 : 0;
                 if (durationMinutes > 45 || arg.view.type === 'listWeek') {
                    let descEl = document.createElement('div');
                    descEl.classList.add('fc-event-description', 'small', 'fst-italic', 'mt-1');
                    descEl.textContent = props.description.substring(0, 30) + (props.description.length > 30 ? '...' : '');
                    arrayOfDomNodes.push(descEl);
                 }
            }
            return { domNodes: arrayOfDomNodes };
        },

        eventDidMount: function(info) {
            // A tooltip is megkapja a helyes adatokat, mert az `extendedProps` már tartalmazza őket.
            if (info.event.title && typeof bootstrap !== 'undefined' && typeof bootstrap.Tooltip === 'function') {
                let tooltipContent = `<strong>${info.event.title}</strong>`;
                if (!info.event.allDay && info.event.start) {
                    tooltipContent += `<br>Időpont: ${info.event.start.toLocaleTimeString('hu-HU', {hour:'2-digit', minute:'2-digit'})} - ${info.event.end ? info.event.end.toLocaleTimeString('hu-HU', {hour:'2-digit', minute:'2-digit'}) : ''}`;
                }
                
                const props = info.event.extendedProps || {};
                if (props.facilityName) {
                    tooltipContent += `<br>Létesítmény: ${props.facilityName}`;
                }
                if (props.resourceName) {
                    tooltipContent += `<br>Pálya: ${props.resourceName}`;
                }
                
                new bootstrap.Tooltip(info.el, {
                    title: tooltipContent,
                    html: true,
                    placement: 'auto',
                    trigger: 'hover focus',
                    container: 'body'
                });
            }
        }
    };
    
    if (calendarInstance) {
        calendarInstance.destroy();
    }
    calendarInstance = new FullCalendar.Calendar(calendarEl, calendarOptions);
    calendarInstance.render();
    window.calendarInstance = calendarInstance;
    console.log("FullCalendar inicializálva és renderelve.");
}

export function refetchCalendarEvents() {
    if (calendarInstance) {
        calendarInstance.refetchEvents();
        console.log("[Calendar] Naptár események újratöltve (refetchEvents).");
    } else {
        console.warn("Naptár újratöltése sikertelen: A calendarInstance nincs inicializálva.");
    }
}
