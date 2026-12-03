import { mapTermToStandard } from './geminiExtractor.js';
import { isZeroPermittedForTest } from './securityGuard.js';

export const COMPARISON_STATUS = {
  AGREEMENT: 'AGREEMENT',
  DISAGREEMENT: 'DISAGREEMENT',
  INCOMPLETE: 'INCOMPLETE',
  UNCERTAIN: 'UNCERTAIN',
};

// Test-specific tolerances in canonical primary unit (never one global tolerance for every biomarker)
const TEST_TOLERANCES = {
  hba1c: 0.1,
  fasting_glucose: 2.0,
  pp_glucose: 2.0,
  random_glucose: 2.0,
  eag: 3.0,
  fasting_insulin: 0.5,
  total_cholesterol: 5.0,
  triglycerides: 5.0,
  hdl: 2.0,
  ldl: 5.0,
  vldl: 2.0,
  non_hdl: 5.0,
  hemoglobin: 0.2,
  hematocrit: 0.5,
  rbc: 0.1,
  mcv: 1.0,
  mch: 0.5,
  mchc: 0.5,
  rdw: 0.3,
  platelets: 5.0,
  wbc: 0.3,
  creatinine: 0.05,
  urea: 1.5,
  bun: 1.0,
  uric_acid: 0.2,
  sodium: 1.5,
  potassium: 0.2,
  calcium: 0.2,
  ionized_calcium: 0.05,
  phosphorus: 0.2,
  magnesium: 0.1,
  bilirubin_total: 0.1,
  bilirubin_direct: 0.05,
  bilirubin_indirect: 0.1,
  sgot: 2.0,
  sgpt: 2.0,
  alp: 3.0,
  ggt: 2.0,
  albumin: 0.2,
  total_protein: 0.2,
  ammonia: 2.0,
  tsh: 0.1,
  t3: 0.1,
  t4: 0.3,
  free_t3: 0.2,
  free_t4: 0.1,
  vit_d: 1.0,
  vit_b12: 10.0,
  ferritin: 2.0,
  serum_iron: 3.0,
  tibc: 5.0,
  pt_time: 0.3,
  pt_control: 0.3,
  pt_conc: 2.0,
  inr: 0.05,
  aptt: 0.5,
  d_dimer: 0.05,
  crp: 0.5,
  esr_1h: 2.0,
  esr_2h: 2.0,
  ck_total: 3.0,
  ck_mb: 1.0,
  ldh: 5.0,
  urine_sp_gravity: 0.002,
};

const EQUIVALENT_UNIT_MAP = {
  'mg/dl': 'mg/dl',
  'mg/d': 'mg/dl',
  'g/dl': 'g/dl',
  'gm/dl': 'g/dl',
  '%': '%',
  percent: '%',
  'u/l': 'u/l',
  'iu/l': 'u/l',
  ul: 'u/l',
  'uiu/ml': 'uiu/ml',
  'miu/l': 'uiu/ml',
  'miu/ml': 'miu/ml',
  'u/ml': 'u/ml',
  'iu/ml': 'u/ml',
  'ng/ml': 'ng/ml',
  'pg/ml': 'pg/ml',
  'ug/dl': 'ug/dl',
  'ug/g': 'ug/g',
  'mg/l': 'mg/l',
  'mmol/l': 'mmol/l',
  'meq/l': 'meq/l',
  'umol/l': 'umol/l',
  fl: 'fl',
  pg: 'pg',
  'm/ul': 'm/ul',
  'millions/cmm': 'm/ul',
  'x10^3/ul': 'x10^3/ul',
  'thousands/cmm': 'x10^3/ul',
  sec: 'seconds',
  seconds: 'seconds',
  s: 'seconds',
  mm: 'mm/hr',
  'mm/hr': 'mm/hr',
  'mm/h': 'mm/hr',
  ratio: 'ratio',
  sg: 'sg',
  ph: 'ph',
  qualitative: 'qualitative',
  '/hpf': '/hpf',
  'ug feu/ml': 'ug feu/ml',
};

