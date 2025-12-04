// publicHU/js/modules/uiHelpers.js

/**
 * Inicializálja az általános UI segédelemeket: süti banner, scroll-to-top.
 */
export function initializeUIHelpers() {
    console.log("[UIHelpers] UI segédek inicializálása...");

    initializeCookieConsent();
    initializeScrollTopButton();
    // initializeDropdowns(); // Ha van egyedi dropdown logikád, itt hívhatod

    console.log("[UIHelpers] UI segédek inicializálva.");
}

// Konstansok az ID-khez és a localStorage kulcshoz a jobb karbantarthatóságért
const COOKIE_CONSENT_KEY = 'cookieConsentAccepted';
const COOKIE_BANNER_ID = 'cookieConsentBanner';
const COOKIE_ACCEPT_BTN_ID = 'cookieAcceptBtn';
const COOKIE_REJECT_BTN_ID = 'cookieRejectBtn';
const SCROLL_TOP_BTN_ID = 'scrollTopBtn';
const GLOBAL_SPINNER_ID = 'globalSpinner';

/**
 * Frissíti a "lap tetejére" gomb láthatóságát és pozícióját
 * a görgetési pozíció és a süti banner állapota alapján.
 */
function updateScrollTopButtonVisibility() {
    const scrollTopBtn = document.getElementById(SCROLL_TOP_BTN_ID);
    const cookieBanner = document.getElementById(COOKIE_BANNER_ID);
    
    if (!scrollTopBtn) {
        // console.warn("[UIHelpers] Scroll-top gomb nem található.");
        return;
    }

    const consentAccepted = localStorage.getItem(COOKIE_CONSENT_KEY) === 'true';
    const scrollY = window.scrollY || document.documentElement.scrollTop;
    const scrollThreshold = 300; // Hány pixel görgetés után jelenjen meg
    let bannerIsCurrentlyVisible = false;

    // Ellenőrizzük, hogy a banner ténylegesen látható-e (nem csak a DOM-ban van)
    if (cookieBanner && getComputedStyle(cookieBanner).display !== 'none' && cookieBanner.classList.contains('visible')) {
        bannerIsCurrentlyVisible = true;
    }

    if (consentAccepted && scrollY > scrollThreshold) {
        if (!scrollTopBtn.classList.contains('visible')) {
            scrollTopBtn.classList.add('visible');
            // console.log("[UIHelpers] Scroll-top gomb láthatóvá téve.");
        }
        // Ha a banner látható, emeljük meg a scroll-top gombot
        if (bannerIsCurrentlyVisible) {
            const bannerHeight = cookieBanner.offsetHeight;
            // Biztosítjuk, hogy a bannerHeight érvényes szám legyen
            if (bannerHeight && !isNaN(bannerHeight)) {
                scrollTopBtn.style.bottom = `${20 + bannerHeight + 10}px`; // 20px alap + banner magasság + 10px extra térköz
            } else {
                scrollTopBtn.style.bottom = '20px'; // Fallback, ha a magasság nem olvasható
            }
        } else {
            scrollTopBtn.style.bottom = '20px'; // Alapértelmezett pozíció
        }
    } else {
        if (scrollTopBtn.classList.contains('visible')) {
            scrollTopBtn.classList.remove('visible');
            // console.log("[UIHelpers] Scroll-top gomb elrejtve.");
        }
        // Akkor is visszaállítjuk az alap pozíciót, ha a gomb nem látható,
        // hogy a következő megjelenéskor jó helyen legyen.
        scrollTopBtn.style.bottom = '20px';
    }
}

/**
 * Inicializálja a sütikezelési banner működését.
 * Megjeleníti a bannert, ha a felhasználó még nem fogadta el a sütiket,
 * és kezeli az "Elfogadom" és "Elutasítom" gombokra való kattintást.
 */
