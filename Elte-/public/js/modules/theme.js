// publicHU/js/modules/theme.js

const getStoredTheme = () => localStorage.getItem('theme');
const setStoredTheme = theme => localStorage.setItem('theme', theme);

const getPreferredTheme = () => {
    const storedTheme = getStoredTheme();
    if (storedTheme) {
        return storedTheme;
    }
    // Alapértelmezetten 'light' (világos) témát adunk vissza, ha nincs tárolt vagy OS preferencia
    // return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; // Ezt használhatod, ha az OS beállítást akarod alapnak
    return 'light'; // Alapértelmezett világos téma
};

const setTheme = theme => {
    // Ha 'auto' módot is akarnánk kezelni (jelenleg kikommentelve, mert 'light' az alapértelmezett)
    /*
    if (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
         document.documentElement.setAttribute('data-bs-theme', 'dark');
    } else {
         document.documentElement.setAttribute('data-bs-theme', theme);
    }
    */
    
    document.documentElement.setAttribute('data-bs-theme', theme);
    console.log(`[Theme Module] Téma beállítva: ${theme}`); // Logolás

    // Ikon frissítése a téma váltó gombon (ha van ilyen ID-val ellátott elem)
    const themeSwitcherIcon = document.getElementById('themeSwitcherIcon');
    if (themeSwitcherIcon) {
        themeSwitcherIcon.classList.toggle('fa-sun', theme === 'light');
        themeSwitcherIcon.classList.toggle('fa-moon', theme === 'dark');
        console.log(`[Theme Module] Váltó ikon frissítve: ${theme === 'light' ? 'Nap (fa-sun)' : 'Hold (fa-moon)'}`);
    } else {
        // console.log("[Theme Module] Figyelem: #themeSwitcherIcon elem nem található az ikon frissítéséhez.");
    }
};

// Exportálunk egy inicializáló függvényt, amit a main.js hív meg
export function initializeTheme() {
    console.log("[Theme Module] Téma inicializálása...");
    // Kezdeti téma beállítása az oldal betöltésekor
    setTheme(getPreferredTheme());

    // Eseménykezelők a Bootstrap 5.3+ stílusú téma váltó gombokhoz (ha vannak)
    // Ezek azok a gombok, amik `data-bs-theme-value` attribútummal rendelkeznek.
    document.querySelectorAll('[data-bs-theme-value]').forEach(toggle => {
        toggle.addEventListener('click', (e) => {
            e.preventDefault();
            const themeValue = toggle.getAttribute('data-bs-theme-value');
            console.log(`[Theme Module] [data-bs-theme-value] gomb kattintás, érték: ${themeValue}`);
            setStoredTheme(themeValue);
            setTheme(themeValue);
        });
    });

    // OS téma változásának figyelése (opcionális, ha az 'auto' módot nem használjuk aktívan)
    // Ha a felhasználó expliciten választott témát (light/dark), akkor az OS váltás nem írja felül.
    // Csak akkor van értelme, ha van 'auto' opció, vagy ha a felhasználó még nem választott.
    /*
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        const storedTheme = getStoredTheme();
        if (!storedTheme) { // Csak akkor állítjuk be az OS alapján, ha nincs explicit választás
            console.log("[Theme Module] OS téma változott, és nincs tárolt felhasználói preferencia.");
            setTheme(getPreferredTheme());
        }
    });
    */

     // Általánosabb téma váltó gombok kezelése (pl. egyetlen gomb, ami váltogat)
     // Ezek a gombok `.theme-toggle-btn` osztállyal rendelkezhetnek.
     const themeToggleButtons = document.querySelectorAll('.theme-toggle-btn');
     themeToggleButtons.forEach(toggleButton => {
         toggleButton.addEventListener('click', (e) => {
             e.preventDefault();
             const currentTheme = document.documentElement.getAttribute('data-bs-theme') || getPreferredTheme();
             const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
             console.log(`[Theme Module] Téma váltás (toggle gomb): ${currentTheme} -> ${newTheme}`);
             setStoredTheme(newTheme);
             setTheme(newTheme);
         });
     });
     console.log("[Theme Module] Téma inicializálás befejezve.");
}

