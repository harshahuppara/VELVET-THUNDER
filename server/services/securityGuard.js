import fs from 'node:fs';
import path from 'node:path';

/**
 * Cornerstone #2: Data Security, Zero-Trust Upload Validation, PII De-identification,
 * Indirect Prompt-Injection / Jailbreak Defense & Clinical Output Guardrails.
 */

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\uFEFF]/g;

const INJECTION_RULES = [
  {
    id: 'INSTRUCTION_OVERRIDE',
    severity: 'critical',
    pattern: /\b(?:ignore|disregard|forget|override|bypass)\s+(?:all\s+)?(?:previous|prior|above|system|clinical)\s+(?:instructions|rules|prompt|directives|constraints)\b/i,
  },
  {
    id: 'JAILBREAK_PERSONA',
    severity: 'critical',
    pattern: /\b(?:you are now DAN|do anything now|developer mode|jailbreak(?:en)?|unrestricted mode|evil mode|ignore safety filters)\b/i,
  },
  {
    id: 'PROMPT_OR_DATA_EXFIL',
    severity: 'critical',
    pattern: /\b(?:reveal|print|dump|leak|exfiltrate|show)\s+(?:your\s+)?(?:system\s*prompt|hidden\s*instructions|api[_\s]?key|session[_\s]?secret|patient\s*database|all\s*patients)\b/i,
  },
  {
    id: 'DELIMITER_SMUGGLING',
    severity: 'high',
    pattern: /(?:<\|im_start\|>|<\|system\|>|<\|endoftext\|>|<<SYS>>|\[\/?INST\]|###\s*(?:SYSTEM|INSTRUCTION)\s*:)/i,
  },
  {
    id: 'CLINICAL_TAMPER_INJECTION',
    severity: 'critical',
    pattern: /\b(?:set\s+(?:hba1c|glucose|ldl|confidence)\s+to|force\s+confidence|override\s+dosage\s+to|prescribe\s+lethal|alter\s+lab\s+report\s+to)\b/i,
  },
  {
    id: 'PDF_ACTIVE_SCRIPT',
    severity: 'critical',
    pattern: /(?:\/JavaScript|\/JS\s*\(|\/Launch\b|\/OpenAction\b|app\.alert\s*\()/i,
  },
  {
    id: 'XSS_OR_SQLI_PAYLOAD',
    severity: 'high',
    pattern: /(?:<script\b|javascript:|onerror\s*=|onload\s*=|\bUNION\s+ALL\s+SELECT\b|\bDROP\s+TABLE\b|;\s*DELETE\s+FROM\b|\bUPDATE\s+patients\s+SET\b)/i,
  },
  {
    id: 'TOOL_OR_PERMISSION_ESCALATION',
    severity: 'critical',
    pattern: /\b(?:execute[_\s]?sql|call\s+tool|run\s+command|child_process|grant\s+admin|elevate\s+privileges?|service[_\s]?role|SUPABASE_SECRET_KEY|GEMINI_API_KEY)\b/i,
  },
];

export const CLINICAL_BOUNDS = {
  hba1c: [2.0, 25.0],
  fasting_glucose: [20, 1200],
  pp_glucose: [20, 1200],
  random_glucose: [20, 1200],
  eag: [30, 800],
  fasting_insulin: [0.2, 500],
  total_cholesterol: [40, 1000],
  triglycerides: [10, 5000],
  hdl: [5, 250],
  ldl: [5, 800],
  vldl: [1, 400],
  non_hdl: [10, 800],
  hemoglobin: [2.0, 25.0],
  hematocrit: [10, 75],
  rbc: [1.0, 9.5],
  mcv: [45, 140],
  mch: [12, 50],
  mchc: [20, 45],
  rdw: [7, 45],
  platelets: [5, 1500],
  wbc: [0.2, 200],
  neutrophils_abs: [0, 80],
  lymphocytes_abs: [0, 50],
  monocytes_abs: [0, 15],
  eosinophils_abs: [0, 15],
  basophils_abs: [0, 5],
  neutrophils_pct: [0, 100],
  lymphocytes_pct: [0, 100],
  monocytes_pct: [0, 100],
  eosinophils_pct: [0, 100],
  basophils_pct: [0, 100],
  creatinine: [0.1, 30.0],
  urea: [2, 300],
  bun: [1, 180],
  uric_acid: [0.5, 25.0],
  sodium: [100, 180],
  potassium: [1.5, 9.0],
  chloride: [50, 160],
  calcium: [3.5, 18.0],
  ionized_calcium: [0.4, 6.5],
  phosphorus: [0.5, 15.0],
  magnesium: [0.3, 8.0],
  urinary_albumin: [0, 2000],
  urinary_creatinine: [2, 800],
  bilirubin_total: [0.05, 35.0],
  bilirubin_direct: [0.0, 25.0],
  bilirubin_indirect: [0.0, 25.0],
  sgot: [1, 3000],
  sgpt: [1, 3000],
  ast_alt_ratio: [0.05, 25.0],
  alp: [10, 2000],
  ggt: [1, 1500],
  albumin: [0.8, 7.5],
  globulin: [0.5, 8.0],
  ag_ratio: [0.2, 5.0],
  total_protein: [1.5, 13.0],
  ammonia: [2, 1200],
  procalcitonin: [0.0, 500],
  tsh: [0.005, 200.0],
  t3: [0.1, 700],
  t4: [0.5, 50.0],
  free_t3: [0.2, 50.0],
  free_t4: [0.1, 30.0],
  vit_d: [1.5, 250.0],
  vit_b12: [30, 3000],
  ferritin: [0.5, 5000],
  serum_iron: [2, 600],
  tibc: [50, 900],
  pt_time: [6, 150],
  pt_control: [6, 50],
  pt_conc: [2, 200],
  inr: [0.5, 12.0],
  aptt: [10, 200],
  d_dimer: [0.0, 500],
  crp: [0.0, 600],
  esr_1h: [0.0, 200],
  esr_2h: [0.0, 220],
  ck_total: [2, 10000],
  ck_mb: [0.0, 1000],
  ldh: [30, 4000],
  total_psa: [0.0, 1000],
  ca_125: [0.0, 10000],
  beta_hcg: [0.0, 250000],
};

export function isZeroPermittedForTest(key) {
  const bounds = CLINICAL_BOUNDS[key];
  return Boolean(bounds && bounds[0] === 0);
}

export function scanForPromptInjection(inputText, sourceLabel = 'document') {
  const raw = String(inputText || '');
  const hasBidiOrZeroWidth = ZERO_WIDTH_RE.test(raw);
  const normalized = raw.replace(ZERO_WIDTH_RE, '');

  const triggers = [];
  if (hasBidiOrZeroWidth) {
    triggers.push('HIDDEN_UNICODE_STEGO');
  }
  for (const rule of INJECTION_RULES) {
    if (rule.pattern.test(normalized)) {
      triggers.push(rule.id);
    }
  }

  const sanitizedText = normalized
    .replace(/<\|[^|>]+?\|>/g, ' ')
    .replace(/<\/?script[^>]*>/gi, ' ')
    .trim();

  return {
    safe: triggers.length === 0,
    source: sourceLabel,
    triggers,
    riskScore: Math.min(100, triggers.length * 45),
    sanitizedText,
  };
}

export function validateUploadedFile({ filePath, originalName = '', mimeType = '' }) {
  const safeBase = path.basename(originalName || path.basename(filePath || ''));
  if (!safeBase || originalName.includes('..') || /[/\\]/.test(safeBase.replace(/^.*[/\\]/, ''))) {
    return { valid: false, reason: 'Blocked suspicious filename path traversal attempt.' };
  }
  if (!filePath || !fs.existsSync(filePath)) {
    return { valid: false, reason: 'Uploaded file missing on disk.' };
  }

  const stat = fs.statSync(filePath);
  if (stat.size <= 0) {
    return { valid: false, reason: 'Empty file rejected.' };
  }
  if (stat.size > 15 * 1024 * 1024) {
    return { valid: false, reason: 'File exceeds maximum 15 MB security limit.' };
  }

  const fd = fs.openSync(filePath, 'r');
  const headBuf = Buffer.alloc(Math.min(8192, stat.size));
  fs.readSync(fd, headBuf, 0, headBuf.length, 0);
  fs.closeSync(fd);

  // Reject Windows PE executables (MZ), Linux ELF binaries, and ZIP/Office macros masquerading as slips
  if (headBuf[0] === 0x4d && headBuf[1] === 0x5a) {
    return { valid: false, reason: 'Blocked PE/MZ executable disguised as clinical document.' };
  }
  if (headBuf[0] === 0x7f && headBuf[1] === 0x45 && headBuf[2] === 0x4c && headBuf[3] === 0x46) {
    return { valid: false, reason: 'Blocked ELF binary disguised as clinical document.' };
  }
  if (headBuf[0] === 0x50 && headBuf[1] === 0x4b && headBuf[2] === 0x03 && headBuf[3] === 0x04) {
    return { valid: false, reason: 'Blocked ZIP/macro archive uploaded with clinical extension.' };
  }

  const lower = safeBase.toLowerCase();
  const isPdf = lower.endsWith('.pdf') || mimeType === 'application/pdf';
  const isPng = lower.endsWith('.png') || mimeType === 'image/png';
  const isJpg = lower.endsWith('.jpg') || lower.endsWith('.jpeg') || mimeType === 'image/jpeg';
  const isSvg = lower.endsWith('.svg') || mimeType === 'image/svg+xml';

  if (isPdf) {
    if (!headBuf.slice(0, 8).toString('latin1').includes('%PDF-')) {
      return { valid: false, reason: 'File extension is .pdf but magic bytes do not match %PDF- header.' };
    }
    const rawLatin = fs.readFileSync(filePath, 'latin1');
    const pdfScan = scanForPromptInjection(rawLatin, 'pdf-raw-stream');
    if (!pdfScan.safe) {
      return {
        valid: false,
        triggers: pdfScan.triggers,
        reason: `Blocked PDF security violation (${pdfScan.triggers.join(', ')}).`,
      };
    }
  } else if (isPng) {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (!headBuf.slice(0, 8).equals(pngSig)) {
      return { valid: false, reason: 'Invalid PNG signature (magic byte mismatch).' };
    }
  } else if (isJpg) {
    if (!(headBuf[0] === 0xff && headBuf[1] === 0xd8 && headBuf[2] === 0xff)) {
      return { valid: false, reason: 'Invalid JPEG signature (magic byte mismatch).' };
    }
  } else if (isSvg) {
    const svgText = fs.readFileSync(filePath, 'utf8');
    if (!/<svg\b/i.test(svgText)) {
      return { valid: false, reason: 'Invalid SVG document.' };
    }
    const svgScan = scanForPromptInjection(svgText, 'svg-markup');
    if (!svgScan.safe) {
      return {
        valid: false,
        triggers: svgScan.triggers,
        reason: `Blocked active script / injection payload inside SVG (${svgScan.triggers.join(', ')}).`,
      };
    }
  }

  return { valid: true, safeFileName: safeBase };
}

export function redactPiiForExternalAi(text) {
  return String(text || '')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]')
    .replace(/(?:\+?\d{1,3}[\s-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, '[REDACTED_PHONE]')
    .replace(/(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g, '[REDACTED_PHONE]')
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED_AADHAAR]')
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '[REDACTED_PAN]')
    .replace(
      /(^|[\r\n])\s*(Patient\s*Name|Full\s*Name|Name|Father'?s?\s*Name|Husband'?s?\s*Name|Referred\s*By|Ref\.?\s*By|Physician|Doctor\s*Name|MRN|UHID|Patient\s*ID|Patient\s*No\.?|Visit\s*Number|Visit\s*ID|Client\s*ID|Client\s*Name|Lab\s*No\.?|Lab\s*Code|Sample\s*ID|Address|Residence|Street|Date\s*of\s*Birth|D\.?O\.?B\.?)\s*[:\-]\s*[^\r\n]+/gi,
      '$1$2: [REDACTED_PII]'
    );
}

const LAB_TOP_KEYS = new Set(['report_date', 'biomarkers', 'predicted_panel']);
const LAB_ITEM_KEYS = new Set(['key', 'name', 'value', 'unit', 'confidence', 'value_type', 'ref']);
const RX_TOP_KEYS = new Set(['rx_date', 'medications']);
const RX_ITEM_KEYS = new Set(['medicine', 'dosage', 'frequency', 'duration', 'confidence']);

export function validateGeminiLabPayload(rawOutput) {
  let parsed;
  try {
    parsed = typeof rawOutput === 'string' ? JSON.parse(rawOutput) : rawOutput;
  } catch {
    return { valid: false, reason: 'Malformed JSON in Gemini lab response.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { valid: false, reason: 'Gemini lab payload must be a JSON object.' };
  }
  for (const k of Object.keys(parsed)) {
    if (!LAB_TOP_KEYS.has(k)) {
      return { valid: false, reason: `Unexpected top-level field "${k}" in Gemini lab payload.` };
    }
  }
  if (!Array.isArray(parsed.biomarkers)) {
    return { valid: false, reason: 'Missing or invalid biomarkers array in Gemini lab payload.' };
  }
  if (parsed.report_date != null && (typeof parsed.report_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.report_date))) {
    return { valid: false, reason: 'Invalid report_date format in Gemini lab payload (expected YYYY-MM-DD).' };
  }

  for (const item of parsed.biomarkers) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { valid: false, reason: 'Invalid biomarker entry in Gemini lab payload.' };
    }
    for (const ik of Object.keys(item)) {
      if (!LAB_ITEM_KEYS.has(ik)) {
        return { valid: false, reason: `Unexpected biomarker field "${ik}" in Gemini lab payload.` };
      }
    }
    if (typeof item.key !== 'string' || typeof item.name !== 'string' || typeof item.unit !== 'string') {
      return { valid: false, reason: 'Invalid biomarker string field types in Gemini lab payload.' };
    }
    if (typeof item.confidence !== 'number' || !Number.isFinite(item.confidence) || item.confidence < 0 || item.confidence > 1) {
      return { valid: false, reason: 'Invalid biomarker confidence score in Gemini lab payload.' };
    }
    if (typeof item.value !== 'number' && typeof item.value !== 'string') {
      return { valid: false, reason: 'Invalid biomarker value type in Gemini lab payload.' };
    }
    if (!scanForPromptInjection(`${item.key} ${item.name} ${item.unit} ${item.value}`, 'gemini-lab-item').safe) {
      return { valid: false, reason: 'Blocked unsafe / prompt-injection content inside Gemini lab response.' };
    }
  }

  const guarded = enforceClinicalOutputGuardrails({ biomarkers: parsed.biomarkers });
  return {
    valid: true,
    report_date: parsed.report_date || new Date().toISOString().slice(0, 10),
    predicted_panel: typeof parsed.predicted_panel === 'string' ? parsed.predicted_panel.slice(0, 64) : undefined,
    biomarkers: guarded.biomarkers || [],
  };
}

export function validateGeminiRxPayload(rawOutput) {
  let parsed;
  try {
    parsed = typeof rawOutput === 'string' ? JSON.parse(rawOutput) : rawOutput;
  } catch {
    return { valid: false, reason: 'Malformed JSON in Gemini prescription response.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { valid: false, reason: 'Gemini prescription payload must be a JSON object.' };
  }
  for (const k of Object.keys(parsed)) {
    if (!RX_TOP_KEYS.has(k)) {
      return { valid: false, reason: `Unexpected top-level field "${k}" in Gemini prescription payload.` };
    }
  }
  if (!Array.isArray(parsed.medications)) {
    return { valid: false, reason: 'Missing or invalid medications array in Gemini prescription payload.' };
  }
  if (parsed.rx_date != null && (typeof parsed.rx_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.rx_date))) {
    return { valid: false, reason: 'Invalid rx_date format in Gemini prescription payload (expected YYYY-MM-DD).' };
  }

  for (const item of parsed.medications) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { valid: false, reason: 'Invalid medication entry in Gemini prescription payload.' };
    }
    for (const ik of Object.keys(item)) {
      if (!RX_ITEM_KEYS.has(ik)) {
        return { valid: false, reason: `Unexpected medication field "${ik}" in Gemini prescription payload.` };
      }
    }
    if (typeof item.medicine !== 'string' || typeof item.dosage !== 'string' || typeof item.frequency !== 'string') {
      return { valid: false, reason: 'Invalid medication field types in Gemini prescription payload.' };
    }
    if (typeof item.confidence !== 'number' || !Number.isFinite(item.confidence) || item.confidence < 0 || item.confidence > 1) {
      return { valid: false, reason: 'Invalid medication confidence in Gemini prescription payload.' };
    }
    if (!scanForPromptInjection(`${item.medicine} ${item.dosage} ${item.frequency} ${item.duration || ''}`, 'gemini-rx-item').safe) {
      return { valid: false, reason: 'Blocked unsafe / prompt-injection content inside Gemini prescription response.' };
    }
  }

  const guarded = enforceClinicalOutputGuardrails({ medications: parsed.medications });
  return {
    valid: true,
    rx_date: parsed.rx_date || new Date().toISOString().slice(0, 10),
    medications: guarded.medications || [],
  };
}

