import express from 'express';
import multer from 'multer';
import path from 'node:path';
import db, { uploadsDir } from '../db.js';
import { extractLabReport, buildBeforeVisitPrep } from '../services/aiExtractor.js';
import { evaluatePatientClinicalState } from '../services/clinicalRules.js';
import { recordAudit } from '../services/auditService.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}_${safeName}`);
  },
});
const upload = multer({ storage });

// List patients for quick demo switch / selection
router.get('/list', (_req, res) => {
  const patients = db
    .prepare('SELECT id, patient_code, name, age, gender, diagnosis_mode, diagnosis_label, invite_code, caregiver_consent FROM patients ORDER BY id ASC')
    .all();
  res.json(patients);
});

// Full patient dashboard state
router.get('/:id/dashboard', (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const clinical = evaluatePatientClinicalState(patient);
  const instructions = db
    .prepare('SELECT * FROM doctor_instructions WHERE patient_id = ? ORDER BY id DESC')
    .all(patient.id);
  const transfers = db
    .prepare(
      `SELECT t.*, d1.name as from_doctor_name, d2.name as to_doctor_name, d2.specialty as to_specialty, d2.clinic_name as to_clinic
       FROM doctor_transfers t
       JOIN doctors d1 ON t.from_doctor_id = d1.id
       JOIN doctors d2 ON t.to_doctor_id = d2.id
       WHERE t.patient_id = ?
       ORDER BY t.id DESC`
    )
    .all(patient.id);

  const doctor = db
    .prepare('SELECT id, name, qualification, specialty, clinic_name FROM doctors WHERE id = ?')
    .get(patient.assigned_doctor_id);

  const lang = req.query.lang || patient.preferred_lang || 'EN';
  const prepSheet = buildBeforeVisitPrep({ latestValues: clinical.latestValues, lang });

  res.json({
    patient,
    doctor,
    clinical,
    instructions,
    transfers,
    prepSheet,
  });
});