function normalizeUnit(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!cleaned) return '';
  return EQUIVALENT_UNIT_MAP[cleaned] || cleaned;
}

// Explicit, verified clinical unit conversions only -> { targetUnit, convert(v) }
const VERIFIED_UNIT_CONVERSIONS = {
  fasting_glucose: { 'mmol/l->mg/dl': (v) => v * 18.016, 'mg/dl->mmol/l': (v) => v / 18.016 },
  pp_glucose: { 'mmol/l->mg/dl': (v) => v * 18.016, 'mg/dl->mmol/l': (v) => v / 18.016 },
  random_glucose: { 'mmol/l->mg/dl': (v) => v * 18.016, 'mg/dl->mmol/l': (v) => v / 18.016 },
  eag: { 'mmol/l->mg/dl': (v) => v * 18.016, 'mg/dl->mmol/l': (v) => v / 18.016 },
  total_cholesterol: { 'mmol/l->mg/dl': (v) => v * 38.67, 'mg/dl->mmol/l': (v) => v / 38.67 },
  hdl: { 'mmol/l->mg/dl': (v) => v * 38.67, 'mg/dl->mmol/l': (v) => v / 38.67 },
  ldl: { 'mmol/l->mg/dl': (v) => v * 38.67, 'mg/dl->mmol/l': (v) => v / 38.67 },
  vldl: { 'mmol/l->mg/dl': (v) => v * 38.67, 'mg/dl->mmol/l': (v) => v / 38.67 },
  non_hdl: { 'mmol/l->mg/dl': (v) => v * 38.67, 'mg/dl->mmol/l': (v) => v / 38.67 },
  triglycerides: { 'mmol/l->mg/dl': (v) => v * 88.57, 'mg/dl->mmol/l': (v) => v / 88.57 },
  creatinine: { 'umol/l->mg/dl': (v) => v / 88.4, 'mg/dl->umol/l': (v) => v * 88.4 },
  uric_acid: { 'umol/l->mg/dl': (v) => v / 59.48, 'mg/dl->umol/l': (v) => v * 59.48 },
  urea: { 'mmol/l->mg/dl': (v) => v * 6.006, 'mg/dl->mmol/l': (v) => v / 6.006 },
  sodium: { 'mmol/l->meq/l': (v) => v, 'meq/l->mmol/l': (v) => v },
  potassium: { 'mmol/l->meq/l': (v) => v, 'meq/l->mmol/l': (v) => v },
};

function tryAlignUnitsAndValues(key, valA, unitA, valB, unitB) {
  const normA = normalizeUnit(unitA);
  const normB = normalizeUnit(unitB);
  if (!normA || !normB || normA === normB) {
    return { comparable: true, alignedA: valA, alignedB: valB, unitMatch: true, conversionApplied: null };
  }
  const convTable = VERIFIED_UNIT_CONVERSIONS[key];
  if (convTable && typeof valB === 'number' && convTable[`${normB}->${normA}`]) {
    const convertedB = Number(convTable[`${normB}->${normA}`](valB).toFixed(3));
    return {
      comparable: true,
      alignedA: valA,
      alignedB: convertedB,
      unitMatch: true,
      conversionApplied: `${unitB} -> ${unitA}`,
    };
  }
  if (convTable && typeof valA === 'number' && convTable[`${normA}->${normB}`]) {
    const convertedA = Number(convTable[`${normA}->${normB}`](valA).toFixed(3));
    return {
      comparable: true,
      alignedA: convertedA,
      alignedB: valB,
      unitMatch: true,
      conversionApplied: `${unitA} -> ${unitB}`,
    };
  }
  return { comparable: false, alignedA: valA, alignedB: valB, unitMatch: false, conversionApplied: null };
}

