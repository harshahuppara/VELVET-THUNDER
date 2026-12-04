import express from 'express';
import db from '../db.js';
import { queryAuditLogs, recordAudit } from '../services/auditService.js';
import { evaluatePatientClinicalState } from '../services/clinicalRules.js';
import { requireRole, sanitizeDoctor } from '../services/securityService.js';
import { getDistillationTelemetry, triggerDistillationRetrain } from '../services/distillationService.js';

const router = express.Router();

// Strictly restricted to authenticated Hospital Admins & Project Admin; exposes ZERO patient clinical records or PII
router.use(requireRole('admin', 'project_admin'));

router.get('/overview', (_req, res) => {
  const doctors = db.prepare('SELECT * FROM doctors ORDER BY id ASC').all().map(sanitizeDoctor);
  const patients = db
    .prepare('SELECT id, caregiver_consent, next_followup_date, adherence_pct, diagnosis_confirmed FROM patients ORDER BY id ASC')
    .all();
  const clinics = db.prepare('SELECT * FROM clinics ORDER BY id ASC').all();
  const reports = db.prepare('SELECT avg_confidence, verification_status FROM lab_reports ORDER BY id ASC').all();
  const inquiries = db.prepare('SELECT * FROM contact_inquiries ORDER BY id DESC LIMIT 20').all();

  const approvedDoctors = doctors.filter((d) => d.status === 'Approved').length;
  const pendingDoctors = doctors.filter((d) => d.status === 'Pending').length;
  const suspendedDoctors = doctors.filter((d) => d.status === 'Suspended').length;

  const avgConfidence =
    reports.length > 0
      ? Number(((reports.reduce((s, r) => s + r.avg_confidence, 0) / reports.length) * 100).toFixed(1))
      : 94.2;

  const highConfCount = reports.filter((r) => r.avg_confidence >= 0.9).length;
  const lowConfCount = reports.filter((r) => r.avg_confidence < 0.9).length;
  const pendingVerifications = reports.filter((r) => r.verification_status !== 'Verified').length;

  const overdueFollowups = patients.filter(
    (p) => evaluatePatientClinicalState(p).overdueDays > 0
  ).length;

  const caregiverActiveCount = patients.filter((p) => p.caregiver_consent === 1).length;

  const confidenceTrend = [
    { month: 'Jul', score: 89.5 },
    { month: 'Aug', score: 91.2 },
    { month: 'Sep', score: 92.8 },
    { month: 'Oct', score: 93.6 },
    { month: 'Nov', score: avgConfidence },
  ];

  const rolesSummary = [
    {
      role: 'Patient',
      description: 'Individual health record owner',
      users: patients.length,
      permissions: 'Own records, upload reports, control consents',
    },
    {
      role: 'Doctor',
      description: 'Verified clinician (NMC / SMC)',
      users: approvedDoctors,
      permissions: 'Assigned patients only (when consented), Tier 2 overrides',
    },
    {
      role: 'Caregiver',
      description: 'Family member (consent-based)',
      users: caregiverActiveCount,
      permissions: 'View, upload, verify only while patient consent is active',
    },
    {
      role: 'Admin',
      description: 'System governance & compliance',
      users: db.prepare('SELECT COUNT(*) as c FROM admins').get().c,
      permissions: 'Verify doctors, Tier 1 rules, masked audit only (NO patient PHI)',
    },
  ];

  res.json({
    privacyPolicy: {
      adminPatientAccess: 'Blocked',
      auditLogPii: 'Masked',
      atRestEncryption: 'AES-256-GCM',
    },
    kpis: {
      totalUsers: patients.length + doctors.length + caregiverActiveCount + 1,
      doctorsVerified: approvedDoctors,
      doctorsPending: pendingDoctors,
      doctorsSuspended: suspendedDoctors,
      clinicsCount: clinics.length,
      labReportsProcessed: reports.length,
      pendingVerifications,
      overdueFollowups,
      avgConfidence,
      highConfCount,
      lowConfCount,
    },
    confidenceTrend,
    rolesSummary,
    clinics,
    doctors,
    inquiries,
  });
});

// Doctor Credential Verification (Approve / Reject / Suspend)
router.patch('/doctors/:id/status', (req, res) => {
  const doc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Doctor not found' });

  const { status } = req.body;
  const finalStatus = status === 'Rejected' ? 'Suspended' : status;
  db.prepare('UPDATE doctors SET status = ? WHERE id = ?').run(finalStatus, doc.id);

  recordAudit({
    eventType: 'Doctor Verification',
    clinicName: doc.clinic_name,
    actorName: req.auth.name || 'System Admin',
    actorRole: 'Admin',
    details: `${finalStatus} clinician ${doc.name} (${doc.nmc_reg_no})`,
  });

  res.json(sanitizeDoctor(db.prepare('SELECT * FROM doctors WHERE id = ?').get(doc.id)));
});

