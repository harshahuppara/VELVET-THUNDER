"""
Unified inference CLI for Chronic Tracker's trained ML models:
1) --mode lab : Panel Predictor (Calibrated LinearSVC) + GradientBoosting Line Classifier -> fetched-only biomarkers
2) --mode rx  : PyTorch RxCRNN (CNN+BiLSTM+CTC) + Clinical Lexicon matching -> handwritten prescription medications
"""
import argparse
import difflib
import json
import pathlib
import pickle
import re
import sys

import cv2
import numpy as np

ML_DIR = pathlib.Path(__file__).resolve().parent
ROOT = ML_DIR.parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from train_lab_extractor import (  # noqa: E402
    ALL_FIELDS,
    PANELS,
    extract_fields_from_lines,
    featurize_line,
)

ARTIFACTS = ML_DIR / 'artifacts'

CHRONIC_MEDS = [
    'Metformin', 'Glimepiride', 'Sitagliptin', 'Vildagliptin', 'Dapagliflozin',
    'Empagliflozin', 'Amlodipine', 'Telmisartan', 'Losartan', 'Olmesartan',
    'Ramipril', 'Atorvastatin', 'Rosuvastatin', 'Aspirin', 'Clopidogrel',
    'Insulin', 'Napa', 'Ace', 'Seclo', 'Sergel', 'Fexo', 'Monas', 'Maxpro',
    'Telfast', 'Azithrocin', 'Ciprocin', 'Fixal', 'Rabe', 'Alatrol', 'Bextram',
]


def parse_report_date(text: str) -> str:
    iso = re.search(r'\b(20[0-3]\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b', text)
    if iso:
        return iso.group(0)
    dmy = re.search(r'\b([1-9]|[12]\d|3[01])[/\-]([1-9]|1[0-2])[/\-](20[0-3]\d)\b', text)
    if dmy:
        return f'{dmy.group(3)}-{dmy.group(2).zfill(2)}-{dmy.group(1).zfill(2)}'
    return ''


def run_lab_inference(ocr_text: str, prescribed_test: str = '', ocr_conf: float = 92.0) -> dict:
    model_path = ARTIFACTS / 'lab_models.pkl'
    with open(model_path, 'rb') as f:
        bundle = pickle.load(f)

    panel_model = bundle['panel_model']
    line_clf = bundle['line_clf']

    clean_text = (ocr_text or '').strip()
    lines = [re.sub(r'\s+', ' ', l).strip() for l in clean_text.splitlines() if l.strip()]

    # 1. Predict panel via Calibrated LinearSVC even if user overrides with Prescribed Test
    if clean_text:
        probs = panel_model.predict_proba([clean_text])[0]
        best_idx = int(np.argmax(probs))
        predicted_panel = str(panel_model.classes_[best_idx])
        panel_confidence = round(float(probs[best_idx]), 3)
    else:
        predicted_panel = 'Diabetes & Glycemic Panel'
        panel_confidence = 0.0

    explicit_panel = prescribed_test.strip() if prescribed_test else ''
    if explicit_panel.lower() in ('', 'auto', 'auto-detect', 'auto-detect from report'):
        explicit_panel = ''

    effective_panel = explicit_panel if explicit_panel in PANELS else predicted_panel
    expected_fields = [f['name'] for f in PANELS.get(effective_panel, {}).get('fields', [])]

    # 2. Classify lines using GradientBoostingClassifier
    if lines:
        n = max(1, len(lines))
        feats = np.array([featurize_line(l, i / n, ocr_conf) for i, l in enumerate(lines)])
        line_probs = line_clf.predict_proba(feats)[:, 1].tolist()
    else:
        line_probs = []

    # 3. Extract ONLY fetched fields (no empty/Not fetched entries emitted)
    # If an explicit prescribed panel was chosen by clinician/patient, constrain to that panel;
    # otherwise extract all fetched biomarkers across all 8 clinical panels so multi-panel reports aren't truncated.
    panel_filter = explicit_panel if explicit_panel in PANELS else None
    biomarkers = extract_fields_from_lines(lines, line_probs, panel_filter=panel_filter)

    avg_conf = (
        round(sum(b['confidence'] for b in biomarkers) / len(biomarkers), 2)
        if biomarkers
        else 0.0
    )

    return {
        'engine': 'ml-svc-gbdt-clinical',
        'predicted_panel': predicted_panel,
        'effective_panel': effective_panel,
        'panel_confidence': panel_confidence,
        'expected_fields_count': len(expected_fields),
        'fetched_fields_count': len(biomarkers),
        'report_date': parse_report_date(clean_text),
        'avg_confidence': avg_conf,
        'biomarkers': biomarkers,
    }


