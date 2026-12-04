import express from 'express';
import crypto from 'node:crypto';
import db, { hashPassword, verifyPassword } from '../db.js';
import { recordAudit } from '../services/auditService.js';
import { signSessionToken, requireRole } from '../services/securityService.js';
import { recommendDoctors } from '../services/doctorRecommender.js';

const router = express.Router();

// Condition & city-based doctor recommender for newly registered / relocating patients
router.get('/doctors/recommend', (req, res) => {
  const { condition = '', city = '', excludeDoctorId = '' } = req.query;
  const doctors = recommendDoctors({
    condition: String(condition),
    city: String(city),
    excludeDoctorId: excludeDoctorId ? Number(excludeDoctorId) : null,
  });
  res.json({ doctors });
});

// Public platform telemetry & ICMR Tier 1 reference targets (no PII)
router.get('/overview', (_req, res) => {
  const clinicsCount = db.prepare('SELECT COUNT(*) as c FROM clinics').get().c;
  const doctorsVerified = db.prepare("SELECT COUNT(*) as c FROM doctors WHERE status = 'Approved'").get().c;
  const reports = db.prepare('SELECT avg_confidence FROM lab_reports').all();
  const avgConfidence =
    reports.length > 0
      ? Number(((reports.reduce((s, r) => s + r.avg_confidence, 0) / reports.length) * 100).toFixed(1))
      : 94.0;
  const currentRules = db.prepare('SELECT * FROM tier1_rules WHERE is_current = 1 ORDER BY id ASC').all();
  const activeVersion = currentRules[0]?.version || 'v3.1';

  res.json({
    clinicsCount,
    doctorsVerified,
    labReportsProcessed: reports.length,
    avgConfidence,
    activeVersion,
    currentRules,
  });
});

// Contact & Clinic Onboarding Inquiry Submission
router.post('/contact', (req, res) => {
  const { full_name, email, phone, organization, inquiry_type, message } = req.body;
  if (!full_name || !email || !message) {
    return res.status(400).json({ error: 'Name, email, and message are required.' });
  }

  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO contact_inquiries (full_name, email, phone, organization, inquiry_type, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      full_name.trim(),
      email.trim(),
      phone?.trim() || '',
      organization?.trim() || '',
      inquiry_type || 'Clinic Onboarding',
      message.trim(),
      now
    );

  res.status(201).json({
    id: info.lastInsertRowid,
    message: 'Thank you. Your inquiry has been recorded and routed to our clinical onboarding desk.',
  });
});

// Patient Sign-In (Email/Phone + Password OR Clinic Invite Code)
router.post('/auth/patient/signin', (req, res) => {
  const { mode, identifier, password, inviteCode } = req.body;

  if (mode === 'invite') {
    if (!inviteCode) return res.status(400).json({ error: 'Clinic invite code is required.' });
    const patient = db
      .prepare('SELECT * FROM patients WHERE UPPER(invite_code) = UPPER(?)')
      .get(inviteCode.trim());
    if (!patient) {
      return res.status(404).json({ error: 'Invalid clinic invite code. Please check with your clinic.' });
    }
    db.prepare('UPDATE patients SET invite_claimed = 1 WHERE id = ?').run(patient.id);
    const user = { id: patient.id, name: patient.name, code: patient.patient_code, email: patient.email };
    return res.json({
      role: 'patient',
      token: signSessionToken({ role: 'patient', id: patient.id, name: patient.name }),
      user,
    });
  }

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Email or phone and password are required.' });
  }

  const clean = identifier.trim().toLowerCase();
  const patient = db
    .prepare('SELECT * FROM patients WHERE LOWER(email) = ? OR LOWER(patient_code) = ? OR phone = ?')
    .get(clean, clean, identifier.trim());

  if (!patient || !verifyPassword(password, patient.password_hash)) {
    return res.status(401).json({ error: 'Invalid patient credentials.' });
  }

  const user = { id: patient.id, name: patient.name, code: patient.patient_code, email: patient.email };
  res.json({
    role: 'patient',
    token: signSessionToken({ role: 'patient', id: patient.id, name: patient.name }),
    user,
  });
});

