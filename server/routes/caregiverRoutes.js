import express from 'express';
import db from '../db.js';
import { evaluatePatientClinicalState } from '../services/clinicalRules.js';
import { buildBeforeVisitPrep } from '../services/aiExtractor.js';
import { recordAudit } from '../services/auditService.js';

const router = express.Router();

// List patients linked to a caregiver for the patient switcher
router.get('/patients', (_req, res) => {
  const patients = db
    .prepare(
      'SELECT id, patient_code, name, age, caregiver_name, caregiver_relation, caregiver_consent, caregiver_consent_date, caregiver_token FROM patients ORDER BY id ASC'
    )
    .all();
  res.json(patients);
});

// Consent-Gated Caregiver View Payload
router.get('/patients/:id/view', (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });

  // Zero-Friction Consent-Gated Access check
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
    patient,
    clinical,
    instructions,
    prepSheet,
  });
});

// Caregiver Assisted Verification of Pending Lab Reports
router.patch('/reports/:reportId/confirm', (req, res) => {
  const report = db.prepare('SELECT * FROM lab_reports WHERE id = ?').get(req.params.reportId);
  if (!report) return res.status(404).json({ error: 'Report not found' });

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(report.patient_id);
  if (!patient?.caregiver_consent) {
    return res.status(403).json({ error: 'Caregiver consent has been revoked by the patient' });
  }

  const { biomarkers } = req.body;
  const bioJson = biomarkers ? JSON.stringify(biomarkers) : report.biomarkers_json;
  db.prepare(`UPDATE lab_reports SET verification_status = 'Verified', biomarkers_json = ? WHERE id = ?`).run(
    bioJson,
    report.id
  );

  recordAudit({
    eventType: 'Report Verification',
    clinicName: patient.clinic_name,
    actorName: `${patient.caregiver_name} (Caregiver)`,
    actorRole: 'Caregiver',
    details: `Assisted verification completed for ${patient.name} (${report.file_name})`,
  });

  res.json({ id: report.id, verification_status: 'Verified' });
});

// Caregiver schedules/resolves overdue follow-up action
router.post('/patients/:id/escalate-followup', (req, res) => {
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(req.params.id);
  if (!patient) return res.status(404).json({ error: 'Patient not found' });
  if (!patient.caregiver_consent) {
    return res.status(403).json({ error: 'Caregiver consent required' });
  }

  const nextDate = req.body.newDate || '2026-12-05';
  db.prepare('UPDATE patients SET next_followup_date = ? WHERE id = ?').run(nextDate, patient.id);

  recordAudit({
    eventType: 'Caregiver Consent',
    clinicName: patient.clinic_name,
    actorName: `${patient.caregiver_name} (Caregiver)`,
    actorRole: 'Caregiver',
    details: `Caregiver scheduled overdue OPD follow-up for ${patient.name} on ${nextDate}`,
  });

  res.json({ ok: true, next_followup_date: nextDate });
});

export default router;
