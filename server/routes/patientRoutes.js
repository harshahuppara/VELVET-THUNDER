import express from 'express';
import fs from 'node:fs';
import multer from 'multer';
import db, { uploadsDir } from '../db.js';
import { extractLabReport, extractPrescription, buildBeforeVisitPrep } from '../services/aiExtractor.js';
import { evaluatePatientClinicalState } from '../services/clinicalRules.js';
import { recordAudit } from '../services/auditService.js';
import {
  validateUploadedFile,
  scanForPromptInjection,
  validateSubmittedLabVerification,
} from '../services/securityGuard.js';
import {
  requireRole,
  encryptField,
  decryptField,
  maskPatientCode,
  sanitizePatient,
  sanitizeDoctor,
} from '../services/securityService.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}_${safeName}`);
  },
});
const upload = multer({ storage });

function assertPatientAccess(req, res, targetPatientId) {
  const pid = Number(targetPatientId);
  if (req.auth.role === 'patient') {
    if (req.auth.id !== pid) {
      res.status(403).json({ error: 'Access denied: you may only access your own health record.' });
      return false;
    }
    return true;
  }
  if (req.auth.role === 'caregiver') {
    if (req.auth.patientId !== pid) {
      res.status(403).json({ error: 'Access denied: token is not linked to this patient.' });
      return false;
    }
    const p = db.prepare('SELECT caregiver_consent FROM patients WHERE id = ?').get(pid);
    if (!p?.caregiver_consent) {
      res.status(403).json({ error: 'Caregiver consent has been revoked by the patient.' });
      return false;
    }
    return true;
  }
  res.status(403).json({ error: 'Access denied by clinical privacy policy.' });
  return false;
}

// Patient's own dashboard state (strictly authenticated to owning patient)
router.get('/:id/dashboard', requireRole('patient'), (req, res) => {
  if (!assertPatientAccess(req, res, req.params.id)) return;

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
    .all(patient.id)
    .map((t) => ({ ...t, clinical_note: decryptField(t.clinical_note) }));

  const doctor = sanitizeDoctor(
    db
      .prepare('SELECT id, name, qualification, specialty, clinic_name, status FROM doctors WHERE id = ?')
      .get(patient.assigned_doctor_id)
  );

  const lang = req.query.lang || patient.preferred_lang || 'EN';
  const prepSheet = buildBeforeVisitPrep({ latestValues: clinical.latestValues, lang });
  const prescriptions = db
    .prepare('SELECT * FROM prescriptions WHERE patient_id = ? ORDER BY id DESC')
    .all(patient.id)
    .map((rx) => ({ ...rx, medications: JSON.parse(decryptField(rx.medications_json) || '[]') }));

  res.json({
    patient: sanitizePatient(patient, { includeOwnerTokens: true }),
    doctor,
    clinical,
    instructions,
    transfers,
    prescriptions,
    prepSheet,
  });
});