function initializeCookieConsent() {
    // console.log('[UIHelpers] initializeCookieConsent: Függvény indult.');

    const cookieBanner = document.getElementById(COOKIE_BANNER_ID);
    const acceptBtn = document.getElementById(COOKIE_ACCEPT_BTN_ID);
    const rejectBtn = document.getElementById(COOKIE_REJECT_BTN_ID);

    if (!cookieBanner) {
        // console.warn(`[UIHelpers] initializeCookieConsent: Süti banner (#${COOKIE_BANNER_ID}) nem található!`);
        updateScrollTopButtonVisibility(); // Frissítjük a scroll-top gombot, hátha csak a banner hiányzik
        return;
    }

    const alreadyAccepted = localStorage.getItem(COOKIE_CONSENT_KEY) === 'true';
    // console.log('[UIHelpers] initializeCookieConsent: Korábban elfogadva?', alreadyAccepted);

    if (!alreadyAccepted) {
        cookieBanner.style.display = 'flex'; // Biztosítjuk, hogy az elem flex konténerként jelenjen meg
        
        requestAnimationFrame(() => {
            setTimeout(() => {
                cookieBanner.classList.add('visible');
                // console.log('[UIHelpers] initializeCookieConsent: Banner láthatóvá téve.');
                updateScrollTopButtonVisibility(); // Scroll-top gomb pozíció frissítése
            }, 50); 
        });
    } else {
        cookieBanner.style.display = 'none';
        // console.log('[UIHelpers] initializeCookieConsent: Banner elrejtve (display:none), mert már el volt fogadva.');
        updateScrollTopButtonVisibility();
    }

    if (acceptBtn) {
        acceptBtn.addEventListener('click', function() {
            // console.log('[UIHelpers] "Elfogadom" GOMB KATTINTÁS!');
            cookieBanner.classList.remove('visible');
            
            const handleTransitionEnd = () => {
                if (!cookieBanner.classList.contains('visible')) {
                    cookieBanner.style.display = 'none';
                    // console.log('[UIHelpers] initializeCookieConsent: Banner elrejtve (display:none) elfogadás után (transitionend).');
                    cookieBanner.removeEventListener('transitionend', handleTransitionEnd);
                }
            };
            cookieBanner.addEventListener('transitionend', handleTransitionEnd);

            try {
                localStorage.setItem(COOKIE_CONSENT_KEY, 'true');
                // console.log('[UIHelpers] initializeCookieConsent: Elfogadás mentve localStorage-ba.');
            } catch (e) { console.error("[UIHelpers] Hiba a localStorage mentésekor:", e); }
            updateScrollTopButtonVisibility();
        });
    } else { 
        // console.warn(`[UIHelpers] initializeCookieConsent: Elfogadás gomb (#${COOKIE_ACCEPT_BTN_ID}) nem található.`);
    }

    if (rejectBtn) {
        rejectBtn.addEventListener('click', function() {
            // console.log('[UIHelpers] "Elutasítom" GOMB KATTINTÁS!');
            cookieBanner.classList.remove('visible');

            const handleTransitionEnd = () => {
                if (!cookieBanner.classList.contains('visible')) {
                    cookieBanner.style.display = 'none';
                    // console.log('[UIHelpers] initializeCookieConsent: Banner elrejtve (display:none) elutasítás után (transitionend).');
                    cookieBanner.removeEventListener('transitionend', handleTransitionEnd);
                }
            };
            cookieBanner.addEventListener('transitionend', handleTransitionEnd);
            updateScrollTopButtonVisibility();
        });
    } else { 
        // console.warn(`[UIHelpers] initializeCookieConsent: Elutasítás gomb (#${COOKIE_REJECT_BTN_ID}) nem található.`);
    }

    window.addEventListener('scroll', updateScrollTopButtonVisibility);
    updateScrollTopButtonVisibility();
}

/**
 * Inicializálja a "lap tetejére" ugró gomb eseménykezelőjét.
 */
