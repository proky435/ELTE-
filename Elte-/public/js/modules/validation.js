// publicHU/js/modules/validation.js
import { showFieldError, clearFieldError } from './uiHelpers.js';

/**
 * Inicializálja a kliensoldali validációs funkciókat:
 * - Jelszó egyezőség ellenőrzése a releváns űrlapokon.
 * - Bootstrap beépített validációs stílusainak aktiválása (submit eseményre).
 * - Azonnali validáció beállítása a 'data-validate' attribútummal rendelkező mezőkhöz 'blur' eseményre.
 */
export function initializeValidation() {
    console.log("[Validation] Validációs segédek inicializálása...");

    initializePasswordConfirmation();
    initializeBootstrapValidationOnSubmit(); // Ez a submit-kori validációt kezeli
    initializeInstantValidationOnBlur();   // Ez az azonnali, mezőnkénti validációt

    console.log("[Validation] Validációs segédek inicializálva.");
}

/**
 * Általános validáló függvények.
 * Visszatérnek true-val, ha érvényes, false-szal, ha érvénytelen.
 * Hiba esetén a showFieldError-t hívják, siker esetén a clearFieldError-t.
 */

export function validateRequired(inputElement) {
    if (!inputElement) return false;
    const value = inputElement.value.trim();
    if (value === '') {
        showFieldError(inputElement, 'Ez a mező kötelező.');
        return false;
    }
    clearFieldError(inputElement, true); // true: jelölje validnak
    return true;
}

export function validateEmail(inputElement) {
    if (!inputElement) return false;
    if (!validateRequired(inputElement)) return false; // Először ellenőrizzük, hogy ki van-e töltve

    const email = inputElement.value.trim();
    // Egyszerű regex az e-mail formátumhoz, a Bootstrap is hasonlót használ
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        showFieldError(inputElement, 'Érvénytelen e-mail cím formátum.');
        return false;
    }
    clearFieldError(inputElement, true);
    return true;
}

export function validatePassword(inputElement, minLength = 8) {
    if (!inputElement) return false;
    if (!validateRequired(inputElement)) return false;

    const password = inputElement.value; // Itt nem trim-eljük, a jelszó tartalmazhat szóközöket
    if (password.length < minLength) {
        showFieldError(inputElement, `A jelszónak legalább ${minLength} karakter hosszúnak kell lennie.`);
        return false;
    }
    // Ide jöhetnek további jelszó erősségi szabályok (pl. kisbetű, nagybetű, szám)
    clearFieldError(inputElement, true);
    return true;
}

export function validatePasswordMatch(passwordElement, confirmPasswordElement) {
    if (!passwordElement || !confirmPasswordElement) return false;
    // Először validáljuk magát a jelszó mezőt, ha van rá szabály
    // validatePassword(passwordElement); // Ezt a hívó helyen kell megtenni, ha szükséges

    if (passwordElement.value !== confirmPasswordElement.value) {
        showFieldError(confirmPasswordElement, 'A két jelszó nem egyezik.');
        return false;
    }
    clearFieldError(confirmPasswordElement, true);
    return true;
}

export function validateNumber(inputElement) {
    if (!inputElement) return false;
    if (!validateRequired(inputElement)) return false;

    const value = inputElement.value.trim();
    if (isNaN(value) || value === '') {
        showFieldError(inputElement, 'Csak számokat tartalmazhat.');
        return false;
    }
    clearFieldError(inputElement, true);
    return true;
}

export function validatePhone(inputElement) {
    if (!inputElement) return false;
    if (!validateRequired(inputElement)) return false;

    const phone = inputElement.value.trim();
    // Magyar telefonszám formátumok: +36301234567, 06301234567, 301234567
    const phoneRegex = /^(\+36|06)?[1-9][0-9]{7,8}$/;
    if (!phoneRegex.test(phone.replace(/[\s\-]/g, ''))) {
        showFieldError(inputElement, 'Érvénytelen telefonszám formátum.');
        return false;
    }
    clearFieldError(inputElement, true);
    return true;
}

