# IGNITRON 2K26 — 4-Member Distinct File Ownership & 3-Phase Git Commit Guide

Follow this guide so **all 4 teammates** commit from their **own GitHub account**, in **every phase (Phase 1, Phase 2, Phase 3)**, with **zero merge conflicts**.

---

## Step 0: One-Time Repository Setup (After Hackathon Starts)

1. **Team Lead (Member 1)** creates ONE **new, empty, PUBLIC** repository on GitHub (e.g. `https://github.com/<username>/chronic-tracker`). Do not initialize with README from GitHub UI if pushing local files, or clone empty repo first.
2. **Add all 3 teammates as Collaborators**:
   - GitHub Repo → **Settings** → **Collaborators** → **Add people** → invite all 3 teammates.
   - **MANDATORY**: Each teammate must open their GitHub notifications/email and **Accept Invitation** before pushing.
3. **Submit Repo Link + All 4 GitHub Usernames** on `https://ignitron-2k26-portal.vercel.app/`.
4. **Verify Git Identity on EVERY teammate's laptop** before any commit:
   ```bash
   git config user.name "Your Name"
   git config user.email "your-github-email@example.com"
   ```
   *(Make sure `git config user.email` matches the primary/noreply email on your GitHub account!)*

---

## Distinct File Ownership Matrix (4 Members)

| Teammate | Role / Module | Exact Distinct Files Owned |
|---|---|---|
| **Member 1** | **Repo Setup + Patient Portal** | `package.json`, `vite.config.js`, `index.html`, `.gitignore`, `.env.example`, `README.md`, `server/index.js`, `server/db.js`, `src/main.jsx`, `src/index.css`, `src/api.js`, `src/App.jsx`, `server/services/aiExtractor.js`, `server/routes/patientRoutes.js`, `src/pages/patient/PatientPortal.jsx`, `src/components/patient/OnboardingCard.jsx`, `src/components/patient/LabUploadVerify.jsx`, `src/components/patient/VitalsLogger.jsx`, `src/components/patient/VisitPrepSheet.jsx` |
| **Member 2** | **Doctor Dashboard & ICMR Rules** | `server/services/clinicalRules.js`, `server/routes/doctorRoutes.js`, `src/pages/doctor/DoctorDashboard.jsx`, `src/components/doctor/TriageQueue.jsx`, `src/components/doctor/PreConsultBrief.jsx`, `src/components/doctor/RuleOverridePanel.jsx`, `src/components/doctor/TransferModal.jsx` |
| **Member 3** | **Caregiver View & Trend Analytics** | `server/routes/caregiverRoutes.js`, `src/pages/caregiver/CaregiverView.jsx`, `src/components/caregiver/ConsentGateCard.jsx`, `src/components/caregiver/AssistedUploadCard.jsx`, `src/components/caregiver/OverdueEscalation.jsx`, `src/components/shared/BiomarkerTrendsChart.jsx`, `src/components/shared/StatusSummaryCard.jsx` |
| **Member 4** | **Admin Console, Audit & Landing** | `server/services/auditService.js`, `server/routes/adminRoutes.js`, `src/pages/admin/AdminConsole.jsx`, `src/components/admin/CredentialVerification.jsx`, `src/components/admin/Tier1RulesManager.jsx`, `src/components/admin/AuditLogViewer.jsx`, `src/components/admin/AiQualityMonitor.jsx`, `src/components/shared/LandingHome.jsx` |

> **Important Rule**: Never `git add .` blindly if you copied the full folder—each member should only stage and commit **their own files** in the phase order below so GitHub tracks every member's individual contribution cleanly!

---

## 3-Phase Commit Plan (Minimum 1 Commit Per Member Per Phase)

### PHASE 1 — Core Setup, Database, Backend Services & Shell Views

1. **Member 1** initializes & pushes base scaffold + DB + Patient API:
   ```bash
   git init
   git branch -M main
   git remote add origin https://github.com/<owner>/chronic-tracker.git
   git add package.json vite.config.js index.html .gitignore .env.example README.md server/index.js server/db.js src/main.jsx src/index.css src/api.js src/App.jsx server/services/aiExtractor.js server/routes/patientRoutes.js
   git commit -m "Phase 1: Project scaffold, SQLite schema, Gemini extractor and Patient API routes"
   git push -u origin main
   ```
2. **Member 2** pulls `main`, adds Doctor clinical rules engine & routes:
   ```bash
   git pull origin main
   git add server/services/clinicalRules.js server/routes/doctorRoutes.js
   git commit -m "Phase 1: Add ICMR Tier 1/2 clinical rules engine and Doctor API routes"
   git push origin main
   ```