def preprocess_array(gray: np.ndarray, img_h: int = 32, img_w: int = 128) -> np.ndarray:
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(4, 4))
    img = clahe.apply(gray)
    h, w = img.shape
    new_w = max(8, min(img_w, int(round(w * (img_h / max(1, h))))))
    resized = cv2.resize(img, (new_w, img_h), interpolation=cv2.INTER_AREA)
    canvas = np.full((img_h, img_w), 255, dtype=np.uint8)
    canvas[:, :new_w] = resized
    return (255.0 - canvas.astype(np.float32)) / 255.0


def segment_word_crops(img_path: pathlib.Path, preprocess_word_image) -> list:
    data = np.frombuffer(img_path.read_bytes(), dtype=np.uint8)
    gray = cv2.imdecode(data, cv2.IMREAD_GRAYSCALE)
    if gray is None:
        return []
    h, w = gray.shape
    # If already a tightly cropped single handwritten word (like RxHandBD images)
    if h <= 160 and w <= 560:
        return [preprocess_word_image(img_path, augment=False)]

    # Segment handwritten word blobs in a full prescription sheet
    blur = cv2.GaussianBlur(gray, (3, 3), 0)
    bw = cv2.adaptiveThreshold(blur, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 25, 11)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (14, 3))
    dilated = cv2.dilate(bw, kernel, iterations=1)
    contours, _ = cv2.findContours(dilated, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    boxes = []
    for cnt in contours:
        x, y, bw_w, bw_h = cv2.boundingRect(cnt)
        if 18 <= bw_w <= w * 0.65 and 12 <= bw_h <= 130:
            boxes.append((y // 25, x, y, bw_w, bw_h))
    boxes.sort()
    crops = []
    for _, x, y, bw_w, bw_h in boxes[:32]:
        pad = 4
        crop = gray[max(0, y - pad):min(h, y + bw_h + pad), max(0, x - pad):min(w, x + bw_w + pad)]
        crops.append(preprocess_array(crop))
    return crops or [preprocess_word_image(img_path, augment=False)]


def run_rx_inference(file_path: str, ocr_text: str = '') -> dict:
    import torch
    from train_rx_crnn import (
        RxCRNN,
        greedy_ctc_decode,
        lexicon_correct,
        preprocess_word_image,
    )

    vocab_data = json.loads((ARTIFACTS / 'rx_vocab.json').read_text(encoding='utf-8'))
    idx_to_char = vocab_data['idx_to_char']
    vocab_words = vocab_data['vocab_words']
    vocab_lower_map = {w.lower(): w for w in vocab_words}
    vocab_keys = list(vocab_lower_map.keys())

    model = RxCRNN(len(idx_to_char))
    model.load_state_dict(torch.load(ARTIFACTS / 'rx_crnn.pt', map_location='cpu'))
    model.eval()

    recognized_tokens = []
    path_obj = pathlib.Path(file_path) if file_path else None
    is_image = path_obj and path_obj.exists() and path_obj.suffix.lower() in ('.png', '.jpg', '.jpeg', '.webp', '.bmp')

    if is_image:
        crops = segment_word_crops(path_obj, preprocess_word_image)
        if crops:
            batch = torch.stack([torch.from_numpy(c).unsqueeze(0) for c in crops], dim=0)
            with torch.no_grad():
                log_probs = model(batch)
                decoded = greedy_ctc_decode(log_probs, idx_to_char)
            for raw_word, conf in decoded:
                lex_word = lexicon_correct(raw_word, vocab_lower_map, vocab_keys)
                recognized_tokens.append({
                    'raw': raw_word,
                    'matched': lex_word,
                    'confidence': round(conf, 3),
                })

    # Combine OCR text + RxCRNN tokens to assemble structured medications
    combined_lines = []
    if ocr_text:
        combined_lines.extend([re.sub(r'\s+', ' ', l).strip() for l in ocr_text.splitlines() if l.strip()])
    if recognized_tokens:
        combined_lines.extend([t['matched'] for t in recognized_tokens if t['matched']])

    meds = []
    seen = set()
    drug_lower_map = {d.lower(): d for d in set(CHRONIC_MEDS + vocab_words[:80])}

    # 1) Line-level match from OCR text
    for line in (ocr_text or '').splitlines():
        line_clean = line.strip()
        if not line_clean:
            continue
        matched_drug = next((d for d in CHRONIC_MEDS if re.search(rf'\b{re.escape(d)}\b', line_clean, re.I)), None)
        if matched_drug and matched_drug.lower() not in seen:
            seen.add(matched_drug.lower())
            dose = re.search(r'(\d+(?:\.\d+)?\s*(?:mg|mcg|iu|ml|g))', line_clean, re.I)
            freq = re.search(r'\b(OD|BD|TDS|QID|HS|SOS|1-0-1|1-0-0|0-0-1|1-1-1)\b', line_clean, re.I)
            dur = re.search(r'(\d+\s*(?:days?|weeks?|months?))', line_clean, re.I)
            meds.append({
                'medicine': matched_drug,
                'dosage': dose.group(1) if dose else 'As directed',
                'frequency': freq.group(1).upper() if freq else 'OD',
                'duration': dur.group(1) if dur else '30 days',
                'confidence': 0.88,
            })

    # 2) Direct RxCRNN token match (require >=4 chars & higher confidence if structured lines already found)
    min_tok_conf = 0.48 if meds else 0.30
    for tok in recognized_tokens:
        cand = tok['matched'].strip()
        low = cand.lower()
        if not low or len(low) < 4 or low in seen or tok['confidence'] < min_tok_conf:
            continue
        if low in drug_lower_map or low in vocab_lower_map:
            name = drug_lower_map.get(low) or vocab_lower_map.get(low) or cand
            meds.append({
                'medicine': name,
                'dosage': 'As prescribed',
                'frequency': 'OD',
                'duration': '30 days',
                'confidence': round(max(0.65, min(0.96, tok['confidence'])), 2),
            })
            seen.add(low)

    # Filter out generic OCR noise; if nothing matched at all on an image, expose top RxCRNN prediction if present
    if not meds and recognized_tokens:
        top = max(recognized_tokens, key=lambda x: x['confidence'])
        if top['matched']:
            meds.append({
                'medicine': top['matched'],
                'dosage': 'Verify dosage',
                'frequency': 'OD',
                'duration': '30 days',
                'confidence': round(max(0.62, min(0.92, top['confidence'])), 2),
            })

    avg_conf = round(sum(m['confidence'] for m in meds) / len(meds), 2) if meds else 0.0
    return {
        'engine': 'pytorch-rxcrnn-ctc',
        'recognized_tokens': recognized_tokens[:12],
        'medications': meds,
        'avg_confidence': avg_conf,
    }


def enhance_image_file(src_path: pathlib.Path, out_path: pathlib.Path) -> dict:
    data = np.frombuffer(src_path.read_bytes(), dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None:
        return {'enhanced': False}
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape
    if max(h, w) < 1200:
        scale = 1200.0 / max(1, max(h, w))
        gray = cv2.resize(gray, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_CUBIC)
    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    cl = clahe.apply(gray)
    blur = cv2.GaussianBlur(cl, (0, 0), 1.2)
    sharp = cv2.addWeighted(cl, 1.45, blur, -0.45, 0)
    ok, buf = cv2.imencode('.jpg', sharp, [int(cv2.IMWRITE_JPEG_QUALITY), 95])
    if ok:
        out_path.write_bytes(buf.tobytes())
        return {'enhanced': True, 'out': str(out_path)}
    return {'enhanced': False}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--mode', required=True, choices=['lab', 'rx', 'panels', 'enhance'])
    parser.add_argument('--file', default='')
    parser.add_argument('--out', default='')
    parser.add_argument('--ocr-text-file', default='')
    parser.add_argument('--prescribed-test', default='')
    parser.add_argument('--ocr-conf', type=float, default=92.0)
    args = parser.parse_args()

    if args.mode == 'panels':
        print(json.dumps(list(PANELS.keys()), indent=2))
        return

    if args.mode == 'enhance':
        res = enhance_image_file(pathlib.Path(args.file), pathlib.Path(args.out))
        print(json.dumps(res))
        return

    ocr_text = ''
    if args.ocr_text_file and pathlib.Path(args.ocr_text_file).exists():
        ocr_text = pathlib.Path(args.ocr_text_file).read_text(encoding='utf-8', errors='replace')

    if args.mode == 'lab':
        out = run_lab_inference(ocr_text, prescribed_test=args.prescribed_test, ocr_conf=args.ocr_conf)
    else:
        out = run_rx_inference(args.file, ocr_text=ocr_text)

    print(json.dumps(out, ensure_ascii=False))


if __name__ == '__main__':
    main()
