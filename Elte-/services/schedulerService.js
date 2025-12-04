// services/schedulerService.js
const cron = require('node-cron');
// JAVÍTVA: Az útvonalak a gyökérből indulnak, így ezek nem változnak.
const pool = require('../config/db');
const { formatServerDateTime } = require('../utils/dateTimeHelpers');


// IDE ILLSZD BE EZT A FÜGGVÉNYT
async function getBookingTableData(date) {
    try {
        const businessHours = await getBusinessHours();
        // Itt adjuk meg, hogy 60 perces időközöket akarunk
        const timeSlots = generateTimeSlots(businessHours.minTime, businessHours.maxTime, 60);
        const facilities = await bookingModel.getFacilities();
        const bookings = await bookingModel.getBookingsForDate(date);

        const bookingsMap = new Map();
        bookings.forEach(booking => {
            const startTime = dateTimeHelpers.formatTime(booking.start_time);
            const key = `${booking.facility_id}-${startTime}`;
            bookingsMap.set(key, booking);
        });

        return {
            facilities,
            timeSlots,
            bookingsMap,
            date,
        };
    } catch (error) {
        logger.error(`Hiba a foglalási táblázat adatainak lekérése közben (${date}):`, error);
        throw error;
    }
}


/**
 * Emlékeztető e-mailt küld a közelgő, már kifizetett foglalásokról.
 */
async function sendUpcomingBookingReminders(connection) {
    console.log('[Scheduler] Közelgő (fizetett) foglalás emlékeztetők ellenőrzése...');
    const now = new Date();
    const minHoursBeforeStart = parseInt(process.env.UPCOMING_REMINDER_HOURS_BEFORE_START_MIN) || 23;
    const maxHoursBeforeStart = parseInt(process.env.UPCOMING_REMINDER_HOURS_BEFORE_START_MAX) || 25;

    const reminderWindowStart = new Date(now.getTime() + minHoursBeforeStart * 60 * 60 * 1000);
    const reminderWindowEnd = new Date(now.getTime() + maxHoursBeforeStart * 60 * 60 * 1000);

    const query = `
        SELECT 
            b.id as booking_id, b.start_time, b.end_time,
            u.email as user_email, u.fullname as user_fullname, u.username as user_username,
            r.name as resource_name, f.name as facility_name
        FROM bookings b
        JOIN users u ON b.user_id = u.id
        JOIN resources r ON b.resource_id = r.id
        JOIN facilities f ON r.facility_id = f.id
        WHERE 
            b.status = 'confirmed' AND b.payment_status = 'paid'
            AND b.start_time >= ? AND b.start_time < ?
            AND b.upcoming_reminder_sent_at IS NULL
    `;
    const [bookingsToRemind] = await connection.execute(query, [
        reminderWindowStart.toISOString().slice(0, 19).replace('T', ' '),
        reminderWindowEnd.toISOString().slice(0, 19).replace('T', ' ')
    ]);

    if (bookingsToRemind.length === 0) {
        console.log('[Scheduler] Nincs közelgő (fizetett) foglalás, amihez emlékeztetőt kellene küldeni.');
        return;
    }
    console.log(`[Scheduler] ${bookingsToRemind.length} közelgő (fizetett) foglaláshoz küldünk emlékeztetőt.`);

    for (const booking of bookingsToRemind) {
        const userName = booking.user_fullname || booking.user_username || 'Felhasználó';
        const mailOptions = {
            to: booking.user_email,
            subject: `Emlékeztető: Közelgő pályafoglalás (ID: ${booking.booking_id}) - ELTE Sport`,
            text: `Kedves ${userName}!\n\nEz egy emlékeztető a közelgő pályafoglalásáról:\n\nLétesítmény: ${booking.facility_name}\nPálya/Terem: ${booking.resource_name}\nKezdés: ${formatServerDateTime(booking.start_time)}\nVégzés: ${formatServerDateTime(booking.end_time)}\n\nKérjük, érkezzen időben!\n\nÜdvözlettel,\nAz ELTE Sport Csapata`,
            html: `<p>Kedves ${userName}!</p><p>Ez egy emlékeztető a közelgő pályafoglalásáról:</p><ul><li><strong>Foglalás ID:</strong> ${booking.booking_id}</li><li><strong>Létesítmény:</strong> ${booking.facility_name}</li><li><strong>Pálya/Terem:</strong> ${booking.resource_name}</li><li><strong>Kezdés:</strong> ${formatServerDateTime(booking.start_time)}</li><li><strong>Végzés:</strong> ${formatServerDateTime(booking.end_time)}</li></ul><p>Kérjük, érkezzen időben!</p><p>Üdvözlettel,<br>Az ELTE Sport Csapata</p>`
        };
        try {
            const emailResult = await sendDevelopmentEmail(mailOptions);
            if (emailResult.success) {
                await connection.execute('UPDATE bookings SET upcoming_reminder_sent_at = NOW() WHERE id = ?', [booking.booking_id]);
                console.log(`[Scheduler] Közelgő foglalás emlékeztető elküldve: ${booking.user_email}, Foglalás ID: ${booking.booking_id}`);
            }
        } catch (emailError) {
            console.error(`[Scheduler] Hiba a közelgő foglalás emlékeztető küldésekor (ID: ${booking.booking_id}):`, emailError);
        }
    }
}