// Upload Handwritten / Printed Prescription (PDF or photo) and extract medications
router.post('/:id/prescriptions/extract', requireRole('patient', 'caregiver'), upload.single('file'), async (req, res) => {
  if (!assertPatientAccess(req, res, req.params.id)) return;

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const file = req.file;
  if (!file) {
    return res.status(400).json({ error: 'Please upload a prescription PDF or photo.' });
  }
  const fileCheck = validateUploadedFile({ filePath: file.path, originalName: file.originalname, mimeType: file.mimetype });
  if (!fileCheck.valid) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    recordAudit({
      eventType: 'Security Alert',
      clinicName: patient?.clinic_name || 'Shivamogga Care Clinic',
      actorName: `${req.auth.role} (${maskPatientCode(patient?.patient_code)})`,
      actorRole: req.auth.role,
      details: `Rejected malicious prescription upload (${file.originalname}): ${fileCheck.reason}`,
      status: 'Blocked',
    });
    return res.status(422).json({ error: fileCheck.reason, securityBlocked: true });
  }

  const fileUrl = `/uploads/${file.filename}`;

  const extracted = await extractPrescription({
    filePath: file.path,
    mimeType: file.mimetype,
    fileName: file.originalname,
  });

  if (extracted.securityBlocked) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    recordAudit({
      eventType: 'Security Alert',
      clinicName: patient?.clinic_name || 'Shivamogga Care Clinic',
      actorName: `${req.auth.role} (${maskPatientCode(patient?.patient_code)})`,
      actorRole: req.auth.role,
      details: `Blocked prescription jailbreak (${file.originalname}): ${extracted.reason}`,
      status: 'Blocked',
    });
    return res.status(422).json({
      error: extracted.reason,
      securityBlocked: true,
      triggers: extracted.triggers,
    });
  }

  const info = db
    .prepare(
      `INSERT INTO prescriptions (
        patient_id, file_name, file_url, rx_date, uploaded_by_role,
        verification_status, avg_confidence, medications_json, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      patient.id,
      file.originalname,
      fileUrl,
      extracted.rx_date,
      req.auth.role,
      'Needs Review',
      extracted.avg_confidence,
      encryptField(JSON.stringify(extracted.medications)),
      `Extracted via ${extracted.engine}`,
      new Date().toISOString()
    );

  res.status(201).json({
    rxId: info.lastInsertRowid,
    fileName: file.originalname,
    fileUrl,
    ...extracted,
  });
});

// Confirm prescription & sync medicines to Doctor's Instructions checklist, or ask Caregiver/Doctor to verify
router.patch('/prescriptions/:rxId/verify', requireRole('patient', 'caregiver'), (req, res) => {
  const rx = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(req.params.rxId);
  if (!rx) return res.status(404).json({ error: 'Prescription not found' });
  if (!assertPatientAccess(req, res, rx.patient_id)) return;

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(rx.patient_id);
  const { action, medications } = req.body;
  const newStatus = action === 'ask_help' ? 'Pending Verification' : 'Verified';
  const medsPlain = medications ? JSON.stringify(medications) : decryptField(rx.medications_json);

  db.prepare('UPDATE prescriptions SET verification_status = ?, medications_json = ? WHERE id = ?').run(
    newStatus,
    encryptField(medsPlain),
    rx.id
  );

  if (action !== 'ask_help') {
    const parsedMeds = JSON.parse(medsPlain || '[]');
    const insertInst = db.prepare(
      `INSERT INTO doctor_instructions (patient_id, doctor_id, title, category, due_date, completed, created_at)
       VALUES (?, ?, ?, 'medication', ?, 0, ?)`
    );
    const now = new Date().toISOString();
    for (const m of parsedMeds) {
      if (m.medicine && m.medicine !== 'Verify Medicine Name') {
        insertInst.run(
          patient.id,
          patient.assigned_doctor_id || 1,
          `Take ${m.medicine} ${m.dosage} (${m.frequency}) — ${m.duration}`,
          '2026-12-30',
          now
        );
      }
    }
  }

  recordAudit({
    eventType: 'Report Verification',
    clinicName: patient?.clinic_name || 'Shivamogga Care Clinic',
    actorName: `${req.auth.role === 'caregiver' ? 'Caregiver' : 'Patient'} (${maskPatientCode(patient?.patient_code)})`,
    actorRole: req.auth.role === 'caregiver' ? 'Caregiver' : 'Patient',
    details:
      action === 'ask_help'
        ? `Handwritten prescription ${rx.file_name} flagged for Caregiver/Doctor verification`
        : `Confirmed handwritten prescription ${rx.file_name} & synced medication schedule`,
  });

  res.json({ id: rx.id, verification_status: newStatus });
});

// Upload lab PDF/photo and run Gemini AI / PDF / OCR extraction (Patient or consented Caregiver)
router.post('/:id/reports/extract', requireRole('patient', 'caregiver'), upload.single('file'), async (req, res) => {
  if (!assertPatientAccess(req, res, req.params.id)) return;

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const file = req.file;
  if (!file) {
    return res.status(400).json({ error: 'Please upload a lab report PDF or image file.' });
  }
  const fileCheck = validateUploadedFile({ filePath: file.path, originalName: file.originalname, mimeType: file.mimetype });
  if (!fileCheck.valid) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    recordAudit({
      eventType: 'Security Alert',
      clinicName: patient?.clinic_name || 'Shivamogga Care Clinic',
      actorName: `${req.auth.role} (${maskPatientCode(patient?.patient_code)})`,
      actorRole: req.auth.role,
      details: `Rejected malicious lab upload (${file.originalname}): ${fileCheck.reason}`,
      status: 'Blocked',
    });
    return res.status(422).json({ error: fileCheck.reason, securityBlocked: true });
  }

  const fileName = file.originalname;
  const fileUrl = `/uploads/${file.filename}`;
  const filePath = file.path;
  const prescribedTest = req.body?.prescribedTest || '';
  const testInj = scanForPromptInjection(prescribedTest, 'prescribedTest');
  if (!testInj.safe) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    recordAudit({
      eventType: 'Security Alert',
      clinicName: patient?.clinic_name || 'Shivamogga Care Clinic',
      actorName: `${req.auth.role} (${maskPatientCode(patient?.patient_code)})`,
      actorRole: req.auth.role,
      details: `Blocked jailbreak inside prescribedTest parameter: ${testInj.triggers.join(', ')}`,
      status: 'Blocked',
    });
    return res.status(422).json({ error: 'Blocked unsafe characters or prompt-injection pattern in test selection.', securityBlocked: true });
  }

  const extracted = await extractLabReport({
    filePath,
    mimeType: file.mimetype,
    fileName,
    prescribedTest,
  });

  if (extracted.securityBlocked) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    recordAudit({
      eventType: 'Security Alert',
      clinicName: patient?.clinic_name || 'Shivamogga Care Clinic',
      actorName: `${req.auth.role} (${maskPatientCode(patient?.patient_code)})`,
      actorRole: req.auth.role,
      details: `Blocked indirect jailbreak in lab slip (${fileName}): ${extracted.reason}`,
      status: 'Blocked',
    });
    return res.status(422).json({
      error: extracted.reason,
      securityBlocked: true,
      triggers: extracted.triggers,
    });
  }

  const hasLowConf =
    extracted.biomarkers.length === 0 ||
    extracted.biomarkers.some((b) => b.confidence < 0.9) ||
    Boolean(extracted.comparison?.has_disagreements_or_gaps);
  const nowIso = new Date().toISOString();
  const initialStatus = hasLowConf ? 'Needs Review' : 'Pending Verification';
  const dualJson = encryptField(
    JSON.stringify({
      local_extraction: extracted.local_extraction || null,
      gemini_extraction: extracted.gemini_extraction || null,
    })
  );
  const compJson = encryptField(JSON.stringify(extracted.comparison || null));

  const info = db
    .prepare(
      `INSERT INTO lab_reports (
        patient_id, file_name, file_url, report_date, uploaded_by_role,
        verification_status, avg_confidence, biomarkers_json,
        dual_extraction_json, comparison_summary_json, doctor_approval_status,
        notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Doctor Approval', ?, ?)`
    )
    .run(
      patient.id,
      fileName,
      fileUrl,
      extracted.report_date,
      req.auth.role,
      initialStatus,
      extracted.avg_confidence,
      encryptField(JSON.stringify(extracted.biomarkers)),
      dualJson,
      compJson,
      `Extracted via ${extracted.engine}${extracted.effective_panel ? ` (${extracted.effective_panel})` : ''}`,
      nowIso
    );

  db.prepare(
    `INSERT INTO lab_verification_events (report_id, patient_id, actor_role, actor_id, actor_name, action, summary_json, created_at)
     VALUES (?, ?, ?, ?, ?, 'ai_dual_extracted', ?, ?)`
  ).run(
    info.lastInsertRowid,
    patient.id,
    req.auth.role,
    req.auth.id,
    req.auth.name || patient.name,
    encryptField(
      JSON.stringify({
        local_count: extracted.local_extraction?.biomarkers?.length || 0,
        gemini_available: Boolean(extracted.gemini_extraction?.available),
        gemini_count: extracted.gemini_extraction?.biomarkers?.length || 0,
        comparison_counts: extracted.comparison?.counts || {},
      })
    ),
    nowIso
  );

  res.status(201).json({
    reportId: info.lastInsertRowid,
    fileName,
    fileUrl,
    verification_status: initialStatus,
    doctor_approval_status: 'Pending Doctor Approval',
    ...extracted,
  });
});

