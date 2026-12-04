import { useState } from 'react';
import { UserPlus, KeyRound, HelpCircle, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../../api.js';

export default function OnboardingCard({ onPatientReady, onClose }) {
  const [tab, setTab] = useState('signup'); // signup | claim
  const [name, setName] = useState('');
  const [age, setAge] = useState('52');
  const [gender, setGender] = useState('Male');
  const [diagnosisMode, setDiagnosisMode] = useState('unknown');
  const [diagnosisLabel, setDiagnosisLabel] = useState('Type 2 Diabetes (T2DM)');
  const [caregiverName, setCaregiverName] = useState('');
  const [inviteCode, setInviteCode] = useState('INV-10456');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload =
        tab === 'claim'
          ? { mode: 'claim', inviteCode }
          : { mode: 'signup', name, age, gender, diagnosisMode, diagnosisLabel, caregiverName };
      const res = await apiRequest('/patient/onboard', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onPatientReady(res.patient.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="clinical-card p-5 border-teal-200 bg-gradient-to-br from-white to-teal-50/40">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">Inclusive Onboarding &amp; Unknown Diagnosis Mode</h3>
          <p className="text-xs text-slate-500">Self-signup or claim a doctor-sent invite link — no medical jargon needed.</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="text-xs font-semibold text-slate-500 hover:text-slate-800">
            Close
          </button>
        )}
      </div>

      <div className="flex gap-2 mb-4">
        <button
          type="button"
          onClick={() => setTab('signup')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
            tab === 'signup' ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" />
          Self Sign-Up
        </button>
        <button
          type="button"
          onClick={() => setTab('claim')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
            tab === 'claim' ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          Claim Doctor Invite Link / Code
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        {tab === 'claim' ? (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Clinic Invite Code</label>
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="e.g. INV-10456"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              required
            />
            <p className="text-[11px] text-slate-500 mt-1">Enter the invite code provided by your attending clinic.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Suresh Gowda"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Age</label>
                <input
                  type="number"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Family Caregiver Name</label>
                <input
                  type="text"
                  value={caregiverName}
                  onChange={(e) => setCaregiverName(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label
                className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                  diagnosisMode === 'known' ? 'border-teal-600 bg-teal-50' : 'border-slate-200 bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="diagMode"
                  checked={diagnosisMode === 'known'}
                  onChange={() => setDiagnosisMode('known')}
                  className="mt-1 accent-teal-600"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">I know my diagnosis</div>
                  <div className="text-[11px] text-slate-500">Select or enter your condition</div>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${
                  diagnosisMode === 'unknown' ? 'border-amber-500 bg-amber-50' : 'border-slate-200 bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="diagMode"
                  checked={diagnosisMode === 'unknown'}
                  onChange={() => setDiagnosisMode('unknown')}
                  className="mt-1 accent-amber-600"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1">
                    I&apos;m not sure / Not Diagnosed Yet
                    <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
                  </div>
                  <div className="text-[11px] text-slate-600">Doctor will confirm during your visit</div>
                </div>
              </label>
            </div>

            {diagnosisMode === 'known' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Condition</label>
                <input
                  type="text"
                  value={diagnosisLabel}
                  onChange={(e) => setDiagnosisLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
            )}
          </>
        )}

        {error && <div className="text-xs text-rose-600 font-medium">{error}</div>}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          {loading ? 'Processing...' : tab === 'claim' ? 'Claim Invite & Open Portal' : 'Create Account & Continue'}
        </button>
      </form>
    </div>
  );
}
