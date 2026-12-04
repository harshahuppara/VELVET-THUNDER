import { useState } from 'react';
import { Filter, UserPlus, AlertTriangle, TrendingUp, Clock, CheckCircle2, Search, KeyRound } from 'lucide-react';
import { apiRequest } from '../../api.js';

export default function TriageQueue({
  queue = [],
  counts = {},
  filter,
  onFilterChange,
  includeStable,
  onToggleStable,
  selectedPatientId,
  onSelectPatient,
  activeDoctor,
  onPatientCreated,
}) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupScope, setLookupScope] = useState('summary_only');
  const [lookupReason, setLookupReason] = useState('New consultation record request');
  const [lookupMsg, setLookupMsg] = useState('');
  const [name, setName] = useState('');
  const [age, setAge] = useState('64');
  const [gender, setGender] = useState('Male');
  const [diagMode, setDiagMode] = useState('known');
  const [diagLabel, setDiagLabel] = useState('T2DM, Hypertension');
  const [createdInvite, setCreatedInvite] = useState(null);

  async function handleAddPatient(e) {
    e.preventDefault();
    const res = await apiRequest('/doctor/patients', {
      method: 'POST',
      body: JSON.stringify({
        name,
        age,
        gender,
        diagnosis_mode: diagMode,
        diagnosis_label: diagLabel,
        doctor_id: activeDoctor?.id || 1,
      }),
    });
    setCreatedInvite({ name: res.patient.name, code: res.inviteCode, id: res.patient.id });
    setName('');
    onPatientCreated?.(res.patient.id);
  }

  async function handleLookupPatient(e) {
    e.preventDefault();
    setLookupMsg('');
    setLookupResult(null);
    if (!lookupCode.trim()) return;
    try {
      const res = await apiRequest(`/doctor/patients/lookup?patientCode=${encodeURIComponent(lookupCode.trim())}`);
      setLookupResult(res.patient);
    } catch (err) {
      setLookupMsg(err.message);
    }
  }

  async function handleRequestAccess() {
    if (!lookupResult) return;
    setLookupMsg('');
    try {
      await apiRequest('/doctor/access-requests', {
        method: 'POST',
        body: JSON.stringify({
          patient_code: lookupResult.patient_code,
          requested_scope: lookupScope,
          reason: lookupReason,
        }),
      });
      setLookupMsg(`Access request (${lookupScope}) sent to ${lookupResult.patient_code}. Pending patient approval.`);
      setLookupResult(null);
      setLookupCode('');
    } catch (err) {
      setLookupMsg(err.message);
    }
  }

  const tabs = [
    { key: 'All', label: `All (${counts.All ?? 0})` },
    { key: 'Rising', label: `Rising (${counts.Rising ?? 0})` },
    { key: 'Abnormal', label: `Abnormal (${counts.Abnormal ?? 0})` },
    { key: 'Overdue', label: `Overdue (${counts.Overdue ?? 0})` },
  ];

  return (
    <div className="clinical-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-sky-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Triage Queue (Exception-Only)</h3>
            <p className="text-[11px] text-slate-500">Surfaces rising, abnormal &amp; overdue patients</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreatedInvite(null);
            setShowAddModal((v) => !v);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" />
          Add Patient
        </button>
      </div>

      {showAddModal && (
        <form onSubmit={handleAddPatient} className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
          <div className="text-xs font-bold text-indigo-950">Add Walk-in / Elderly Patient &amp; Send Invite</div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Patient Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              required
            />
            <input
              type="number"
              placeholder="Age"
              value={age}
              onChange={(e) => setAge(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              required
            />
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option>Male</option>
              <option>Female</option>
              <option>Other</option>
            </select>
            <select
              value={diagMode}
              onChange={(e) => setDiagMode(e.target.value)}
              className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="known">Assign Known Diagnosis</option>
              <option value="unknown">Unknown Diagnosis Mode (Verify Later)</option>
            </select>
            {diagMode === 'known' && (
              <input
                type="text"
                value={diagLabel}
                onChange={(e) => setDiagLabel(e.target.value)}
                className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-indigo-700 text-white text-xs font-bold hover:bg-indigo-800 cursor-pointer"
            >
              Register &amp; Generate Invite Code
            </button>
            <button type="button" onClick={() => setShowAddModal(false)} className="text-xs text-slate-500">
              Cancel
            </button>
          </div>
          {createdInvite && (
            <div className="p-2 rounded-lg bg-emerald-100 text-emerald-900 text-[11px] font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Added {createdInvite.name}! Instant Invite Code: <span className="font-mono font-bold">{createdInvite.code}</span>
            </div>
          )}
        </form>
      )}

      {/* Search Self-Registered Patient by Unique Patient ID (#5) */}
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
          <KeyRound className="w-3.5 h-3.5 text-indigo-700" />
          Find Patient by Unique ID &amp; Request Records
        </div>
        <form onSubmit={handleLookupPatient} className="flex gap-1.5">
          <input
            type="text"
            value={lookupCode}
            onChange={(e) => setLookupCode(e.target.value)}
            placeholder="Enter Patient ID (e.g. P10456)"
            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <Search className="w-3 h-3" />
            Lookup
          </button>
        </form>
        {lookupMsg && <div className="text-[11px] font-semibold text-indigo-900">{lookupMsg}</div>}
        {lookupResult && (
          <div className="p-2.5 rounded-lg bg-white border border-indigo-200 space-y-2 text-[11px]">
            <div className="font-bold text-slate-900">
              {lookupResult.name} ({lookupResult.patient_code}) · {lookupResult.diagnosis_label}
            </div>
            <div className="text-slate-500">City: {lookupResult.city} · Age {lookupResult.age}</div>
            {lookupResult.alreadyAssigned ? (
              <div className="text-emerald-700 font-bold">Already active on your triage roster.</div>
            ) : (
              <div className="space-y-1.5">
                <select
                  value={lookupScope}
                  onChange={(e) => setLookupScope(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold"
                >
                  <option value="summary_only">Request Detailed Summary Only</option>
                  <option value="full_history">Request Entire History</option>
                </select>
                <input
                  type="text"
                  value={lookupReason}
                  onChange={(e) => setLookupReason(e.target.value)}
                  placeholder="Clinical reason..."
                  className="w-full rounded border border-slate-300 px-2 py-1 text-[11px]"
                />
                <button
                  type="button"
                  onClick={handleRequestAccess}
                  className="w-full py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-bold cursor-pointer"
                >
                  Send Access Request to Patient
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => onFilterChange(t.key)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
              filter === t.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
        <input
          type="checkbox"
          checked={includeStable}
          onChange={(e) => onToggleStable(e.target.checked)}
          className="accent-sky-700"
        />
        Also show stable patients (normally kept quiet)
      </label>

      <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
        {queue.length === 0 ? (
          <div className="text-xs text-slate-400 p-4 text-center bg-slate-50 rounded-xl">
            No patients in this triage category.
          </div>
        ) : (
          queue.map((p) => {
            const isSelected = p.id === selectedPatientId;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPatient(p.id)}
                className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                  isSelected
                    ? 'border-sky-600 bg-sky-50/70 shadow-sm'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900">
                    {p.name} <span className="font-normal text-slate-500">({p.age})</span>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                    {p.patient_code}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-900 text-[10px] font-bold">
                    {p.diagnosis_label}
                  </span>
                  {p.shareScope === 'summary_only' && (
                    <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-semibold">
                      Summary Only
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 mt-1.5 text-[11px] font-medium">
                  {p.triageCategory === 'Rising' && <TrendingUp className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
                  {p.triageCategory === 'Abnormal' && <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                  {p.triageCategory === 'Overdue' && <Clock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                  <span className="text-slate-700 truncate">{p.triageSummary}</span>
                </div>
                {(p.pendingReportsCount > 0 || p.diagnosis_confirmed === 0) && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {p.pendingReportsCount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                        {p.pendingReportsCount} Pending Verify
                      </span>
                    )}
                    {p.diagnosis_confirmed === 0 && (
                      <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-900 text-[10px] font-bold">
                        Confirm Diagnosis
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
