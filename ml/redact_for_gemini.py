"""
Privacy-Preserving Visual PII Masker for Gemini Multimodal Inputs.
Renders PDF pages via PyMuPDF (<= 3 pages) or loads clinical images via OpenCV,
blacks out patient demographic headers and matched PII bounding boxes
(Name, Phone, Email, Aadhaar, Age/Sex, MRN, UHID, Address, DOB) BEFORE any
visual PNG bytes are encoded for external Gemini inference.
"""
import argparse
import json
import pathlib
import re
import sys

import cv2
import numpy as np
import pymupdf

PII_LINE_RE = re.compile(
    r'(?:patient\s*name|pt\.?\s*name|client\s*name|\bname\s*[:\-]|mrn|uhid|ip\s*(?:no|number|\d)|'
    r'reg\.?\s*(?:no|id)|visit\s*(?:id|no|number)|age\s*/?\s*sex|age\s*[:\-]\s*\d|'
    r'gender\s*[:\-]|sex\s*[:\-]|d\.?o\.?b|date\s*of\s*birth|phone|mobile|mob\.?\s*no|'
    r'tel\s*[:\-]|email|e-mail|aadhaa?r|address|pin\s*code|marital|ref\.?\s*by|referred\s*by|'
    r'attender|guardian|ward\s*/?\s*bed|bed\s*no|mr\.?\s+[A-Z]|mrs\.?\s+[A-Z]|ms\.?\s+[A-Z]|'
    r'[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\b\d{4}\s+\d{4}\s+\d{4}\b|(?:\+?91[\s-]?)?[6-9]\d{9}\b)',
    re.I,
)

CLINICAL_KEEP_RE = re.compile(
    r'(?:test\s*name|parameter|investigation|observed\s*value|result|biochemistry|'
    r'haematology|hematology|liver\s*function|liver\s*profile|kidney\s*function|renal\s*profile|'
    r'lipid\s*profile|thyroid\s*profile|complete\s*blood|urine\s*routine|electrolytes|'
    r'haemoglobin|hemoglobin|bilirubin|sgot|sgpt|creatinine|glucose|hba1c|cholesterol|'
    r'triglycerides|platelet|wbc|rbc|tsh|sodium|potassium|urea|uric\s*acid|'
    r'advice\s*on\s*discharge|treatment\s*given|diagnosis|medications?|prescription|\brx\b|'
    r'\b(?:tab|cap|inj|syp|susp)\.?\s+[a-z]{3,}|insulin|metformin|amlodipine|atorvastatin)',
    re.I,
)


def _resize_cap(img: np.ndarray, max_dim: int = 1800) -> np.ndarray:
    h, w = img.shape[:2]
    scale = min(1.0, max_dim / float(max(h, w, 1)))
    if scale < 0.99:
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    return img


