"""
Teacher -> Student Distillation Pipeline (Gemini Teacher -> Local ML Student):
1) Reads anonymized upload & human-verified records from ml/datasets/GeminiDistilled/samples.jsonl
   (prioritizing human_verified_gold > gemini_teacher per document hash).
2) Discovers vetted Indian laboratory biomarker aliases from Gemini outputs and merges into ml/clinical_panels.json.
3) Discovers vetted Indian medication brand/generic names and merges into ml/artifacts/rx_vocab.json.
4) Exports distilled document lines into ml/artifacts/distilled_labs_cache.json.
5) Triggers fresh subprocess retraining of train_lab_extractor.py so newly discovered aliases & distilled
   examples update lab_models.pkl + lab_eval_metrics.json, and writes distillation_metrics.json.
"""
import json
import pathlib
import re
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
ARTIFACTS = ROOT / 'ml' / 'artifacts'
DISTILL_DIR = ROOT / 'ml' / 'datasets' / 'GeminiDistilled'
SAMPLES_PATH = DISTILL_DIR / 'samples.jsonl'
PANELS_PATH = ROOT / 'ml' / 'clinical_panels.json'
RX_VOCAB_PATH = ARTIFACTS / 'rx_vocab.json'
DISTILLED_CACHE_PATH = ARTIFACTS / 'distilled_labs_cache.json'
METRICS_PATH = ARTIFACTS / 'distillation_metrics.json'

STOP_ALIAS_WORDS = {
    'test', 'value', 'result', 'unit', 'normal', 'serum', 'blood', 'urine', 'total',
    'ratio', 'panel', 'profile', 'level', 'count', 'other', 'unknown', 'sample',
}
PII_ALIAS_GUARD_RE = re.compile(r'(?:patient|name|age|sex|phone|mobile|email|aadhaar|address|mrn|uhid|dr\.|hospital|clinic|date)', re.I)


def _clean_alias(raw_name: str) -> str:
    s = re.sub(r'\s+', ' ', str(raw_name or '').replace(':', ' ')).strip().lower()
    s = re.sub(r'^[\d\.\)\|\-\s]+', '', s).strip()
    s = re.sub(r'\([^)]{1,12}\)$', '', s).strip()
    if len(s) < 4 or len(s) > 42:
        return ''
    if not re.search(r'[a-z]{3,}', s):
        return ''
    if s in STOP_ALIAS_WORDS or PII_ALIAS_GUARD_RE.search(s):
        return ''
    if re.search(r'\d{4,}', s):
        return ''
    return s


def _clean_drug_token(raw_med: str) -> str:
    s = str(raw_med or '').strip()
    s = re.sub(r'^(?:Tab|Tablet|Cap|Capsule|Inj|Injection|Syp|Syrup|Susp|Drops|Oint|Cream)\.?\s+', '', s, flags=re.I)
    s = re.sub(r'\s+\d+(?:\.\d+)?\s*(?:mg|mcg|iu|ml|g).*$', '', s, flags=re.I)
    s = re.sub(r'[^A-Za-z0-9\-\/\s]', '', s).strip()
    first = s.split()[0] if s.split() else ''
    if len(first) < 4 or len(first) > 28 or not first[0].isalpha():
        return ''
    if first.lower() in {'verify', 'medicine', 'unknown', 'tablet', 'capsule', 'syrup', 'insulin', 'drops'}:
        return ''
    return first


