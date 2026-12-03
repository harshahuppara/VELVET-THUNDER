import db from '../db.js';

/**
 * Writes an immutable audit log entry for compliance & governance tracking.
 * Used across Patient, Doctor, Caregiver, and Admin workflows.
 */
export function recordAudit({ eventType, clinicName = 'Shivamogga Care Clinic', actorName, actorRole, details, status = 'Success' }) {
  const timestamp = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT INTO audit_logs (timestamp, event_type, clinic_name, actor_name, actor_role, details, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const info = stmt.run(timestamp, eventType, clinicName, actorName, actorRole, details, status);
  return {
    id: info.lastInsertRowid,
    timestamp,
    event_type: eventType,
    clinic_name: clinicName,
    actor_name: actorName,
    actor_role: actorRole,
    details,
    status,
  };
}

export function queryAuditLogs({ eventType = 'All', clinic = 'All' } = {}) {
  let sql = 'SELECT * FROM audit_logs WHERE 1=1';
  const params = [];
  if (eventType && eventType !== 'All') {
    sql += ' AND event_type = ?';
    params.push(eventType);
  }
  if (clinic && clinic !== 'All') {
    sql += ' AND clinic_name = ?';
    params.push(clinic);
  }
  sql += ' ORDER BY id DESC LIMIT 100';
  return db.prepare(sql).all(...params);
}