export function validateUsername(inputElement) {
    if (!inputElement) return false;
    if (!validateRequired(inputElement)) return false;

    const username = inputElement.value.trim();
    // Felhasználónév: 3-20 karakter, betűk, számok, aláhúzás, kötőjel
    const usernameRegex = /^[a-zA-Z0-9_-]{3,20}$/;
    if (!usernameRegex.test(username)) {
        showFieldError(inputElement, 'A felhasználónév 3-20 karakter lehet, csak betűk, számok, _ és - karakterek.');
        return false;
    }
    clearFieldError(inputElement, true);
    return true;
}


/**
 * Beállítja a jelszó és jelszó megerősítése mezők figyelését
 * a releváns űrlapokon. Most már a showFieldError/clearFieldError-t használja.
 */
function initializePasswordConfirmation() {
    console.log("[Validation] initializePasswordConfirmation fut...");

    const handlePasswordMatchValidation = (passwordInputId, confirmPasswordInputId, errorMessage) => {
        const passwordInput = document.getElementById(passwordInputId);
        const confirmPasswordInput = document.getElementById(confirmPasswordInputId);

        if (passwordInput && confirmPasswordInput) {
            const validateMatch = () => {
                if (passwordInput.value !== confirmPasswordInput.value && confirmPasswordInput.value !== '') { // Csak akkor jelez hibát, ha a confirm mező is ki van töltve és nem egyezik
                    showFieldError(confirmPasswordInput, errorMessage);
                } else {
                    clearFieldError(confirmPasswordInput, confirmPasswordInput.value !== ''); // Validnak jelöljük, ha nem üres és egyezik (vagy a jelszó mező üres)
                }
            };
            
            // Validálunk, amikor a felhasználó elhagyja bármelyik mezőt, vagy gépel a megerősítőbe
            passwordInput.addEventListener('blur', validateMatch); 
            confirmPasswordInput.addEventListener('input', validateMatch);
            confirmPasswordInput.addEventListener('blur', validateMatch); // Fontos, hogy blur-re is validáljon a confirm mező
            console.log(`[Validation] Jelszóegyezés figyelő beállítva: #${passwordInputId} és #${confirmPasswordInputId}`);
        }
    };

    // Regisztrációs űrlap
    handlePasswordMatchValidation('password', 'password_confirm', 'A két jelszó nem egyezik.');
    // Jelszó visszaállító űrlap
    handlePasswordMatchValidation('reset_password', 'reset_password_confirm', 'A két új jelszó nem egyezik.');
    // Profil oldali jelszómódosítás
    handlePasswordMatchValidation('new_password', 'new_password_confirm', 'Az új jelszavak nem egyeznek.');
}

/**
 * Aktiválja a Bootstrap beépített HTML5 validációs stílusait
 * minden olyan űrlapon, amely rendelkezik a '.needs-validation' osztállyal,
 * de csak SUBMIT eseményre.
 */
function initializeBootstrapValidationOnSubmit() {
    const forms = document.querySelectorAll('form.needs-validation');
    if (forms.length > 0) {
        Array.from(forms).forEach(form => {
            form.addEventListener('submit', event => {
                // Itt futtatjuk le az összes mező egyedi validátorát, ha vannak data-validate attribútumok
                let isFormValid = true;
                form.querySelectorAll('input[data-validate], select[data-validate], textarea[data-validate]').forEach(input => {
                    if (!validateField(input)) { // validateField meghívja a megfelelő validátort
                        isFormValid = false;
                    }
                });

                // Ha az egyedi validátorok hibát találtak, vagy a böngésző beépítettje
                if (!isFormValid || !form.checkValidity()) {
                    event.preventDefault();
                    event.stopPropagation();
                }
                form.classList.add('was-validated'); // Bootstrap stílusokhoz
            }, false);
        });
        console.log(`[Validation] Bootstrap SUBMIT validáció aktiválva ${forms.length} űrlapon.`);
    }
}

