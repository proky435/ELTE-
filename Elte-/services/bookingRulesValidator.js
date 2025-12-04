const systemSettings = require('./systemSettingsService');

/**
 * Ellenőrzi a foglalási szabályokat (max_days, min_notice) a megadott kezdőidőpontra.
 * @param {Date} startTime - A foglalás kezdőideje (Date objektum)
 * @param {Date} [now=new Date()] - Az aktuális idő (alapértelmezett: most)
 * @returns {Promise<string[]>} - Hibák tömbje (ha üres, nincs hiba)
 */
exports.validateBookingRules = async function(startTime, now = new Date()) {
  const errors = [];
  const maxDays = parseInt(await systemSettings.get('booking_max_days')) || 30;
  const minNotice = parseInt(await systemSettings.get('booking_min_notice')) || 2;

  // Max. foglalható napok előre
  const maxDate = new Date(now);
  maxDate.setDate(now.getDate() + maxDays);
  if (startTime > maxDate) {
    errors.push(`Legfeljebb ${maxDays} napra előre lehet foglalni!`);
  }

  // Minimum előzetes idő
  const minNoticeDate = new Date(now.getTime() + minNotice * 60 * 60 * 1000);
  if (startTime < minNoticeDate) {
    errors.push(`A foglalás kezdete legalább ${minNotice} órával a mostani idő után lehet!`);
  }

  return errors;
}; 