3. **Member 3** pulls `main`, adds Caregiver API & shared chart/status components:
   ```bash
   git pull origin main
   git add server/routes/caregiverRoutes.js src/components/shared/BiomarkerTrendsChart.jsx src/components/shared/StatusSummaryCard.jsx
   git commit -m "Phase 1: Add Caregiver consent-gated API and shared BiomarkerTrendsChart & StatusSummaryCard"
   git push origin main
   ```
4. **Member 4** pulls `main`, adds Immutable Audit Service, Admin API & Landing Overview:
   ```bash
   git pull origin main
   git add server/services/auditService.js server/routes/adminRoutes.js src/components/shared/LandingHome.jsx
   git commit -m "Phase 1: Add immutable audit service, Admin API routes, and LandingHome"
   git push origin main
   ```

---

### PHASE 2 — Portal UI Components (Patient, Doctor, Caregiver, Admin)

1. **Member 1** pulls `main`, commits Patient Onboarding, Lab Upload/Verify & Vitals components:
   ```bash
   git pull origin main
   git add src/components/patient/OnboardingCard.jsx src/components/patient/LabUploadVerify.jsx src/components/patient/VitalsLogger.jsx
   git commit -m "Phase 2: Implement Patient onboarding, AI lab extraction verification, and 15s vitals log"
   git push origin main
   ```
2. **Member 2** pulls `main`, commits Doctor Triage Queue & 15s Pre-Consult Brief:
   ```bash
   git pull origin main
   git add src/components/doctor/TriageQueue.jsx src/components/doctor/PreConsultBrief.jsx
   git commit -m "Phase 2: Build Doctor exception-only triage queue and 15-second pre-consult clinical brief"
   git push origin main
   ```
3. **Member 3** pulls `main`, commits Caregiver Consent Gate & Assisted Upload UI:
   ```bash
   git pull origin main
   git add src/components/caregiver/ConsentGateCard.jsx src/components/caregiver/AssistedUploadCard.jsx
   git commit -m "Phase 2: Implement Caregiver consent-gated view and assisted lab upload/verification"
   git push origin main
   ```
4. **Member 4** pulls `main`, commits Admin Credential Verification & Tier 1 Rules Governance UI:
   ```bash
   git pull origin main
   git add src/components/admin/CredentialVerification.jsx src/components/admin/Tier1RulesManager.jsx
   git commit -m "Phase 2: Implement Doctor credential verification and Tier 1 ICMR clinical rules manager"
   git push origin main
   ```

---

### PHASE 3 — Full Portal Integration, Multilingual Prep, Overrides, Audits & Final Polish

1. **Member 1** pulls `main`, commits Visit Prep Sheet (EN/KN/HI), Consent Controls & `PatientPortal.jsx`:
   ```bash
   git pull origin main
   git add src/components/patient/VisitPrepSheet.jsx src/pages/patient/PatientPortal.jsx
   git commit -m "Phase 3: Complete Patient Portal with EN/KN/HI prep sheet and transfer/caregiver consent gates"
   git push origin main
   ```
2. **Member 2** pulls `main`, commits Tier 2 Overrides, Consented Transfer & `DoctorDashboard.jsx`:
   ```bash
   git pull origin main
   git add src/components/doctor/RuleOverridePanel.jsx src/components/doctor/TransferModal.jsx src/pages/doctor/DoctorDashboard.jsx
   git commit -m "Phase 3: Complete Doctor Dashboard with Tier 2 overrides, 1-click actions, and specialist transfers"
   git push origin main
   ```
3. **Member 3** pulls `main`, commits Overdue Escalation & `CaregiverView.jsx`:
   ```bash
   git pull origin main
   git add src/components/caregiver/OverdueEscalation.jsx src/pages/caregiver/CaregiverView.jsx
   git commit -m "Phase 3: Complete Caregiver View with overdue follow-up escalation and shared visit prep"
   git push origin main
   ```
4. **Member 4** pulls `main`, commits Audit Log Viewer, AI Quality Monitor & `AdminConsole.jsx`:
   ```bash
   git pull origin main
   git add src/components/admin/AuditLogViewer.jsx src/components/admin/AiQualityMonitor.jsx src/pages/admin/AdminConsole.jsx TEAM_GIT_GUIDE.md
   git commit -m "Phase 3: Complete Admin Console with immutable audit log viewer and AI quality monitoring"
   git push origin main
   ```

---

## Rules Checklist Before Final Submission
- [ ] Single public GitHub repo (no renames, no force pushes, no history rewrites).
- [ ] All 4 teammates accepted collaborator invites & submitted usernames on portal.
- [ ] Every teammate has **>= 1 commit in Phase 1**, **>= 1 commit in Phase 2**, and **>= 1 commit in Phase 3** using their own GitHub account & email.