def _apply_redaction_boxes(img: np.ndarray, boxes: list, header_fallback: bool = True) -> tuple[np.ndarray, int]:
    out = img.copy()
    h, w = out.shape[:2]
    masked = 0
    first_clinical_y = None

    for b in boxes:
        txt = str(b.get('text', '')).strip()
        if not txt:
            continue
        x0 = max(0, min(w - 1, int(b.get('x0', 0))))
        y0 = max(0, min(h - 1, int(b.get('y0', 0))))
        x1 = max(x0 + 1, min(w, int(b.get('x1', w))))
        y1 = max(y0 + 1, min(h, int(b.get('y1', y0 + 12))))

        is_clin = bool(CLINICAL_KEEP_RE.search(txt))
        if is_clin and (first_clinical_y is None or y0 < first_clinical_y):
            first_clinical_y = y0

        is_pii = bool(PII_LINE_RE.search(txt))
        # Mask explicit PII lines, even if clinical words sit right below
        if is_pii and not is_clin:
            pad = 4
            cv2.rectangle(out, (max(0, x0 - pad), max(0, y0 - pad)), (min(w, x1 + pad), min(h, y1 + pad)), (15, 23, 42), -1)
            cv2.putText(out, '[REDACTED PII]', (max(4, x0 + 2), min(h - 4, y0 + 14)), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (248, 250, 252), 1)
            masked += 1

    # Also mask top demographic header strip strictly above first clinical biomarker/med row (max top 12% of page)
    if header_fallback:
        banner_limit = int(h * 0.11)
        if first_clinical_y is not None:
            banner_limit = min(int(h * 0.16), max(0, first_clinical_y - 8))
        if masked == 0 and banner_limit >= int(h * 0.04):
            cv2.rectangle(out, (0, 0), (w, banner_limit), (15, 23, 42), -1)
            cv2.putText(out, '[TOP PATIENT HEADER MASKED FOR PRIVACY]', (16, max(22, banner_limit // 2)), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (248, 250, 252), 2)
            masked += 1

    return out, masked


def redact_pdf(file_path: pathlib.Path, out_dir: pathlib.Path, max_pages: int = 3) -> tuple[list, int, str]:
    doc = pymupdf.open(str(file_path))
    pages_out = []
    total_masked = 0
    method = 'pymupdf-text-box+header-mask'

    for idx in range(min(len(doc), max_pages)):
        page = doc[idx]
        zoom = 2.0
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n).copy()
        if pix.n == 3:
            img = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)

        text_dict = page.get_text('dict') or {}
        boxes = []
        for blk in text_dict.get('blocks', []):
            for line in blk.get('lines', []):
                spans_txt = ' '.join(s.get('text', '') for s in line.get('spans', [])).strip()
                bbox = line.get('bbox')
                if spans_txt and bbox and len(bbox) == 4:
                    boxes.append({
                        'text': spans_txt,
                        'x0': bbox[0] * zoom,
                        'y0': bbox[1] * zoom,
                        'x1': bbox[2] * zoom,
                        'y1': bbox[3] * zoom,
                    })
        if not boxes:
            method = 'pymupdf-raster-header-mask'
        redacted, m_cnt = _apply_redaction_boxes(img, boxes, header_fallback=True)
        total_masked += m_cnt
        redacted = _resize_cap(redacted, 1450)
        out_path = out_dir / f'redacted_p{idx + 1}.jpg'
        ok, buf = cv2.imencode('.jpg', redacted, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
        if ok:
            out_path.write_bytes(buf.tobytes())
            pages_out.append(str(out_path))
    doc.close()
    return pages_out, total_masked, method


def redact_image(file_path: pathlib.Path, out_dir: pathlib.Path, boxes_json_path: str = '') -> tuple[list, int, str]:
    data = np.fromfile(str(file_path), dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None:
        return [], 0, 'decode-failed'

    boxes = []
    if boxes_json_path and pathlib.Path(boxes_json_path).exists():
        try:
            payload = json.loads(pathlib.Path(boxes_json_path).read_text(encoding='utf-8'))
            raw_w = float(payload.get('imageWidth') or img.shape[1] or 1)
            raw_h = float(payload.get('imageHeight') or img.shape[0] or 1)
            sx = img.shape[1] / max(1.0, raw_w)
            sy = img.shape[0] / max(1.0, raw_h)
            for b in payload.get('lines', []):
                boxes.append({
                    'text': b.get('text', ''),
                    'x0': b.get('x0', 0) * sx,
                    'y0': b.get('y0', 0) * sy,
                    'x1': b.get('x1', 0) * sx,
                    'y1': b.get('y1', 0) * sy,
                })
        except Exception:
            boxes = []

    redacted, m_cnt = _apply_redaction_boxes(img, boxes, header_fallback=True)
    redacted = _resize_cap(redacted, 1450)
    out_path = out_dir / 'redacted_p1.jpg'
    ok, buf = cv2.imencode('.jpg', redacted, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    pages_out = []
    if ok:
        out_path.write_bytes(buf.tobytes())
        pages_out.append(str(out_path))
    method = 'ocr-box+header-mask' if boxes else 'adaptive-header-mask'
    return pages_out, m_cnt, method


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--file', required=True)
    parser.add_argument('--out-dir', required=True)
    parser.add_argument('--boxes-json', default='')
    args = parser.parse_args()

    fp = pathlib.Path(args.file)
    out_dir = pathlib.Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    if not fp.exists():
        print(json.dumps({'pages': [], 'redactedBoxes': 0, 'method': 'missing'}))
        sys.exit(0)

    if fp.suffix.lower() == '.pdf':
        pages, cnt, method = redact_pdf(fp, out_dir)
    else:
        pages, cnt, method = redact_image(fp, out_dir, args.boxes_json)
    print(json.dumps({'pages': pages, 'redactedBoxes': cnt, 'method': method}))


if __name__ == '__main__':
    main()
