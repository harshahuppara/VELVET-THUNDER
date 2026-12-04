import express from 'express';
import fs from 'node:fs';
import multer from 'multer';
import db, { hashPassword, uploadsDir } from '../db.js';
import { evaluatePatientClinicalState } from '../services/clinicalRules.js';
import { recordAudit } from '../services/auditService.js';
import { extractClinicalDocument, extractLabReport, extractPrescription } from '../services/aiExtractor.js';
import { recordDistillationSample } from '../services/distillationService.js';
import { recommendDoctors } from '../services/doctorRecommender.js';
import { getPatientRecordsByDate, listPatientRecordDates } from '../services/recordQueryService.js';
import {
  validateUploadedFile,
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

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}_doc_${safeName}`);
  },
});
const docUpload = multer({ storage: uploadStorage });

// All Doctor Dashboard routes require verified Doctor authentication
router.use(requireRole('doctor'));

function resolveDoctorPatientAccess(req, res, patientId, { requireUpload = false, allowRestrictedPreview = false } = {}) {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found' });
    return null;
  }

  const isAssigned = patient.assigned_doctor_id === req.auth.id;
  const grant = db
    .prepare(
      `SELECT * FROM doctor_patient_access
       WHERE patient_id = ? AND doctor_id = ? AND status = 'Approved'
       ORDER BY id DESC LIMIT 1`
    )
    .get(patient.id, req.auth.id);

  if (!isAssigned && !grant) {
    res.status(403).json({
      error: 'Access denied: this patient has not granted you clinical access or has removed your access.',
    });
    return null;
  }

  // If assigned and no override grant, honor patient.doctor_consent
  if (isAssigned && !grant && !patient.doctor_consent) {
    if (allowRestrictedPreview) {
      return { patient, consentRestricted: true, shareScope: 'none', allowUpload: false, accessSource: 'assigned' };
    }
    res.status(403).json({ error: 'Doctor clinical access is restricted by patient consent settings.' });
    return null;
  }

  const shareScope = grant ? grant.share_scope : 'full_history';
  const allowUpload = grant ? Boolean(grant.allow_upload) : true;

  if (requireUpload && !allowUpload) {
    res.status(403).json({ error: 'Patient has disabled clinician record uploads for your access grant.' });
    return null;
  }

  return { patient, consentRestricted: false, shareScope, allowUpload, accessSource: grant ? 'grant' : 'assigned' };
}

function getAssignedPatient(req, res, patientId) {
  const ctx = resolveDoctorPatientAccess(req, res, patientId);
  return ctx ? ctx.patient : null;
}

// List verified peer clinicians & clinics for specialist/relocation transfer dropdown (passwords stripped)
router.get('/clinicians', (_req, res) => {
  const doctors = db
    .prepare(
      `SELECT d.*, COALESCE(NULLIF(TRIM(d.city), ''), c.city, 'Shivamogga') AS city
       FROM doctors d LEFT JOIN clinics c ON d.clinic_id = c.id
       ORDER BY d.id ASC`
    )
    .all()
    .map(sanitizeDoctor);
  const clinics = db.prepare('SELECT * FROM clinics ORDER BY id ASC').all();
  res.json({ doctors, clinics });
});

// Recommend peer doctors by condition & target relocation city (#3)
router.get('/recommend', (req, res) => {
  const patient = req.query.patientId ? db.prepare('SELECT diagnosis_label FROM patients WHERE id = ?').get(req.query.patientId) : null;
  const condition = String(req.query.condition || patient?.diagnosis_label || '');
  const city = String(req.query.city || '');
  const doctors = recommendDoctors({ condition, city, excludeDoctorId: req.auth.id });
  res.json({ doctors, condition, city });
});

// Lookup a self-registered patient by unique Patient ID (non-sensitive identity confirmation only; zero clinical values) (#5)
router.get('/patients/lookup', (req, res) => {
  const code = String(req.query.patientCode || '').trim().toUpperCase();
  if (!code) return res.status(400).json({ error: 'Patient ID (e.g. P10456) is required.' });

  const patient = db.prepare('SELECT * FROM patients WHERE UPPER(patient_code) = ?').get(code);
  if (!patient) {
    return res.status(404).json({ error: `No patient found with ID "${code}".` });
  }

  const grant = db
    .prepare('SELECT id, status, share_scope, allow_upload, requested_at FROM doctor_patient_access WHERE patient_id = ? AND doctor_id = ? ORDER BY id DESC LIMIT 1')
    .get(patient.id, req.auth.id);

  res.json({
    patient: {
      id: patient.id,
      patient_code: patient.patient_code,
      name: patient.name,
      age: patient.age,
      gender: patient.gender,
      city: patient.city || 'Shivamogga',
      diagnosis_label: patient.diagnosis_label,
      alreadyAssigned: patient.assigned_doctor_id === req.auth.id && Boolean(patient.doctor_consent),
      grant: grant || null,
    },
  });
});

// Submit a Doctor Record Access Request for a self-registered patient (#5)
router.post('/access-requests', (req, res) => {
  const { patient_code, requested_scope = 'summary_only', reason = 'Consultation record review' } = req.body || {};
  const cleanCode = String(patient_code || '').trim().toUpperCase();
  if (!cleanCode) return res.status(400).json({ error: 'Patient ID is required.' });

  const patient = db.prepare('SELECT * FROM patients WHERE UPPER(patient_code) = ?').get(cleanCode);
  if (!patient) return res.status(404).json({ error: 'Patient ID not found.' });

  const existingPending = db
    .prepare("SELECT * FROM doctor_patient_access WHERE patient_id = ? AND doctor_id = ? AND status = 'Requested'")
    .get(patient.id, req.auth.id);
  if (existingPending) {
    return res.status(409).json({ error: 'An access request is already pending for this patient.' });
  }

  const scope = requested_scope === 'full_history' ? 'full_history' : 'summary_only';
  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO doctor_patient_access (
        patient_id, doctor_id, share_scope, allow_upload, status, request_reason, requested_by, requested_at
      ) VALUES (?, ?, ?, 1, 'Requested', ?, 'doctor', ?)`
    )
    .run(patient.id, req.auth.id, scope, String(reason).slice(0, 200), now);

  recordAudit({
    eventType: 'Record Access Requested',
    clinicName: patient.clinic_name,
    actorName: req.auth.name,
    actorRole: 'Doctor',
    details: `${req.auth.name} requested ${scope} access for ${maskPatientCode(patient.patient_code)}`,
  });

  res.status(201).json({ id: Number(info.lastInsertRowid), status: 'Requested', requested_scope: scope });
});

