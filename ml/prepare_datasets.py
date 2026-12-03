"""Extracts Mendeley datasets and produces OpenCV-enhanced clinical lab images."""
import io
import json
import pathlib
import zipfile
import cv2
import numpy as np
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATASETS = ROOT / 'datasets'
RX_OUT = DATASETS / 'RxHandBD-ML'
LAB_RAW_OUT = DATASETS / 'ClinicalLabReports' / 'raw'
LAB_ENH_OUT = DATASETS / 'ClinicalLabReports' / 'enhanced'


def extract_rxhandbd():
    outer_zip = DATASETS / 'RxHandBD A Handwritten Prescription Word Image Dat.zip'
    if (RX_OUT / 'Train_Label.csv').exists() and (RX_OUT / 'Test_Label.csv').exists():
        print('RxHandBD-ML already extracted.')
    else:
        print('Extracting RxHandBD-ML.zip...')
        with zipfile.ZipFile(outer_zip, 'r') as outer:
            inner_bytes = outer.read('RxHandBD A Handwritten Prescription Word Image Dat/RxHandBD-ML.zip')
        with zipfile.ZipFile(io.BytesIO(inner_bytes), 'r') as inner:
            inner.extractall(DATASETS)

    train_df = pd.read_csv(RX_OUT / 'Train_Label.csv')
    test_df = pd.read_csv(RX_OUT / 'Test_Label.csv')
    print(f'RxHandBD Train rows: {len(train_df)}, Test rows: {len(test_df)}')
    return {'train_count': int(len(train_df)), 'test_count': int(len(test_df))}


def enhance_lab_image(img_bgr):
    """Applies clinical document preprocessing: upscale small scans, CLAHE contrast & unsharp mask."""
    h, w = img_bgr.shape[:2]
    if max(h, w) < 1200:
        scale = 1200.0 / max(h, w)
        img_bgr = cv2.resize(img_bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)
    # Mild unsharp mask to crisp thin lab table numerals
    blur = cv2.GaussianBlur(enhanced, (0, 0), sigmaX=1.0)
    sharp = cv2.addWeighted(enhanced, 1.45, blur, -0.45, 0)
    return sharp


def extract_and_enhance_labs():
    lab_zip = DATASETS / 'bygfmk4rx9-2.zip'
    LAB_RAW_OUT.mkdir(parents=True, exist_ok=True)
    LAB_ENH_OUT.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(lab_zip, 'r') as z:
        members = [n for n in z.namelist() if n.lower().endswith(('.jpg', '.jpeg', '.png'))]
        for member in members:
            fname = pathlib.Path(member).name
            raw_path = LAB_RAW_OUT / fname
            enh_path = LAB_ENH_OUT / fname
            if not raw_path.exists():
                raw_path.write_bytes(z.read(member))
            if not enh_path.exists():
                data = np.frombuffer(raw_path.read_bytes(), dtype=np.uint8)
                img = cv2.imdecode(data, cv2.IMREAD_COLOR)
                if img is not None:
                    enh = enhance_lab_image(img)
                    cv2.imwrite(str(enh_path), enh)

    raw_count = len(list(LAB_RAW_OUT.glob('*.jpg')))
    enh_count = len(list(LAB_ENH_OUT.glob('*.jpg')))
    print(f'ClinicalLabReports raw: {raw_count}, enhanced: {enh_count}')
    return {'raw_count': raw_count, 'enhanced_count': enh_count}


if __name__ == '__main__':
    rx_stats = extract_rxhandbd()
    lab_stats = extract_and_enhance_labs()
    (DATASETS / 'dataset_summary.json').write_text(
        json.dumps({'rxhandbd': rx_stats, 'clinical_labs': lab_stats}, indent=2)
    )
    print('Dataset preparation complete.')