function initializeScrollTopButton() {
    const scrollTopBtn = document.getElementById(SCROLL_TOP_BTN_ID);
    if (scrollTopBtn) {
        scrollTopBtn.addEventListener('click', function(event) {
            event.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        // console.log("[UIHelpers] Scroll-to-top gomb eseménykezelője inicializálva.");
    }
}

/**
 * Megjelenít egy hibaüzenetet egy adott input mező alatt.
 * A Bootstrap 5 validációs stílusait használja.
 * @param {HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement} inputElement - Az input elem, amihez a hiba tartozik.
 * @param {string} message - A megjelenítendő hibaüzenet.
 */
export function showFieldError(inputElement, message) {
    if (!inputElement) return;
    clearFieldError(inputElement); // Előző hiba törlése

    // Megkeressük a legközelebbi '.form-field' vagy '.mb-3' (Bootstrap) vagy más burkoló elemet.
    // Ha nincs ilyen, akkor közvetlenül az input után próbáljuk beszúrni.
    const formGroup = inputElement.closest('.mb-3') || inputElement.closest('.form-floating') || inputElement.closest('.form-field') || inputElement.parentElement;

    if (formGroup) {
        const errorElement = document.createElement('div');
        errorElement.className = 'invalid-feedback d-block'; // Bootstrap stílus, ami megjeleníti
        errorElement.textContent = message;
        
        inputElement.classList.add('is-invalid');
        inputElement.classList.remove('is-valid'); // Ha esetleg korábban valid volt

        // Ha van már .invalid-tooltip vagy .valid-tooltip, azt eltávolítjuk, hogy ne ütközzön
        const existingTooltip = formGroup.querySelector('.invalid-tooltip, .valid-tooltip');
        if (existingTooltip) {
            existingTooltip.remove();
        }
        
        // Beszúrjuk a hibaüzenetet az input elem UTÁN a formGroup-on belül
        if (inputElement.nextSibling) {
            formGroup.insertBefore(errorElement, inputElement.nextSibling);
        } else {
            formGroup.appendChild(errorElement);
        }
    } else {
        // console.warn('[UIHelpers] Nem található megfelelő szülő elem a hibaüzenet elhelyezéséhez:', inputElement);
    }
}

/**
 * Eltávolítja a hibaüzenetet egy adott input mező alól és visszaállítja a stílusát.
 * @param {HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement} inputElement - Az input elem, amiről a hibát törölni kell.
 * @param {boolean} markAsValid - Opcionális, ha true, akkor a mezőt 'is-valid' osztállyal jelöli meg. Alapértelmezetten false.
 */
export function clearFieldError(inputElement, markAsValid = false) {
    if (!inputElement) return;

    const formGroup = inputElement.closest('.mb-3') || inputElement.closest('.form-floating') || inputElement.closest('.form-field') || inputElement.parentElement;

    if (formGroup) {
        const errorElement = formGroup.querySelector('.invalid-feedback.d-block');
        if (errorElement) {
            errorElement.remove();
        }
    }
    inputElement.classList.remove('is-invalid');
    if (markAsValid) {
        inputElement.classList.add('is-valid');
    } else {
        inputElement.classList.remove('is-valid'); // Ha nem jelöljük validnak, a valid stílust is levesszük
    }
}

/**
 * Megjeleníti a globális betöltésjelzőt (spinner).
 */
export function showGlobalSpinner() {
    const spinner = document.getElementById(GLOBAL_SPINNER_ID);
    if (spinner) {
        spinner.classList.remove('d-none');
         console.log('[UIHelpers] Globális spinner megjelenítve.');
    } else {
         console.log('[UIHelpers] Globális spinner elem nem található a DOM-ban.');
    }
}

/**
 * Elrejti a globális betöltésjelzőt (spinner).
 */
export function hideGlobalSpinner() {
    const spinner = document.getElementById(GLOBAL_SPINNER_ID);
    if (spinner) {
        spinner.classList.add('d-none');
        // console.log('[UIHelpers] Globális spinner elrejtve.');
    }
}

// Ha van egyedi JavaScript alapú dropdown logikád (nem Bootstrap), itt inicializálhatod.
// Például:
/*
function initializeDropdowns() {
    const dropdownTriggers = document.querySelectorAll('.main-nav .has-dropdown');
    if (dropdownTriggers.length > 0) {
        dropdownTriggers.forEach(function(triggerLi) {
            // ... (a korábbi dropdown logika) ...
        });
        console.log("[UIHelpers] Egyedi legördülő menük inicializálva.");
    }
}
*/

/**
 * Megjelenít egy Toastify üzenetet egységesített beállításokkal.
 * @param {string} text Az üzenet szövege.
 * @param {string} type Az üzenet típusa ('success', 'error', 'info', 'warning'). Alapértelmezett: 'info'.
 * @param {number} duration Az üzenet megjelenítési ideje ms-ban. Alapértelmezett: 3000.
 */
export function showToast(text, type = 'info', duration = 3000) {
    if (typeof Toastify === 'undefined') {
        console.warn('Toastify nincs betöltve, az üzenet nem jelenik meg:', text);
        alert(text); // Fallback, ha a Toastify nem elérhető
        return;
    }

    let className = 'toast-info'; // Alapértelmezett
    if (type === 'success') className = 'toast-success';
    else if (type === 'error') className = 'toast-error';
    else if (type === 'warning') className = 'toast-warning'; // Ha van ilyen stílusod

    Toastify({
        text: text,
        duration: duration,
        close: true, // Bezárás gomb mindig legyen
        gravity: "top", // Vagy "bottom"
        position: "center", // Vagy "left", "right"
        stopOnFocus: true, // Megállítja az időzítőt, ha a felhasználó ráviszi az egeret
        className: className,
        // style: { // Opcionális inline stílusok, ha a CSS osztály nem elég
        //   background: "linear-gradient(to right, #00b09b, #96c93d)",
        // }
        // onClick: function(){} // Callback, ha rákattintanak
    }).showToast();
}

/**
 * Beállítja a loading állapotot egy gombra
 * @param {HTMLButtonElement} button - A gomb elem
 * @param {boolean} isLoading - Loading állapot be/ki
 * @param {string} originalText - Az eredeti szöveg (opcionális)
 */
export function setButtonLoading(button, isLoading, originalText = null) {
    if (!button) return;
    
    if (isLoading) {
        if (!button.dataset.originalText) {
            button.dataset.originalText = button.textContent;
        }
        button.classList.add('btn-loading');
        button.disabled = true;
        if (originalText) button.textContent = originalText;
    } else {
        button.classList.remove('btn-loading');
        button.disabled = false;
        if (button.dataset.originalText) {
            button.textContent = button.dataset.originalText;
        }
    }
}

/**
 * Beállítja a loading állapotot egy form-ra
 * @param {HTMLFormElement} form - A form elem
 * @param {boolean} isLoading - Loading állapot be/ki
 */
export function setFormLoading(form, isLoading) {
    if (!form) return;
    
    if (isLoading) {
        form.classList.add('form-loading');
        // Disable all form elements
        const formElements = form.querySelectorAll('input, select, textarea, button');
        formElements.forEach(element => {
            element.disabled = true;
        });
    } else {
        form.classList.remove('form-loading');
        // Re-enable all form elements
        const formElements = form.querySelectorAll('input, select, textarea, button');
        formElements.forEach(element => {
            element.disabled = false;
        });
    }
}

/**
 * Létrehoz skeleton loading elemeket
 * @param {HTMLElement} container - A container elem
 * @param {number} lines - Skeleton sorok száma
 */
export function createSkeletonLoader(container, lines = 3) {
    if (!container) return;
    
    container.innerHTML = '';
    for (let i = 0; i < lines; i++) {
        const skeleton = document.createElement('div');
        skeleton.className = `skeleton skeleton-text ${i % 3 === 0 ? 'short' : i % 3 === 1 ? 'medium' : 'long'}`;
        container.appendChild(skeleton);
    }
}

/**
 * Eltávolítja a skeleton loading elemeket
 * @param {HTMLElement} container - A container elem
 */
export function removeSkeletonLoader(container) {
    if (!container) return;
    
    const skeletons = container.querySelectorAll('.skeleton');
    skeletons.forEach(skeleton => skeleton.remove());
}

/**
 * Debounce függvény - késlelteti a függvény végrehajtását
 * @param {Function} func - A végrehajtandó függvény
 * @param {number} wait - Várakozási idő ms-ban
 * @returns {Function} - A debounced függvény
 */
export function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

/**
 * Throttle függvény - korlátozza a függvény végrehajtási gyakoriságát
 * @param {Function} func - A végrehajtandó függvény
 * @param {number} limit - Limit ms-ban
 * @returns {Function} - A throttled függvény
 */
export function throttle(func, limit) {
    let inThrottle;
    return function() {
        const args = arguments;
        const context = this;
        if (!inThrottle) {
            func.apply(context, args);
            inThrottle = true;
            setTimeout(() => inThrottle = false, limit);
        }
    };
}

/**
 * Smooth scroll to element
 * @param {string|HTMLElement} target - CSS selector vagy HTML elem
 * @param {number} offset - Offset pixels (opcionális)
 */
export function scrollToElement(target, offset = 0) {
    const element = typeof target === 'string' ? document.querySelector(target) : target;
    if (!element) return;
    
    const elementPosition = element.getBoundingClientRect().top;
    const offsetPosition = elementPosition + window.pageYOffset - offset;
    
    window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth'
    });
}

