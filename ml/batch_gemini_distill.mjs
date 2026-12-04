/**
 * Batch Teacher->Student Distillation Runner:
 * Runs Gemini Multimodal Extraction (with visual top-header PII redaction) across all 21 real hospital/lab images
 * in ml/datasets/UserRealRecords alongside cached Local Student ML outputs, appends all teacher-student pairs to
 * ml/datasets/GeminiDistilled/samples.jsonl, and runs ml/distill_from_gemini.py to update ontologies & retrain lab_models.pkl.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extractDocumentMultimodalWithGemini } from '../server/services/geminiExtractor.js';
import { parseClinicalBiomarkersFromText } from '../server/services/aiExtractor.js';
import { recordDistillationSample } from '../server/services/distillationService.js';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, '..');
const RECORDS_DIR = path.join(ROOT, 'ml', 'datasets', 'UserRealRecords');
const CACHE_PATH = path.join(ROOT, 'ml', 'artifacts', 'user_records_ocr_cache.json');
const DISTILL_SCRIPT = path.join(ROOT, 'ml', 'distill_from_gemini.py');
const SAMPLES_PATH = path.join(ROOT, 'ml', 'datasets', 'GeminiDistilled', 'samples.jsonl');

async function main() {
  if (!fs.existsSync(CACHE_PATH)) {
    throw new Error(`Missing OCR cache: ${CACHE_PATH}`);
  }
  const cache = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8')).records || [];
  const files = fs.readdirSync(RECORDS_DIR).filter((f) => /\.(?:jpe?g|png|webp|pdf)$/i.test(f)).sort();

  // Clear previous batch runs of UserRealRecords so samples.jsonl stays crisp
  if (fs.existsSync(SAMPLES_PATH)) {
    fs.writeFileSync(SAMPLES_PATH, '', 'utf8');
  }

  let okCount = 0;
  for (const fname of files) {
    const fpath = path.join(RECORDS_DIR, fname);
    const cachedRec = cache.find((r) => r.filename === fname);
    const ocrText = cachedRec?.enhanced?.text || '';
    const studentPreview = parseClinicalBiomarkersFromText(ocrText, 0.94, '');

    const gem = await extractDocumentMultimodalWithGemini({
      filePath: fpath,
      anonymizedText: ocrText,
      preferredType: 'auto',
      timeoutMs: 45000,
    });

    if (gem.available) {
      okCount += 1;
      recordDistillationSample({
        docHash: `user_real_${fname}`,
        fileName: fname,
        source: 'gemini_teacher',
        detectedType: gem.document_type,
        predictedPanel: gem.predicted_panel,
        redactedOcrText: ocrText,
        teacherBiomarkers: gem.biomarkers || [],
        teacherMedications: gem.medications || [],
        studentBiomarkers: studentPreview.biomarkers || [],
        studentMedications: [],
        geminiModel: gem.modelUsed,
      });
    }

    const bioStr = (gem.biomarkers || []).slice(0, 6).map((b) => `${b.key}=${b.value}`).join(', ');
    const medStr = (gem.medications || []).slice(0, 6).map((m) => m.medicine).join(', ');
    console.log(
      `[${String(gem.document_type || 'err').padEnd(18)}] ${fname.padEnd(44)} | model=${String(gem.modelUsed || 'fail').padEnd(22)} | redBoxes=${gem.redactedBoxesCount ?? 0} | lab=${String((gem.biomarkers || []).length).padStart(2)} | rx=${String((gem.medications || []).length).padStart(2)}`
    );
    if (bioStr) console.log(`   LAB: ${bioStr}${(gem.biomarkers || []).length > 6 ? ' ...' : ''}`);
    if (medStr) console.log(`   RX : ${medStr}${(gem.medications || []).length > 6 ? ' ...' : ''}`);
    if (!gem.available) console.log(`   ERR: ${gem.reason}`);
  }

  console.log(`\nGemini distilled ${okCount}/${files.length} user records. Triggering distill_from_gemini.py...`);
  const { stdout, stderr } = await execFileAsync('python', [DISTILL_SCRIPT], { cwd: ROOT, timeout: 180000 });
  if (stderr) console.error(stderr);
  console.log(stdout);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
