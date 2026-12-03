# Chronic Tracker — Comprehensive Visual Training & Evaluation Dossier

> Complete empirical dossier covering ALL **260** ClinicalLabReports JPGs (`test (1).jpg` – `train (138).jpg`), **60** RxHandBD training crops, ALL **1,114** held-out RxHandBD Test_Set images (`P0001.jpg` – `P1115.jpg`), and **12/12** adversarial jailbreak/security tests.
> Note: Markdown tables cannot embed binary pages inline at print fidelity; **every single image is visually displayed inline** inside the multi-page PDF dossier (`Chronic_Tracker_AI_Extraction_Report.pdf`).

- **Comprehensive Ontology:** `15` Clinical Panels (chronic + acute, urinalysis, stool, coagulation, autoimmune, serology, hormones, toxicology) & `146` standardized test definitions; Panel Predictor CV F1-Macro `0.9949`, Held-out Acc `0.9792`.
- **Lab Dataset:** `260 / 260` images evaluated (`195` train / `65` unseen test reports; `1,430` test lines).
- **Leak-Free Morphology Ablation:** RandomForest `0.9469` (`ROC-AUC 0.9840`), XGBoost `0.9301` (`ROC-AUC 0.9788`), GradientBoosting `0.9315` (`ROC-AUC 0.9785`). Full 12-feature GBDT: `0.9951` (`ROC-AUC 0.9999`).
- **Lab Extraction Yield:** `1,209` biomarkers extracted across **`258/260` (99.2%)** reports (+1.34% over `1,193` raw) at `30.86 ms/report`, **`0` empty UI rows shown**.
- **Handwritten `RxCRNN` (24 Epochs):** Tesseract `0%` CI / `84.25%` CER -> Stage-2 `RxCRNN` `7.00%` CI / `11.58%` Lexicon / `62.84%` CER (`11.40%` CI / `18.86%` Lexicon / `57.52%` CER on `684` seen classes; `71.31%` CER on `430` OOV words).
- **Security & Jailbreak Suite:** `12/12 PASSED`.