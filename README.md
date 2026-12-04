# Chronic Tracker (CareSuite) — ICMR-Aligned Multi-Panel Chronic Care & Clinical AI Platform

**Chronic Tracker** is a full-stack, zero-trust clinical care and longitudinal health record platform supporting **6 stakeholders** (**Patient**, **Doctor**, **Caregiver**, **Hospital Admin**, **Website/Project Admin**, and **Public Visitor**) across **chronic conditions** (T2DM, Hypertension, Dyslipidemia, CKD) and **15 acute & diagnostic clinical panels (157 canonical biomarker schemas)**.

---

## Key Platform Capabilities

### 1. Patient Portal (`PatientPortal.jsx`)
- **Self-Registration & Condition/City Doctor Discovery:** Patients sign up with a known chronic condition or *Unknown Diagnosis Mode*, get ranked specialist recommendations by condition and city (`Bengaluru`, `Shivamogga`, `Mysuru`), or claim a walk-in clinic invite code (`INV-10xxx`) while receiving a unique patient identifier (`P10xxx`).
- **Unified Clinical Document AI Banner (`UnifiedDocumentUpload.jsx`):** Single banner upload accepting **Lab Reports**, **Handwritten/Printed Prescriptions**, **Hospital Discharge Summaries (Labs + Rx)**, and **Test Request Slips** (`PDF`, `JPG`, `PNG`) with `Auto-Detect`, `Lab Only`, and `Prescription Only` modes.
- **Multilingual Health Summary & Voice Read-Aloud:** Displays confirmed primary disorder, verified lab metrics across all 15 panels (`StatusSummaryCard.jsx`, strictly separating permitted clinical zeros like `bilirubin_direct = 0` from `null`/untested), longitudinal ICMR charts, and Web Speech read-aloud (`EN / KN / HI`).
- **Consultation Pre-Booking & Relocation Handoffs:** Book `In-Clinic` or `Tele-Consult` appointments, manage/cancel visits, trigger city relocation referrals (`doctor_transfers`), and inspect exact records for any `YYYY-MM-DD` date (`DateRecordInspector.jsx`).
- **Patient-Owned Privacy Vault & Purge:** Copy/share Unique ID (`P10xxx`), grant/revoke doctor requests with **Detailed Summary Only** vs **Entire History** and upload toggles (`allow_upload`), toggle Caregiver/Doctor master consent, export personal records as decrypted JSON (`GET /api/patient/:id/records/export`), or remove a doctor and purge their access/instructions/transfers while retaining the patient's own vault.

### 2. Doctor / Clinician Workspace (`DoctorDashboard.jsx`)
- **Verified Clinician Access & Exception Triage:** NMC-verified login highlighting `Abnormal`, `Rising`, and `Overdue` patients first, plus walk-in patient onboarding and Unique Patient ID lookup (zero clinical data exposed prior to patient consent).
- **15-Second Pre-Consult Brief & Stage-B Clinical Sign-Off:** Honors `summary_only` vs `full_history` access scopes (`HTTP 403` isolation on restricted files/histories) and enforces separate **Human Verification -> Doctor Approval** sign-off (`HTTP 409` duplicate lock).
- **Direct In-Consultation Upload (`ConsultationUploadCard.jsx`):** Authorized doctors (`allow_upload = 1`) upload labs, prescriptions, or discharge summaries and auto-approve in one step.
- **Tier-2 Target Overrides & Relocation Referrals:** Patient-specific clinical overrides preserving national Tier-1 ICMR v3.1 baselines cleanly inside immutable audit logs.

### 3. Family Caregiver Portal (`CaregiverView.jsx`)
- Token-based family access (`CARE-...`) strictly gated by `patient.caregiver_consent === 1`, supporting all-panel summaries, longitudinal trends, assisted document uploads with Stage-A verification, overdue OPD follow-up escalations, and `EN / KN / HI` visit prep reminders.

### 4. Hospital Admin & Project Admin Governance (`AdminConsole.jsx`)
- **Zero-PHI Governance:** Exposes aggregate counts and masked patient IDs (`P•••56`) only—zero patient names, lab values, or vitals arrays.
- **Controls:** Doctor credential review (`Pending / Approved / Suspended`), partner clinic onboarding & live Tier-1 ICMR rule publishing (`/platform-admin`), audit log explorer, and live **Gemini Teacher → Local ML Student** distillation monitoring & manual retrain controls (`AiQualityMonitor.jsx`).

