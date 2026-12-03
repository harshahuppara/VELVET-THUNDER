import express from 'express';
import db from '../db.js';
import { evaluatePatientClinicalState } from '../services/clinicalRules.js';
import { buildBeforeVisitPrep } from '../services/aiExtractor.js';
import { recordAudit } from '../services/auditService.js';
import { validateSubmittedLabVerification } from '../services/securityGuard.js';
import {
  requireRole,
  encryptField,
  decryptField,
  maskPatientCode,
  sanitizePatient,
} from '../services/securityService.js';

const router = express.Router();

router.use(requireRole('caregiver'));

function assertCaregiverLink(req, res, targetPatientId) {
  if (req.auth.patientId !== Number(targetPatientId)) {
    res.status(403).json({ error: 'Access denied: caregiver token does not match this patient.' });
    return null;
  }
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(targetPatientId);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found' });
    return null;
  }
  return patient;
}

// Consent-Gated Caregiver View Payload
router.get('/patients/:id/view', (req, res) => {
  const patient = assertCaregiverLink(req, res, req.params.id);
  if (!patient) return;

  if (!patient.caregiver_consent) {
    return res.json({
      consentActive: false,
      patient: {
        id: patient.id,
        name: patient.name,
        age: patient.age,
        caregiver_name: patient.caregiver_name,
        caregiver_relation: patient.caregiver_relation,
        caregiver_consent: 0,
      },
    });
  }

  const clinical = evaluatePatientClinicalState(patient);
  const instructions = db
    .prepare('SELECT * FROM doctor_instructions WHERE patient_id = ? ORDER BY id DESC')
    .all(patient.id);
  const lang = req.query.lang || patient.preferred_lang || 'EN';
  const prepSheet = buildBeforeVisitPrep({ latestValues: clinical.latestValues, lang });

  res.json({
    consentActive: true,
    patient: sanitizePatient(patient),
    clinical,
    instructions,
    prepSheet,
  });
});

// Caregiver Assisted Transcription Verification of Pending Lab Reports (separate from final Doctor Approval)
router.patch('/reports/:reportId/confirm', (req, res) => {
  const report = db.prepare('SELECT * FROM lab_reports WHERE id = ?').get(req.params.reportId);
  if (!report) return res.status(404).json({ error: 'Report not found' });

  const patient = assertCaregiverLink(req, res, report.patient_id);
  if (!patient) return;
  if (!patient.caregiver_consent) {
    return res.status(403).json({ error: 'Caregiver consent has been revoked by the patient' });
  }
  if (report.doctor_approval_status === 'Doctor Approved') {
    return res.status(409).json({ error: 'This report has already been approved by a doctor and is locked.' });
  }
  if (report.verification_status === 'Human Verified') {
    return res.status(409).json({ error: 'Duplicate verification rejected: already human-verified and awaiting doctor approval.' });
  }

  const { biomarkers, decisions } = req.body || {};
  const nowIso = new Date().toISOString();
  const actorName = req.auth.name || patient.caregiver_name || 'Caregiver';
  let storedComparison = null;
  try {
    if (report.comparison_summary_json) {
      storedComparison = JSON.parse(decryptField(report.comparison_summary_json));
    }
  } catch {
    storedComparison = null;
  }

  let validatedBio;
  let updatedComp = storedComparison;
  if (decisions || biomarkers) {
    const check = validateSubmittedLabVerification({
      decisions,
      biomarkers,
      storedComparison,
      actorName,
      nowIso,
    });
    if (!check.valid) {
      return res.status(422).json({ error: check.reason });
    }
    validatedBio = check.biomarkers;
    updatedComp = check.updatedComparison;
  } else {
    validatedBio = JSON.parse(decryptField(report.biomarkers_json) || '[]');
  }

  db.prepare(
    `UPDATE lab_reports
     SET verification_status = 'Human Verified', biomarkers_json = ?, comparison_summary_json = ?,
         human_verified_by = ?, human_verified_role = 'Caregiver', human_verified_at = ?,
         doctor_approval_status = 'Pending Doctor Approval'
     WHERE id = ?`
  ).run(
    encryptField(JSON.stringify(validatedBio)),
    updatedComp ? encryptField(JSON.stringify(updatedComp)) : report.comparison_summary_json,
    actorName,
    nowIso,
    report.id
  );

  db.prepare(
    `INSERT INTO lab_verification_events (report_id, patient_id, actor_role, actor_id, actor_name, action, summary_json, created_at)
     VALUES (?, ?, 'caregiver', ?, ?, 'caregiver_transcription_verified', ?, ?)`
  ).run(
    report.id,
    patient.id,
    req.auth.id || 0,
    actorName,
    encryptField(JSON.stringify({ selected_count: validatedBio.length })),
    nowIso
  );

  recordAudit({
    eventType: 'Report Verification',
    clinicName: patient.clinic_name,
    actorName: `${actorName} (Caregiver)`,
    actorRole: 'Caregiver',
    details: `Assisted transcription verification completed for ${maskPatientCode(patient.patient_code)} (${report.file_name}) — Pending Doctor Approval`,
  });

  res.json({
    id: report.id,
    verification_status: 'Human Verified',
    doctor_approval_status: 'Pending Doctor Approval',
    human_verified_at: nowIso,
  });
});

// Caregiver schedules/resolves overdue follow-up action
router.post('/patients/:id/escalate-followup', (req, res) => {
  const patient = assertCaregiverLink(req, res, req.params.id);
  if (!patient) return;
  if (!patient.caregiver_consent) {
    return res.status(403).json({ error: 'Caregiver consent required' });
  }

  const nextDate = req.body.newDate || '2026-12-05';
  db.prepare('UPDATE patients SET next_followup_date = ? WHERE id = ?').run(nextDate, patient.id);

  recordAudit({
    eventType: 'Caregiver Consent',
    clinicName: patient.clinic_name,
    actorName: `${req.auth.name || patient.caregiver_name} (Caregiver)`,
    actorRole: 'Caregiver',
    details: `Caregiver scheduled overdue OPD follow-up for ${maskPatientCode(patient.patient_code)} on ${nextDate}`,
  });

  res.json({ ok: true, next_followup_date: nextDate });
});

export default router;