/**
 * Emlékeztető e-mailt küld a közelgő fizetési határidőkről.
 */
async function sendPaymentDeadlineReminders(connection) {
    console.log('[Scheduler] Fizetési határidő emlékeztetők ellenőrzése...');
    const now = new Date();
    const minHoursBeforeDeadline = parseInt(process.env.PAYMENT_DUE_REMINDER_HOURS_BEFORE_DEADLINE_MIN) || 6;
    const maxHoursBeforeDeadline = parseInt(process.env.PAYMENT_DUE_REMINDER_HOURS_BEFORE_DEADLINE_MAX) || 12;

    // Olyan foglalásokat keresünk, amelyek fizetési határideje a következő X-Y órában van
    const reminderWindowStartForDeadline = new Date(now.getTime() + minHoursBeforeDeadline * 60 * 60 * 1000);
    const reminderWindowEndForDeadline = new Date(now.getTime() + maxHoursBeforeDeadline * 60 * 60 * 1000);

    const query = `
        SELECT 
            b.id as booking_id, b.start_time, b.payment_deadline,
            u.email as user_email, u.fullname as user_fullname, u.username as user_username,
            r.name as resource_name, f.name as facility_name
        FROM bookings b
        JOIN users u ON b.user_id = u.id
        JOIN resources r ON b.resource_id = r.id
        JOIN facilities f ON r.facility_id = f.id
        WHERE 
            b.status = 'confirmed' 
            AND b.payment_status = 'pending_payment'
            AND b.payment_deadline IS NOT NULL
            AND b.payment_deadline >= ?  -- Határidő az ablak kezdetén vagy utána
            AND b.payment_deadline < ?   -- Határidő az ablak vége előtt
            AND b.payment_due_reminder_sent_at IS NULL
    `;
    const [bookingsToRemind] = await connection.execute(query, [
        reminderWindowStartForDeadline.toISOString().slice(0, 19).replace('T', ' '),
        reminderWindowEndForDeadline.toISOString().slice(0, 19).replace('T', ' ')
    ]);

    if (bookingsToRemind.length === 0) {
        console.log('[Scheduler] Nincs foglalás, amihez fizetési határidő emlékeztetőt kellene küldeni.');
        return;
    }
    console.log(`[Scheduler] ${bookingsToRemind.length} foglaláshoz küldünk fizetési határidő emlékeztetőt.`);

    for (const booking of bookingsToRemind) {
        const userName = booking.user_fullname || booking.user_username || 'Felhasználó';
        const paymentLink = `${process.env.APP_BASE_URL || 'http://localhost:' + (process.env.PORT || 3000)}/profil`; // Profil oldalra irányítjuk

        const mailOptions = {
            to: booking.user_email,
            subject: `Emlékeztető: Közelgő fizetési határidő (Foglalás ID: ${booking.booking_id}) - ELTE Sport`,
            text: `Kedves ${userName}!\n\nEz egy emlékeztető, hogy a(z) ${booking.booking_id} azonosítójú foglalásának fizetési határideje hamarosan lejár: ${formatServerDateTime(booking.payment_deadline)}.\n\nA foglalás részletei:\nLétesítmény: ${booking.facility_name}\nPálya/Terem: ${booking.resource_name}\nKezdés: ${formatServerDateTime(booking.start_time)}\n\nKérjük, fizesse ki a foglalást a profil oldalán a határidő lejárta előtt: ${paymentLink}\n\nÜdvözlettel,\nAz ELTE Sport Csapata`,
            html: `<p>Kedves ${userName}!</p><p>Ez egy emlékeztető, hogy a(z) <strong>${booking.booking_id}</strong> azonosítójú foglalásának fizetési határideje hamarosan lejár: <strong>${formatServerDateTime(booking.payment_deadline)}</strong>.</p><p>A foglalás részletei:</p><ul><li><strong>Létesítmény:</strong> ${booking.facility_name}</li><li><strong>Pálya/Terem:</strong> ${booking.resource_name}</li><li><strong>Kezdés:</strong> ${formatServerDateTime(booking.start_time)}</li></ul><p>Kérjük, fizesse ki a foglalást a profil oldalán a határidő lejárta előtt: <a href="${paymentLink}">Profilom és Foglalásaim</a></p><p>Üdvözlettel,<br>Az ELTE Sport Csapata</p>`
        };
        try {
            const emailResult = await sendDevelopmentEmail(mailOptions);
            if (emailResult.success) {
                await connection.execute('UPDATE bookings SET payment_due_reminder_sent_at = NOW() WHERE id = ?', [booking.booking_id]);
                console.log(`[Scheduler] Fizetési határidő emlékeztető elküldve: ${booking.user_email}, Foglalás ID: ${booking.booking_id}`);
            }
        } catch (emailError) {
            console.error(`[Scheduler] Hiba a fizetési határidő emlékeztető küldésekor (ID: ${booking.booking_id}):`, emailError);
        }
    }
}