// Verify or ask Caregiver/Doctor to verify ("Not Sure" fallback) — transcription confirmation only (separate from Doctor Approval)
router.patch('/reports/:reportId/verify', requireRole('patient'), (req, res) => {
  const report = db.prepare('SELECT * FROM lab_reports WHERE id = ?').get(req.params.reportId);
  if (!report) return res.status(404).json({ error: 'Report not found' });
  if (!assertPatientAccess(req, res, report.patient_id)) return;

  if (report.doctor_approval_status === 'Doctor Approved') {
    return res.status(409).json({ error: 'This report has already been clinically approved by a doctor and is locked.' });
  }
  const { action, biomarkers, decisions } = req.body || {};
  if (report.verification_status === 'Human Verified' && action !== 'ask_help') {
    return res.status(409).json({ error: 'Duplicate verification rejected: report is already human-verified and awaiting doctor approval.' });
  }

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(report.patient_id);
  const nowIso = new Date().toISOString();
  let storedComparison = null;
  try {
    if (report.comparison_summary_json) {
      storedComparison = JSON.parse(decryptField(report.comparison_summary_json));
    }
  } catch {
    storedComparison = null;
  }

  let validatedBio = null;
  let updatedComparison = storedComparison;
  if (decisions || biomarkers) {
    const check = validateSubmittedLabVerification({
      decisions,
      biomarkers,
      storedComparison,
      actorName: patient.name,
      nowIso,
    });
    if (!check.valid) {
      return res.status(422).json({ error: check.reason });
    }
    validatedBio = check.biomarkers;
    updatedComparison = check.updatedComparison;
  } else {
    validatedBio = JSON.parse(decryptField(report.biomarkers_json) || '[]');
  }

  const newStatus = action === 'ask_help' ? 'Pending Verification' : 'Human Verified';
  const updatedBioEnc = encryptField(JSON.stringify(validatedBio));
  const updatedCompEnc = updatedComparison
    ? encryptField(JSON.stringify(updatedComparison))
    : report.comparison_summary_json;

  db.prepare(
    `UPDATE lab_reports
     SET verification_status = ?, biomarkers_json = ?, comparison_summary_json = ?,
         human_verified_by = ?, human_verified_role = ?, human_verified_at = ?,
         doctor_approval_status = 'Pending Doctor Approval'
     WHERE id = ?`
  ).run(
    newStatus,
    updatedBioEnc,
    updatedCompEnc,
    action === 'ask_help' ? report.human_verified_by : patient.name,
    action === 'ask_help' ? report.human_verified_role : 'Patient',
    action === 'ask_help' ? report.human_verified_at : nowIso,
    report.id
  );

  db.prepare(
    `INSERT INTO lab_verification_events (report_id, patient_id, actor_role, actor_id, actor_name, action, summary_json, created_at)
     VALUES (?, ?, 'patient', ?, ?, ?, ?, ?)`
  ).run(
    report.id,
    patient.id,
    req.auth.id,
    patient.name,
    action === 'ask_help' ? 'flagged_for_review' : 'human_transcription_verified',
    encryptField(JSON.stringify({ selected_count: validatedBio.length, decisions: decisions || null })),
    nowIso
  );

  recordAudit({
    eventType: 'Report Verification',
    clinicName: patient?.clinic_name || 'Shivamogga Care Clinic',
    actorName: `Patient (${maskPatientCode(patient?.patient_code)})`,
    actorRole: 'Patient',
    details:
      action === 'ask_help'
        ? `Flagged report ${report.file_name} for Caregiver/Doctor verification`
        : `Patient confirmed transcription (${validatedBio.length} test(s)) for ${report.file_name} — Pending Doctor Approval`,
  });

  const clinical = evaluatePatientClinicalState(patient);
  res.json({
    id: report.id,
    verification_status: newStatus,
    doctor_approval_status: 'Pending Doctor Approval',
    human_verified_at: action === 'ask_help' ? null : nowIso,
    clinicalEvaluation: {
      triggeredRule: clinical.triggeredRule,
      triageCategory: clinical.triageCategory,
    },
  });
});