/**
 * Ellenőrzi, hogy egy elem látható-e a viewport-ban
 * @param {HTMLElement} element - Az ellenőrizendő elem
 * @returns {boolean} - True, ha látható
 */
export function isElementInViewport(element) {
    if (!element) return false;
    
    const rect = element.getBoundingClientRect();
    return (
        rect.top >= 0 &&
        rect.left >= 0 &&
        rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
        rect.right <= (window.innerWidth || document.documentElement.clientWidth)
    );
}

/**
 * Animálja a számokat 0-tól a célértékig
 * @param {HTMLElement} element - A szám elem
 * @param {number} target - Célérték
 * @param {number} duration - Animáció időtartama ms-ban
 */
export function animateNumber(element, target, duration = 1000) {
    if (!element) return;
    
    const start = 0;
    const startTime = performance.now();
    
    function updateNumber(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        
        const current = Math.floor(start + (target - start) * progress);
        element.textContent = current.toLocaleString();
        
        if (progress < 1) {
            requestAnimationFrame(updateNumber);
        }
    }
    
    requestAnimationFrame(updateNumber);
}

/**
 * Copy text to clipboard
 * @param {string} text - Másolandó szöveg
 * @returns {Promise<boolean>} - Sikeres volt-e a másolás
 */
export async function copyToClipboard(text) {
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return true;
        } else {
            // Fallback for older browsers
            const textArea = document.createElement('textarea');
            textArea.value = text;
            textArea.style.position = 'fixed';
            textArea.style.left = '-999999px';
            textArea.style.top = '-999999px';
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            
            const result = document.execCommand('copy');
            textArea.remove();
            return result;
        }
    } catch (err) {
        console.error('Failed to copy text: ', err);
        return false;
    }
}