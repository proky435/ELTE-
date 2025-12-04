// publicHU/js/modules/mobileNavigation.js
// Modern mobile navigation with touch gestures and smooth animations

/**
 * Mobile Navigation Enhancement Module
 * Provides touch-friendly navigation with smooth animations
 */

let isMenuOpen = false;
let startX = 0;
let currentX = 0;
let isDragging = false;
let menuElement = null;
let overlayElement = null;

/**
 * Initialize mobile navigation enhancements
 */
export function initializeMobileNavigation() {
    console.log('[MobileNav] Initializing mobile navigation...');
    
    createMobileMenuOverlay();
    enhanceHamburgerButton();
    addTouchGestures();
    addKeyboardNavigation();
    
    console.log('[MobileNav] Mobile navigation initialized');
}

/**
 * Create mobile menu overlay for better UX
 */
function createMobileMenuOverlay() {
    // Check if overlay already exists
    if (document.getElementById('mobileMenuOverlay')) return;
    
    overlayElement = document.createElement('div');
    overlayElement.id = 'mobileMenuOverlay';
    overlayElement.className = 'mobile-menu-overlay';
    overlayElement.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background-color: rgba(0, 0, 0, 0.5);
        z-index: 1025;
        opacity: 0;
        visibility: hidden;
        transition: opacity 0.3s ease, visibility 0.3s ease;
        backdrop-filter: blur(2px);
        -webkit-backdrop-filter: blur(2px);
    `;
    
    // Close menu when clicking overlay
    overlayElement.addEventListener('click', closeMobileMenu);
    
    document.body.appendChild(overlayElement);
}

/**
 * Enhance hamburger button with animations
 */
function enhanceHamburgerButton() {
    const hamburgerBtn = document.querySelector('.navbar-toggler');
    if (!hamburgerBtn) return;
    
    // Add custom hamburger icon if not exists
    if (!hamburgerBtn.querySelector('.hamburger-icon')) {
        hamburgerBtn.innerHTML = `
            <span class="hamburger-icon">
                <span class="hamburger-line"></span>
                <span class="hamburger-line"></span>
                <span class="hamburger-line"></span>
            </span>
        `;
    }
    
    // Enhanced click handler
    hamburgerBtn.addEventListener('click', (e) => {
        e.preventDefault();
        toggleMobileMenu();
    });
    
    // Get menu element
    menuElement = document.getElementById('mainNavbarContent');
}

/**
 * Toggle mobile menu with animations
 */
function toggleMobileMenu() {
    if (isMenuOpen) {
        closeMobileMenu();
    } else {
        openMobileMenu();
    }
}

/**
 * Open mobile menu
 */
function openMobileMenu() {
    if (!menuElement || isMenuOpen) return;
    
    isMenuOpen = true;
    
    // Add classes for animations
    document.body.classList.add('mobile-menu-open');
    menuElement.classList.add('mobile-menu-active');
    
    // Show overlay
    if (overlayElement) {
        overlayElement.style.visibility = 'visible';
        overlayElement.style.opacity = '1';
    }
    
    // Animate hamburger to X
    const hamburgerBtn = document.querySelector('.navbar-toggler');
    if (hamburgerBtn) {
        hamburgerBtn.classList.add('active');
    }
    
    // Focus first menu item for accessibility
    const firstMenuItem = menuElement.querySelector('.nav-link');
    if (firstMenuItem) {
        setTimeout(() => firstMenuItem.focus(), 300);
    }
    
    // Prevent body scroll
    document.body.style.overflow = 'hidden';
}

/**
 * Close mobile menu
 */
function closeMobileMenu() {
    if (!isMenuOpen) return;
    
    isMenuOpen = false;
    
    // Remove classes
    document.body.classList.remove('mobile-menu-open');
    menuElement?.classList.remove('mobile-menu-active');
    
    // Hide overlay
    if (overlayElement) {
        overlayElement.style.opacity = '0';
        overlayElement.style.visibility = 'hidden';
    }
    
    // Reset hamburger
    const hamburgerBtn = document.querySelector('.navbar-toggler');
    if (hamburgerBtn) {
        hamburgerBtn.classList.remove('active');
    }
    
    // Restore body scroll
    document.body.style.overflow = '';
}

/**
 * Add touch gestures for swipe navigation
 */
function addTouchGestures() {
    // Swipe from left edge to open menu
    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', handleTouchEnd, { passive: true });
}

/**
 * Handle touch start
 */
function handleTouchStart(e) {
    startX = e.touches[0].clientX;
    
    // Only handle swipes from left edge (first 20px)
    if (startX < 20 && !isMenuOpen) {
        isDragging = true;
    }
    
    // Handle swipe to close when menu is open
    if (isMenuOpen) {
        isDragging = true;
    }
}

/**
 * Handle touch move
 */
function handleTouchMove(e) {
    if (!isDragging) return;
    
    currentX = e.touches[0].clientX;
    const deltaX = currentX - startX;
    
    // Prevent default to avoid scroll issues
    if (Math.abs(deltaX) > 10) {
        e.preventDefault();
    }
    
    // Visual feedback during swipe
    if (!isMenuOpen && deltaX > 0 && deltaX < 250) {
        // Opening gesture - show partial menu
        if (menuElement) {
            const progress = Math.min(deltaX / 250, 1);
            menuElement.style.transform = `translateX(${-100 + (progress * 100)}%)`;
            
            if (overlayElement) {
                overlayElement.style.opacity = progress * 0.5;
                overlayElement.style.visibility = 'visible';
            }
        }
    } else if (isMenuOpen && deltaX < 0 && Math.abs(deltaX) < 250) {
        // Closing gesture
        if (menuElement) {
            const progress = Math.min(Math.abs(deltaX) / 250, 1);
            menuElement.style.transform = `translateX(${-progress * 100}%)`;
            
            if (overlayElement) {
                overlayElement.style.opacity = (1 - progress) * 0.5;
            }
        }
    }
}

/**
 * Handle touch end
 */
function handleTouchEnd(e) {
    if (!isDragging) return;
    
    const deltaX = currentX - startX;
    const threshold = 100; // Minimum swipe distance
    
    // Reset styles
    if (menuElement) {
        menuElement.style.transform = '';
    }
    
    // Determine action based on swipe
    if (!isMenuOpen && deltaX > threshold) {
        openMobileMenu();
    } else if (isMenuOpen && deltaX < -threshold) {
        closeMobileMenu();
    } else if (isMenuOpen && deltaX < threshold && deltaX > -threshold) {
        // Small movement, keep menu open
        if (overlayElement) {
            overlayElement.style.opacity = '1';
        }
    } else {
        // Reset to closed state
        if (overlayElement) {
            overlayElement.style.opacity = '0';
            overlayElement.style.visibility = 'hidden';
        }
    }
    
    isDragging = false;
    startX = 0;
    currentX = 0;
}

/**
 * Add keyboard navigation support
 */
function addKeyboardNavigation() {
    document.addEventListener('keydown', (e) => {
        // Close menu with Escape key
        if (e.key === 'Escape' && isMenuOpen) {
            closeMobileMenu();
            
            // Focus hamburger button
            const hamburgerBtn = document.querySelector('.navbar-toggler');
            if (hamburgerBtn) {
                hamburgerBtn.focus();
            }
        }
        
        // Tab navigation within menu
        if (e.key === 'Tab' && isMenuOpen) {
            trapTabInMenu(e);
        }
    });
}

/**
 * Trap tab navigation within mobile menu
 */
function trapTabInMenu(e) {
    if (!menuElement) return;
    
    const focusableElements = menuElement.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];
    
    if (e.shiftKey) {
        // Shift + Tab
        if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
        }
    } else {
        // Tab
        if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
        }
    }
}

/**
 * Handle window resize
 */
function handleResize() {
    // Close mobile menu on desktop breakpoint
    if (window.innerWidth >= 992 && isMenuOpen) {
        closeMobileMenu();
    }
}

// Add resize listener
window.addEventListener('resize', handleResize);

/**
 * Public API
 */
export { openMobileMenu, closeMobileMenu, toggleMobileMenu };
