import { useState } from 'react';
import { AlertOctagon, CalendarCheck, ClipboardList, MessageSquare, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../../api.js';

export default function OverdueEscalation({
  patient,
  overdueDays,
  instructions = [],
  prepSheet,
  lang,
  onLangChange,
  onUpdated,
}) {
  const [escalatedMsg, setEscalatedMsg] = useState('');
  const [checklist, setChecklist] = useState([true, true, false, false]);

  async function toggleInst(inst) {
    await apiRequest(`/patient/instructions/${inst.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed: !inst.completed }),
    });
    onUpdated?.();
  }

  async function handleTakeAction() {
    const res = await apiRequest(`/caregiver/patients/${patient.id}/escalate-followup`, {
      method: 'POST',
      body: JSON.stringify({ newDate: '2026-12-05' }),
    });
    setEscalatedMsg(`OPD follow-up rescheduled to ${res.next_followup_date} & logged!`);
    onUpdated?.();
  }

  return (
    <div className="space-y-5">
      {/* Feature 4: Active Instructions & Test-Prep Reminders */}
      <div className="clinical-card p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-teal-700" />
            <h4 className="text-sm font-bold text-slate-900">Active Instructions from Doctor</h4>
          </div>
          {instructions.map((inst) => (
            <label
              key={inst.id}
              className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={inst.completed === 1}
                  onChange={() => toggleInst(inst)}
                  className="accent-teal-700 w-4 h-4"
                />
                <span className={`text-xs font-medium ${inst.completed ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                  {inst.title}
                </span>
              </div>
              {inst.due_date && <span className="text-[11px] text-slate-500">{inst.due_date}</span>}
            </label>
          ))}
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900">Test-Prep &amp; Clinic Accompaniment Checklist</h4>
            <div className="flex gap-1 bg-slate-100 p-0.5 rounded-lg">
              {['EN', 'KN', 'HI'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onLangChange(c)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                    lang === c ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <ul className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
            {(prepSheet?.reminders || []).map((rem, idx) => (
              <li key={idx}>
                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(checklist[idx])}
                    onChange={() => setChecklist((prev) => prev.map((v, i) => (i === idx ? !v : v)))}
                    className="mt-0.5 accent-teal-600"
                  />
                  <span>{rem}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Feature 5: Overdue Follow-Up Escalation & Shared Visit Questions */}
      <div className="clinical-card p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-3">
          <h4 className="text-sm font-bold text-slate-900">Overdue Follow-Up Escalation</h4>
          {overdueDays > 0 ? (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertOctagon className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-rose-900">
                    OPD Review was due on {patient.next_followup_date} ({overdueDays} days overdue)
                  </div>
                  <p className="text-[11px] text-rose-700 mt-0.5">
                    Step in early to help {patient.name} confirm a clinic visit slot.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleTakeAction}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                Take Action — Schedule OPD Slot
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-2 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              No overdue follow-ups. Next visit scheduled for {patient.next_followup_date}.
            </div>
          )}
          {escalatedMsg && <div className="text-xs font-semibold text-emerald-700">{escalatedMsg}</div>}
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-indigo-700" />
            <h4 className="text-sm font-bold text-slate-900">Before Your Visit — Shared Key Questions</h4>
          </div>
          <ol className="space-y-1.5">
            {(prepSheet?.questions || []).map((q, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-slate-700 bg-indigo-50/50 border border-indigo-100 rounded-lg p-2.5">
                <span className="w-5 h-5 rounded-full bg-indigo-700 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                  {i + 1}
                </span>
                <span>{q}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
