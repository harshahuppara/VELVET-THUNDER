import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorker, createScheduler } from 'tesseract.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const rawDir = path.join(rootDir, 'datasets', 'ClinicalLabReports', 'raw');
const enhDir = path.join(rootDir, 'datasets', 'ClinicalLabReports', 'enhanced');
const rxTestDir = path.join(rootDir, 'datasets', 'RxHandBD-ML', 'Test_Set');
const rxTestCsv = path.join(rootDir, 'datasets', 'RxHandBD-ML', 'Test_Label.csv');
const artifactsDir = path.join(__dirname, 'artifacts');
fs.mkdirSync(artifactsDir, { recursive: true });

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

async function run() {
  const scheduler = createScheduler();
  for (let i = 0; i < 6; i++) {
    const w = await createWorker('eng');
    scheduler.addWorker(w);
  }

  // 1. Run OCR on ALL 260 ClinicalLabReports images (resuming existing cached reports)
  const cachePath = path.join(artifactsDir, 'ocr_labs_cache.json');
  const existingMap = new Map();
  if (fs.existsSync(cachePath)) {
    const prev = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    for (const r of prev.reports || []) existingMap.set(r.filename, r);
  }

  const allLabFiles = fs
    .readdirSync(rawDir)
    .filter((f) => f.toLowerCase().endsWith('.jpg'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const todoLabs = allLabFiles.filter((f) => !existingMap.has(f));
  console.log(`Cached: ${existingMap.size} | Remaining ClinicalLabReports OCR jobs: ${todoLabs.length} (total ${allLabFiles.length})...`);

  for (let i = 0; i < todoLabs.length; i += 6) {
    const chunk = todoLabs.slice(i, i + 6);
    const batch = await Promise.all(
      chunk.map(async (fname) => {
        const t0 = Date.now();
        const rawOcr = await scheduler.addJob('recognize', path.join(rawDir, fname));
        const t1 = Date.now();
        const enhOcr = await scheduler.addJob('recognize', path.join(enhDir, fname));
        const t2 = Date.now();
        return {
          filename: fname,
          raw: {
            confidence: Number((rawOcr.data.confidence || 0).toFixed(2)),
            text: rawOcr.data.text || '',
            ms: t1 - t0,
          },
          enhanced: {
            confidence: Number((enhOcr.data.confidence || 0).toFixed(2)),
            text: enhOcr.data.text || '',
            ms: t2 - t1,
          },
        };
      })
    );
    for (const item of batch) existingMap.set(item.filename, item);
    if ((i + chunk.length) % 30 === 0 || i + chunk.length === todoLabs.length) {
      const ordered = allLabFiles.map((f) => existingMap.get(f)).filter(Boolean);
      fs.writeFileSync(
        cachePath,
        JSON.stringify({ total_available: allLabFiles.length, evaluated_count: ordered.length, reports: ordered }, null, 2)
      );
      console.log(`Progress: ${ordered.length}/${allLabFiles.length} lab reports cached.`);
    }
  }

  await scheduler.terminate();
  console.log(`Completed full OCR across ${existingMap.size}/${allLabFiles.length} ClinicalLabReports images.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
