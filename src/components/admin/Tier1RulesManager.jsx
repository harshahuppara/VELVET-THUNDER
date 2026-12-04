import { useState } from 'react';
import { BookOpenCheck, History, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../api.js';

export default function Tier1RulesManager({ rulesData, canEditRules = false, onUpdated }) {
  const [group, setGroup] = useState('Diabetes (T2DM)');
  const [editing, setEditing] = useState(false);
  const [newVersion, setNewVersion] = useState('v3.2');
  const [draftRules, setDraftRules] = useState([]);

  if (!rulesData) return null;
  const { currentRules = [], versions = [] } = rulesData;
  const groups = ['Diabetes (T2DM)', 'Hypertension', 'Lipids (Dyslipidemia)'];
  const visibleRules = currentRules.filter((r) => r.condition_group === group);

  function startEdit() {
    setDraftRules(currentRules.map((r) => ({ ...r })));
    setEditing(true);
  }

  async function saveNewVersion(e) {
    e.preventDefault();
    await apiRequest('/admin/rules/update', {
      method: 'POST',
      body: JSON.stringify({
        version: newVersion,
        rules: draftRules,
        source_guideline: 'ICMR / MoHFW Standard Treatment Workflow',
      }),
    });
    setEditing(false);
    onUpdated?.();
  }

  return (
    <div className="clinical-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">2. Tier 1 Universal Clinical Rules Governance</h3>
          <p className="text-[11px] text-slate-500">ICMR / MoHFW Standard Treatment Workflows with version history</p>
        </div>
        {canEditRules ? (
          <button
            type="button"
            onClick={() => (editing ? setEditing(false) : startEdit())}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {editing ? 'Cancel Edit' : 'Update Rules'}
          </button>
        ) : (
          <span className="text-[11px] font-semibold" style={{ color: 'var(--ct-muted)' }}>
            Governed by Project Admin
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {groups.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGroup(g)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
              group === g ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {editing ? (
        <form onSubmit={saveNewVersion} className="space-y-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-800">Publish New ICMR Version:</label>
            <input
              type="text"
              value={newVersion}
              onChange={(e) => setNewVersion(e.target.value)}
              className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold"
              required
            />
          </div>
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {draftRules.map((r, idx) => (
              <div key={r.parameter_key} className="grid grid-cols-3 gap-2 items-center text-xs bg-white p-2 rounded border border-slate-200">
                <span className="font-semibold text-slate-800">{r.parameter_label}</span>
                <input
                  type="number"
                  step="0.1"
                  value={r.target_max}
                  onChange={(e) => {
                    const copy = [...draftRules];
                    copy[idx] = { ...copy[idx], target_max: Number(e.target.value) };
                    setDraftRules(copy);
                  }}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                />
                <input
                  type="text"
                  value={r.target_display}
                  onChange={(e) => {
                    const copy = [...draftRules];
                    copy[idx] = { ...copy[idx], target_display: e.target.value };
                    setDraftRules(copy);
                  }}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                />
              </div>
            ))}
          </div>
          <button
            type="submit"
            className="w-full py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
          >
            Publish Version {newVersion}
          </button>
        </form>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7 rounded-xl border border-slate-200 overflow-hidden">
            <div className="bg-emerald-50 px-3 py-2 border-b border-emerald-100 flex items-center justify-between text-xs font-bold text-emerald-950">
              <span className="flex items-center gap-1.5">
                <BookOpenCheck className="w-3.5 h-3.5 text-emerald-700" />
                Current Standard ({versions[0]?.version || 'v3.1'})
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px]">Active</span>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-1.5">Parameter</th>
                  <th className="px-3 py-1.5">Target / Reference Limit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRules.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-semibold text-slate-800">{r.parameter_label}</td>
                    <td className="px-3 py-2 font-bold text-teal-800">{r.target_display}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:col-span-5 rounded-xl border border-slate-200 p-3 bg-slate-50 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <History className="w-3.5 h-3.5 text-slate-600" />
              Version History
            </div>
            <div className="space-y-1.5">
              {versions.map((v) => (
                <div
                  key={v.version}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] border ${
                    v.is_current ? 'bg-emerald-50 border-emerald-200 font-bold text-emerald-950' : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <span>
                    {v.version} — {v.effective_date}
                  </span>
                  {v.is_current && <span className="text-[10px] text-emerald-700">(Current)</span>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