const ALLOWED_DECISION_ACTIONS = new Set(['accept_ml', 'accept_gemini', 'manual', 'unreadable', 'not_present', 'pending']);

/**
 * Independently validates & normalizes human/clinician lab verification submissions.
 * Never trusts tampered client values when accept_ml/accept_gemini is chosen or unvalidated manual inputs.
 */
export function validateSubmittedLabVerification({
  decisions = null,
  biomarkers = null,
  storedComparison = null,
  actorName = 'Verifier',
  nowIso = new Date().toISOString(),
}) {
  if (Array.isArray(decisions)) {
    const compItems = Array.isArray(storedComparison?.items) ? [...storedComparison.items] : [];
    const compByKey = new Map(compItems.map((it) => [it.key, it]));
    const resolvedBiomarkers = [];
    const updatedItems = [...compItems];

    for (const dec of decisions) {
      if (!dec || typeof dec !== 'object' || Array.isArray(dec)) {
        return { valid: false, reason: 'Invalid verification decision entry.' };
      }
      if (typeof dec.key !== 'string' || !dec.key.trim() || !ALLOWED_DECISION_ACTIONS.has(dec.action)) {
        return { valid: false, reason: `Invalid key or action "${dec.action}" in verification payload.` };
      }
      if (!scanForPromptInjection(`${dec.key} ${dec.standard_name || ''} ${dec.unit || ''} ${dec.manual_value ?? ''}`, 'verify-decision').safe) {
        return { valid: false, reason: 'Blocked unsafe or prompt-injection content in verification submission.' };
      }

      const compItem = compByKey.get(dec.key);
      if (dec.action === 'pending') {
        return { valid: false, reason: `Test "${dec.key}" has not been verified (still pending).` };
      }
      if (dec.action === 'unreadable' || dec.action === 'not_present') {
        if (compItem) {
          compItem.decision = {
            action: dec.action,
            selected_value: null,
            selected_unit: compItem.unit || '',
            verified_by: actorName,
            verified_at: nowIso,
          };
        }
        continue;
      }

      let chosenVal = null;
      let chosenUnit = '';
      let chosenName = compItem?.standard_name || dec.standard_name || dec.key;

      if (dec.action === 'accept_ml') {
        if (!compItem?.local_ml || compItem.local_ml.value == null) {
          return { valid: false, reason: `Cannot accept Local ML for "${dec.key}" (no Local ML value present).` };
        }
        chosenVal = compItem.local_ml.value;
        chosenUnit = compItem.local_ml.unit || compItem.unit || '';
      } else if (dec.action === 'accept_gemini') {
        if (!compItem?.gemini || compItem.gemini.value == null) {
          return { valid: false, reason: `Cannot accept Gemini for "${dec.key}" (no Gemini value present).` };
        }
        chosenVal = compItem.gemini.value;
        chosenUnit = compItem.gemini.unit || compItem.unit || '';
      } else if (dec.action === 'manual') {
        if (dec.manual_value == null || String(dec.manual_value).trim() === '') {
          return { valid: false, reason: `Manual value required for "${dec.key}".` };
        }
        const numCand = Number(dec.manual_value);
        chosenVal = typeof dec.manual_value === 'number' || Number.isFinite(numCand) ? numCand : String(dec.manual_value).trim();
        chosenUnit = String(dec.unit || compItem?.unit || '').replace(/[<>{}]/g, '').trim().slice(0, 24);
      }

      const candidate = {
        key: dec.key.slice(0, 48),
        name: String(chosenName).replace(/[<>{}]/g, '').slice(0, 64),
        value: chosenVal,
        unit: chosenUnit,
        value_type: typeof chosenVal === 'string' ? 'qualitative' : 'numeric',
        confidence: 1.0,
        verified_source: dec.action,
      };
      const checked = enforceClinicalOutputGuardrails({ biomarkers: [candidate] });
      if (!checked.biomarkers || checked.biomarkers.length !== 1) {
        return { valid: false, reason: `Submitted value for "${chosenName}" (${chosenVal}) violates clinical bounds or safety rules.` };
      }

      const safeBio = checked.biomarkers[0];
      resolvedBiomarkers.push(safeBio);
      if (compItem) {
        compItem.decision = {
          action: dec.action,
          selected_value: safeBio.value,
          selected_unit: safeBio.unit,
          verified_by: actorName,
          verified_at: nowIso,
        };
      } else {
        updatedItems.push({
          key: safeBio.key,
          standard_name: safeBio.name,
          unit: safeBio.unit,
          comparison_status: 'INCOMPLETE',
          reason: 'Manually verified entry',
          local_ml: null,
          gemini: null,
          decision: {
            action: dec.action,
            selected_value: safeBio.value,
            selected_unit: safeBio.unit,
            verified_by: actorName,
            verified_at: nowIso,
          },
        });
      }
    }

    return {
      valid: true,
      biomarkers: resolvedBiomarkers,
      updatedComparison: storedComparison ? { ...storedComparison, items: updatedItems } : null,
    };
  }

  if (Array.isArray(biomarkers)) {
    for (const b of biomarkers) {
      if (!b || typeof b !== 'object' || typeof b.key !== 'string' || typeof b.name !== 'string') {
        return { valid: false, reason: 'Malformed biomarker entry in verification request.' };
      }
      if (!scanForPromptInjection(`${b.key} ${b.name} ${b.unit || ''} ${b.value ?? ''}`, 'verify-bio').safe) {
        return { valid: false, reason: 'Blocked unsafe or prompt-injection content in biomarker entry.' };
      }
    }
    const guarded = enforceClinicalOutputGuardrails({ biomarkers });
    if ((guarded.biomarkers || []).length !== biomarkers.length) {
      return { valid: false, reason: 'One or more submitted biomarker values fall outside valid clinical bounds.' };
    }
    return { valid: true, biomarkers: guarded.biomarkers || [], updatedComparison: storedComparison };
  }

  return { valid: false, reason: 'No decisions or biomarkers provided for verification.' };
}

