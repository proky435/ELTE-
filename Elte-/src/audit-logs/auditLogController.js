const pool = require('../../config/db');

exports.listAuditLogs = async (req, res, next) => {
  const { action, user, entity, from, to } = req.query;
  let sql = 'SELECT al.*, u.username FROM audit_logs al LEFT JOIN users u ON al.user_id = u.id WHERE 1=1';
  const params = [];
  if (action) { sql += ' AND al.action_type = ?'; params.push(action); }
  if (user) { sql += ' AND al.user_id = ?'; params.push(user); }
  if (entity) { sql += ' AND al.target_entity_type = ?'; params.push(entity); }
  if (from) { sql += ' AND al.timestamp >= ?'; params.push(from); }
  if (to) { sql += ' AND al.timestamp <= ?'; params.push(to); }
  sql += ' ORDER BY al.timestamp DESC LIMIT 200';
  const [logs] = await pool.execute(sql, params);
  res.render('admin/audit_logs', { logs, filters: req.query });
}; 