/**
 * Fő ütemezett feladat, ami mindkét típusú emlékeztetőt ellenőrzi.
 */
async function runReminderChecks() {
    console.log('[Scheduler] Emlékeztető ellenőrzési ciklus elindult...', new Date().toISOString());
    let connection;
    try {
        connection = await pool.getConnection();
        await sendUpcomingBookingReminders(connection);
        await sendPaymentDeadlineReminders(connection);
    } catch (error) {
        console.error('[Scheduler] Általános hiba az emlékeztető ellenőrzési ciklusban:', error);
    } finally {
        if (connection) {
            try { await connection.release(); }
            catch (e) { console.error("[Scheduler] Hiba az adatbázis kapcsolat felszabadításakor a fő ciklusban:", e); }
        }
        console.log('[Scheduler] Emlékeztető ellenőrzési ciklus befejeződött.', new Date().toISOString());
    }
}

/**
 * Elindítja a foglalás emlékeztető ütemezőt.
 */
function startReminderScheduler() {
    const cronExpression = process.env.REMINDER_CRON_EXPRESSION || '0 * * * *'; // Alapértelmezetten óránként
    
    if (cron.validate(cronExpression)) {
        console.log(`[Scheduler] Foglalás emlékeztető ütemező beállítva: ${cronExpression}`);
        cron.schedule(cronExpression, runReminderChecks, {
            scheduled: true,
            timezone: "Europe/Budapest"
        });
    } else {
        console.error(`[Scheduler] Érvénytelen cron kifejezés: ${cronExpression}. Az ütemező nem indul el.`);
    }

    if (process.env.NODE_ENV === 'development' && process.env.RUN_REMINDER_ON_STARTUP === 'true') {
        console.log('[Scheduler] Fejlesztői mód: Azonnali emlékeztető ellenőrzés indítása...');
        setTimeout(() => { runReminderChecks(); }, 3000); // Kis késleltetés
    }
}

module.exports = {
    startReminderScheduler,
    runReminderChecks // Manuális futtatáshoz, teszteléshez
};
