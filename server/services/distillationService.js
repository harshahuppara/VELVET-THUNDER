import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const distillDir = path.join(rootDir, 'ml', 'datasets', 'GeminiDistilled');
const samplesPath = path.join(distillDir, 'samples.jsonl');
const metricsPath = path.join(rootDir, 'ml', 'artifacts', 'distillation_metrics.json');
const statePath = path.join(rootDir, 'ml', 'artifacts', 'distillation_state.json');
const distillScriptPath = path.join(rootDir, 'ml', 'distill_from_gemini.py');
const PYTHON_EXE = process.env.PYTHON_EXE || 'python';
const AUTO_RETRAIN_THRESHOLD = Math.max(1, Number.parseInt(process.env.DISTILL_AUTO_THRESHOLD || '5', 10));

let activeRetrainPromise = null;

function ensureDirs() {
  if (!fs.existsSync(distillDir)) fs.mkdirSync(distillDir, { recursive: true });
  const artDir = path.dirname(metricsPath);
  if (!fs.existsSync(artDir)) fs.mkdirSync(artDir, { recursive: true });
}

function readState() {
  ensureDirs();
  try {
    if (fs.existsSync(statePath)) {
      return JSON.parse(fs.readFileSync(statePath, 'utf8'));
    }
  } catch {
    // ignore malformed state
  }
  return { samplesSinceLastTrain: 0, totalRecorded: 0, lastAutoTriggeredAt: null };
}

function writeState(state) {
  ensureDirs();
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8');
}

function computeStudentAgreementPct(teacherBio = [], studentBio = [], teacherMeds = [], studentMeds = []) {
  const tKeys = new Set((teacherBio || []).map((b) => b.key).filter(Boolean));
  const sMap = new Map((studentBio || []).map((b) => [b.key, b]));
  const tMeds = new Set((teacherMeds || []).map((m) => String(m.medicine || '').toLowerCase().trim()).filter(Boolean));
  const sMeds = new Set((studentMeds || []).map((m) => String(m.medicine || '').toLowerCase().trim()).filter(Boolean));

  const denom = tKeys.size + tMeds.size;
  if (denom === 0) return 100;

  let hits = 0;
  for (const k of tKeys) {
    const sb = sMap.get(k);
    const tb = (teacherBio || []).find((b) => b.key === k);
    if (sb && tb) {
      if (typeof sb.value === 'number' && typeof tb.value === 'number') {
        const tol = Math.max(0.25, Math.abs(tb.value) * 0.05);
        if (Math.abs(sb.value - tb.value) <= tol) hits += 1;
      } else if (String(sb.value).toLowerCase() === String(tb.value).toLowerCase()) {
        hits += 1;
      }
    }
  }
  for (const med of tMeds) {
    if ([...sMeds].some((sm) => sm.includes(med) || med.includes(sm))) hits += 1;
  }
  return Number(((hits / denom) * 100).toFixed(1));
}

export function triggerDistillationRetrain({ reason = 'manual' } = {}) {
  if (activeRetrainPromise) return activeRetrainPromise;
  if (!fs.existsSync(distillScriptPath)) {
    return Promise.resolve({ ok: false, reason: 'distill_from_gemini.py not found' });
  }

  activeRetrainPromise = new Promise((resolve) => {
    execFile(
      PYTHON_EXE,
      [distillScriptPath],
      { cwd: rootDir, timeout: 180000, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const state = readState();
        if (!err) {
          state.samplesSinceLastTrain = 0;
          state.lastAutoTriggeredAt = new Date().toISOString();
          state.lastTriggerReason = reason;
          writeState(state);
        }
        activeRetrainPromise = null;
        if (err) {
          console.warn('[Distillation] Background retrain warning:', stderr || err.message);
          resolve({ ok: false, error: err.message });
          return;
        }
        try {
          resolve({ ok: true, metrics: JSON.parse(stdout) });
        } catch {
          resolve({ ok: true });
        }
      }
    );
  });
  return activeRetrainPromise;
}

export function recordDistillationSample({
  docHash,
  fileName = '',
  source = 'gemini_teacher',
  detectedType = 'lab',
  predictedPanel = 'General Clinical Panel',
  redactedOcrText = '',
  teacherBiomarkers = [],
  teacherMedications = [],
  studentBiomarkers = [],
  studentMedications = [],
  geminiModel = null,
}) {
  try {
    ensureDirs();
    const safeHash =
      docHash ||
      crypto
        .createHash('sha256')
        .update(`${fileName}|${redactedOcrText.slice(0, 600)}`)
        .digest('hex')
        .slice(0, 16);

    const sample = {
      sample_id: `${safeHash}_${Date.now()}`,
      doc_hash: safeHash,
      timestamp: new Date().toISOString(),
      source,
      detected_type: detectedType,
      predicted_panel: predictedPanel,
      gemini_model: geminiModel,
      redacted_ocr_text: String(redactedOcrText || '').slice(0, 8000),
      teacher_biomarkers: teacherBiomarkers || [],
      teacher_medications: teacherMedications || [],
      student_biomarkers: studentBiomarkers || [],
      student_medications: studentMedications || [],
      student_agreement_pct: computeStudentAgreementPct(
        teacherBiomarkers,
        studentBiomarkers,
        teacherMedications,
        studentMedications
      ),
    };

    fs.appendFileSync(samplesPath, `${JSON.stringify(sample)}\n`, 'utf8');
    const state = readState();
    state.totalRecorded = (state.totalRecorded || 0) + 1;
    state.samplesSinceLastTrain = (state.samplesSinceLastTrain || 0) + 1;
    writeState(state);

    if (state.samplesSinceLastTrain >= AUTO_RETRAIN_THRESHOLD && !activeRetrainPromise) {
      // Launch background student model distillation asynchronously (non-blocking)
      void triggerDistillationRetrain({ reason: `auto_threshold_${AUTO_RETRAIN_THRESHOLD}` });
    }
    return sample;
  } catch (err) {
    console.warn('[Distillation] Could not log sample:', err.message);
    return null;
  }
}

export function getDistillationTelemetry() {
  ensureDirs();
  const state = readState();
  let metrics = {};
  try {
    if (fs.existsSync(metricsPath)) {
      metrics = JSON.parse(fs.readFileSync(metricsPath, 'utf8'));
    }
  } catch {
    // ignore
  }
  let sampleLines = 0;
  try {
    if (fs.existsSync(samplesPath)) {
      sampleLines = fs.readFileSync(samplesPath, 'utf8').split(/\r?\n/).filter(Boolean).length;
    }
  } catch {
    // ignore
  }
  return {
    autoThreshold: AUTO_RETRAIN_THRESHOLD,
    retrainingInProgress: Boolean(activeRetrainPromise),
    samplesSinceLastTrain: state.samplesSinceLastTrain || 0,
    totalRecordedEvents: state.totalRecorded || sampleLines,
    metrics,
  };
}
