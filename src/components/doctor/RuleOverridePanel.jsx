import { useState } from 'react';
import { Send, Sliders, CheckSquare } from 'lucide-react';
import { apiRequest } from '../../api.js';

const PRESET_ACTIONS = [
  { key: 'repeat_hba1c', title: 'Repeat HbA1c in 3 months', category: 'lab' },
  { key: 'book_opd', title: 'Book OPD Review', category: 'appointment' },
  { key: 'log_bp', title: 'Log daily BP at home', category: 'vitals' },
];

export default function RuleOverridePanel({ patient, targets = [], activeDoctor, onUpdated }) {
  const [selectedPresets, setSelectedPresets] = useState(['repeat_hba1c', 'log_bp']);
  const [customNote, setCustomNote] = useState('');
  const [dueDate, setDueDate] = useState('2026-12-15');
  const [actionMsg, setActionMsg] = useState('');

  // Tier 2 override state
  const [paramKey, setParamKey] = useState('hba1c');
  const [customMax, setCustomMax] = useState('7.5');
  const [customDisplay, setCustomDisplay] = useState('< 7.5% (Elderly)');
  const [reason, setReason] = useState('Elderly patient target — avoid hypoglycemia');
  const [overrideMsg, setOverrideMsg] = useState('');

  function togglePreset(key) {
    setSelectedPresets((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function handleSendActions(e) {
    e.preventDefault();
    const presets = PRESET_ACTIONS.filter((p) => selectedPresets.includes(p.key));
    const res = await apiRequest(`/doctor/patients/${patient.id}/actions`, {
      method: 'POST',
      body: JSON.stringify({
        presets,
        customNote,
        dueDate,
        doctorId: activeDoctor?.id || 1,
      }),
    });
    setCustomNote('');
    setActionMsg(`Pushed ${res.added} instruction(s) to Patient & Caregiver portals!`);
    onUpdated?.();
  }

  async function handleSaveOverride(e) {
    e.preventDefault();
    await apiRequest(`/doctor/patients/${patient.id}/overrides`, {
      method: 'POST',
      body: JSON.stringify({
        parameter_key: paramKey,
        custom_target_max: Number(customMax),
        custom_target_display: customDisplay,
        reason,
        doctor_id: activeDoctor?.id || 1,
        doctor_name: activeDoctor?.name,
      }),
    });
    setOverrideMsg('Saved Tier 2 override & preserved Tier 1 ICMR baseline in audit log.');
    onUpdated?.();
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Feature 6: 1-Click Approved Next Actions */}
      <form onSubmit={handleSendActions} className="clinical-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <CheckSquare className="w-4 h-4 text-sky-700" />
          <div>
            <h4 className="text-sm font-bold text-slate-900">1-Click Approved Next Actions</h4>
            <p className="text-[11px] text-slate-500">Pushed directly to Patient Portal &amp; Caregiver View</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {PRESET_ACTIONS.map((p) => {
            const active = selectedPresets.includes(p.key);
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => togglePreset(p.key)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                  active ? 'bg-sky-800 text-white border-sky-800' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {active ? '✓ ' : '+ '}
                {p.title}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            placeholder="Custom note for patient / caregiver..."
            className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          />
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl bg-sky-800 hover:bg-sky-900 text-white text-xs font-bold transition cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          Send to Patient &amp; Caregiver
        </button>

        {actionMsg && <div className="text-xs font-semibold text-emerald-700">{actionMsg}</div>}
      </form>

      {/* Feature 7: Tier 2 Patient-Specific Rule Overrides */}
      <div className="clinical-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-indigo-700" />
          <div>
            <h4 className="text-sm font-bold text-slate-900">Tier 2 Patient-Specific Rule Overrides</h4>
            <p className="text-[11px] text-slate-500">Customize targets while preserving Tier 1 ICMR baselines in audit logs</p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-2.5 py-1.5">Parameter</th>
                <th className="px-2.5 py-1.5">ICMR Baseline (Tier 1)</th>
                <th className="px-2.5 py-1.5">Patient Target (Tier 2)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {targets.slice(0, 4).map((t) => (
                <tr key={t.parameter_key}>
                  <td className="px-2.5 py-1.5 font-semibold text-slate-800">{t.parameter_label}</td>
                  <td className="px-2.5 py-1.5 text-slate-600">{t.tier1_display}</td>
                  <td className="px-2.5 py-1.5 font-bold text-indigo-800">
                    {t.effective_display}
                    {t.has_override && (
                      <span className="ml-1 px-1.5 py-0.5 rounded bg-indigo-100 text-[9px] text-indigo-900">
                        Override
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleSaveOverride} className="grid grid-cols-2 gap-2 pt-1">
          <select
            value={paramKey}
            onChange={(e) => setParamKey(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
          >
            <option value="hba1c">HbA1c (%)</option>
            <option value="systolic_bp">Systolic BP (mmHg)</option>
            <option value="ldl">LDL Cholesterol (mg/dL)</option>
            <option value="fasting_glucose">Fasting Glucose (mg/dL)</option>
          </select>
          <input
            type="number"
            step="0.1"
            value={customMax}
            onChange={(e) => setCustomMax(e.target.value)}
            placeholder="Max Value"
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            value={customDisplay}
            onChange={(e) => setCustomDisplay(e.target.value)}
            placeholder="Display label e.g. < 7.5% (Elderly)"
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Clinical reason (CKD / Elderly)"
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="col-span-2 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold cursor-pointer"
          >
            Save Tier 2 Override &amp; Audit Log
          </button>
        </form>
        {overrideMsg && <div className="text-xs font-semibold text-emerald-700">{overrideMsg}</div>}
      </div>
    </div>
  );
}
