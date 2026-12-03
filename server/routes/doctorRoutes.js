import express from 'express';
import db from '../db.js';
import { evaluatePatientClinicalState } from '../services/clinicalRules.js';
import { recordAudit } from '../services/auditService.js';

const router = express.Router();

// List doctors & clinics for Demo Login / Transfer dropdown
router.get('/clinicians', (_req, res) => {
  const doctors = db.prepare('SELECT * FROM doctors ORDER BY id ASC').all();
  const clinics = db.prepare('SELECT * FROM clinics ORDER BY id ASC').all();
  res.json({ doctors, clinics });
});

// Verified Clinician Sign-Up (new clinicians start Pending until Admin verifies NMC Reg No)
router.post('/signup', (req, res) => {
  const { name, qualification, specialty, nmc_reg_no, clinic_name, document_ref } = req.body;
  if (!name || !nmc_reg_no) {
    return res.status(400).json({ error: 'Doctor name and NMC Registration No. are required' });
  }
  const existing = db.prepare('SELECT id FROM doctors WHERE nmc_reg_no = ?').get(nmc_reg_no.trim());
  if (existing) {
    return res.status(409).json({ error: 'A clinician with this NMC registration already exists' });
  }

  const info = db
    .prepare(
      `INSERT INTO doctors (name, qualification, specialty, nmc_reg_no, clinic_id, clinic_name, status, document_ref, created_at)
       VALUES (?, ?, ?, ?, 1, ?, 'Pending', ?, ?)`
    )
    .run(
      name,
      qualification || 'MD (Internal Medicine)',
      specialty || 'Internal Medicine',
      nmc_reg_no.trim(),
      clinic_name || 'Shivamogga Care Clinic',
      document_ref || `NMC_CERT_${nmc_reg_no.trim()}.pdf`,
      new Date().toISOString()
    );

  recordAudit({
    eventType: 'Doctor Verification',
    clinicName: clinic_name || 'Shivamogga Care Clinic',
    actorName: name,
    actorRole: 'Doctor',
    details: `Submitted clinician registration (${nmc_reg_no}) — pending Admin review`,
  });

  res.status(201).json(db.prepare('SELECT * FROM doctors WHERE id = ?').get(info.lastInsertRowid));
});