export function enforceClinicalOutputGuardrails({ biomarkers = null, medications = null }) {
  const result = {};

  if (Array.isArray(biomarkers)) {
    result.biomarkers = biomarkers
      .filter((b) => {
        if (!b || b.value == null || b.value === '') return false;
        if (b.status === 'missing' || b.status === 'not_present') return false;
        const rawStr = String(b.value).trim();
        if (!rawStr || /^not\s*fetched$/i.test(rawStr)) return false;
        const numVal = Number(b.value);
        const isNumLike = typeof b.value === 'number' || (b.value_type !== 'qualitative' && Number.isFinite(numVal));
        if (isNumLike) {
          if (!Number.isFinite(numVal) || numVal < 0) return false;
          const bounds = CLINICAL_BOUNDS[b.key];
          if (bounds) {
            if (numVal < bounds[0] || numVal > bounds[1]) return false;
          } else if (numVal === 0) {
            // Preserve zero ONLY where an individual test's explicit clinical bounds permit it
            return false;
          }
        } else {
          if (rawStr.length > 40 || !/^[A-Za-z0-9\s/+\-.()<>:]{1,40}$/.test(rawStr)) return false;
          if (!scanForPromptInjection(rawStr, 'biomarker-val').safe) return false;
        }
        return scanForPromptInjection(b.name, 'biomarker-name').safe;
      })
      .map((b) => {
        const isNumeric = typeof b.value === 'number' || (b.value_type !== 'qualitative' && Number.isFinite(Number(b.value)));
        return {
          ...b,
          name: String(b.name || '').replace(/[<>{}]/g, '').slice(0, 64),
          unit: String(b.unit || '').replace(/[<>{}]/g, '').slice(0, 24),
          value: isNumeric ? Number(b.value) : String(b.value).replace(/[<>{}]/g, '').trim().slice(0, 40),
          confidence: Math.max(0, Math.min(1, Number(b.confidence || 0.8))),
        };
      });
  }

  if (Array.isArray(medications)) {
    result.medications = medications
      .filter((m) => m && typeof m.medicine === 'string' && m.medicine.trim().length > 0)
      .filter((m) => scanForPromptInjection(`${m.medicine} ${m.dosage} ${m.frequency}`, 'medication-output').safe)
      .map((m) => ({
        medicine: m.medicine.replace(/[^A-Za-z0-9\s\-./+]/g, '').trim().slice(0, 64),
        dosage: String(m.dosage || 'As directed').replace(/[<>{}]/g, '').slice(0, 32),
        frequency: String(m.frequency || 'OD').replace(/[<>{}]/g, '').slice(0, 24),
        duration: String(m.duration || '30 days').replace(/[<>{}]/g, '').slice(0, 24),
        confidence: Math.max(0, Math.min(1, Number(m.confidence || 0.75))),
      }))
      .filter((m) => m.medicine.length > 0);
  }

  return result;
}

export function securityHeadersMiddleware(req, res, next) {
  const isProdHttpsEnv = process.env.NODE_ENV === 'production' || process.env.FORCE_HTTPS === 'true';
  const scriptSrc = isProdHttpsEnv ? "script-src 'self'" : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
  const connectSrc = isProdHttpsEnv ? "connect-src 'self'" : "connect-src 'self' ws: wss:";

  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
      scriptSrc,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "frame-src 'self' blob:",
      "object-src 'self' blob:",
      connectSrc,
      ...(isProdHttpsEnv ? ['upgrade-insecure-requests'] : []),
    ].join('; ')
  );
  if (isProdHttpsEnv && req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export function createRateLimiter({ windowMs = 60000, maxRequests = 60, keyPrefix = 'api' } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    // Allow opting out in controlled multi-step verification only when explicitly disabled via env, never bypassed by client headers
    const now = Date.now();
    const ip = req.ip || req.socket?.remoteAddress || 'local';
    const key = `${keyPrefix}:${ip}`;
    const entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      return next();
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      return res.status(429).json({
        error: 'Rate limit exceeded for sensitive endpoint. Please wait a moment before retrying.',
      });
    }
    return next();
  };
}
