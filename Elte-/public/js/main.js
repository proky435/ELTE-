// publicHU/js/main.js
// Fő kliensoldali belépési pont

// Modulok importálása
import { initializeTheme } from '/js/modules/theme.js';
import { initializeUIHelpers } from './modules/uiHelpers.js';
import { initializeAdminHelpers } from '/js/modules/adminHelpers.js';
import { initializeCalendar, refetchCalendarEvents } from '/js/modules/calendar.js';
import * as apiClient from '/js/modules/apiClient.js'; 

console.log('DOM betöltve, main.js inicializálás indul...');

// Alapvető inicializálás
document.addEventListener('DOMContentLoaded', async () => {
    // Ellenőrizzük a bejelentkezési állapotot
    const isLoggedIn = document.body.getAttribute('data-logged-in') === 'true';
    const isAdmin = document.body.getAttribute('data-is-admin') === 'true';
    const isReceptionist = document.body.hasAttribute('data-is-receptionist') || 
                            document.body.getAttribute('data-is-receptionist') === 'true';

    // Ha hiányoznak az attribútumok, beállítjuk őket
    if (!document.body.hasAttribute('data-logged-in')) {
        document.body.setAttribute('data-logged-in', isLoggedIn ? 'true' : 'false');
    }
    if (!document.body.hasAttribute('data-is-admin')) {
        document.body.setAttribute('data-is-admin', isAdmin ? 'true' : 'false');
    }
    if (!document.body.hasAttribute('data-is-receptionist')) {
        document.body.setAttribute('data-is-receptionist', isReceptionist ? 'true' : 'false');
    }

    // Téma inicializálása
    if (typeof initializeTheme === 'function') {
        initializeTheme();
    }

    // UI Helper inicializálása (Ez a `initializeUIHelpers` kell legyen, a fájl tetején lévő import szerint)
    if (typeof initializeUIHelpers === 'function') {
        initializeUIHelpers();
    }


    // Validáció inicializálása
    if (typeof initializeValidation === 'function') {
        initializeValidation();
    }

    // Admin helper inicializálása (ha admin felület)
    if (isAdmin && typeof initializeAdminHelpers === 'function') {
        initializeAdminHelpers();
    }

    // Naptár inicializálása (ha szükséges)
    if (typeof initializeCalendar === 'function') {
        initializeCalendar();
    }

    // Modal inicializálása DYNAMIC IMPORT-tal
    const modalsModule = await import('/js/modules/modals.js');
    const { initializeModals, showConfirmationModalForEvent } = modalsModule;
    if (typeof initializeModals === 'function') {
        initializeModals(isLoggedIn, isAdmin, window.allUsersForAdminBooking || []);
    }

    // === JAVÍTÁS: KÖZPONTI ESEMÉNYKEZELŐ A MODÁLIS ABLAKOK AKCIÓIHOZ ===
    initializeModalActionHandlers(modalsModule);

    // API kliens inicializálása (ha van ilyen exportált függvény)
    // Az `apiClient` már importálva van, általában nem igényel külön init() hívást.
    // if (typeof initApiClient === 'function') { 
    //     initApiClient();
    // }

    // === PÁLYAFOGLALÁS SZŰRŐK DINAMIKUS KEZELÉSE ===
    const helyszinSelectFilterBooking = document.getElementById('select-helyszin');
    const sportagSelectFilterBooking = document.getElementById('select-sportag');
    const resourceSelectFilterBooking = document.getElementById('select-resource');

    if (helyszinSelectFilterBooking && sportagSelectFilterBooking && resourceSelectFilterBooking) {
        console.log("Pályafoglalás oldali szűrők logikájának inicializálása...");
        async function populateSportsSelect(facilitySlug) {
            sportagSelectFilterBooking.innerHTML = '<option value="">-- Betöltés... --</option>';
            sportagSelectFilterBooking.disabled = true;
            resourceSelectFilterBooking.innerHTML = '<option value="">-- Válassz sportágat --</option>';
            resourceSelectFilterBooking.disabled = true;
            if (!facilitySlug) { 
                sportagSelectFilterBooking.innerHTML = '<option value="">Összes sportág</option>';
                resourceSelectFilterBooking.innerHTML = '<option value="">-- Válassz helyszínt és sportágat --</option>';
                sportagSelectFilterBooking.disabled = true; 
                resourceSelectFilterBooking.disabled = true;
                return; 
            }
            try {
                const sports = await apiClient.fetchSportsForFacility(facilitySlug); 
                sportagSelectFilterBooking.innerHTML = '<option value="">Összes sportág</option>'; 
                if (sports && sports.length > 0) {
                    sports.forEach(sport => {
                        const option = document.createElement('option');
                        option.value = sport.id; 
                        option.textContent = sport.name;
                        sportagSelectFilterBooking.appendChild(option);
                    });
                } else {
                    sportagSelectFilterBooking.innerHTML = '<option value="">-- Nincs sportág ezen a helyszínen --</option>';
                }
                sportagSelectFilterBooking.disabled = false;
            } catch (error) {
                console.error("Hiba a sportágak lekérésekor:", error);
                sportagSelectFilterBooking.innerHTML = '<option value="">-- Hiba a sportágak betöltésekor --</option>';
                sportagSelectFilterBooking.disabled = true;
                showToast(`Hiba a sportágak betöltésekor: ${error.message}`, 'error');
            }
        }

        async function updateResourcesAndRefreshCalendar() {
            const selectedFacilitySlug = helyszinSelectFilterBooking.value;
            const selectedSportType = sportagSelectFilterBooking.value;
            resourceSelectFilterBooking.innerHTML = '<option value="">-- Betöltés... --</option>';
            resourceSelectFilterBooking.disabled = true;
            if (selectedFacilitySlug) {
                try {
                    const params = new URLSearchParams();
                    params.append('facilitySlug', selectedFacilitySlug);
                    if (selectedSportType) { 
                        params.append('sportType', selectedSportType);
                    }
                    const resources = await apiClient.fetchResources(params);
                    resourceSelectFilterBooking.innerHTML = '<option value="">Összes pálya/terem</option>';
                    if (resources && resources.length > 0) {
                        resources.forEach(resource => {
                            const option = document.createElement('option');
                            option.value = resource.id;
                            option.textContent = resource.title || resource.name || `ID: ${resource.id}`;
                            resourceSelectFilterBooking.appendChild(option);
                        });
                        resourceSelectFilterBooking.disabled = false;
                    } else {
                        resourceSelectFilterBooking.innerHTML = '<option value="">-- Nincs pálya/terem ehhez a szűréshez --</option>';
                    }
                } catch (error) {
                    console.error("Hiba az erőforrások lekérésekor:", error);
                    resourceSelectFilterBooking.innerHTML = '<option value="">-- Hiba történt az erőforrások betöltésekor --</option>';
                    resourceSelectFilterBooking.disabled = true;
                    showToast(`Hiba az erőforrások betöltésekor: ${error.message}`, 'error');
                }
            } else { 
                resourceSelectFilterBooking.innerHTML = '<option value="">-- Válassz helyszínt --</option>';
                resourceSelectFilterBooking.disabled = true;
            }
            try { 
                if (typeof refetchCalendarEvents === 'function') {
                    refetchCalendarEvents(); 
                }
            } catch(e) { console.error("Hiba a naptár frissítésekor:", e); }
        }

        helyszinSelectFilterBooking.addEventListener('change', async () => {
            const selectedFacility = helyszinSelectFilterBooking.value;
            await populateSportsSelect(selectedFacility); 
            await updateResourcesAndRefreshCalendar(); 
        });

        sportagSelectFilterBooking.addEventListener('change', async () => {
            await updateResourcesAndRefreshCalendar(); 
        });

        resourceSelectFilterBooking.addEventListener('change', () => {
            try { 
                if (typeof refetchCalendarEvents === 'function') {
                    refetchCalendarEvents(); 
                }
            } catch(e) { console.error("Hiba a naptár frissítésekor erőforrás választás után:", e); }
        });

        if (helyszinSelectFilterBooking.value) {
            (async () => {
                await populateSportsSelect(helyszinSelectFilterBooking.value);
                await updateResourcesAndRefreshCalendar();
            })();
        } else {
             sportagSelectFilterBooking.innerHTML = '<option value="">-- Válassz helyszínt előbb --</option>';
             sportagSelectFilterBooking.disabled = true;
             resourceSelectFilterBooking.innerHTML = '<option value="">-- Válassz helyszínt és sportágat --</option>';
             resourceSelectFilterBooking.disabled = true;
        }
        console.log("Pályafoglalás oldali szűrők logikája beállítva.");
    }

    // === PROFIL OLDAL AKCIÓK INICIALIZÁLÁSA ===
    const cancelProfileBookingButtons = document.querySelectorAll('.profile-cancel-booking-btn');
    const payProfileBookingButtons = document.querySelectorAll('.profile-pay-booking-btn');

    if (cancelProfileBookingButtons.length > 0 || payProfileBookingButtons.length > 0) {
        console.log("Profil oldal akciók inicializálása...");
        console.log('Profil oldal booking ár debug:', document.querySelectorAll('.booking-price-display').length);
        cancelProfileBookingButtons.forEach(button => {
            button.addEventListener('click', function() {
                const bookingId = this.dataset.bookingId;
                if (bookingId) {
                    showConfirmationModalForEvent('cancel', bookingId);
                }
            });
        });
        // A fizetés gombokra NEM kell event listener, mert most már csak <a href="/fizetes/:id"> linkek!
    }

    // === PROFIL OLDALI ÁR BETÖLTÉS MINDEN FOGLALÁSRA ===
    document.querySelectorAll('.booking-price-display').forEach(priceDisplaySpan => {
        const bookingId = priceDisplaySpan.getAttribute('data-booking-id-price');
        if (bookingId) {
            console.log('Ár lekérdezés indul:', bookingId);
                priceDisplaySpan.innerHTML = `<small class="text-muted">Ár betöltése... <span class="spinner-border spinner-border-sm spinner-border-xs align-middle" role="status" aria-hidden="true"></span></small>`;
                apiClient.fetchBookingPrice(bookingId)
                    .then(priceResult => {
                    console.log('Ár lekérdezés siker:', priceResult);
                    if (priceResult.success && priceResult.price !== undefined && priceResult.currency) {
                            priceDisplaySpan.innerHTML = `<strong class="text-success">Fizetendő: ${priceResult.price.toLocaleString('hu-HU')} ${priceResult.currency}</strong>`;
                        } else {
                            priceDisplaySpan.innerHTML = `<small class="text-danger">${priceResult.message || 'Ár nem elérhető.'}</small>`;
                        }
                    })
                    .catch(err => {
                    console.error('Ár lekérdezés hiba:', err);
                        priceDisplaySpan.innerHTML = `<small class="text-danger">Ár lekérdezési hiba.</small>`;
                    });
            }
    });

    // Galéria Lightbox Inicializálása
    if (document.querySelector('a.gallery-image-link')) {
        initializeGalleryLightbox();
    }

    console.log("[Main.js] Inicializálás befejezve.");
});