// Exception-Only Triage Queue
router.get('/triage', (req, res) => {
  const filter = req.query.filter || 'All';
  const includeStable = req.query.includeStable === '1';
  const patients = db.prepare('SELECT * FROM patients ORDER BY id ASC').all();

  const evaluated = patients.map((p) => {
    const clinical = evaluatePatientClinicalState(p);
    return {
      ...p,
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

// 15-Second Pre-Consult Clinical Brief for selected patient
router.get('/patients/:id/brief', (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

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
    .all(patient.id);
  const overrides = db
    .prepare('SELECT * FROM tier2_overrides WHERE patient_id = ? ORDER BY id DESC')
    .all(patient.id);

  res.json({ patient, clinical, instructions, transfers, overrides });
});

// Add Walk-in / Elderly Patient from Dashboard with instant invite code
router.post('/patients', (req, res) => {
  const { name, age, gender, phone, diagnosis_mode, diagnosis_label, caregiver_name, doctor_id } = req.body;
  if (!name) return res.status(400).json({ error: 'Patient name is required' });

  const doc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(doctor_id || 1);
  const count = db.prepare('SELECT COUNT(*) as c FROM patients').get().c;
  const code = `P${10460 + count + 1}`;
  const inviteCode = `INV-${10460 + count + 1}`;
  const isUnknown = diagnosis_mode === 'unknown';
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
      Number(age || 60),
      gender || 'Male',
      phone || '+91-98450-00000',
      isUnknown ? 'unknown' : 'known',
      isUnknown ? 'Unsure / Not Diagnosed Yet' : diagnosis_label || 'T2DM, Hypertension',
      isUnknown ? 0 : 1,
      doc?.id || 1,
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

  const created = db.prepare('SELECT * FROM patients WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ patient: created, inviteCode });
});

// Confirm Official Diagnosis for Unknown Diagnosis Mode patients
router.patch('/patients/:id/confirm-diagnosis', (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const { diagnosis_label, doctor_name } = req.body;
  db.prepare(
    `UPDATE patients SET diagnosis_mode = 'known', diagnosis_label = ?, diagnosis_confirmed = 1 WHERE id = ?`
  ).run(diagnosis_label || 'T2DM', patient.id);

  recordAudit({
    eventType: 'Diagnosis Confirmed',
    clinicName: patient.clinic_name,
    actorName: doctor_name || 'Dr. Ananya Rao',
    actorRole: 'Doctor',
    details: `Confirmed official diagnosis "${diagnosis_label}" for ${patient.name} (${patient.patient_code})`,
  });

  res.json(db.prepare('SELECT * FROM patients WHERE id = ?').get(patient.id));
});

// Verify a pending lab report from Doctor Dashboard
router.patch('/reports/:reportId/verify', (req, res) => {
  const report = db.prepare('SELECT * FROM lab_reports WHERE id = ?').get(req.params.reportId);
  if (!report) return res.status(404).json({ error: 'Report not found' });

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(report.patient_id);
  const { biomarkers, doctor_name } = req.body;
  const bioJson = biomarkers ? JSON.stringify(biomarkers) : report.biomarkers_json;

  db.prepare(`UPDATE lab_reports SET verification_status = 'Verified', biomarkers_json = ? WHERE id = ?`).run(
    bioJson,
    report.id
  );

  const firstBio = JSON.parse(bioJson)[0];
  recordAudit({
    eventType: 'Report Verification',
    clinicName: patient.clinic_name,
    actorName: doctor_name || 'Dr. Ananya Rao',
    actorRole: 'Doctor',
    details: `Lab report verified (${firstBio?.name}: ${firstBio?.value}${firstBio?.unit}) for ${patient.name}`,
  });

  res.json({ id: report.id, verification_status: 'Verified' });
});

// 1-Click Approved Next Actions pushed to Patient & Caregiver
router.post('/patients/:id/actions', (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const { presets = [], customNote, dueDate, doctorId = 1 } = req.body;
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
    insert.run(patient.id, doctorId, item.title, item.category || 'lab', dueDate || '2026-12-15', now);
  }

  if (dueDate) {
    db.prepare('UPDATE patients SET next_followup_date = ? WHERE id = ?').run(dueDate, patient.id);
  }

  res.status(201).json({ added: items.length });
});

// Tier 2 Patient-Specific Rule Overrides (preserving Tier 1 ICMR baselines in audit logs)
router.post('/patients/:id/overrides', (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const { parameter_key, custom_target_max, custom_target_display, reason, doctor_id = 1, doctor_name } = req.body;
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
      doctor_id,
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
    actorName: doctor_name || 'Dr. Ananya Rao',
    actorRole: 'Doctor',
    details: `${tier1.parameter_label} target updated to ${custom_target_display} (Tier 1 baseline: ${tier1.target_display}; ${reason || 'Clinical override'})`,
  });

  res.status(201).json({ ok: true });
});

// Initiate Consented Doctor-to-Doctor Transfer
router.post('/patients/:id/transfer', (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  const { from_doctor_id = 1, to_doctor_id, clinical_note, reason } = req.body;
  const fromDoc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(from_doctor_id);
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
    .run(patient.id, from_doctor_id, to_doctor_id, clinical_note || 'Specialist consult requested', reason || 'Specialist Handoff', new Date().toISOString());

  recordAudit({
    eventType: 'Doctor-to-Doctor Transfer',
    clinicName: toDoc.clinic_name,
    actorName: fromDoc?.name || 'Dr. Ananya Rao',
    actorRole: 'Doctor',
    details: `Transfer initiated to ${toDoc.name} (${toDoc.specialty}) for ${patient.name} — awaiting patient consent`,
  });

  res.status(201).json({ id: info.lastInsertRowid, status: 'Awaiting Patient Consent' });
});

export default router;