// 15-Second Home Vitals Log
router.post('/:id/vitals', requireRole('patient'), (req, res) => {
  if (!assertPatientAccess(req, res, req.params.id)) return;

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const { systolic_bp, diastolic_bp, fasting_sugar, pp_sugar, weight_bmi, medication_taken } = req.body;
  const today = new Date().toISOString().slice(0, 10);
  const sys = Number(systolic_bp || 120);
  const dia = Number(diastolic_bp || 80);
  const fg = Number(fasting_sugar || 110);
  const isCritical = sys >= 160 || dia >= 100 || fg >= 200;

  db.prepare(
    `INSERT INTO vitals_logs (
      patient_id, log_date, systolic_bp, diastolic_bp, fasting_sugar, pp_sugar, weight_bmi, medication_taken, source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'home', ?)`
  ).run(
    patient.id,
    today,
    sys,
    dia,
    fg,
    pp_sugar ? Number(pp_sugar) : null,
    weight_bmi ? Number(weight_bmi) : 24.5,
    medication_taken ? 1 : 0,
    new Date().toISOString()
  );

  if (isCritical) {
    recordAudit({
      eventType: 'Report Verification',
      clinicName: patient.clinic_name,
      actorName: `Patient (${maskPatientCode(patient.patient_code)})`,
      actorRole: 'Patient',
      details: `Critical home vital threshold exceeded for ${maskPatientCode(patient.patient_code)}`,
      status: 'Alert',
    });
  }

  const allVitals = db.prepare('SELECT medication_taken FROM vitals_logs WHERE patient_id = ?').all(patient.id);
  const adherence = Math.round(
    (allVitals.filter((v) => v.medication_taken === 1).length / Math.max(1, allVitals.length)) * 100
  );
  db.prepare('UPDATE patients SET adherence_pct = ? WHERE id = ?').run(adherence, patient.id);

  res.status(201).json({
    ok: true,
    adherence_pct: adherence,
    criticalAlert: isCritical
      ? `Critical threshold exceeded (BP ${sys}/${dia} mmHg or Sugar ${fg} mg/dL). Contact your clinic immediately.`
      : null,
  });
});