/**
 * Inicializálja a galéria lightbox funkcionalitását.
 * Figyeli a '.gallery-image-link' osztályú linkekre való kattintást.
 */
function initializeGalleryLightbox() {
    const lightboxModalElement = document.getElementById('galleryLightboxModal');
    if (!lightboxModalElement) {
        return;
    }
    const lightboxImage = document.getElementById('lightboxImage');
    const lightboxTitle = document.getElementById('lightboxTitle');
    const lightboxDescription = document.getElementById('lightboxDescription');
    const lightboxCaptionDiv = document.getElementById('lightboxCaption');
    if (!lightboxImage || !lightboxTitle || !lightboxDescription || !lightboxCaptionDiv) {
        console.error("[GalleryLightbox] A lightbox belső elemei közül egy vagy több hiányzik.");
        return;
    }
    document.body.addEventListener('click', function(event) {
        const galleryLink = event.target.closest('a.gallery-image-link');
        if (galleryLink && galleryLink.dataset.bsToggle === 'modal' && galleryLink.dataset.bsTarget === '#galleryLightboxModal') {
            event.preventDefault(); 
            const imageSrc = galleryLink.dataset.imageSrc || galleryLink.href;
            const imageTitle = galleryLink.dataset.imageTitle;
            const imageDescription = galleryLink.dataset.imageDescription;
            lightboxImage.src = imageSrc;
            lightboxImage.alt = imageTitle || "Nagyított kép";
            if (imageTitle) {
                lightboxTitle.textContent = imageTitle;
                lightboxTitle.style.display = 'block';
            } else {
                lightboxTitle.textContent = '';
                lightboxTitle.style.display = 'none';
            }
            if (imageDescription) {
                lightboxDescription.textContent = imageDescription;
                lightboxDescription.style.display = 'block';
            } else {
                lightboxDescription.textContent = '';
                lightboxDescription.style.display = 'none';
            }
            if (imageTitle || imageDescription) {
                lightboxCaptionDiv.style.display = 'block';
            } else {
                lightboxCaptionDiv.style.display = 'none';
            }
        }
    });
    console.log("[GalleryLightbox] Galéria lightbox kezelő inicializálva.");
}