function normalizeQualitative(v) {
  return String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function indexByStandardKey(items = [], sourceLabel = 'ml') {
  const map = new Map();
  const duplicates = new Set();

  for (const raw of items) {
    if (!raw) continue;
    const lookupTerm = raw.standard_name || raw.name || raw.original_name || raw.key || '';
    const mapped = mapTermToStandard(lookupTerm);
    const stdKey = raw.key || mapped?.key || 'unknown';
    const stdName = raw.standard_name || raw.name || mapped?.standard_name || stdKey;
    const origName = raw.original_name || raw.name || stdName;

    if (map.has(stdKey)) {
      duplicates.add(stdKey);
      const prev = map.get(stdKey);
      prev.duplicate_values = [...(prev.duplicate_values || [prev.value]), raw.value];
      prev.has_duplicate = true;
      continue;
    }

    const rawVal = raw.value === undefined ? null : raw.value;
    const val = rawVal === 0 && !isZeroPermittedForTest(stdKey) && sourceLabel === 'unknown_check' ? null : rawVal;

    map.set(stdKey, {
      key: stdKey,
      standard_name: stdName,
      original_name: origName,
      value: val,
      unit: raw.unit || '',
      reference_range: raw.reference_range || raw.ref || null,
      status: raw.status || (val == null ? 'missing' : 'extracted'),
      unknown_term: Boolean(raw.unknown_term || (mapped && !mapped.known)),
      value_type: raw.value_type || (typeof val === 'string' ? 'qualitative' : 'numeric'),
      has_duplicate: false,
      duplicate_values: null,
    });
  }
  return { map, duplicates };
}

/**
 * Compares Result A (Local ML) and Result B (Gemini) independently without ever auto-selecting a winning model.
 */
export function compareExtractions({ localBiomarkers = [], geminiResult = null }) {
  const geminiAvailable = Boolean(geminiResult && geminiResult.available);
  const geminiTests = geminiAvailable
    ? (Array.isArray(geminiResult.tests) && geminiResult.tests.length > 0 ? geminiResult.tests : geminiResult.biomarkers || [])
    : [];

  const idxA = indexByStandardKey(localBiomarkers, 'ml');
  const idxB = indexByStandardKey(geminiTests, 'gemini');

  const allKeys = [];
  for (const k of idxA.map.keys()) if (!allKeys.includes(k)) allKeys.push(k);
  for (const k of idxB.map.keys()) if (!allKeys.includes(k)) allKeys.push(k);

  const items = [];
  const counts = {
    total: 0,
    AGREEMENT: 0,
    DISAGREEMENT: 0,
    INCOMPLETE: 0,
    UNCERTAIN: 0,
  };

  for (const key of allKeys) {
    const a = idxA.map.get(key) || null;
    const b = idxB.map.get(key) || null;
    const standardName = (b && !b.unknown_term ? b.standard_name : null) || a?.standard_name || b?.standard_name || key;
    const unitDisplay = a?.unit || b?.unit || '';

    let status = COMPARISON_STATUS.INCOMPLETE;
    let reason = '';
    let conversionApplied = null;

    const aHasVal = Boolean(a && a.value !== null && a.value !== undefined && a.value !== '' && a.status !== 'missing');
    const bHasVal = Boolean(b && b.value !== null && b.value !== undefined && b.value !== '' && b.status !== 'missing');
    const anyDuplicate = Boolean(a?.has_duplicate || b?.has_duplicate);
    const anyUnknown = Boolean(a?.unknown_term || b?.unknown_term);
    const anyUncertain = a?.status === 'uncertain' || b?.status === 'uncertain';

    if (!geminiAvailable) {
      status = anyDuplicate || anyUnknown || anyUncertain ? COMPARISON_STATUS.UNCERTAIN : COMPARISON_STATUS.INCOMPLETE;
      reason = geminiResult?.reason
        ? `Gemini unavailable (${geminiResult.reason}); showing Local ML only.`
        : 'Gemini unavailable; comparison did not run.';
    } else if (anyDuplicate) {
      status = COMPARISON_STATUS.UNCERTAIN;
      reason = 'Duplicate test entries detected; human verification required.';
    } else if (anyUnknown || anyUncertain) {
      status = COMPARISON_STATUS.UNCERTAIN;
      reason = anyUnknown
        ? 'Unsupported or unfamiliar clinical terminology flagged for human review.'
        : 'Uncertain extraction flagged for human review.';
    } else if (!aHasVal && !bHasVal) {
      status = COMPARISON_STATUS.INCOMPLETE;
      reason = 'Test mentioned with no extractable numeric/qualitative result in either model.';
    } else if (aHasVal && !bHasVal) {
      status = COMPARISON_STATUS.INCOMPLETE;
      reason = b ? 'Local ML extracted value; Gemini reported missing/null.' : 'Extracted by Local ML only; omitted by Gemini.';
    } else if (!aHasVal && bHasVal) {
      status = COMPARISON_STATUS.INCOMPLETE;
      reason = a ? 'Gemini extracted value; Local ML missed value.' : 'Extracted by Gemini only; missed by Local ML.';
    } else {
      // Both models have values -> compare units + values with test-specific tolerance
      const numA = typeof a.value === 'number' ? a.value : null;
      const numB = typeof b.value === 'number' ? b.value : null;
      const unitCheck = tryAlignUnitsAndValues(key, numA, a.unit, numB, b.unit);
      conversionApplied = unitCheck.conversionApplied;

      if (!unitCheck.comparable) {
        status = COMPARISON_STATUS.DISAGREEMENT;
        reason = `Incompatible unit mismatch: Local ML="${a.unit || 'none'}" vs Gemini="${b.unit || 'none'}".`;
      } else if (numA !== null && numB !== null) {
        const tol = TEST_TOLERANCES[key] ?? 0.001;
        const diff = Math.abs(unitCheck.alignedA - unitCheck.alignedB);
        if (diff <= tol + 1e-9) {
          status = COMPARISON_STATUS.AGREEMENT;
          reason = conversionApplied
            ? `Match within ±${tol} after verified conversion (${conversionApplied}).`
            : `Values match within ±${tol} tolerance.`;
        } else {
          status = COMPARISON_STATUS.DISAGREEMENT;
          reason = `Value mismatch (${a.value} ${a.unit} vs ${b.value} ${b.unit}; delta ${diff.toFixed(2)} > tol ±${tol}).`;
        }
      } else {
        const qA = normalizeQualitative(a.value);
        const qB = normalizeQualitative(b.value);
        if (qA === qB) {
          status = COMPARISON_STATUS.AGREEMENT;
          reason = 'Qualitative values match.';
        } else {
          status = COMPARISON_STATUS.DISAGREEMENT;
          reason = `Qualitative mismatch ("${a.value}" vs "${b.value}").`;
        }
      }
    }

    counts.total += 1;
    counts[status] += 1;

    // Comparison engine NEVER selects a winner automatically.
    items.push({
      key,
      standard_name: standardName,
      unit: unitDisplay,
      reference_range: b?.reference_range || a?.reference_range || null,
      comparison_status: status,
      reason,
      conversion_applied: conversionApplied,
      duplicate_detected: anyDuplicate,
      unknown_term: anyUnknown,
      local_ml: a
        ? {
            original_name: a.original_name,
            value: a.value,
            unit: a.unit,
            status: a.status,
            duplicate_values: a.duplicate_values,
          }
        : null,
      gemini: b
        ? {
            original_name: b.original_name,
            value: b.value,
            unit: b.unit,
            reference_range: b.reference_range,
            status: b.status,
            duplicate_values: b.duplicate_values,
          }
        : null,
      decision: {
        action: 'pending',
        selected_value: null,
        selected_unit: unitDisplay,
        verified_by: null,
        verified_at: null,
      },
    });
  }

  return {
    comparison_performed: geminiAvailable,
    gemini_available: geminiAvailable,
    gemini_status: geminiAvailable ? 'completed' : geminiResult?.errorType || 'unavailable',
    gemini_reason: geminiAvailable ? null : geminiResult?.reason || 'Gemini unavailable',
    counts,
    has_disagreements_or_gaps: counts.DISAGREEMENT > 0 || counts.INCOMPLETE > 0 || counts.UNCERTAIN > 0,
    items,
  };
}
