// utils/businessHours.js

const BUSINESS_HOURS = [
    { daysOfWeek: [1, 2, 3, 4, 5], startTime: '07:00', endTime: '22:00' }, // H-P
    { daysOfWeek: [6, 0], startTime: '08:00', endTime: '20:00' }  // Szo-V
];

/**
 * Ellenőrzi, hogy egy adott időintervallum beleesik-e a megadott üzleti órákba.
 * @param {Date} startTime A kezdési időpont Date objektuma.
 * @param {Date} endTime A végzési időpont Date objektuma.
 * @param {Array} businessHoursConfig Az üzleti órák konfigurációs tömbje.
 * @returns {boolean} Igaz, ha az intervallum teljesen az üzleti órákon belül van, egyébként hamis.
 */
function isWithinBusinessHours(startTime, endTime, businessHoursConfig) {
    // A függvény törzse változatlan marad...
    if (!(startTime instanceof Date) || !(endTime instanceof Date) || isNaN(startTime.getTime()) || isNaN(endTime.getTime())) {
        console.warn("isWithinBusinessHours: Érvénytelen dátum objektumok.", { startTime, endTime });
        return false;
    }
    const startDay = startTime.getDay();
    const startMinutes = startTime.getHours() * 60 + startTime.getMinutes();
    const endMinutes = endTime.getHours() * 60 + endTime.getMinutes();
    const endDay = (endMinutes < startMinutes) ? (startDay + 1) % 7 : startDay;
    if (startDay !== endDay) { console.warn("Több napos foglalás üzleti óra ellenőrzése nincs implementálva."); }
    const applicableRule = businessHoursConfig.find(rule => rule.daysOfWeek.includes(startDay));
    if (!applicableRule) { console.log(`Nincs üzleti óra definiálva a(z) ${startDay} napra.`); return false; }
    const businessStartMinutes = parseInt(applicableRule.startTime.split(':')[0]) * 60 + parseInt(applicableRule.startTime.split(':')[1]);
    const businessEndMinutes = parseInt(applicableRule.endTime.split(':')[0]) * 60 + parseInt(applicableRule.endTime.split(':')[1]);
    const isOk = startMinutes >= businessStartMinutes && endMinutes <= businessEndMinutes && startMinutes < endMinutes;
    // Logolás csak ha hiba van
    // if (!isOk) { console.log("Időpont üzleti órán kívül:", { start: startTime.toISOString(), end: endTime.toISOString(), rule: applicableRule }); }
    return isOk;
}

// IDE ILLSZD BE EZT A FÜGGVÉNYT
function generateTimeSlots(startTime, endTime, intervalMinutes) {
    const slots = [];
    let [startHour, startMinute] = startTime.split(':').map(Number);
    const [endHour, endMinute] = endTime.split(':').map(Number);

    const date = new Date();
    date.setHours(startHour, startMinute, 0, 0);

    const endDate = new Date();
    endDate.setHours(endHour, endMinute, 0, 0);

    let iterations = 0;
    while (date < endDate && iterations < 100) {
        const hour = date.getHours();
        const minute = date.getMinutes();
        // Csak 22:00-ig generálunk slotokat, ha a végidő 22:30
        if (hour > 22 || (hour === 22 && minute >= 30)) break;
        const slotStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
        slots.push(slotStr);
        date.setMinutes(date.getMinutes() + intervalMinutes);
        iterations++;
    }
    return slots;
}


// Exportálás
module.exports = {
    BUSINESS_HOURS,
    generateTimeSlots,
    isWithinBusinessHours
};