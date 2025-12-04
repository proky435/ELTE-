const pool = require('../config/db');

exports.get = async (key) => {
  const [rows] = await pool.execute('SELECT value FROM system_settings WHERE `key` = ?', [key]);
  return rows.length ? rows[0].value : null;
};

exports.set = async (key, value, description = null) => {
  await pool.execute(
    'INSERT INTO system_settings (`key`, `value`, `description`) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `description` = VALUES(`description`)',
    [key, value, description]
  );
};

exports.getMany = async (keys) => {
  if (!keys.length) return {};
  const [rows] = await pool.query('SELECT `key`, `value` FROM system_settings WHERE `key` IN (?)', [keys]);
  const result = {};
  rows.forEach(row => { result[row.key] = row.value; });
  return result;
}; 