# Chronic Tracker (CareSuite) — ICMR-Aligned Chronic Care Platform

Chronic Tracker implements all 4 portals and 26 clinical workflows from the CareSuite specification:

1. **Patient Portal**
   - Inclusive Onboarding & Unknown Diagnosis Mode (self-signup or claim doctor invite code)
   - Lab Report Upload & Gemini AI Extraction (`gemini-4-hydrogen` via `@google/genai`, plus offline deterministic parser fallback)
   - Literacy-Safe Verification with amber highlights on low-confidence values (`< 0.90`), Voice Read-Aloud (`EN / KN / HI`), and one-tap *"Not Sure — Ask Caregiver or Doctor to Verify"* fallback
   - 15-Second Home Vitals Log (BP, Fasting Sugar, Medication Adherence)
   - Simplified vs. Detailed Status Card Toggle + Original Lab Report Proof viewer
   - Longitudinal Trend Graphs plotted against ICMR targets
   - "Before Your Visit" Prep Sheet (3 AI trend-specific questions + test-prep reminders in `EN / KN / HI`)
   - Follow-Up Checklist, Revocable Caregiver Share Toggle & Explicit Doctor-to-Doctor Transfer Approval Gate

2. **Doctor Dashboard**
   - Verified Clinician Sign-Up (NMC Reg. No.) + 1-Click Demo Login
   - Exception-Only Triage Queue (`All / Rising / Abnormal / Overdue`)
   - Add Walk-In / Elderly Patient with instant invite code
   - 15-Second Pre-Consult Clinical Brief (triggered ICMR rule badge, 3-line AI summary, longitudinal graphs, original PDF proof)
   - Diagnosis Confirmation & Verification Assist
   - 1-Click Approved Next Actions pushed to Patient & Caregiver
   - Tier 2 Patient-Specific Rule Overrides (preserving Tier 1 ICMR baselines in audit logs)
   - Consented Doctor-to-Doctor Transfer

3. **Caregiver View**
   - Zero-Friction Consent-Gated Access (live lock/unlock controlled by Patient's consent toggle)
   - Simplified / Detailed Status Card Toggle & Trend Graphs
   - Assisted Lab Upload & Verification for elderly patients
   - Active Doctor Instructions & Test-Prep Reminders
   - Overdue Follow-Up Escalation & Shared Visit Prep

4. **Admin Console**
   - Doctor Credential Verification (`Pending / Approved / Suspended`)
   - Tier 1 Universal Clinical Rules Governance (ICMR / MoHFW STW + Version History `v3.1 / v3.0 / v2.0`)
   - Immutable Audit Log & Compliance Viewer
   - System & AI Quality Monitoring (Gemini extraction confidence KPIs & trend)
   - Role-Based Access & Clinic Directory

## Run Locally

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000`
- Optional live Gemini AI extraction: set `GEMINI_API_KEY` in `.env` (see `.env.example`). Without it, built-in clinical extraction works out of the box.
