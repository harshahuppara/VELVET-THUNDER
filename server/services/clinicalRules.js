import db from '../db.js';
import { decryptField } from './securityService.js';

/**
 * Evaluates a patient's latest biomarkers and vitals against Tier 1 ICMR rules
 * and Tier 2 patient-specific overrides, returning triage flags and a 3-line clinical brief.
 */
export function getActiveTier1Rules() {
  return db.prepare('SELECT * FROM tier1_rules WHERE is_current = 1 ORDER BY id ASC').all();
}

export function getPatientEffectiveTargets(patientId) {
  const tier1 = getActiveTier1Rules();
  const overrides = db.prepare('SELECT * FROM tier2_overrides WHERE patient_id = ?').all(patientId);
  const overrideMap = Object.fromEntries(overrides.map((o) => [o.parameter_key, o]));

  return tier1.map((rule) => {
    const ov = overrideMap[rule.parameter_key];
    return {
      parameter_key: rule.parameter_key,
      parameter_label: rule.parameter_label,
      condition_group: rule.condition_group,
      unit: rule.unit,
      tier1_target_max: rule.target_max,
      tier1_target_min: rule.target_min,
      tier1_display: rule.target_display,
      effective_max: ov ? ov.custom_target_max : rule.target_max,
      effective_display: ov ? ov.custom_target_display : rule.target_display,
      has_override: Boolean(ov),
      override_reason: ov ? ov.reason : null,
    };
  });
}

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function evaluatePatientClinicalState(patient) {
  const eventsByReport = new Map();
  try {
    const events = db
      .prepare('SELECT id, report_id, actor_role, actor_name, action, created_at, summary_json FROM lab_verification_events WHERE patient_id = ? ORDER BY id ASC')
      .all(patient.id);
    for (const ev of events) {
      const list = eventsByReport.get(ev.report_id) || [];
      list.push({
        id: ev.id,
        actor_role: ev.actor_role,
        actor_name: ev.actor_name,
        action: ev.action,
        created_at: ev.created_at,
        summary: safeJsonParse(decryptField(ev.summary_json), {}),
      });
      eventsByReport.set(ev.report_id, list);
    }
  } catch {
    // Table may not exist during partial test mocks
  }

  const reports = db
    .prepare('SELECT * FROM lab_reports WHERE patient_id = ? ORDER BY report_date ASC, id ASC')
    .all(patient.id)
    .map((r) => ({
      ...r,
      biomarkers: safeJsonParse(decryptField(r.biomarkers_json), []),
      dual_extraction: r.dual_extraction_json ? safeJsonParse(decryptField(r.dual_extraction_json), null) : null,
      comparison: r.comparison_summary_json ? safeJsonParse(decryptField(r.comparison_summary_json), null) : null,
      verification_events: eventsByReport.get(r.id) || [],
    }));

  const vitals = db
    .prepare('SELECT * FROM vitals_logs WHERE patient_id = ? ORDER BY log_date ASC, id ASC')
    .all(patient.id);

  const targets = getPatientEffectiveTargets(patient.id);
  const targetMap = Object.fromEntries(targets.map((t) => [t.parameter_key, t]));

  const latestReport = reports[reports.length - 1] || null;
  const prevReport = reports.length > 1 ? reports[reports.length - 2] : null;
  const latestVital = vitals[vitals.length - 1] || null;

  const findBio = (rep, key) => rep?.biomarkers?.find((b) => b.key === key)?.value ?? null;
  const latestHba1c = findBio(latestReport, 'hba1c');
  const prevHba1c = findBio(prevReport, 'hba1c');
  const latestFasting = findBio(latestReport, 'fasting_glucose');
  const latestPP = findBio(latestReport, 'pp_glucose');
  const latestLdl = findBio(latestReport, 'ldl');
  const prevLdl = findBio(prevReport, 'ldl');

  const hba1cTarget = targetMap.hba1c?.effective_max ?? 7.0;
  const bpSysTarget = targetMap.systolic_bp?.effective_max ?? 140;
  const ldlTarget = targetMap.ldl?.effective_max ?? 100;

  const exceptions = [];
  let triageCategory = 'Stable';
  let triageSummary = 'All biomarkers within target';

  // Check overdue follow-up
  const refToday = new Date('2026-11-26T00:00:00Z');
  let overdueDays = 0;
  if (patient.next_followup_date) {
    const due = new Date(`${patient.next_followup_date}T00:00:00Z`);
    const diff = Math.floor((refToday - due) / (1000 * 60 * 60 * 24));
    if (diff > 0) overdueDays = diff;
  }

  const isCriticalVital =
    (latestVital && (latestVital.systolic_bp >= 160 || latestVital.diastolic_bp >= 100)) ||
    (latestVital && latestVital.fasting_sugar >= 200);

  if (isCriticalVital) {
    exceptions.push('Abnormal');
    triageCategory = 'Abnormal';
    triageSummary = `CRITICAL VITAL: BP ${latestVital.systolic_bp}/${latestVital.diastolic_bp} · Sugar ${latestVital.fasting_sugar}`;
  }

  // Evaluate rising trends
  if (latestHba1c != null && prevHba1c != null && latestHba1c - prevHba1c >= 0.3) {
    exceptions.push('Rising');
    triageCategory = 'Rising';
    triageSummary = `HbA1c rising (${prevHba1c} → ${latestHba1c}%)`;
  } else if (latestLdl != null && prevLdl != null && latestLdl - prevLdl >= 15) {
    exceptions.push('Rising');
    triageCategory = 'Rising';
    triageSummary = `LDL rising (${prevLdl} → ${latestLdl})`;
  }

  // Evaluate abnormal baselines
  if (latestVital && latestVital.systolic_bp >= bpSysTarget) {
    exceptions.push('Abnormal');
    if (triageCategory === 'Stable') {
      triageCategory = 'Abnormal';
      triageSummary = `BP above target (${latestVital.systolic_bp}/${latestVital.diastolic_bp})`;
    }
  }
  if (latestHba1c != null && latestHba1c > hba1cTarget && exceptions.length === 0) {
    exceptions.push('Abnormal');
    triageCategory = 'Abnormal';
    triageSummary = `HbA1c above target (${latestHba1c}% > ${hba1cTarget}%)`;
  }
  if (
    latestHba1c != null &&
    latestHba1c > hba1cTarget &&
    latestLdl != null &&
    latestLdl > ldlTarget &&
    latestVital?.systolic_bp >= bpSysTarget
  ) {
    triageSummary = 'Multiple abnormal values';
  }

  if (overdueDays > 0) {
    exceptions.push('Overdue');
    if (triageCategory === 'Stable') {
      triageCategory = 'Overdue';
      triageSummary = `Follow-up overdue (${overdueDays} days)`;
    }
  }

  const pendingReportsCount = reports.filter(
    (r) => r.verification_status !== 'Verified' || (r.doctor_approval_status && r.doctor_approval_status !== 'Doctor Approved')
  ).length;

  // Triggered ICMR rule banner
  let triggeredRule = 'ICMR Targets Met — Continue current treatment & lifestyle plan.';
  if (latestHba1c != null && latestHba1c > (targetMap.hba1c?.tier1_target_max ?? 7.0)) {
    triggeredRule = `ICMR Rule Triggered: HbA1c above target (> ${targetMap.hba1c?.tier1_target_max ?? 7.0}%) — Review & intensify management.`;
  } else if (latestVital && latestVital.systolic_bp >= (targetMap.systolic_bp?.tier1_target_max ?? 140)) {
    triggeredRule = `ICMR Rule Triggered: BP above target (>= ${targetMap.systolic_bp?.tier1_target_max ?? 140}/90 mmHg) — Evaluate antihypertensive adherence.`;
  } else if (latestLdl != null && latestLdl > (targetMap.ldl?.tier1_target_max ?? 100)) {
    triggeredRule = `ICMR Rule Triggered: LDL above target (> ${targetMap.ldl?.tier1_target_max ?? 100} mg/dL) — Reinforce lipid control.`;
  }

  // 3-line AI clinical summary
  const summaryLines = [];
  if (latestHba1c != null && prevHba1c != null) {
    const dir = latestHba1c > prevHba1c ? 'rising trend' : latestHba1c < prevHba1c ? 'improving trend' : 'stable trend';
    summaryLines.push(`HbA1c changed from ${prevHba1c}% to ${latestHba1c}% (${dir}).`);
  } else if (latestHba1c != null) {
    summaryLines.push(`Latest HbA1c recorded at ${latestHba1c}% (Target ${targetMap.hba1c?.effective_display ?? '< 7.0%'}).`);
  }
  if (latestVital) {
    const bpFlag = latestVital.systolic_bp >= bpSysTarget ? 'BP above target' : 'BP within target';
    summaryLines.push(`${bpFlag} (${latestVital.systolic_bp}/${latestVital.diastolic_bp} mmHg) in latest home logs.`);
  }
  if (latestLdl != null) {
    const ldlStatus = latestLdl <= ldlTarget ? 'LDL within target' : 'LDL elevated';
    summaryLines.push(`${ldlStatus} (${latestLdl} mg/dL); medication adherence ~${patient.adherence_pct}%.`);
  }

  // Traffic-light overall status for Simplified View
  let overallStatus = 'Controlled';
  let plainExplanation = 'Your key health markers are within or close to target. Keep following your treatment and lifestyle plan.';
  if (exceptions.includes('Rising') || (latestHba1c && latestHba1c >= 8.0) || (latestVital && latestVital.systolic_bp >= 150)) {
    overallStatus = 'Needs Doctor Review';
    plainExplanation = 'Some of your recent sugar or blood pressure readings are higher than your target. Please review the action plan with your doctor.';
  } else if (exceptions.length > 0 || (latestLdl && latestLdl > 130)) {
    overallStatus = 'Needs Attention';
    plainExplanation = 'Most markers are steady, with one value slightly above target. Stay consistent with medicines and follow-up prep.';
  }

  return {
    primaryDiagnosis: patient.diagnosis_label,
    triageCategory,
    exceptions,
    triageSummary,
    overdueDays,
    pendingReportsCount,
    triggeredRule,
    summaryLines,
    overallStatus,
    plainExplanation,
    latestValues: {
      hba1c: latestHba1c,
      fasting_glucose: latestFasting ?? latestVital?.fasting_sugar ?? null,
      pp_glucose: latestPP ?? latestVital?.pp_sugar ?? null,
      ldl: latestLdl,
      systolic_bp: latestVital?.systolic_bp ?? null,
      diastolic_bp: latestVital?.diastolic_bp ?? null,
      weight_bmi: latestVital?.weight_bmi ?? 24.5,
    },
    targets,
    reports,
    vitals,
  };
}