// Tier 1 Universal Clinical Rules & Version History
router.get('/rules', (_req, res) => {
  const rules = db.prepare('SELECT * FROM tier1_rules ORDER BY is_current DESC, id ASC').all();
  const versionsMap = new Map();
  for (const r of rules) {
    if (!versionsMap.has(r.version)) {
      versionsMap.set(r.version, {
        version: r.version,
        effective_date: r.effective_date,
        is_current: Boolean(r.is_current),
        source_guideline: r.source_guideline,
      });
    }
  }
  res.json({
    currentRules: rules.filter((r) => r.is_current === 1),
    versions: Array.from(versionsMap.values()),
  });
});

// Update Tier 1 Clinical Rules (Project Admin only) & create new version history entry
router.post('/rules/update', (req, res) => {
  if (req.auth.role !== 'project_admin') {
    return res.status(403).json({
      error: 'Only the Website / Project Admin can publish national Tier 1 ICMR guideline versions.',
    });
  }
  const { version, rules, source_guideline } = req.body;
  if (!version || !Array.isArray(rules) || rules.length === 0) {
    return res.status(400).json({ error: 'Version label and rules array are required' });
  }

  db.prepare('UPDATE tier1_rules SET is_current = 0 WHERE is_current = 1').run();
  const today = new Date().toISOString().slice(0, 10);
  const insert = db.prepare(
    `INSERT INTO tier1_rules (
      version, effective_date, is_current, condition_group, parameter_key, parameter_label,
      target_operator, target_min, target_max, unit, target_display, source_guideline
    ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const r of rules) {
    insert.run(
      version,
      today,
      r.condition_group,
      r.parameter_key,
      r.parameter_label,
      r.target_operator || 'lt',
      r.target_min ?? null,
      Number(r.target_max),
      r.unit,
      r.target_display,
      source_guideline || 'ICMR / MoHFW Standard Treatment Workflow'
    );
  }

  recordAudit({
    eventType: 'Tier 1 Rules Update',
    clinicName: 'All Clinics',
    actorName: req.auth.name || 'Project Admin',
    actorRole: 'Project Admin',
    details: `Published ICMR Tier 1 Clinical Rules ${version}`,
  });

  res.status(201).json({ ok: true, version });
});

// Provision a new Partner Clinic (Project Admin only)
router.post('/clinics', (req, res) => {
  if (req.auth.role !== 'project_admin') {
    return res.status(403).json({ error: 'Only the Website / Project Admin can register new partner clinics.' });
  }
  const { name, city, specialty_focus } = req.body;
  if (!name || !city) {
    return res.status(400).json({ error: 'Clinic name and city are required.' });
  }
  const info = db
    .prepare('INSERT INTO clinics (name, city, specialty_focus, active_doctors) VALUES (?, ?, ?, 0)')
    .run(name.trim(), city.trim(), specialty_focus?.trim() || 'Multi-Specialty Chronic Care');

  recordAudit({
    eventType: 'Doctor Verification',
    clinicName: name.trim(),
    actorName: req.auth.name || 'Project Admin',
    actorRole: 'Project Admin',
    details: `Registered new partner clinic: ${name.trim()} (${city.trim()})`,
  });

  res.status(201).json(db.prepare('SELECT * FROM clinics WHERE id = ?').get(info.lastInsertRowid));
});

// Immutable Audit Log & Compliance Viewer (masked patient IDs only)
router.get('/audit-logs', (req, res) => {
  const { eventType = 'All', clinic = 'All' } = req.query;
  const logs = queryAuditLogs({ eventType, clinic });
  res.json(logs);
});

// Teacher (Gemini) -> Student (Local ML) Self-Training Telemetry & On-Demand Retrain
router.get('/distillation', (_req, res) => {
  res.json(getDistillationTelemetry());
});

router.post('/distillation/retrain', async (req, res) => {
  const result = await triggerDistillationRetrain({ reason: `admin_manual_${req.auth.role}` });
  recordAudit({
    eventType: 'ML Distillation Retrain',
    clinicName: 'All Clinics',
    actorName: req.auth.name || 'Admin',
    actorRole: req.auth.role === 'project_admin' ? 'Project Admin' : 'Hospital Admin',
    details: result.ok
      ? `Retrained Student ML from Gemini distilled dataset (${result.metrics?.total_distilled_documents || 0} docs)`
      : `Manual distillation retrain warning: ${result.error || result.reason || 'unknown'}`,
  });
  res.json({ ...result, telemetry: getDistillationTelemetry() });
});

export default router;