// Patient Sign-Up (supports condition & city + optional doctor selection from recommender)
router.post('/auth/patient/signup', (req, res) => {
  const {
    name,
    email,
    phone,
    password,
    age,
    gender,
    city,
    diagnosisMode,
    diagnosisLabel,
    caregiverName,
    assigned_doctor_id,
  } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Full name, email, and password are required.' });
  }
  const existing = db.prepare('SELECT id FROM patients WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
  }

  const count = db.prepare('SELECT COUNT(*) as c FROM patients').get().c;
  const code = `P${10460 + count + 1}`;
  const inv = `INV-${10460 + count + 1}`;
  const token = `CARE-${code}`;
  const isUnknown = diagnosisMode === 'unknown';
  const label = isUnknown ? 'Unsure / Not Diagnosed Yet' : diagnosisLabel || 'T2DM';
  const cleanCity = String(city || '').trim() || 'Shivamogga';
  const now = new Date().toISOString();

  let selectedDoc = null;
  if (assigned_doctor_id) {
    const candidate = db
      .prepare("SELECT * FROM doctors WHERE id = ? AND status = 'Approved'")
      .get(Number(assigned_doctor_id));
    if (candidate) selectedDoc = candidate;
  }

  const info = db
    .prepare(
      `INSERT INTO patients (
        patient_code, name, email, password_hash, age, gender, phone, city, diagnosis_mode, diagnosis_label,
        diagnosis_confirmed, assigned_doctor_id, clinic_name, caregiver_name, caregiver_relation,
        caregiver_consent, caregiver_consent_date, caregiver_token, invite_code, invite_claimed,
        last_visit_date, next_followup_date, adherence_pct, preferred_lang, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      code,
      name.trim(),
      email.trim().toLowerCase(),
      hashPassword(password),
      Number(age || 45),
      gender || 'Other',
      phone?.trim() || '',
      cleanCity,
      isUnknown ? 'unknown' : 'known',
      label,
      isUnknown ? 0 : 1,
      selectedDoc ? selectedDoc.id : null,
      selectedDoc ? selectedDoc.clinic_name : `${cleanCity} Self-Care`,
      caregiverName?.trim() || 'Family Caregiver',
      'Family',
      1,
      now.slice(0, 10),
      token,
      inv,
      1,
      now.slice(0, 10),
      '2026-12-28',
      90,
      'EN',
      now
    );

  const created = db.prepare('SELECT * FROM patients WHERE id = ?').get(info.lastInsertRowid);
  if (selectedDoc) {
    db.prepare(
      `INSERT INTO doctor_patient_access (
        patient_id, doctor_id, share_scope, allow_upload, status, request_reason, requested_by, requested_at, responded_at
      ) VALUES (?, ?, 'full_history', 1, 'Approved', 'Selected during patient registration', 'patient', ?, ?)`
    ).run(created.id, selectedDoc.id, now, now);
  }

  const recommendedDoctors = recommendDoctors({ condition: label, city: cleanCity });
  const user = { id: created.id, name: created.name, code: created.patient_code, email: created.email };
  res.status(201).json({
    role: 'patient',
    token: signSessionToken({ role: 'patient', id: created.id, name: created.name }),
    user,
    recommendedDoctors,
  });
});

// Doctor Sign-In (NMC Reg No or Email + Password)
router.post('/auth/doctor/signin', (req, res) => {
  const { identifier, password } = req.body;
  if (!identifier || !password) {
    return res.status(400).json({ error: 'NMC Registration No. (or email) and password are required.' });
  }

  const clean = identifier.trim().toLowerCase();
  const doc = db
    .prepare('SELECT * FROM doctors WHERE LOWER(nmc_reg_no) = ? OR LOWER(email) = ?')
    .get(clean, clean);

  if (!doc || !verifyPassword(password, doc.password_hash)) {
    return res.status(401).json({ error: 'Invalid clinician credentials.' });
  }

  if (doc.status === 'Pending') {
    return res.status(403).json({
      error: `Account for ${doc.name} (${doc.nmc_reg_no}) is awaiting Admin credential verification.`,
    });
  }
  if (doc.status === 'Suspended') {
    return res.status(403).json({
      error: `Clinician access for ${doc.nmc_reg_no} is currently suspended. Contact system administration.`,
    });
  }

  const user = {
    id: doc.id,
    name: doc.name,
    nmc_reg_no: doc.nmc_reg_no,
    specialty: doc.specialty,
    clinic_name: doc.clinic_name,
  };
  res.json({
    role: 'doctor',
    token: signSessionToken({ role: 'doctor', id: doc.id, name: doc.name }),
    user,
  });
});

// Doctor Registration (NMC Verification Queue)
router.post('/auth/doctor/signup', (req, res) => {
  const { name, email, password, qualification, specialty, nmc_reg_no, clinic_name, city } = req.body;
  if (!name || !email || !password || !nmc_reg_no) {
    return res.status(400).json({ error: 'Name, email, password, and NMC Registration No. are required.' });
  }

  const exists = db
    .prepare('SELECT id FROM doctors WHERE UPPER(nmc_reg_no) = UPPER(?) OR LOWER(email) = LOWER(?)')
    .get(nmc_reg_no.trim(), email.trim());
  if (exists) {
    return res.status(409).json({ error: 'A clinician with this NMC registration or email already exists.' });
  }

  db.prepare(
    `INSERT INTO doctors (name, email, password_hash, qualification, specialty, nmc_reg_no, clinic_id, clinic_name, city, status, document_ref, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, 'Pending', ?, ?)`
  ).run(
    name.trim(),
    email.trim().toLowerCase(),
    hashPassword(password),
    qualification || 'MD (Internal Medicine)',
    specialty || 'Internal Medicine',
    nmc_reg_no.trim().toUpperCase(),
    clinic_name || 'Shivamogga Care Clinic',
    String(city || '').trim() || 'Shivamogga',
    `NMC_CERT_${nmc_reg_no.trim().toUpperCase()}.pdf`,
    new Date().toISOString()
  );

  recordAudit({
    eventType: 'Doctor Verification',
    clinicName: clinic_name || 'Shivamogga Care Clinic',
    actorName: name.trim(),
    actorRole: 'Doctor',
    details: `Submitted clinician registration (${nmc_reg_no.trim().toUpperCase()}) — pending Admin review`,
  });

  res.status(201).json({
    pending: true,
    message: 'Registration submitted. An administrator must verify your NMC registration before clinical sign-in.',
  });
});

// Caregiver Consent-Token Sign-In
router.post('/auth/caregiver/signin', (req, res) => {
  const { token, caregiverName } = req.body;
  if (!token) return res.status(400).json({ error: 'Patient caregiver access token is required.' });

  const patient = db
    .prepare('SELECT * FROM patients WHERE UPPER(caregiver_token) = UPPER(?)')
    .get(token.trim());

  if (!patient) {
    return res.status(404).json({ error: 'Caregiver access token not recognized.' });
  }

  const cgName = caregiverName?.trim() || patient.caregiver_name;
  res.json({
    role: 'caregiver',
    token: signSessionToken({ role: 'caregiver', patientId: patient.id, name: cgName }),
    user: {
      patientId: patient.id,
      patientName: patient.name,
      caregiverName: cgName,
      consentActive: Boolean(patient.caregiver_consent),
    },
  });
});

// Hospital Admin Sign-In
router.post('/auth/admin/signin', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Hospital Admin email and password are required.' });
  }

  const admin = db.prepare('SELECT * FROM admins WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (!admin || !verifyPassword(password, admin.password_hash)) {
    return res.status(401).json({ error: 'Invalid hospital administrator credentials.' });
  }

  res.json({
    role: 'admin',
    token: signSessionToken({ role: 'admin', id: admin.id, name: admin.name }),
    user: { id: admin.id, name: admin.name, email: admin.email, title: 'Hospital Governance Admin' },
  });
});

// Hidden Website / Project Admin Sign-In (/platform-admin only; requires server-side PROJECT_ADMIN_KEY)
router.post('/auth/project-admin/signin', (req, res) => {
  const { email, password, accessKey } = req.body;
  if (!email || !password || !accessKey) {
    return res.status(400).json({ error: 'Email, password, and Platform Access Key are required.' });
  }

  const expectedEmail = (process.env.PROJECT_ADMIN_EMAIL || 'platform@chronictracker.in').toLowerCase();
  const expectedPass = process.env.PROJECT_ADMIN_PASSWORD || 'PlatformRoot#2026';
  const expectedKey = process.env.PROJECT_ADMIN_KEY || 'CT-ROOT-9482';

  const safeEq = (a, b) => {
    const ba = Buffer.from(String(a));
    const bb = Buffer.from(String(b));
    return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
  };

  if (
    email.trim().toLowerCase() !== expectedEmail ||
    !safeEq(password, expectedPass) ||
    !safeEq(accessKey.trim(), expectedKey)
  ) {
    return res.status(401).json({ error: 'Invalid Project Admin credentials or access key.' });
  }

  res.json({
    role: 'project_admin',
    token: signSessionToken({ role: 'project_admin', id: 0, name: 'Platform Owner (Project Admin)' }),
    user: { id: 0, name: 'Platform Owner', email: expectedEmail, title: 'Website / Project Admin' },
  });
});

// Live role-scoped notification bell feed (Authenticated)
router.get('/notifications', requireRole('patient', 'doctor', 'caregiver', 'admin', 'project_admin'), (req, res) => {
  const role = req.auth.role === 'project_admin' ? 'admin' : req.auth.role;
  const id = role === 'patient' ? req.auth.id : role === 'caregiver' ? req.auth.patientId : req.auth.id;
  const items = [];

  if (role === 'patient' && id) {
    const pendingReps = db
      .prepare("SELECT id, file_name FROM lab_reports WHERE patient_id = ? AND verification_status != 'Verified'")
      .all(id);
    for (const r of pendingReps) {
      items.push({ id: `rep-${r.id}`, level: 'amber', text: `Verify lab report: ${r.file_name}` });
    }
    const pendingTr = db
      .prepare("SELECT id, reason FROM doctor_transfers WHERE patient_id = ? AND status = 'Awaiting Patient Consent'")
      .all(id);
    for (const t of pendingTr) {
      items.push({ id: `tr-${t.id}`, level: 'sky', text: `Specialist transfer awaiting your approval (${t.reason})` });
    }
  } else if (role === 'doctor') {
    const pendingReps = db
      .prepare(
        `SELECT r.id, r.file_name, p.name as patient_name
         FROM lab_reports r JOIN patients p ON r.patient_id = p.id
         WHERE r.verification_status = 'Pending Verification' LIMIT 6`
      )
      .all();
    for (const r of pendingReps) {
      items.push({ id: `drep-${r.id}`, level: 'amber', text: `${r.patient_name}: ${r.file_name} pending verification` });
    }
    const criticalVitals = db
      .prepare(
        `SELECT v.id, v.systolic_bp, v.fasting_sugar, p.name as patient_name
         FROM vitals_logs v JOIN patients p ON v.patient_id = p.id
         WHERE v.systolic_bp >= 160 OR v.fasting_sugar >= 200
         ORDER BY v.id DESC LIMIT 4`
      )
      .all();
    for (const cv of criticalVitals) {
      items.push({
        id: `crit-${cv.id}`,
        level: 'rose',
        text: `Critical home vital for ${cv.patient_name} (BP ${cv.systolic_bp} / Sugar ${cv.fasting_sugar})`,
      });
    }
  } else if (role === 'caregiver' && id) {
    const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
    if (patient && !patient.caregiver_consent) {
      items.push({ id: 'cg-revoked', level: 'rose', text: 'Caregiver access was revoked by patient.' });
    } else if (patient) {
      const pending = db
        .prepare("SELECT id, file_name FROM lab_reports WHERE patient_id = ? AND verification_status != 'Verified'")
        .all(id);
      for (const p of pending) {
        items.push({ id: `cg-rep-${p.id}`, level: 'amber', text: `Assisted verification needed: ${p.file_name}` });
      }
      if (patient.next_followup_date && patient.next_followup_date < '2026-11-26') {
        items.push({ id: 'cg-overdue', level: 'rose', text: `OPD review overdue since ${patient.next_followup_date}` });
      }
    }
  } else if (role === 'admin') {
    const pendingDocs = db.prepare("SELECT id, name, nmc_reg_no FROM doctors WHERE status = 'Pending'").all();
    for (const d of pendingDocs) {
      items.push({ id: `adm-doc-${d.id}`, level: 'amber', text: `Verify clinician: ${d.name} (${d.nmc_reg_no})` });
    }
    const inqCount = db.prepare('SELECT COUNT(*) as c FROM contact_inquiries').get().c;
    if (inqCount > 0) {
      items.push({ id: 'adm-inq', level: 'sky', text: `${inqCount} clinic/contact inquiry(ies) received` });
    }
  }

  res.json(items);
});

export default router;
