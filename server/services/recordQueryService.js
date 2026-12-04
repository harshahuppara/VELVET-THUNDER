import db from '../db.js';
import { decryptField } from './securityService.js';

function safeParseJson(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

/**
 * Returns distinct YYYY-MM-DD dates where a patient has recorded clinical activity
 * (lab reports, home vitals, prescriptions, or consultations), newest first.
 */
export function listPatientRecordDates(patientId) {
  const pid = Number(patientId);
  const rows = db
    .prepare(
      `SELECT DISTINCT dt FROM (
        SELECT report_date AS dt FROM lab_reports WHERE patient_id = ?
        UNION
        SELECT log_date AS dt FROM vitals_logs WHERE patient_id = ?
        UNION
        SELECT rx_date AS dt FROM prescriptions WHERE patient_id = ?
        UNION
        SELECT appointment_date AS dt FROM consultations WHERE patient_id = ?
      )
      WHERE dt IS NOT NULL AND dt != ''
      ORDER BY dt DESC
      LIMIT 40`
    )
    .all(pid, pid, pid, pid);

  return rows.map((r) => r.dt);
}

/**
 * Fetches every lab report, vital reading, prescription, consultation, and instruction
 * recorded on a specific date (YYYY-MM-DD). Respects summaryOnly consent restrictions.
 */
export function getPatientRecordsByDate(patientId, dateStr, { summaryOnly = false } = {}) {
  const cleanDate = String(dateStr || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { valid: false, error: 'Invalid date format. Expected YYYY-MM-DD.' };
  }

  if (summaryOnly) {
    return {
      valid: true,
      date: cleanDate,
      summaryOnlyRestricted: true,
      reports: [],
      vitals: [],
      prescriptions: [],
      consultations: [],
      instructions: [],
    };
  }

  const pid = Number(patientId);

  const reports = db
    .prepare('SELECT * FROM lab_reports WHERE patient_id = ? AND report_date = ? ORDER BY id DESC')
    .all(pid, cleanDate)
    .map((r) => ({
      id: r.id,
      file_name: r.file_name,
      file_url: r.file_url,
      report_date: r.report_date,
      uploaded_by_role: r.uploaded_by_role,
      verification_status: r.verification_status,
      doctor_approval_status: r.doctor_approval_status,
      human_verified_by: r.human_verified_by,
      doctor_approved_by: r.doctor_approved_by,
      avg_confidence: r.avg_confidence,
      notes: r.notes,
      biomarkers: safeParseJson(decryptField(r.biomarkers_json), []),
    }));

  const vitals = db
    .prepare('SELECT * FROM vitals_logs WHERE patient_id = ? AND log_date = ? ORDER BY id DESC')
    .all(pid, cleanDate);

  const prescriptions = db
    .prepare('SELECT * FROM prescriptions WHERE patient_id = ? AND rx_date = ? ORDER BY id DESC')
    .all(pid, cleanDate)
    .map((rx) => ({
      id: rx.id,
      file_name: rx.file_name,
      file_url: rx.file_url,
      rx_date: rx.rx_date,
      uploaded_by_role: rx.uploaded_by_role,
      verification_status: rx.verification_status,
      avg_confidence: rx.avg_confidence,
      notes: rx.notes,
      medications: safeParseJson(decryptField(rx.medications_json), []),
    }));

  const consultations = db
    .prepare(
      `SELECT c.*, d.name AS doctor_name, d.specialty AS doctor_specialty
       FROM consultations c
       JOIN doctors d ON c.doctor_id = d.id
       WHERE c.patient_id = ? AND c.appointment_date = ?
       ORDER BY c.id DESC`
    )
    .all(pid, cleanDate);

  const instructions = db
    .prepare(
      `SELECT * FROM doctor_instructions
       WHERE patient_id = ? AND (substr(created_at, 1, 10) = ? OR due_date = ?)
       ORDER BY id DESC`
    )
    .all(pid, cleanDate, cleanDate);

  return {
    valid: true,
    date: cleanDate,
    summaryOnlyRestricted: false,
    reports,
    vitals,
    prescriptions,
    consultations,
    instructions,
  };
}