/**
 * Eseménykezelőket inicializál a dinamikusan megjelenő modális ablakok akcióihoz (mentés, törlés).
 * Eseménydelegálást használ, hogy a később DOM-hoz adott elemeken is működjön.
 * @param {object} modalsModule - A dinamikusan importált modals.js modul.
 */
function initializeModalActionHandlers(modalsModule) {
    const { closeModal } = modalsModule;

    // --- KATTINTÁS ESEMÉNYEK KEZELÉSE A BODY-N (PL. TÖRLÉS GOMB) ---
    document.body.addEventListener('click', async (event) => {
        const deleteButton = event.target.closest('#delete-booking-btn');
        if (deleteButton) {
            event.preventDefault();
            const bookingId = deleteButton.dataset.bookingId;
            if (bookingId && confirm('Biztosan törölni szeretné ezt a foglalást?')) {
                try {
                    const result = await apiClient.deleteBooking(bookingId);
                    showToast(result.message || 'A foglalás sikeresen törölve.', 'success');
                    closeModal('booking-modal');
                    if (typeof refetchCalendarEvents === 'function') {
                        refetchCalendarEvents();
                    }
                } catch (error) {
                    console.error('Hiba a foglalás törlésekor:', error);
                    showToast(error.message || 'Hiba történt a foglalás törlésekor.', 'error');
                }
            }
        }
    });

    // --- FORM SUBMIT ESEMÉNYEK KEZELÉSE A BODY-N (PL. FOGLALÁS RÖGZÍTÉSE) ---
    document.body.addEventListener('submit', async (event) => {
        if (event.target.matches('#booking-form')) {
            event.preventDefault();
            const form = event.target;
            const submitButton = form.querySelector('#booking-form-submit');
            if (submitButton) {
                submitButton.disabled = true; // Dupla kattintás megakadályozása
            }

            const formData = new FormData(form);
            const bookingData = Object.fromEntries(formData.entries());
            const bookingId = form.dataset.bookingId;

            try {
                let result;
                if (bookingId) {
                    // Módosítás
                    result = await apiClient.updateBooking(bookingId, bookingData);
                    showToast(result.message || 'A foglalás sikeresen módosítva.', 'success');
                } else {
                    // Új foglalás létrehozása
                    result = await apiClient.createBooking(bookingData);
                    showToast(result.message || 'Az új foglalás sikeresen rögzítve.', 'success');
                }
                closeModal('booking-modal');
                if (typeof refetchCalendarEvents === 'function') {
                    refetchCalendarEvents();
                }
            } catch (error) {
                console.error('Hiba a foglalás rögzítésekor:', error);
                const errorMessage = error.errors ? error.errors.map(e => e.msg).join(', ') : (error.message || 'Hiba történt a foglalás mentésekor.');
                showToast(errorMessage, 'error');
            } finally {
                if (submitButton) {
                    submitButton.disabled = false; // Gomb újra aktívvá tétele
                }
            }
        }
    });
    console.log("[ModalActions] Dinamikus modális eseménykezelők beállítva.");
}