---

## Multimodal Gemini AI + Privacy Redaction + Self-Training Pipeline

Every uploaded PDF or clinical image moves through a privacy-preserving, self-improving Teacher–Student architecture:

1. **Upload & Injection Firewall (`securityGuard.js`):** Checks file magic bytes (blocks PE/MZ executables and `<script>` SVGs), strips zero-width/Bidi RLO Unicode steganography (`U+200B..U+202E`), and scans text/metadata across 8 prompt-injection & jailbreak signatures (`HTTP 422`).
2. **Adaptive Visual PII Header & Box Redaction (`ml/redact_for_gemini.py`):** Renders PDFs (`PyMuPDF`) or clinical images (`OpenCV`) and blacks out detected patient demographic headers and PII bounding boxes (`Name`, `Age/Sex`, `Phone`, `Email`, `Aadhaar`, `MRN`, `UHID`, `Address`, `DOB`) before transmitting JPEG renders externally.
3. **Gemini Teacher Primary Extraction (`geminiExtractor.js` via `@google/genai` `v1beta`):** Calls `interactions.create` (`gemini-3.5-flash-lite` with `gemini-4-hydrogen` fallback) using strict JSON schema validation and `CLINICAL_BOUNDS`. When Gemini succeeds on unified uploads, **only Gemini's validated results are displayed** (`displaySource: "gemini"`), seamlessly falling back to Local ML if offline/timed out.
4. **Silent Student ML & Continuous Distillation (`distillationService.js`, `ml/distill_from_gemini.py`):**
   - Runs local OpenCV/Tesseract + `LinearSVC`/`GBDT`/`RxCRNN` silently in parallel alongside Gemini.
   - Logs anonymized Teacher–Student pairs (`gemini_teacher`) and confirmed patient/doctor edits (`human_verified_gold`) into `ml/datasets/GeminiDistilled/samples.jsonl`, auto-discovers vetted Indian biomarker aliases (`ml/clinical_panels.json`) and brand medicines (`ml/artifacts/rx_vocab.json`), and retrains local ML models automatically every `5` new samples or on-demand from Admin Console.

### Verified ML Evaluation Benchmarks
- **Lab Panel Predictor (`TfidfVectorizer` + Calibrated `LinearSVC`):** **98.00% held-out accuracy** (`98.21%` macro F1) across **15 panels / 157 biomarker definitions**.
- **Lab Line Classifier (`GradientBoostingClassifier` across `260` `ClinicalLabReports` + `21` `UserRealRecords` + `16` distilled docs; `75` held-out test docs / `1,783` lines):** **99.44% accuracy** (**`0.9998` ROC-AUC**); leakage-free 8-feature morphology-only ablation achieves **94.39% RF / 92.48% XGBoost / 91.59% GBDT**.
- **260-Report Extraction Yield:** **1,570 biomarkers** fetched across `259/260` reports (`0` empty placeholder rows).
- **PyTorch `RxCRNN` (24 Epochs on `RxHandBD-ML`):** `22.81%` held-out seen-vocabulary lexicon accuracy (`32.06%` final-epoch val lexicon accuracy), paired with a structured hybrid parser for Indian discharge tables (`Tab./Cap./Inj./Syp.`) and strict human confirmation gates (`Needs Review` when confidence `< 0.90`).

---

## Security & Cryptography Architecture

- **At-Rest Encryption (`securityService.js`):** AES-256-GCM field encryption (`enc:v1:iv:tag:ct`) for lab biomarkers, Dual-AI comparison JSON, verification audit events, and prescriptions.
- **Stateless Auth & Media Protection:** `scryptSync` salted password hashing + HMAC-SHA256 Bearer tokens (`12h` TTL). Static uploads are never exposed openly; `/uploads/:filename` strictly requires `Authorization: Bearer ...` (`?token=` query strings rejected with `HTTP 401`) and enforces `summary_only` isolation.
- **Transport & HTTP Hardening (`server/index.js`):** Production HTTP → HTTPS `301` redirects, cleartext authenticated API blocking (`HTTP 426`), `HSTS`, strict `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, and auth rate limiting.

---

## Tech Stack

- **Frontend:** React 19, Vite v6 (`vite v6.4.6` production build, `1,714` modules), Tailwind CSS v4, `lucide-react`
- **Backend:** Express 5 (`node:sqlite` WAL database with 16 tables + background Supabase PostgreSQL sync), `multer`, `pdf-parse`, `tesseract.js`
- **AI & ML:** `@google/genai ^3.7.0` (`v1beta` Interactions API), Python (`PyMuPDF`, `OpenCV`, `scikit-learn`, `XGBoost`, `PyTorch`)

---

## Setup & Running Locally

### 1. Environment Variables
Copy `.env.example` to `.env` and configure secrets (never commit `.env`):
```env
PORT=5000
GEMINI_API_KEY=your_gemini_api_key
GEMINI_PROJECT_NUMBER=your_project_number
ENABLE_GEMINI_DUAL_AI=true
GEMINI_PREFER_PRIMARY=true
```
*(Optional: configure `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and `PROJECT_ADMIN_*` credentials.)*