def main():
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    DISTILL_DIR.mkdir(parents=True, exist_ok=True)

    raw_samples = []
    if SAMPLES_PATH.exists():
        for line in SAMPLES_PATH.read_text(encoding='utf-8').splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                raw_samples.append(json.loads(line))
            except Exception:
                continue

    # Deduplicate by doc_hash preferring human_verified_gold over gemini_teacher
    by_doc = {}
    for s in raw_samples:
        key = s.get('doc_hash') or s.get('sample_id')
        prev = by_doc.get(key)
        if not prev or (s.get('source') == 'human_verified_gold' and prev.get('source') != 'human_verified_gold'):
            by_doc[key] = s

    samples = list(by_doc.values())

    # 1. Discover vetted biomarker aliases -> ml/clinical_panels.json
    panels_data = json.loads(PANELS_PATH.read_text(encoding='utf-8'))
    panels = panels_data.get('panels', {})
    existing_aliases = set()
    fields_by_key = {}
    for p in panels.values():
        for f in p.get('fields', []):
            fields_by_key[f['key']] = f
            for a in f.get('aliases', []):
                existing_aliases.add(str(a).lower())

    discovered_aliases = []
    for s in samples:
        for bm in (s.get('teacher_biomarkers') or []):
            key = bm.get('key')
            fld = fields_by_key.get(key)
            if not fld:
                continue
            cand = _clean_alias(bm.get('original_name') or '')
            if cand and cand not in existing_aliases:
                existing_aliases.add(cand)
                fld.setdefault('aliases', []).append(cand)
                discovered_aliases.append({'key': key, 'alias': cand})

    if discovered_aliases:
        PANELS_PATH.write_text(json.dumps(panels_data, indent=2), encoding='utf-8')

    # 2. Discover vetted medication names -> ml/artifacts/rx_vocab.json
    discovered_meds = []
    if RX_VOCAB_PATH.exists():
        vocab_data = json.loads(RX_VOCAB_PATH.read_text(encoding='utf-8'))
        vocab_words = list(vocab_data.get('vocab_words', []))
        existing_meds = {w.lower() for w in vocab_words}
        for s in samples:
            for m in (s.get('teacher_medications') or []):
                tok = _clean_drug_token(m.get('medicine') or '')
                if tok and tok.lower() not in existing_meds:
                    existing_meds.add(tok.lower())
                    vocab_words.append(tok)
                    discovered_meds.append(tok)
        if discovered_meds:
            vocab_data['vocab_words'] = vocab_words
            RX_VOCAB_PATH.write_text(json.dumps(vocab_data, indent=2), encoding='utf-8')

    # 3. Export distilled lab documents for train_lab_extractor.py
    distilled_lab_records = []
    agreements = []
    human_gold_count = 0
    for s in samples:
        if s.get('source') == 'human_verified_gold':
            human_gold_count += 1
        agr = s.get('student_agreement_pct')
        if isinstance(agr, (int, float)):
            agreements.append(float(agr))
        txt = str(s.get('redacted_ocr_text') or '').strip()
        t_bio = s.get('teacher_biomarkers') or []
        if txt and t_bio:
            distilled_lab_records.append({
                'filename': s.get('doc_hash') or s.get('sample_id'),
                'panel': s.get('predicted_panel') or 'General Clinical Panel',
                'teacher_keys': [b.get('key') for b in t_bio if b.get('key')],
                'enhanced': {
                    'text': txt,
                    'confidence': 95.0 if s.get('source') == 'human_verified_gold' else 91.0,
                },
            })

    DISTILLED_CACHE_PATH.write_text(
        json.dumps({'records': distilled_lab_records, 'count': len(distilled_lab_records)}, indent=2),
        encoding='utf-8',
    )

    # 4. Run fresh subprocess retraining so new clinical_panels.json & distilled cache load cleanly
    t0 = time.time()
    proc = subprocess.run(
        [sys.executable, str(ROOT / 'ml' / 'train_lab_extractor.py')],
        capture_output=True,
        text=True,
        check=False,
    )
    train_sec = round(time.time() - t0, 2)

    lab_eval = {}
    eval_path = ARTIFACTS / 'lab_eval_metrics.json'
    if eval_path.exists():
        lab_eval = json.loads(eval_path.read_text(encoding='utf-8'))

    pm = lab_eval.get('panel_predictor_metrics', {})
    lm = lab_eval.get('line_classifier_metrics', {})

    metrics = {
        'last_trained_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'train_seconds': train_sec,
        'retrain_exit_code': proc.returncode,
        'total_raw_events': len(raw_samples),
        'total_distilled_documents': len(samples),
        'distilled_lab_documents': len(distilled_lab_records),
        'human_verified_gold_documents': human_gold_count,
        'avg_student_teacher_agreement_pct': round(sum(agreements) / len(agreements), 1) if agreements else 100.0,
        'newly_discovered_aliases': discovered_aliases,
        'newly_discovered_meds': discovered_meds,
        'total_biomarker_definitions': pm.get('total_biomarker_definitions', len(fields_by_key)),
        'panel_heldout_accuracy': pm.get('heldout_accuracy'),
        'line_gbdt_accuracy': lm.get('gradient_boosting', {}).get('accuracy'),
        'line_gbdt_roc_auc': lm.get('gradient_boosting', {}).get('roc_auc'),
    }
    METRICS_PATH.write_text(json.dumps(metrics, indent=2), encoding='utf-8')
    print(json.dumps(metrics, indent=2))
    if proc.returncode != 0:
        print(proc.stderr[-800:], file=sys.stderr)
        sys.exit(proc.returncode)


if __name__ == '__main__':
    main()
