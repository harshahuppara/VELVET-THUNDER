import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createWorker } from 'tesseract.js';
import { extractClinicalDocument } from '../server/services/aiExtractor.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const userRecDir = path.resolve(__dirname, 'datasets', 'UserRealRecords');
const enhDir = path.resolve(__dirname, 'datasets', 'UserRealRecords_enhanced');
const cachePath = path.resolve(__dirname, 'artifacts', 'user_records_ocr_cache.json');
const inferPy = path.resolve(__dirname, 'infer.py');
fs.mkdirSync(enhDir, { recursive: true });

async function run() {
  const files = fs
    .readdirSync(userRecDir)
    .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const worker = await createWorker('eng');
  await worker.setParameters({ preserve_interword_spaces: '1' });
  const results = [];

  for (const fname of files) {
    const srcPath = path.join(userRecDir, fname);
    const enhPath = path.join(enhDir, `${path.parse(fname).name}.jpg`);
    await execFileAsync('python', [inferPy, '--mode', 'enhance', '--file', srcPath, '--out', enhPath]);
    const rawOcr = await worker.recognize(srcPath);
    const enhOcr = await worker.recognize(enhPath);
    const unified = await extractClinicalDocument({
      filePath: srcPath,
      mimeType: 'image/jpeg',
      fileName: fname,
      preferredType: 'auto',
    });

    const labSummary = (unified.labResult?.biomarkers || []).map((b) => `${b.key}=${b.value}`);
    const rxSummary = (unified.rxResult?.medications || []).map((m) => `${m.medicine}(${m.dosage}|${m.frequency})`);
    console.log(
      `[${unified.detectedType.padEnd(18)}] ${fname.padEnd(46)} | lab=${String(labSummary.length).padStart(2)} | rx=${String(rxSummary.length).padStart(2)}`
    );
    if (labSummary.length) console.log(`   LAB: ${labSummary.join(', ')}`);
    if (rxSummary.length) console.log(`   RX : ${rxSummary.join(', ')}`);

    results.push({
      filename: fname,
      detectedType: unified.detectedType,
      raw: {
        confidence: Number((rawOcr.data.confidence || 0).toFixed(2)),
        text: rawOcr.data.text || '',
      },
      enhanced: {
        confidence: Number((enhOcr.data.confidence || 0).toFixed(2)),
        text: enhOcr.data.text || '',
      },
      extracted_labs: unified.labResult?.biomarkers || [],
      extracted_rx: unified.rxResult?.medications || [],
    });
  }

  await worker.terminate();
  fs.writeFileSync(cachePath, JSON.stringify({ total: results.length, records: results }, null, 2));
  console.log(`\nCached & benchmarked ${results.length} real user records -> ${cachePath}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