/**
 * Beállítja az azonnali validációt 'blur' eseményre minden olyan input, select, textarea
 * mezőhöz, amely rendelkezik 'data-validate' attribútummal.
 */
function initializeInstantValidationOnBlur() {
    const fieldsToValidate = document.querySelectorAll('input[data-validate], select[data-validate], textarea[data-validate]');
    
    fieldsToValidate.forEach(field => {
        field.addEventListener('blur', function() {
            validateField(this);
        });
        // Opcionálisan 'input' eseményre is lehetne, de az túl gyakori lehet bizonyos validációknál
        // field.addEventListener('input', function() { validateField(this); });
    });

    if (fieldsToValidate.length > 0) {
        console.log(`[Validation] Azonnali validáció ('blur' eseményre) beállítva ${fieldsToValidate.length} mezőn.`);
    }
}

/**
 * Egy adott mezőt validál a 'data-validate' attribútuma alapján.
 * @param {HTMLElement} field - A validálandó input, select vagy textarea elem.
 * @returns {boolean} True, ha a mező érvényes, egyébként false.
 */
function validateField(field) {
    const validationTypes = field.dataset.validate.split(' '); // Több validáció is lehet, pl. "required email"
    let isValid = true;

    for (const type of validationTypes) {
        switch (type) {
            case 'required':
                if (!validateRequired(field)) isValid = false;
                break;
            case 'email':
                if (!validateEmail(field)) isValid = false;
                break;
            case 'password':
                // Itt a minLength-t is átadhatnánk data attribútumból, ha szükséges
                if (!validatePassword(field)) isValid = false;
                break;
            // Ide jöhetnek további validációs típusok (pl. 'number', 'minlength:5', 'url')
            case 'minlength':
                const min = parseInt(field.dataset.validateMinlength, 10) || 0;
                if (field.value.trim().length < min) {
                    showFieldError(field, `Legalább ${min} karakter szükséges.`);
                    isValid = false;
                }
                break;
            case 'maxlength':
                const max = parseInt(field.dataset.validateMaxlength, 10) || 255;
                if (field.value.trim().length > max) {
                    showFieldError(field, `Maximum ${max} karakter engedélyezett.`);
                    isValid = false;
                }
                break;
            case 'number':
                if (!validateNumber(field)) isValid = false;
                break;
            case 'phone':
                if (!validatePhone(field)) isValid = false;
                break;
            case 'username':
                if (!validateUsername(field)) isValid = false;
                break;
            default:
                console.warn(`[Validation] Ismeretlen validációs típus: ${type} a mezőn:`, field);
        }
        if (!isValid) break; // Ha egy validáció elbukik, a többit nem kell futtatni az adott mezőn
    }
    
    // Ha minden validáció sikeres volt, és a mező nem üres, akkor jelöljük validnak
    // (kivéve, ha a validateRequired már megtette, vagy a clearFieldError-ben van logika)
    if (isValid && field.value.trim() !== '') {
        clearFieldError(field, true);
    } else if (isValid && field.value.trim() === '' && !validationTypes.includes('required')) {
        // Ha nem kötelező és üres, akkor is töröljük a hibát, de nem jelöljük validnak
        clearFieldError(field, false);
    }

    return isValid;
}

/**
 * Validálja az egész formot - minden data-validate attribútummal rendelkező mezőt
 * @param {HTMLFormElement} form - A validálandó form
 * @returns {boolean} - True, ha minden mező valid
 */
function validateForm(form) {
    if (!form) return false;
    
    let isFormValid = true;
    const fieldsToValidate = form.querySelectorAll('[data-validate]');
    
    fieldsToValidate.forEach(field => {
        const fieldValid = validateField(field);
        if (!fieldValid) {
            isFormValid = false;
        }
    });
    
    return isFormValid;
}

// Export main validation functions
export { validateField, validateForm };

// Re-export helper functions from uiHelpers.js for convenience
export { showFieldError, clearFieldError } from './uiHelpers.js';
