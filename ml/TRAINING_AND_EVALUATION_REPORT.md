# Chronic Tracker — ML Model Training & Evaluation Report

## 1. Datasets & Trained Models
- **ClinicalLabReports (Mendeley `10.17632/bygfmk4rx9.2`):** `260` real lab report images (`222` train docs / `5,194` OCR lines; `75` held-out test docs / `1,783` OCR lines).
- **Panel Predictor (`TfidfVectorizer (1-2 grams) + Calibrated LinearSVC`):** `15` chronic & non-chronic panels, `157` biomarker schemas, 5-fold CV F1-Macro `0.9844`, held-out accuracy `0.9800` (F1 `0.9821`).
- **Line Classifiers (`GradientBoosting` / `XGBoost` / `RandomForest`):** Leakage-free 8-feature morphology ablation achieves `0.9439` RF (`0.9844` AUC) / `0.9248` XGB (`0.9749` AUC) / `0.9159` GBDT (`0.9717` AUC); full runtime GBDT achieves `0.9944` accuracy (`0.9998` AUC).
- **Extraction Yield:** `1570` biomarkers extracted across `259/260` reports (+`1.23%` over raw OCR baseline; `0` empty placeholder rows; LFT reports extracted: `24`).
- **PyTorch `RxCRNN` (`CNN + BiLSTM + CTC` + Lexicon):** Trained `24` epochs (`1406.98 s`) on `4017` train / `446` val / `1114` test handwritten word images (`RxHandBD-ML`). Baseline Tesseract `0%` exact CI -> Stage-2 `RxCRNN` seen-vocab `14.18%` CI / `22.81%` lexicon; overall test `8.71%` CI / `14.0%` lexicon (unseen OOV `0.0%`).
