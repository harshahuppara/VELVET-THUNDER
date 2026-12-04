import { Lock, ShieldCheck } from 'lucide-react';

export default function ConsentGateCard({ patient, consentActive }) {
  if (!patient) return null;

  return (
    <div
      className={`clinical-card p-4 border ${
        consentActive ? 'border-emerald-200 bg-emerald-50/40' : 'border-rose-300 bg-rose-50'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          {consentActive ? (
            <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <Lock className="w-6 h-6 text-rose-700 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                {consentActive ? 'Consent-Gated Caregiver Access: Active' : 'Caregiver Access Revoked by Patient'}
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  consentActive ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                }`}
              >
                {consentActive ? 'Authorized' : 'Locked'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              {consentActive
                ? `Viewing ${patient.name}'s health record with explicit patient consent (Token: ${patient.caregiver_token} · Granted ${patient.caregiver_consent_date || 'active'}).`
                : `${patient.name} has turned OFF Caregiver Sharing in the Patient Portal. Health records, labs, and instructions are hidden until re-enabled.`}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