// Inclusive Onboarding: self-signup or claim doctor invite code
router.post('/onboard', (req, res) => {
  const { mode, inviteCode, name, age, gender, phone, diagnosisMode, diagnosisLabel, caregiverName } = req.body;

  if (mode === 'claim' && inviteCode) {
    const existing = db
      .prepare('SELECT * FROM patients WHERE UPPER(invite_code) = UPPER(?)')
      .get(inviteCode.trim());
    if (!existing) {
      return res.status(404).json({ error: 'Invite code not found. Try INV-10456 or ask your clinic.' });
    }
    db.prepare('UPDATE patients SET invite_claimed = 1 WHERE id = ?').run(existing.id);
    recordAudit({
      eventType: 'Caregiver Consent',
      clinicName: existing.clinic_name,
      actorName: existing.name,
      actorRole: 'Patient',
      details: `Claimed clinic invite link (${existing.invite_code})`,
    });
    return res.json({ patient: db.prepare('SELECT * FROM patients WHERE id = ?').get(existing.id), claimed: true });
  }

  if (!name) return res.status(400).json({ error: 'Patient name is required' });

  const count = db.prepare('SELECT COUNT(*) as c FROM patients').get().c;
  const code = `P${10460 + count + 1}`;
  const inv = `INV-${10460 + count + 1}`;
  const isUnknown = diagnosisMode === 'unknown';
  const label = isUnknown ? 'Unsure / Not Diagnosed Yet' : diagnosisLabel || 'T2DM';
  const now = new Date().toISOString();

  const info = db
    .prepare(
      `INSERT INTO patients (
        patient_code, name, age, gender, phone, diagnosis_mode, diagnosis_label, diagnosis_confirmed,
        assigned_doctor_id, clinic_name, caregiver_name, caregiver_relation, caregiver_consent,
        caregiver_consent_date, caregiver_token, invite_code, invite_claimed, last_visit_date,
        next_followup_date, adherence_pct, preferred_lang, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      code,
      name,
      Number(age || 45),
      gender || 'Other',
      phone || '+91-90000-00000',
      isUnknown ? 'unknown' : 'known',
      label,
      isUnknown ? 0 : 1,
      1,
      'Shivamogga Care Clinic',
      caregiverName || 'Family Caregiver',
      'Family',
      1,
      now.slice(0, 10),
      `CARE-${code}`,
      inv,
      1,
      now.slice(0, 10),
      '2026-12-28',
      90,
      'EN',
      now
    );

  const created = db.prepare('SELECT * FROM patients WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ patient: created, claimed: false });
});

// Upload lab PDF/photo and run Gemini AI extraction
router.post('/:id/reports/extract', upload.single('file'), async (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const file = req.file;
  const fileName = file ? file.originalname : req.body.sampleName || 'Uploaded_Lab_Slip.png';
  const fileUrl = file ? `/uploads/${file.filename}` : '/uploads/sample_lab_rishith.svg';
  const filePath = file ? file.path : path.join(uploadsDir, 'sample_lab_rishith.svg');

  const extracted = await extractLabReport({
    filePath,
    mimeType: file?.mimetype,
    fileName,
    manualHints: {
      hba1c: req.body.hba1c,
      fasting_glucose: req.body.fasting_glucose,
      pp_glucose: req.body.pp_glucose,
      ldl: req.body.ldl,
    },
  });

  const hasLowConf = extracted.biomarkers.some((b) => b.confidence < 0.9);
  const info = db
    .prepare(
      `INSERT INTO lab_reports (
        patient_id, file_name, file_url, report_date, uploaded_by_role,
        verification_status, avg_confidence, biomarkers_json, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      patient.id,
      fileName,
      fileUrl,
      extracted.report_date,
      req.body.uploadedByRole || 'patient',
      hasLowConf ? 'Needs Review' : 'Pending Verification',
      extracted.avg_confidence,
      JSON.stringify(extracted.biomarkers),
      `Extracted via ${extracted.engine}`,
      new Date().toISOString()
    );

  res.status(201).json({
    reportId: info.lastInsertRowid,
    fileName,
    fileUrl,
    ...extracted,
  });
});

// Verify or ask Caregiver/Doctor to verify ("Not Sure" fallback)
router.patch('/reports/:reportId/verify', (req, res) => {
  const report = db.prepare('SELECT * FROM lab_reports WHERE id = ?').get(req.params.reportId);
  if (!report) return res.status(404).json({ error: 'Report not found' });

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(report.patient_id);
  const { action, biomarkers, actorName, actorRole } = req.body;
  // action: 'confirm' | 'ask_help'
  const newStatus = action === 'ask_help' ? 'Pending Verification' : 'Verified';
  const updatedBio = biomarkers ? JSON.stringify(biomarkers) : report.biomarkers_json;

  db.prepare('UPDATE lab_reports SET verification_status = ?, biomarkers_json = ? WHERE id = ?').run(
    newStatus,
    updatedBio,
    report.id
  );

  recordAudit({
    eventType: 'Report Verification',
    clinicName: patient?.clinic_name || 'Shivamogga Care Clinic',
    actorName: actorName || patient?.name || 'Patient',
    actorRole: actorRole || 'Patient',
    details:
      action === 'ask_help'
        ? `Flagged report ${report.file_name} for Caregiver/Doctor verification ("Not Sure")`
        : `Confirmed extracted lab values for ${report.file_name}`,
  });

  res.json({ id: report.id, verification_status: newStatus });
});

// 15-Second Home Vitals Log
router.post('/:id/vitals', (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const { systolic_bp, diastolic_bp, fasting_sugar, pp_sugar, weight_bmi, medication_taken } = req.body;
  const today = new Date().toISOString().slice(0, 10);

  db.prepare(
    `INSERT INTO vitals_logs (
      patient_id, log_date, systolic_bp, diastolic_bp, fasting_sugar, pp_sugar, weight_bmi, medication_taken, source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'home', ?)`
  ).run(
    patient.id,
    today,
    Number(systolic_bp || 120),
    Number(diastolic_bp || 80),
    Number(fasting_sugar || 110),
    pp_sugar ? Number(pp_sugar) : null,
    weight_bmi ? Number(weight_bmi) : 24.5,
    medication_taken ? 1 : 0,
    new Date().toISOString()
  );

  // Recompute medication adherence percentage
  const allVitals = db.prepare('SELECT medication_taken FROM vitals_logs WHERE patient_id = ?').all(patient.id);
  const adherence = Math.round(
    (allVitals.filter((v) => v.medication_taken === 1).length / Math.max(1, allVitals.length)) * 100
  );
  db.prepare('UPDATE patients SET adherence_pct = ? WHERE id = ?').run(adherence, patient.id);

  res.status(201).json({ ok: true, adherence_pct: adherence });
});

// Toggle follow-up instruction completion
router.patch('/instructions/:instId', (req, res) => {
  const inst = db.prepare('SELECT * FROM doctor_instructions WHERE id = ?').get(req.params.instId);
  if (!inst) return res.status(404).json({ error: 'Instruction not found' });

  const nextCompleted = req.body.completed ? 1 : 0;
  db.prepare('UPDATE doctor_instructions SET completed = ? WHERE id = ?').run(nextCompleted, inst.id);
  res.json({ id: inst.id, completed: nextCompleted });
});

// Toggle revocable Caregiver Share Consent
router.patch('/:id/consent/caregiver', (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const enabled = req.body.enabled ? 1 : 0;
  const date = enabled ? new Date().toISOString().slice(0, 10) : null;
  db.prepare('UPDATE patients SET caregiver_consent = ?, caregiver_consent_date = ? WHERE id = ?').run(
    enabled,
    date,
    patient.id
  );

  recordAudit({
    eventType: 'Caregiver Consent',
    clinicName: patient.clinic_name,
    actorName: `Patient (${patient.patient_code})`,
    actorRole: 'Patient',
    details: enabled
      ? `Caregiver access enabled (Patient ID: ${patient.patient_code})`
      : `Caregiver access revoked by patient (Patient ID: ${patient.patient_code})`,
  });

  res.json({ caregiver_consent: enabled, caregiver_consent_date: date });
});

// Explicit Patient Approval Gate for Doctor-to-Doctor Transfer
router.patch('/transfers/:transferId/respond', (req, res) => {
  const transfer = db.prepare('SELECT * FROM doctor_transfers WHERE id = ?').get(req.params.transferId);
  if (!transfer) return res.status(404).json({ error: 'Transfer not found' });

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(transfer.patient_id);
  const toDoc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(transfer.to_doctor_id);
  const approved = Boolean(req.body.approved);
  const newStatus = approved ? 'Consented & Transferred' : 'Declined';
  const now = new Date().toISOString();

  db.prepare('UPDATE doctor_transfers SET status = ?, consented_at = ? WHERE id = ?').run(
    newStatus,
    now,
    transfer.id
  );

  if (approved && toDoc) {
    db.prepare('UPDATE patients SET assigned_doctor_id = ?, clinic_name = ? WHERE id = ?').run(
      toDoc.id,
      toDoc.clinic_name,
      patient.id
    );
  }

  recordAudit({
    eventType: 'Doctor-to-Doctor Transfer',
    clinicName: toDoc?.clinic_name || patient.clinic_name,
    actorName: `Patient (${patient.patient_code})`,
    actorRole: 'Patient',
    details: approved
      ? `Patient consented transfer to ${toDoc?.name} (${toDoc?.specialty})`
      : `Patient declined transfer to ${toDoc?.name}`,
  });

  res.json({ id: transfer.id, status: newStatus });
});

export default router;
