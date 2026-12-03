import { HeartPulse, Stethoscope, Users, ShieldCheck, ArrowRight, CheckCircle2 } from 'lucide-react';

const PORTALS = [
  {
    id: 'patient',
    title: '1. Patient Portal',
    subtitle: 'A patient-centric health companion: Upload, Track, Understand, Prepare, Share (with control).',
    icon: HeartPulse,
    accent: 'from-teal-600 to-emerald-600',
    badge: 'bg-teal-50 text-teal-800 border-teal-200',
    highlights: [
      'Inclusive Onboarding & Unknown Diagnosis Mode',
      'Lab Report Upload & Gemini AI Extraction',
      'Literacy-Safe Verification + EN / KN / HI Voice Read-Aloud',
      '15-Second Home Vitals Log & Longitudinal ICMR Trends',
      'Before Your Visit Prep Sheet & Consent Controls',
    ],
  },
  {
    id: 'doctor',
    title: '2. Doctor Dashboard',
    subtitle: 'Exception-driven clinical workflow with ICMR-aligned rules.',
    icon: Stethoscope,
    accent: 'from-sky-800 to-blue-700',
    badge: 'bg-sky-50 text-sky-900 border-sky-200',
    highlights: [
      'Verified Clinician Sign-Up (NMC Reg.) + 1-Click Demo Login',
      'Exception-Only Triage Queue (Rising / Abnormal / Overdue)',
      '15-Second Pre-Consult Brief & 1-Click Approved Next Actions',
      'Tier 2 Patient-Specific Rule Overrides (preserving Tier 1)',
      'Consented Doctor-to-Doctor Specialist Transfer',
    ],
  },
  {
    id: 'caregiver',
    title: '3. Caregiver View',
    subtitle: 'Support · Monitor · Coordinate Care.',
    icon: Users,
    accent: 'from-indigo-700 to-teal-700',
    badge: 'bg-indigo-50 text-indigo-900 border-indigo-200',
    highlights: [
      'Zero-Friction Consent-Gated Access (Patient Toggle)',
      'Simplified / Detailed Status Card & Trend Graphs',
      'Assisted Lab Upload & Verification for Elderly Patients',
      'Active Doctor Instructions & Test-Prep Reminders',
      'Overdue Follow-Up Escalation & Shared Visit Prep',
    ],
  },
  {
    id: 'admin',
    title: '4. Admin Console',
    subtitle: 'System governance · Clinical rules · Compliance · AI monitoring.',
    icon: ShieldCheck,
    accent: 'from-slate-800 to-slate-900',
    badge: 'bg-slate-100 text-slate-900 border-slate-300',
    highlights: [
      'Doctor Credential Verification (NMC / State Medical Council)',
      'Tier 1 Universal Clinical Rules Governance (ICMR / MoHFW)',
      'Immutable Audit Log & Compliance Viewer',
      'System & Gemini AI Extraction Confidence Monitoring',
      'Role-Based Access & Clinic Directory',
    ],
  },
];

export default function LandingHome({ onSelectPortal }) {
  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      <div className="rounded-3xl bg-gradient-to-br from-[#0f2942] via-[#133b5c] to-[#0d6e6e] text-white p-8 shadow-xl">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-semibold tracking-wide uppercase">
            CareSuite · ICMR-Aligned Chronic Care Platform
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold mt-3 tracking-tight">
            Chronic Tracker
          </h1>
          <p className="text-slate-200 mt-2 text-base leading-relaxed">
            Unified chronic care platform connecting Patients, Doctors, Caregivers, and Clinical Admins
            with Gemini AI lab extraction, literacy-safe multilingual guidance (EN / KN / HI), and
            auditable ICMR / MoHFW Standard Treatment Workflows.
          </p>
          <div className="flex flex-wrap gap-3 mt-6">
            <button
              type="button"
              onClick={() => onSelectPortal('patient')}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition cursor-pointer"
            >
              Launch Patient Demo
            </button>
            <button
              type="button"
              onClick={() => onSelectPortal('doctor')}
              className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-sm transition cursor-pointer"
            >
              Launch Doctor Demo
            </button>
            <button
              type="button"
              onClick={() => onSelectPortal('caregiver')}
              className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-sm transition cursor-pointer"
            >
              Launch Caregiver Demo
            </button>
            <button
              type="button"
              onClick={() => onSelectPortal('admin')}
              className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-sm transition cursor-pointer"
            >
              Launch Admin Console
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {PORTALS.map((p) => {
          const Icon = p.icon;
          return (
            <div key={p.id} className="clinical-card p-6 flex flex-col justify-between hover:shadow-md transition">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${p.accent} text-white flex items-center justify-center shadow`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${p.badge}`}>
                    Role Module
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 mt-4">{p.title}</h2>
                <p className="text-sm text-slate-600 mt-1">{p.subtitle}</p>
                <ul className="mt-4 space-y-2">
                  {p.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-xs text-slate-700">
                      <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => onSelectPortal(p.id)}
                className="mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition cursor-pointer"
              >
                Open {p.title.split('. ')[1]}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
