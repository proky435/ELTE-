// publicHU/js/modules/adminHelpers.js

// Szükséges importok más modulokból
import * as apiClient from './apiClient.js'; 
import { showConfirmationModalForEvent } from './modals.js'; 
import { showToast } from './uiHelpers.js'; // ÚJ IMPORT a showToast függvényhez

/**
 * Inicializálja az admin felület specifikus segédfüggvényeit és eseménykezelőit.
 * Ezt a függvényt a main.js hívja meg, ha a felhasználó admin.
 */
export function initializeAdminHelpers() {
    console.log("[AdminHelpers] Admin segédek inicializálása...");

    setupAdminActionForms();
    setupGalleryUploadForm();
    setupGalleryImageDeleteButtons();
    // Ide jöhetnek további admin specifikus UI inicializálások

    console.log("[AdminHelpers] Admin segédek sikeresen inicializálva.");
}

/**
 * Beállítja az admin felületen található, megerősítést igénylő űrlapokhoz
 * (pl. törlés, lemondás) a megerősítő modális ablak megjelenítését.
 */
function setupAdminActionForms() {
    // Közös osztály az összes olyan űrlaphoz, ami megerősítést igényel submit előtt
    const actionForms = document.querySelectorAll('form.needs-confirmation-admin'); 
    
    if (actionForms.length > 0) {
        actionForms.forEach(form => {
            form.addEventListener('submit', function(event) {
                event.preventDefault(); // Mindig megakadályozzuk az alapértelmezett küldést
                
                // Az űrlap data attribútumaiból vesszük az üzenetet és a címet
                // data-confirm-title: A modális ablak címe
                // data-confirm-message: A modális ablakban megjelenő kérdés/üzenet
                
                // A showConfirmationModalForEvent most már az űrlap elemet várja,
                // és abból olvassa ki a data attribútumokat.
                showConfirmationModalForEvent('submit-form', this); 
            });
        });
        console.log(`[AdminHelpers] Admin művelet megerősítés beállítva ${actionForms.length} űrlapon.`);
    } else {
        // console.log("[AdminHelpers] Nincsenek '.needs-confirmation-admin' osztályú űrlapok az oldalon.");
    }
}

/**
 * Beállítja az admin galéria AJAX alapú képfeltöltő űrlapjának eseménykezelőit.
 */

/**
* Beállítja az admin galéria AJAX alapú képfeltöltő/szerkesztő űrlapjának eseménykezelőit.
*/
function setupGalleryUploadForm() {
    const galleryForm = document.getElementById('galleryAddFormAdmin');
    
    if (!galleryForm) {
      return; 
    }
  
    const submitButton = galleryForm.querySelector('button[type="submit"]');
    const errorDiv = galleryForm.querySelector('.form-upload-error-message'); 
    const imagePreview = galleryForm.querySelector('#imagePreviewAdmin');
    const fileInput = galleryForm.querySelector('input[type="file"][name="galleryImage"]');
  
      // Kép előnézet logikája
    if (fileInput && imagePreview) {
      fileInput.addEventListener('change', function() {
        if (this.files && this.files[0]) {
          const reader = new FileReader();
          reader.onload = function(e) {
            imagePreview.innerHTML = `<img src="${e.target.result}" class="img-thumbnail mt-2" style="max-height: 150px; object-fit: contain;" alt="Kép előnézet">`;
          }
          reader.readAsDataURL(this.files[0]);
        } else {
          imagePreview.innerHTML = ''; 
        }
      });
    }
    
    galleryForm.addEventListener('submit', async function(event) {
      event.preventDefault(); 
  
      if (errorDiv) { errorDiv.style.display = 'none'; errorDiv.textContent = ''; }
      
      const originalButtonHTML = submitButton.innerHTML;
      submitButton.disabled = true;
      submitButton.innerHTML = `<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Mentés...`;
  
      const formData = new FormData(galleryForm);
          // JAVÍTÁS: Kiolvassuk az űrlap data attribútumából a kép ID-jét.
          // Ezt a gallery_form.ejs-ben kell beállítani szerkesztéskor, pl: <form data-image-id="<%= galleryItem.id %>">
          const imageId = galleryForm.dataset.imageId;
  
      try {
              let result;
              // Ha van imageId, akkor a frissítő API-t hívjuk, egyébként a létrehozót.
              if (imageId) {
                  console.log(`[AdminHelpers] Kép frissítése (ID: ${imageId})...`);
                  result = await apiClient.updateGalleryImage(imageId, formData); 
              } else {
                  console.log(`[AdminHelpers] Új kép feltöltése...`);
                  result = await apiClient.uploadGalleryImage(formData); 
              }
        
        console.log('[AdminHelpers] Sikeres API hívás:', result);
  
        const successMessage = result.message || 'Művelet sikeres!';
        showToast(successMessage, 'success');
        
              // Sikeres művelet után átirányítás a galéria listára
        setTimeout(() => {
          window.location.href = '/admin/gallery';
        }, 1500);
  
      } catch (error) {
        console.error('[AdminHelpers] Hiba a kép művelet során:', error);
        const errorMsg = `Sikertelen: ${error.message || 'Ismeretlen hiba.'}`;
        showToast(errorMsg, 'error', 5000);
      } finally {
        submitButton.disabled = false;
        submitButton.innerHTML = originalButtonHTML;
      }
    });
    console.log("[AdminHelpers] Admin galéria AJAX űrlapkezelő inicializálva.");
  }
  
  
  

/**
 * Beállítja az admin galéria képtörlő gombjainak eseménykezelőit.
 */
function setupGalleryImageDeleteButtons() {
    const deleteButtons = document.querySelectorAll('button.admin-gallery-delete-btn');

    if (deleteButtons.length > 0) {
        deleteButtons.forEach(button => {
            button.addEventListener('click', function(event) {
                event.preventDefault(); 
                
                const formElement = this.closest('form'); 
                if (!formElement) {
                    console.error("[AdminHelpers] Képtörlő gombhoz nem található űrlap!");
                    showToast("Hiba: Törlési űrlap nem található.", 'error'); // MODIFIED
                    return;
                }
                
                const imageId = this.dataset.imageId || formElement.dataset.imageId;
                const imageTitle = this.dataset.imageTitle || formElement.dataset.imageTitle || `a(z) ${imageId || 'ismeretlen'} ID-jú képet`;
                
                formElement.dataset.confirmMessage = `Biztosan törölni szeretné ${imageTitle}? Ez a művelet nem vonható vissza!`;
                formElement.dataset.confirmTitle = "Kép Törlésének Megerősítése";

                showConfirmationModalForEvent('submit-form', formElement);
            });
        });
        console.log(`[AdminHelpers] Admin galéria képtörlés megerősítés beállítva ${deleteButtons.length} gombon.`);
    }
}
