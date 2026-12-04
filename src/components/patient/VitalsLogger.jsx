import { useState } from 'react';
import { Heart, Droplet, Pill, Clock, CheckCircle2, AlertOctagon } from 'lucide-react';
import { apiRequest } from '../../api.js';

export default function VitalsLogger({ patientId, adherencePct, vitals = [], onSaved }) {
  const [systolic, setSystolic] = useState('120');
  const [diastolic, setDiastolic] = useState('80');
  const [fastingSugar, setFastingSugar] = useState('110');
  const [medTaken, setMedTaken] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [criticalAlert, setCriticalAlert] = useState('');

  const recentDots = vitals.slice(-7);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice('');
    setCriticalAlert('');
    try {
      const res = await apiRequest(`/patient/${patientId}/vitals`, {
        method: 'POST',
        body: JSON.stringify({
          systolic_bp: Number(systolic),
          diastolic_bp: Number(diastolic),
          fasting_sugar: Number(fastingSugar),
          medication_taken: medTaken,
        }),
      });
      setSavedNotice(`Logged! Updated medication adherence: ${res.adherence_pct}%`);
      if (res.criticalAlert) setCriticalAlert(res.criticalAlert);
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="clinical-card py-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold">15-Second Home Vitals Log</h3>
          <p className="text-xs" style={{ color: 'var(--ct-muted)' }}>
            Quick daily/weekly entry between clinic lab visits
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold" style={{ color: 'var(--ct-muted)' }}>Recent Dose Streak:</span>
            <div className="flex items-center gap-1">
              {recentDots.map((v) => (
                <span
                  key={v.id}
                  title={`${v.log_date}: ${v.medication_taken ? 'Taken' : 'Missed'}`}
                  className={`w-2.5 h-2.5 rounded-full ${v.medication_taken ? 'bg-emerald-600' : 'bg-rose-400'}`}
                />
              ))}
            </div>
            <span className="ct-mono font-bold ml-1">{adherencePct}%</span>
          </div>
          <span className="inline-flex items-center gap-1 font-semibold ct-mono" style={{ color: 'var(--ct-primary)' }}>
            <Clock className="w-3.5 h-3.5" /> 15s
          </span>
        </div>
      </div>

      {criticalAlert && (
        <div className="border-l-4 border-rose-600 bg-rose-50 p-3.5 flex items-start gap-2.5 text-xs text-rose-900 font-semibold ct-section-enter">
          <AlertOctagon className="w-5 h-5 text-rose-600 shrink-0" />
          <div>
            <div className="font-bold">Critical Reading Alert</div>
            <div className="font-normal mt-0.5">{criticalAlert}</div>
          </div>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div className="border-l-2 pl-3" style={{ borderColor: 'var(--ct-border)' }}>
            <label className="flex items-center gap-1.5 text-xs font-bold mb-1.5">
              <Heart className="w-3.5 h-3.5 text-rose-500" />
              Blood Pressure (mmHg)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                value={systolic}
                onChange={(e) => setSystolic(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold ct-mono text-center"
                required
              />
              <span className="font-bold text-slate-400">/</span>
              <input
                type="number"
                value={diastolic}
                onChange={(e) => setDiastolic(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold ct-mono text-center"
                required
              />
            </div>
          </div>

          <div className="border-l-2 pl-3" style={{ borderColor: 'var(--ct-border)' }}>
            <label className="flex items-center gap-1.5 text-xs font-bold mb-1.5">
              <Droplet className="w-3.5 h-3.5 text-amber-500" />
              Fasting Sugar (mg/dL)
            </label>
            <input
              type="number"
              value={fastingSugar}
              onChange={(e) => setFastingSugar(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold ct-mono"
              required
            />
          </div>

          <div className="border-l-2 pl-3" style={{ borderColor: 'var(--ct-border)' }}>
            <label className="flex items-center gap-1.5 text-xs font-bold mb-1.5">
              <Pill className="w-3.5 h-3.5 text-teal-600" />
              Medication Taken?
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMedTaken(true)}
                className={`py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  medTaken ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                ✓ Yes
              </button>
              <button
                type="button"
                onClick={() => setMedTaken(false)}
                className={`py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  !medTaken ? 'bg-rose-700 text-white border-rose-700' : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                ✕ No
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Log'}
          </button>
          {savedNotice && <span className="text-xs font-semibold text-emerald-700">{savedNotice}</span>}
        </div>
      </form>
    </div>
  );
}