// Exception-Only Triage Queue (assigned patients + patient-approved cross-doctor grants)
router.get('/triage', (req, res) => {
  const filter = req.query.filter || 'All';
  const includeStable = req.query.includeStable === '1';

  const patients = db
    .prepare(
      `SELECT DISTINCT p.*,
              (SELECT dpa.share_scope FROM doctor_patient_access dpa
               WHERE dpa.patient_id = p.id AND dpa.doctor_id = ? AND dpa.status = 'Approved'
               ORDER BY dpa.id DESC LIMIT 1) AS grant_scope
       FROM patients p
       WHERE p.assigned_doctor_id = ?
          OR EXISTS (
            SELECT 1 FROM doctor_patient_access a
            WHERE a.patient_id = p.id AND a.doctor_id = ? AND a.status = 'Approved'
          )
       ORDER BY p.id ASC`
    )
    .all(req.auth.id, req.auth.id, req.auth.id);

  const evaluated = patients.map((p) => {
    const hasGrant = Boolean(p.grant_scope);
    if (!hasGrant && !p.doctor_consent) {
      return {
        ...sanitizePatient(p),
        triageCategory: 'Restricted',
        exceptions: [],
        triageSummary: 'Patient restricted doctor clinical access',
        overdueDays: 0,
        pendingReportsCount: 0,
        latestValues: {},
        shareScope: 'none',
      };
    }
    const clinical = evaluatePatientClinicalState(p);
    return {
      ...sanitizePatient(p),
      triageCategory: clinical.triageCategory,
      exceptions: clinical.exceptions,
      triageSummary: clinical.triageSummary,
      overdueDays: clinical.overdueDays,
      pendingReportsCount: p.grant_scope === 'summary_only' ? 0 : clinical.pendingReportsCount,
      latestValues: clinical.latestValues,
      shareScope: p.grant_scope || 'full_history',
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

// 15-Second Pre-Consult Clinical Brief (honors summary_only vs full_history + upload permissions)
router.get('/patients/:id/brief', (req, res) => {
  const ctx = resolveDoctorPatientAccess(req, res, req.params.id, { allowRestrictedPreview: true });
  if (!ctx) return;

  const { patient, consentRestricted, shareScope, allowUpload } = ctx;
  if (consentRestricted) {
    return res.json({
      consentRestricted: true,
      patient: sanitizePatient(patient),
      clinical: null,
      instructions: [],
      transfers: [],
      overrides: [],
      consultations: [],
      recordDates: [],
    });
  }

  const fullClinical = evaluatePatientClinicalState(patient);
  const summaryOnly = shareScope === 'summary_only';

  const clinical = summaryOnly
    ? {
        ...fullClinical,
        reports: [],
        vitals: [],
        pendingReportsCount: 0,
      }
    : fullClinical;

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
  const prescriptions = summaryOnly
    ? []
    : db
        .prepare('SELECT * FROM prescriptions WHERE patient_id = ? ORDER BY id DESC')
        .all(patient.id)
        .map((rx) => ({ ...rx, medications: JSON.parse(decryptField(rx.medications_json) || '[]') }));
  const consultations = db
    .prepare('SELECT * FROM consultations WHERE patient_id = ? AND doctor_id = ? ORDER BY appointment_date DESC, id DESC')
    .all(patient.id, req.auth.id);

  res.json({
    consentRestricted: false,
    shareScope,
    allowUpload,
    patient: sanitizePatient(patient),
    clinical,
    instructions,
    transfers,
    overrides,
    prescriptions,
    consultations,
    recordDates: summaryOnly ? [] : listPatientRecordDates(patient.id),
  });
});

// Fetch particular date records for doctor inspection (blocked if shareScope === 'summary_only') (#8)
router.get('/patients/:id/records/by-date', (req, res) => {
  const ctx = resolveDoctorPatientAccess(req, res, req.params.id);
  if (!ctx) return;
  const result = getPatientRecordsByDate(req.params.id, req.query.date, {
    summaryOnly: ctx.shareScope === 'summary_only',
  });
  if (!result.valid) return res.status(400).json({ error: result.error });
  res.json(result);
});

// Doctor uploads ANY clinical document (Auto-detects Labs, Prescriptions, or Discharge Summary during consultation)
router.post('/patients/:id/documents/upload', docUpload.single('file'), async (req, res) => {
  const ctx = resolveDoctorPatientAccess(req, res, req.params.id, { requireUpload: true });
  if (!ctx) return;
  const { patient } = ctx;

  const file = req.file;
  if (!file) return res.status(400).json({ error: 'Please select a PDF or image document.' });

  const fileCheck = validateUploadedFile({ filePath: file.path, originalName: file.originalname, mimeType: file.mimetype });
  if (!fileCheck.valid) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    return res.status(422).json({ error: fileCheck.reason, securityBlocked: true });
  }

  const unified = await extractClinicalDocument({
    filePath: file.path,
    mimeType: file.mimetype,
    fileName: file.originalname,
    prescribedTest: String(req.body?.prescribedTest || '').slice(0, 80),
    preferredType: String(req.body?.preferredType || 'auto').slice(0, 16),
  });
  if (unified.securityBlocked) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    return res.status(422).json({ error: unified.reason, securityBlocked: true });
  }

  const autoApprove = req.body?.autoApprove !== 'false';
  const nowIso = new Date().toISOString();
  const verifStatus = autoApprove ? 'Verified' : 'Needs Review';
  const docApprovalStatus = autoApprove ? 'Doctor Approved' : 'Pending Doctor Approval';
  const fileUrl = `/uploads/${file.filename}`;

  let reportId = null;
  if (unified.labResult) {
    const lr = unified.labResult;
    const info = db
      .prepare(
        `INSERT INTO lab_reports (
          patient_id, file_name, file_url, report_date, uploaded_by_role,
          verification_status, avg_confidence, biomarkers_json, dual_extraction_json, comparison_summary_json,
          doctor_approval_status, doctor_approved_by, doctor_approved_at, notes, created_at
        ) VALUES (?, ?, ?, ?, 'doctor', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        patient.id,
        file.originalname,
        fileUrl,
        lr.report_date,
        verifStatus,
        lr.avg_confidence,
        encryptField(JSON.stringify(lr.biomarkers || [])),
        encryptField(JSON.stringify({ local_extraction: lr.local_extraction || null, gemini_extraction: lr.gemini_extraction || null })),
        encryptField(JSON.stringify(lr.comparison || null)),
        docApprovalStatus,
        autoApprove ? req.auth.name : null,
        autoApprove ? nowIso : null,
        `Uploaded by ${req.auth.name} during consultation`,
        nowIso
      );
    reportId = Number(info.lastInsertRowid);
  }

  let rxId = null;
  if (unified.rxResult) {
    const rx = unified.rxResult;
    const info = db
      .prepare(
        `INSERT INTO prescriptions (
          patient_id, file_name, file_url, rx_date, uploaded_by_role,
          verification_status, avg_confidence, medications_json, notes, created_at
        ) VALUES (?, ?, ?, ?, 'doctor', ?, ?, ?, ?, ?)`
      )
      .run(
        patient.id,
        file.originalname,
        fileUrl,
        rx.rx_date,
        verifStatus,
        rx.avg_confidence,
        encryptField(JSON.stringify(rx.medications || [])),
        `Uploaded by ${req.auth.name} during consultation`,
        nowIso
      );
    rxId = Number(info.lastInsertRowid);
  }

  recordAudit({
    eventType: 'Consultation Document Upload',
    clinicName: patient.clinic_name,
    actorName: req.auth.name,
    actorRole: 'Doctor',
    details: `${req.auth.name} uploaded ${unified.detectedType} document ${file.originalname} for ${maskPatientCode(patient.patient_code)}`,
  });

  res.status(201).json({
    detectedType: unified.detectedType,
    displaySource: unified.displaySource || 'gemini',
    geminiModelUsed: unified.geminiModelUsed || null,
    reportId,
    rxId,
    fileName: file.originalname,
    fileUrl,
    doctor_approval_status: docApprovalStatus,
    verification_status: verifStatus,
    biomarkers: unified.labResult?.biomarkers || [],
    medications: unified.rxResult?.medications || [],
  });
});

// Doctor uploads a lab report directly during consultation (#7)
router.post('/patients/:id/reports/upload', docUpload.single('file'), async (req, res) => {
  const ctx = resolveDoctorPatientAccess(req, res, req.params.id, { requireUpload: true });
  if (!ctx) return;
  const { patient } = ctx;

  const file = req.file;
  if (!file) return res.status(400).json({ error: 'Please select a lab report PDF or image file.' });

  const fileCheck = validateUploadedFile({ filePath: file.path, originalName: file.originalname, mimeType: file.mimetype });
  if (!fileCheck.valid) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    recordAudit({
      eventType: 'Security Alert',
      clinicName: patient.clinic_name,
      actorName: req.auth.name,
      actorRole: 'Doctor',
      details: `Blocked unsafe clinician lab upload (${file.originalname}): ${fileCheck.reason}`,
      status: 'Blocked',
    });
    return res.status(422).json({ error: fileCheck.reason, securityBlocked: true });
  }

  const extracted = await extractLabReport({
    filePath: file.path,
    mimeType: file.mimetype,
    fileName: file.originalname,
    prescribedTest: String(req.body?.prescribedTest || '').slice(0, 80),
  });
  if (extracted.securityBlocked) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    return res.status(422).json({ error: extracted.reason, securityBlocked: true });
  }

  const autoApprove = req.body?.autoApprove !== 'false';
  const nowIso = new Date().toISOString();
  const verifStatus = autoApprove ? 'Verified' : 'Needs Review';
  const docApprovalStatus = autoApprove ? 'Doctor Approved' : 'Pending Doctor Approval';
  const bioEnc = encryptField(JSON.stringify(extracted.biomarkers || []));
  const dualEnc = encryptField(
    JSON.stringify({
      local_extraction: extracted.local_extraction || null,
      gemini_extraction: extracted.gemini_extraction || null,
    })
  );
  const compEnc = encryptField(JSON.stringify(extracted.comparison || null));

  const info = db
    .prepare(
      `INSERT INTO lab_reports (
        patient_id, file_name, file_url, report_date, uploaded_by_role,
        verification_status, avg_confidence, biomarkers_json, dual_extraction_json, comparison_summary_json,
        doctor_approval_status, doctor_approved_by, doctor_approved_at, notes, created_at
      ) VALUES (?, ?, ?, ?, 'doctor', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      patient.id,
      file.originalname,
      `/uploads/${file.filename}`,
      extracted.report_date,
      verifStatus,
      extracted.avg_confidence,
      bioEnc,
      dualEnc,
      compEnc,
      docApprovalStatus,
      autoApprove ? req.auth.name : null,
      autoApprove ? nowIso : null,
      `Uploaded by ${req.auth.name} during consultation`,
      nowIso
    );

  const reportId = Number(info.lastInsertRowid);
  db.prepare(
    `INSERT INTO lab_verification_events (report_id, patient_id, actor_role, actor_id, actor_name, action, summary_json, created_at)
     VALUES (?, ?, 'doctor', ?, ?, ?, ?, ?)`
  ).run(
    reportId,
    patient.id,
    req.auth.id,
    req.auth.name,
    autoApprove ? 'doctor_uploaded_and_approved' : 'doctor_uploaded',
    encryptField(JSON.stringify({ biomarker_count: extracted.biomarkers?.length || 0 })),
    nowIso
  );

  recordAudit({
    eventType: 'Consultation Record Upload',
    clinicName: patient.clinic_name,
    actorName: req.auth.name,
    actorRole: 'Doctor',
    details: `${req.auth.name} uploaded lab report ${file.originalname} for ${maskPatientCode(patient.patient_code)} (${docApprovalStatus})`,
  });

  res.status(201).json({
    reportId,
    fileName: file.originalname,
    fileUrl: `/uploads/${file.filename}`,
    verification_status: verifStatus,
    doctor_approval_status: docApprovalStatus,
    biomarkers: extracted.biomarkers || [],
  });
});

// Doctor uploads a prescription directly during consultation (#7)
router.post('/patients/:id/prescriptions/upload', docUpload.single('file'), async (req, res) => {
  const ctx = resolveDoctorPatientAccess(req, res, req.params.id, { requireUpload: true });
  if (!ctx) return;
  const { patient } = ctx;

  const file = req.file;
  if (!file) return res.status(400).json({ error: 'Please select a prescription PDF or image file.' });

  const fileCheck = validateUploadedFile({ filePath: file.path, originalName: file.originalname, mimeType: file.mimetype });
  if (!fileCheck.valid) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    return res.status(422).json({ error: fileCheck.reason, securityBlocked: true });
  }

  const extracted = await extractPrescription({
    filePath: file.path,
    mimeType: file.mimetype,
    fileName: file.originalname,
  });
  if (extracted.securityBlocked) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
    return res.status(422).json({ error: extracted.reason, securityBlocked: true });
  }

  const nowIso = new Date().toISOString();
  const autoApprove = req.body?.autoApprove !== 'false';
  const verifStatus = autoApprove ? 'Verified' : 'Needs Review';

  const info = db
    .prepare(
      `INSERT INTO prescriptions (
        patient_id, file_name, file_url, rx_date, uploaded_by_role,
        verification_status, avg_confidence, medications_json, notes, created_at
      ) VALUES (?, ?, ?, ?, 'doctor', ?, ?, ?, ?, ?)`
    )
    .run(
      patient.id,
      file.originalname,
      `/uploads/${file.filename}`,
      extracted.rx_date,
      verifStatus,
      extracted.avg_confidence,
      encryptField(JSON.stringify(extracted.medications || [])),
      `Uploaded by ${req.auth.name} during consultation`,
      nowIso
    );

  recordAudit({
    eventType: 'Consultation Rx Upload',
    clinicName: patient.clinic_name,
    actorName: req.auth.name,
    actorRole: 'Doctor',
    details: `${req.auth.name} uploaded prescription ${file.originalname} for ${maskPatientCode(patient.patient_code)}`,
  });

  res.status(201).json({
    rxId: Number(info.lastInsertRowid),
    fileName: file.originalname,
    fileUrl: `/uploads/${file.filename}`,
    verification_status: verifStatus,
    medications: extracted.medications || [],
  });
});

// Doctor consultation bookings queue & confirmation (#1)
router.get('/consultations', (req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, p.name AS patient_name, p.patient_code, p.diagnosis_label
       FROM consultations c
       JOIN patients p ON c.patient_id = p.id
       WHERE c.doctor_id = ?
       ORDER BY c.appointment_date ASC, c.id DESC`
    )
    .all(req.auth.id);
  res.json({ consultations: rows });
});

router.patch('/consultations/:consultId', (req, res) => {
  const consult = db.prepare('SELECT * FROM consultations WHERE id = ? AND doctor_id = ?').get(req.params.consultId, req.auth.id);
  if (!consult) return res.status(404).json({ error: 'Consultation booking not found for your account.' });

  const { status = 'Confirmed', doctor_notes } = req.body || {};
  const allowed = new Set(['Requested', 'Confirmed', 'Completed', 'Cancelled']);
  const nextStatus = allowed.has(status) ? status : 'Confirmed';
  const now = new Date().toISOString();

  db.prepare('UPDATE consultations SET status = ?, doctor_notes = COALESCE(?, doctor_notes), updated_at = ? WHERE id = ?').run(
    nextStatus,
    doctor_notes ? String(doctor_notes).slice(0, 400) : null,
    now,
    consult.id
  );

  if (nextStatus === 'Confirmed') {
    db.prepare('UPDATE patients SET next_followup_date = ? WHERE id = ?').run(consult.appointment_date, consult.patient_id);
  } else if (nextStatus === 'Completed') {
    db.prepare('UPDATE patients SET last_visit_date = ? WHERE id = ?').run(consult.appointment_date, consult.patient_id);
  }

  res.json({ id: consult.id, status: nextStatus, doctor_notes: doctor_notes || consult.doctor_notes });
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

  if (report.file_name && !/^__dai_/i.test(report.file_name)) {
    recordDistillationSample({
      docHash: report.file_url || report.file_name,
      fileName: report.file_name,
      source: 'human_verified_gold',
      detectedType: 'lab_report',
      teacherBiomarkers: approvedBio,
    });
  }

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

// Initiate Consented Doctor-to-Doctor or Relocation Transfer (#3)
router.post('/patients/:id/transfer', (req, res) => {
  const patient = getAssignedPatient(req, res, req.params.id);
  if (!patient) return;

  const { to_doctor_id, clinical_note, reason, is_relocation = false, relocation_city = '' } = req.body;
  const toDoc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(to_doctor_id);
  if (!toDoc || toDoc.status !== 'Approved') {
    return res.status(400).json({ error: 'Receiving doctor must be verified & approved' });
  }

  const info = db
    .prepare(
      `INSERT INTO doctor_transfers (
        patient_id, from_doctor_id, to_doctor_id, clinical_note, reason, status, relocation_city, is_relocation, created_at
      ) VALUES (?, ?, ?, ?, ?, 'Awaiting Patient Consent', ?, ?, ?)`
    )
    .run(
      patient.id,
      req.auth.id,
      to_doctor_id,
      encryptField(clinical_note || 'Specialist consult requested'),
      reason || (is_relocation ? `Relocation Care Continuity (${relocation_city || toDoc.city || 'New City'})` : 'Specialist Handoff'),
      relocation_city || toDoc.city || null,
      is_relocation ? 1 : 0,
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