// Toggle follow-up instruction completion (Patient or consented Caregiver)
router.patch('/instructions/:instId', requireRole('patient', 'caregiver'), (req, res) => {
  const inst = db.prepare('SELECT * FROM doctor_instructions WHERE id = ?').get(req.params.instId);
  if (!inst) return res.status(404).json({ error: 'Instruction not found' });
  if (!assertPatientAccess(req, res, inst.patient_id)) return;

  const nextCompleted = req.body.completed ? 1 : 0;
  db.prepare('UPDATE doctor_instructions SET completed = ? WHERE id = ?').run(nextCompleted, inst.id);
  res.json({ id: inst.id, completed: nextCompleted });
});

// Toggle revocable Caregiver Share Consent
router.patch('/:id/consent/caregiver', requireRole('patient'), (req, res) => {
  if (!assertPatientAccess(req, res, req.params.id)) return;

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const enabled = req.body.enabled ? 1 : 0;
  const date = enabled ? new Date().toISOString().slice(0, 10) : null;
  db.prepare('UPDATE patients SET caregiver_consent = ?, caregiver_consent_date = ? WHERE id = ?').run(
    enabled,
    date,
    patient.id
  );

  const masked = maskPatientCode(patient.patient_code);
  recordAudit({
    eventType: 'Caregiver Consent',
    clinicName: patient.clinic_name,
    actorName: `Patient (${masked})`,
    actorRole: 'Patient',
    details: enabled
      ? `Caregiver access enabled (${masked})`
      : `Caregiver access revoked by patient (${masked})`,
  });

  res.json({ caregiver_consent: enabled, caregiver_consent_date: date });
});

// Toggle revocable Assigned Doctor Clinical Access Consent
router.patch('/:id/consent/doctor', requireRole('patient'), (req, res) => {
  if (!assertPatientAccess(req, res, req.params.id)) return;

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const enabled = req.body.enabled ? 1 : 0;
  db.prepare('UPDATE patients SET doctor_consent = ? WHERE id = ?').run(enabled, patient.id);

  const masked = maskPatientCode(patient.patient_code);
  recordAudit({
    eventType: 'Caregiver Consent',
    clinicName: patient.clinic_name,
    actorName: `Patient (${masked})`,
    actorRole: 'Patient',
    details: enabled
      ? `Assigned doctor clinical access permitted (${masked})`
      : `Assigned doctor clinical access restricted by patient (${masked})`,
  });

  res.json({ doctor_consent: enabled });
});

// Explicit Patient Approval Gate for Doctor-to-Doctor Transfer
router.patch('/transfers/:transferId/respond', requireRole('patient'), (req, res) => {
  const transfer = db.prepare('SELECT * FROM doctor_transfers WHERE id = ?').get(req.params.transferId);
  if (!transfer) return res.status(404).json({ error: 'Transfer not found' });
  if (!assertPatientAccess(req, res, transfer.patient_id)) return;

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
    db.prepare('UPDATE patients SET assigned_doctor_id = ?, clinic_name = ?, doctor_consent = 1 WHERE id = ?').run(
      toDoc.id,
      toDoc.clinic_name,
      patient.id
    );
  }

  const masked = maskPatientCode(patient.patient_code);
  recordAudit({
    eventType: 'Doctor-to-Doctor Transfer',
    clinicName: toDoc?.clinic_name || patient.clinic_name,
    actorName: `Patient (${masked})`,
    actorRole: 'Patient',
    details: approved
      ? `Patient (${masked}) consented transfer to ${toDoc?.name} (${toDoc?.specialty})`
      : `Patient (${masked}) declined transfer to ${toDoc?.name}`,
  });

  res.json({ id: transfer.id, status: newStatus });
});

export default router;
