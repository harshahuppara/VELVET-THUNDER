import express from 'express';
import db, { hashPassword } from '../db.js';
import { evaluatePatientClinicalState } from '../services/clinicalRules.js';
import { recordAudit } from '../services/auditService.js';
import { validateSubmittedLabVerification } from '../services/securityGuard.js';
import {
  requireRole,
  encryptField,
  decryptField,
  maskPatientCode,
  sanitizePatient,
  sanitizeDoctor,
} from '../services/securityService.js';

const router = express.Router();

// All Doctor Dashboard routes require verified Doctor authentication
router.use(requireRole('doctor'));

function getAssignedPatient(req, res, patientId) {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found' });
    return null;
  }
  if (patient.assigned_doctor_id !== req.auth.id) {
    res.status(403).json({
      error: 'Access denied: this patient is not assigned to your care or has not consented to a transfer.',
    });
    return null;
  }
  return patient;
}

// List verified peer clinicians & clinics for specialist transfer dropdown (passwords stripped)
router.get('/clinicians', (_req, res) => {
  const doctors = db.prepare('SELECT * FROM doctors ORDER BY id ASC').all().map(sanitizeDoctor);
  const clinics = db.prepare('SELECT * FROM clinics ORDER BY id ASC').all();
  res.json({ doctors, clinics });
});

// Exception-Only Triage Queue (strictly scoped to patients assigned to authenticated doctor)
router.get('/triage', (req, res) => {
  const filter = req.query.filter || 'All';
  const includeStable = req.query.includeStable === '1';
  const patients = db
    .prepare('SELECT * FROM patients WHERE assigned_doctor_id = ? ORDER BY id ASC')
    .all(req.auth.id);

  const evaluated = patients.map((p) => {
    if (!p.doctor_consent) {
      return {
        ...sanitizePatient(p),
        triageCategory: 'Restricted',
        exceptions: [],
        triageSummary: 'Patient restricted doctor clinical access',
        overdueDays: 0,
        pendingReportsCount: 0,
        latestValues: {},
      };
    }
    const clinical = evaluatePatientClinicalState(p);
    return {
      ...sanitizePatient(p),
      triageCategory: clinical.triageCategory,
      exceptions: clinical.exceptions,
      triageSummary: clinical.triageSummary,
      overdueDays: clinical.overdueDays,
      pendingReportsCount: clinical.pendingReportsCount,
      latestValues: clinical.latestValues,
    };
  });

  const exceptionsOnly = includeStable
    ? evaluated
    : evaluated.filter((p) => p.exceptions.length > 0 || p.pendingReportsCount > 0 || p.diagnosis_confirmed === 0);

  const filtered =
    filter === 'All'
      ? exceptionsOnly
      : exceptionsOnly.filter((p) => p.exceptions.includes(filter));

  const counts = {
    All: exceptionsOnly.length,
    Rising: exceptionsOnly.filter((p) => p.exceptions.includes('Rising')).length,
    Abnormal: exceptionsOnly.filter((p) => p.exceptions.includes('Abnormal')).length,
    Overdue: exceptionsOnly.filter((p) => p.exceptions.includes('Overdue')).length,
    PendingVerifications: evaluated.reduce((s, p) => s + p.pendingReportsCount, 0),
  };

  res.json({ queue: filtered, counts });
});

// 15-Second Pre-Consult Clinical Brief (checks assignment + patient doctor_consent)
router.get('/patients/:id/brief', (req, res) => {
  const patient = getAssignedPatient(req, res, req.params.id);
  if (!patient) return;

  if (!patient.doctor_consent) {
    return res.json({
      consentRestricted: true,
      patient: sanitizePatient(patient),
      clinical: null,
      instructions: [],
      transfers: [],
      overrides: [],
    });
  }

  const clinical = evaluatePatientClinicalState(patient);
  const instructions = db
    .prepare('SELECT * FROM doctor_instructions WHERE patient_id = ? ORDER BY id DESC')
    .all(patient.id);
  const transfers = db
    .prepare(
      `SELECT t.*, d2.name as to_doctor_name, d2.specialty as to_specialty, d2.clinic_name as to_clinic
       FROM doctor_transfers t
       JOIN doctors d2 ON t.to_doctor_id = d2.id
       WHERE t.patient_id = ?
       ORDER BY t.id DESC`
    )
    .all(patient.id)
    .map((t) => ({ ...t, clinical_note: decryptField(t.clinical_note) }));
  const overrides = db
    .prepare('SELECT * FROM tier2_overrides WHERE patient_id = ? ORDER BY id DESC')
    .all(patient.id);
  const prescriptions = db
    .prepare('SELECT * FROM prescriptions WHERE patient_id = ? ORDER BY id DESC')
    .all(patient.id)
    .map((rx) => ({ ...rx, medications: JSON.parse(decryptField(rx.medications_json) || '[]') }));

  res.json({
    consentRestricted: false,
    patient: sanitizePatient(patient),
    clinical,
    instructions,
    transfers,
    overrides,
    prescriptions,
  });
});

