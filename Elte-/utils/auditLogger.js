const pool = require('../config/db');

/**
 * Audit log beszúrása az adatbázisba.
 * @param {Object} params
 * @param {number|null} params.userId - A műveletet végző felhasználó ID-ja (vagy null)
 * @param {string|null} params.ip - A kérés IP címe (vagy null)
 * @param {string} params.actionType - Művelet típusa (pl. USER_LOGIN_SUCCESS)
 * @param {string|null} params.targetType - Érintett entitás típusa (pl. user, booking)
 * @param {string|number|null} params.targetId - Érintett entitás azonosítója
 * @param {Object|null} params.details - Opcionális részletek (JSON)
 */
async function auditLog({ userId, ip, actionType, targetType, targetId, details }) {
  await pool.execute(
    `INSERT INTO audit_logs (user_id, ip_address, action_type, target_entity_type, target_entity_id, details)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      userId || null,
      ip || null,
      actionType,
      targetType || null,
      targetId != null ? String(targetId) : null,
      details ? JSON.stringify(details) : null
    ]
  );
}

module.exports = { auditLog }; 