### 2. Install & Launch
```bash
npm install
pip install pymupdf opencv-python-headless scikit-learn xgboost torch pandas numpy matplotlib
npm run dev
```
- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:5000`
- **Production Build Check:** `npm run build`

### 3. Automated Verification Suites (**49 / 49 Passing**)
With the backend running on `http://localhost:5000`:
```bash
node tests/features_phase3_suite.mjs        # 5/5 Phase-3 privacy, booking, relocation & purge flows
node tests/dual_ai_verification_suite.mjs   # 18/18 Dual-AI comparison, zero-vs-null, RBAC & 409/403 checks
node tests/tls_ai_security_suite.mjs        # 14/14 HTTPS/TLS, header hardening, PII & PDF extraction regression
node tests/security_jailbreak_suite.mjs     # 12/12 Adversarial file magic-bytes, XSS, Bidi RLO & jailbreaks
```

### 4. ML Training & Report Scripts
```bash
python ml/train_lab_extractor.py            # Train LinearSVC panel + GBDT/RF/XGBoost line models
python ml/train_rx_stage2.py                # Stage-2 fine-tune PyTorch RxCRNN on RxHandBD-ML
node --env-file=.env ml/batch_gemini_distill.mjs   # Label UserRealRecords via Gemini & retrain
python ml/generate_report.py                # Regenerate ML evaluation PDF report
```

---

## Team Contributions

- **Hemanth (`1-Hemanth`):** AI Security Guardrails (`securityGuard.js`), AES-256-GCM/HMAC crypto (`securityService.js`), Visual PII Redactor (`ml/redact_for_gemini.py`), Bearer file viewer (`ProtectedFileViewer.jsx`), `security_jailbreak_suite.mjs`, Caregiver Portal (`caregiverRoutes.js`, `CaregiverView.jsx`, `ConsentGateCard.jsx`, `AssistedUploadCard.jsx`, `OverdueEscalation.jsx`), `BiomarkerTrendsChart.jsx`, and `StatusSummaryCard.jsx`.
- **Rishith (`2-Rishith`):** Full ML training & distillation pipelines (`train_lab_extractor.py`, `train_rx_crnn.py`, `train_rx_stage2.py`, `distill_from_gemini.py`, `infer.py`, `clinical_panels.json`, trained weights, `generate_report.py`) and Admin Governance (`adminRoutes.js`, `AdminConsole.jsx`, `CredentialVerification.jsx`, `Tier1RulesManager.jsx`, `AiQualityMonitor.jsx`, `AuditLogViewer.jsx`, `LandingHome.jsx`).
- **Harsha (`3-Harsha`):** Core scaffold, SQLite/Supabase DB schemas (`server/db.js`, `supabaseSync.js`), Gemini multimodal & Student distillation orchestration (`geminiExtractor.js`, `aiExtractor.js`, `distillationService.js`, `comparisonService.js`), `doctorRecommender.js`, `recordQueryService.js`, Patient Portal (`PatientPortal.jsx`, `UnifiedDocumentUpload.jsx`, `ConsultationBookingCard.jsx`, `VisitPrepSheet.jsx`), `dual_ai_verification_suite.mjs`, and `features_phase3_suite.mjs`.
- **Vedumurthy (`4-Vedumurthy`):** Server TLS/HTTPS & security header middleware (`server/index.js`, `render.yaml`), `tls_ai_security_suite.mjs`, ICMR Clinical Rules Engine (`clinicalRules.js`), and Doctor Portal (`doctorRoutes.js`, `DoctorDashboard.jsx`, `TriageQueue.jsx`, `PreConsultBrief.jsx`, `ConsultationUploadCard.jsx`, `RuleOverridePanel.jsx`, `TransferModal.jsx`).