// Doctor verifies a handwritten prescription marked Pending Verification
router.patch('/prescriptions/:rxId/verify', (req, res) => {
  const rx = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(req.params.rxId);
  if (!rx) return res.status(404).json({ error: 'Prescription not found' });

  const patient = getAssignedPatient(req, res, rx.patient_id);
  if (!patient) return;

  const { medications } = req.body;
  const medsPlain = medications ? JSON.stringify(medications) : decryptField(rx.medications_json);
  db.prepare(`UPDATE prescriptions SET verification_status = 'Verified', medications_json = ? WHERE id = ?`).run(
    encryptField(medsPlain),
    rx.id
  );

  recordAudit({
    eventType: 'Report Verification',
    clinicName: patient.clinic_name,
    actorName: req.auth.name,
    actorRole: 'Doctor',
    details: `Verified handwritten prescription ${rx.file_name} for ${maskPatientCode(patient.patient_code)}`,
  });

  res.json({ id: rx.id, verification_status: 'Verified' });
});

// Add Walk-in / Elderly Patient from Dashboard with instant invite code
router.post('/patients', (req, res) => {
  const { name, age, gender, phone, diagnosis_mode, diagnosis_label, caregiver_name } = req.body;
  if (!name) return res.status(400).json({ error: 'Patient name is required' });

  const doc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(req.auth.id);
  const count = db.prepare('SELECT COUNT(*) as c FROM patients').get().c;
  const code = `P${10460 + count + 1}`;
  const inviteCode = `INV-${10460 + count + 1}`;
  const isUnknown = diagnosis_mode === 'unknown';
  const now = new Date().toISOString();

  const info = db
    .prepare(
      `INSERT INTO patients (
        patient_code, name, email, password_hash, age, gender, phone, diagnosis_mode, diagnosis_label, diagnosis_confirmed,
        assigned_doctor_id, clinic_name, caregiver_name, caregiver_relation, caregiver_consent,
        caregiver_consent_date, caregiver_token, invite_code, invite_claimed, last_visit_date,
        next_followup_date, adherence_pct, preferred_lang, doctor_consent, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(
      code,
      name,
      `${code.toLowerCase()}@patient.in`,
      hashPassword('CareSuite@2026'),
      Number(age || 60),
      gender || 'Male',
      phone || '',
      isUnknown ? 'unknown' : 'known',
      isUnknown ? 'Unsure / Not Diagnosed Yet' : diagnosis_label || 'T2DM, Hypertension',
      isUnknown ? 0 : 1,
      doc?.id || req.auth.id,
      doc?.clinic_name || 'Shivamogga Care Clinic',
      caregiver_name || 'Family Caregiver',
      'Family',
      1,
      now.slice(0, 10),
      `CARE-${code}`,
      inviteCode,
      0,
      now.slice(0, 10),
      '2026-12-20',
      85,
      'EN',
      now
    );

  const created = sanitizePatient(db.prepare('SELECT * FROM patients WHERE id = ?').get(info.lastInsertRowid), {
    includeOwnerTokens: true,
  });
  res.status(201).json({ patient: created, inviteCode });
});

// Confirm Official Diagnosis for Unknown Diagnosis Mode patients
router.patch('/patients/:id/confirm-diagnosis', (req, res) => {
  const patient = getAssignedPatient(req, res, req.params.id);
  if (!patient) return;

  const { diagnosis_label } = req.body;
  db.prepare(
    `UPDATE patients SET diagnosis_mode = 'known', diagnosis_label = ?, diagnosis_confirmed = 1 WHERE id = ?`
  ).run(diagnosis_label || 'T2DM', patient.id);

  recordAudit({
    eventType: 'Diagnosis Confirmed',
    clinicName: patient.clinic_name,
    actorName: req.auth.name,
    actorRole: 'Doctor',
    details: `Confirmed official diagnosis for ${maskPatientCode(patient.patient_code)}`,
  });

  res.json(sanitizePatient(db.prepare('SELECT * FROM patients WHERE id = ?').get(patient.id)));
});

// Clinical Review & Final Doctor Approval of a Lab Report
function handleDoctorReportApproval(req, res) {
  const report = db.prepare('SELECT * FROM lab_reports WHERE id = ?').get(req.params.reportId);
  if (!report) return res.status(404).json({ error: 'Report not found' });

  const patient = getAssignedPatient(req, res, report.patient_id);
  if (!patient) return;
  if (!patient.doctor_consent) {
    return res.status(403).json({ error: 'Doctor clinical access is restricted by patient consent settings.' });
  }
  if (report.doctor_approval_status === 'Doctor Approved') {
    return res.status(409).json({ error: 'Duplicate approval rejected: this report is already Doctor Approved.' });
  }

  const { biomarkers, decisions } = req.body || {};
  const nowIso = new Date().toISOString();
  let storedComparison = null;
  try {
    if (report.comparison_summary_json) {
      storedComparison = JSON.parse(decryptField(report.comparison_summary_json));
    }
  } catch {
    storedComparison = null;
  }

  const inputBio = biomarkers || (!decisions ? JSON.parse(decryptField(report.biomarkers_json) || '[]') : null);
  const check = validateSubmittedLabVerification({
    decisions,
    biomarkers: inputBio,
    storedComparison,
    actorName: req.auth.name,
    nowIso,
  });
  if (!check.valid) {
    return res.status(422).json({ error: check.reason });
  }

  const approvedBio = check.biomarkers;
  const updatedCompEnc = check.updatedComparison
    ? encryptField(JSON.stringify(check.updatedComparison))
    : report.comparison_summary_json;

  db.prepare(
    `UPDATE lab_reports
     SET verification_status = 'Verified', biomarkers_json = ?, comparison_summary_json = ?,
         doctor_approval_status = 'Doctor Approved', doctor_approved_by = ?, doctor_approved_at = ?
     WHERE id = ?`
  ).run(
    encryptField(JSON.stringify(approvedBio)),
    updatedCompEnc,
    req.auth.name,
    nowIso,
    report.id
  );

  db.prepare(
    `INSERT INTO lab_verification_events (report_id, patient_id, actor_role, actor_id, actor_name, action, summary_json, created_at)
     VALUES (?, ?, 'doctor', ?, ?, 'doctor_approved', ?, ?)`
  ).run(
    report.id,
    patient.id,
    req.auth.id,
    req.auth.name,
    encryptField(JSON.stringify({ approved_count: approvedBio.length })),
    nowIso
  );

  const clinical = evaluatePatientClinicalState(patient);
  const firstBio = approvedBio[0];
  recordAudit({
    eventType: 'Report Verification',
    clinicName: patient.clinic_name,
    actorName: req.auth.name,
    actorRole: 'Doctor',
    details: `Doctor approved lab report (${firstBio ? `${firstBio.name}: ${firstBio.value}${firstBio.unit}` : report.file_name}) for ${maskPatientCode(patient.patient_code)}`,
  });

  res.json({
    id: report.id,
    verification_status: 'Verified',
    doctor_approval_status: 'Doctor Approved',
    doctor_approved_by: req.auth.name,
    doctor_approved_at: nowIso,
    clinicalEvaluation: {
      triggeredRule: clinical.triggeredRule,
      triageCategory: clinical.triageCategory,
      exceptions: clinical.exceptions,
    },
  });
}

router.patch('/reports/:reportId/verify', handleDoctorReportApproval);
router.post('/reports/:reportId/approve', handleDoctorReportApproval);

// 1-Click Approved Next Actions pushed to Patient & Caregiver
router.post('/patients/:id/actions', (req, res) => {
  const patient = getAssignedPatient(req, res, req.params.id);
  if (!patient) return;

  const { presets = [], customNote, dueDate } = req.body;
  const items = [...presets];
  if (customNote && customNote.trim()) {
    items.push({ title: customNote.trim(), category: 'medication' });
  }

  const insert = db.prepare(
    `INSERT INTO doctor_instructions (patient_id, doctor_id, title, category, due_date, completed, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  );
  const now = new Date().toISOString();
  for (const item of items) {
    insert.run(patient.id, req.auth.id, item.title, item.category || 'lab', dueDate || '2026-12-15', now);
  }

  if (dueDate) {
    db.prepare('UPDATE patients SET next_followup_date = ? WHERE id = ?').run(dueDate, patient.id);
  }

  res.status(201).json({ added: items.length });
});

// Tier 2 Patient-Specific Rule Overrides
router.post('/patients/:id/overrides', (req, res) => {
  const patient = getAssignedPatient(req, res, req.params.id);
  if (!patient) return;

  const { parameter_key, custom_target_max, custom_target_display, reason } = req.body;
  const tier1 = db
    .prepare('SELECT * FROM tier1_rules WHERE is_current = 1 AND parameter_key = ?')
    .get(parameter_key);

  if (!tier1) return res.status(400).json({ error: 'Unknown Tier 1 clinical parameter' });

  const existing = db
    .prepare('SELECT id FROM tier2_overrides WHERE patient_id = ? AND parameter_key = ?')
    .get(patient.id, parameter_key);

  const now = new Date().toISOString();
  if (existing) {
    db.prepare(
      `UPDATE tier2_overrides SET custom_target_max = ?, custom_target_display = ?, reason = ?, updated_at = ? WHERE id = ?`
    ).run(Number(custom_target_max), custom_target_display, reason || 'Individualized clinical target', now, existing.id);
  } else {
    db.prepare(
      `INSERT INTO tier2_overrides (
        patient_id, doctor_id, parameter_key, parameter_label, tier1_baseline,
        custom_target_max, custom_target_display, reason, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      patient.id,
      req.auth.id,
      parameter_key,
      tier1.parameter_label,
      tier1.target_display,
      Number(custom_target_max),
      custom_target_display,
      reason || 'Individualized clinical target',
      now
    );
  }

  recordAudit({
    eventType: 'Tier 2 Rule Override',
    clinicName: patient.clinic_name,
    actorName: req.auth.name,
    actorRole: 'Doctor',
    details: `${tier1.parameter_label} target updated to ${custom_target_display} for ${maskPatientCode(patient.patient_code)} (Tier 1: ${tier1.target_display})`,
  });

  res.status(201).json({ ok: true });
});

// Initiate Consented Doctor-to-Doctor Transfer
router.post('/patients/:id/transfer', (req, res) => {
  const patient = getAssignedPatient(req, res, req.params.id);
  if (!patient) return;

  const { to_doctor_id, clinical_note, reason } = req.body;
  const toDoc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(to_doctor_id);
  if (!toDoc || toDoc.status !== 'Approved') {
    return res.status(400).json({ error: 'Receiving doctor must be verified & approved' });
  }

  const info = db
    .prepare(
      `INSERT INTO doctor_transfers (
        patient_id, from_doctor_id, to_doctor_id, clinical_note, reason, status, created_at
      ) VALUES (?, ?, ?, ?, ?, 'Awaiting Patient Consent', ?)`
    )
    .run(
      patient.id,
      req.auth.id,
      to_doctor_id,
      encryptField(clinical_note || 'Specialist consult requested'),
      reason || 'Specialist Handoff',
      new Date().toISOString()
    );

  recordAudit({
    eventType: 'Doctor-to-Doctor Transfer',
    clinicName: toDoc.clinic_name,
    actorName: req.auth.name,
    actorRole: 'Doctor',
    details: `Transfer initiated to ${toDoc.name} (${toDoc.specialty}) for ${maskPatientCode(patient.patient_code)} — awaiting consent`,
  });

  res.status(201).json({ id: info.lastInsertRowid, status: 'Awaiting Patient Consent' });
});

export default router;
