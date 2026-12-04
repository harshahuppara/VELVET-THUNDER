import { useState } from 'react';
import {
  ClipboardCheck,
  MessageSquareText,
  FlaskConical,
  Shield,
  ArrowRightLeft,
  Check,
  X,
  Download,
  UserMinus,
  KeyRound,
} from 'lucide-react';
import { apiRequest } from '../../api.js';

export default function VisitPrepSheet({
  patient,
  doctor,
  prepSheet,
  lang,
  onLangChange,
  instructions = [],
  transfers = [],
  accessGrants = [],
  onUpdated,
}) {
  const [checkedPrep, setCheckedPrep] = useState([true, true, false, false]);
  const [grantScopes, setGrantScopes] = useState({});
  const [grantUploads, setGrantUploads] = useState({});
  const [vaultMsg, setVaultMsg] = useState('');

  const completedCount = instructions.filter((i) => i.completed === 1).length;

  async function toggleInstruction(inst) {
    await apiRequest(`/patient/instructions/${inst.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed: !inst.completed }),
    });
    onUpdated?.();
  }

  async function toggleCaregiverConsent() {
    await apiRequest(`/patient/${patient.id}/consent/caregiver`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: !patient.caregiver_consent }),
    });
    onUpdated?.();
  }

  async function toggleDoctorConsent() {
    await apiRequest(`/patient/${patient.id}/consent/doctor`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: !patient.doctor_consent }),
    });
    onUpdated?.();
  }

  async function respondTransfer(transferId, approved) {
    await apiRequest(`/patient/transfers/${transferId}/respond`, {
      method: 'PATCH',
      body: JSON.stringify({ approved }),
    });
    onUpdated?.();
  }

  async function respondAccessGrant(grant, status) {
    setVaultMsg('');
    const chosenScope = grantScopes[grant.id] || grant.share_scope || 'summary_only';
    const allowUpload = grantUploads[grant.id] !== undefined ? grantUploads[grant.id] : Boolean(grant.allow_upload);
    await apiRequest(`/patient/access-grants/${grant.id}/respond`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        share_scope: chosenScope,
        allow_upload: allowUpload,
      }),
    });
    setVaultMsg(`Updated record access for ${grant.doctor_name} (${status}).`);
    onUpdated?.();
  }

  async function removeDoctorFromHistory(doctorId, doctorName) {
    setVaultMsg('');
    const res = await apiRequest(`/patient/${patient.id}/doctors/${doctorId}`, {
      method: 'DELETE',
    });
    setVaultMsg(res.message || `Removed ${doctorName} and deleted shared records from their history.`);
    onUpdated?.();
  }

  async function handleExportRecords() {
    setVaultMsg('');
    const bundle = await apiRequest(`/patient/${patient.id}/records/export`);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ChronicTracker_${patient.patient_code}_Records.json`;
    a.click();
    URL.revokeObjectURL(url);
    setVaultMsg(`Downloaded complete personal clinical archive for ${patient.patient_code}.`);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Feature 7: Before Your Visit Prep Sheet */}
      <div className="clinical-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">&ldquo;Before Your Visit&rdquo; Prep Sheet</h3>
            <p className="text-xs text-slate-500">3 AI-generated, trend-specific clinic questions + test-prep reminders</p>
          </div>
          <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
            {['EN', 'KN', 'HI'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLangChange(code)}
                className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                  lang === code ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-sky-900">
            <MessageSquareText className="w-4 h-4 text-sky-700" />
            {prepSheet?.questionsHeading}
          </div>
          <ol className="space-y-2">
            {(prepSheet?.questions || []).map((q, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-800 bg-white rounded-lg p-2.5 border border-sky-100">
                <span className="w-5 h-5 rounded-full bg-sky-600 text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <span>{q}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <FlaskConical className="w-4 h-4 text-teal-600" />
            {prepSheet?.remindersHeading}
          </div>
          <ul className="space-y-1.5">
            {(prepSheet?.reminders || []).map((rem, idx) => (
              <li key={idx}>
                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(checkedPrep[idx])}
                    onChange={() =>
                      setCheckedPrep((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                    }
                    className="mt-0.5 accent-teal-600"
                  />
                  <span className={checkedPrep[idx] ? 'line-through text-slate-400' : ''}>{rem}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Feature 8: Follow-Up Instructions & Consent Controls */}
      <div className="clinical-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Follow-Up &amp; Consent Controls</h3>
            <p className="text-xs text-slate-500">Doctor instructions, revocable caregiver share &amp; specialist transfer gate</p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold">
            {completedCount} of {instructions.length} completed
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <ClipboardCheck className="w-4 h-4 text-teal-600" />
            Doctor&apos;s Instructions
          </div>
          {instructions.length === 0 ? (
            <div className="text-xs text-slate-400 p-3 bg-slate-50 rounded-lg">No active instructions yet.</div>
          ) : (
            <div className="space-y-1.5">
              {instructions.map((inst) => (
                <label
                  key={inst.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100/60 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={inst.completed === 1}
                      onChange={() => toggleInstruction(inst)}
                      className="accent-emerald-600 w-4 h-4"
                    />
                    <span className={`text-xs font-medium ${inst.completed ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                      {inst.title}
                    </span>
                  </div>
                  {inst.due_date && (
                    <span className="text-[11px] text-slate-500">Due {inst.due_date}</span>
                  )}
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 pt-3 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <Shield className="w-4 h-4 text-indigo-600" />
            Sharing &amp; Consent Controls
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <div className="text-xs font-bold text-slate-900">Share with Caregiver ({patient.caregiver_name})</div>
              <div className="text-[11px] text-slate-500">
                {patient.caregiver_consent
                  ? `Active since ${patient.caregiver_consent_date || 'today'} · Revocable anytime`
                  : 'Revoked — Caregiver View is currently blocked'}
              </div>
            </div>
            <button
              type="button"
              onClick={toggleCaregiverConsent}
              className={`w-12 h-6 rounded-full transition p-0.5 cursor-pointer ${
                patient.caregiver_consent ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
              aria-label="Toggle Caregiver Share"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  patient.caregiver_consent ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <div className="text-xs font-bold text-slate-900">Share Clinical Record with Assigned Doctor</div>
              <div className="text-[11px] text-slate-500">
                {patient.doctor_consent !== 0
                  ? 'Permitted — your assigned physician can review labs & vitals'
                  : 'Restricted — your doctor cannot view your clinical history until re-enabled'}
              </div>
            </div>
            <button
              type="button"
              onClick={toggleDoctorConsent}
              className={`w-12 h-6 rounded-full transition p-0.5 cursor-pointer ${
                patient.doctor_consent !== 0 ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
              aria-label="Toggle Doctor Share"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  patient.doctor_consent !== 0 ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-950">
            <strong>Admin Access Policy:</strong> System Administrators are <strong>blocked by policy</strong> from viewing your name, lab results, or vitals. They see only aggregate counts and masked IDs in audit trails.
          </div>

          {/* Unique Patient ID + Record Retrieval + Access Grants + Doctor Purge (#4, #5, #6) */}
          <div className="p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
                <KeyRound className="w-4 h-4 text-indigo-700" />
                Unique Patient ID: <span className="ct-mono px-2 py-0.5 rounded bg-white border border-indigo-200">{patient.patient_code}</span>
              </div>
              <button
                type="button"
                onClick={handleExportRecords}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Retrieve / Download My Records
              </button>
            </div>
            <p className="text-[11px] text-slate-600">
              Share your Unique Patient ID with a new doctor so they can request your records. You choose whether they see only a Detailed Summary or your Entire History, and you can remove any doctor anytime.
            </p>

            {vaultMsg && (
              <div className="border-l-4 border-indigo-600 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-950">
                {vaultMsg}
              </div>
            )}

            {doctor && (
              <div className="p-2.5 rounded-xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-slate-900">
                    Primary Assigned Doctor: {doctor.name} ({doctor.specialty})
                  </div>
                  <div className="text-[11px] text-slate-500">{doctor.clinic_name} · {doctor.city || 'Shivamogga'}</div>
                </div>
                <button
                  type="button"
                  onClick={() => removeDoctorFromHistory(doctor.id, doctor.name)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-[11px] font-bold cursor-pointer"
                >
                  <UserMinus className="w-3.5 h-3.5" />
                  Remove Doctor &amp; Delete From Their History
                </button>
              </div>
            )}

            {accessGrants.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-700">Doctor Record Access Requests &amp; Active Grants</div>
                {accessGrants.map((g) => {
                  const chosenScope = grantScopes[g.id] || g.share_scope || 'summary_only';
                  const allowUp = grantUploads[g.id] !== undefined ? grantUploads[g.id] : Boolean(g.allow_upload);
                  return (
                    <div key={g.id} className="p-3 rounded-xl bg-white border border-slate-200 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900">
                            {g.doctor_name} ({g.doctor_specialty} · {g.doctor_city})
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {g.request_reason || 'Consultation access'} · Scope: <strong>{g.share_scope}</strong>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            g.status === 'Approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : g.status === 'Requested'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {g.status}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        <select
                          value={chosenScope}
                          onChange={(e) => setGrantScopes((prev) => ({ ...prev, [g.id]: e.target.value }))}
                          className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-semibold"
                        >
                          <option value="summary_only">Share Detailed Summary Only</option>
                          <option value="full_history">Share Entire History (Reports, Files, Vitals)</option>
                        </select>
                        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={allowUp}
                            onChange={(e) => setGrantUploads((prev) => ({ ...prev, [g.id]: e.target.checked }))}
                            className="accent-indigo-600"
                          />
                          Allow Doctor to Upload Records
                        </label>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => respondAccessGrant(g, 'Approved')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          {g.status === 'Approved' ? 'Update Share Scope' : 'Approve Request'}
                        </button>
                        {g.status === 'Requested' && (
                          <button
                            type="button"
                            onClick={() => respondAccessGrant(g, 'Declined')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            Decline
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeDoctorFromHistory(g.doctor_id, g.doctor_name)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-[11px] font-bold cursor-pointer"
                        >
                          <UserMinus className="w-3 h-3" />
                          Delete From This Doctor&apos;s Records
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <ArrowRightLeft className="w-3.5 h-3.5 text-sky-600" />
              Doctor-to-Doctor Transfer Requests (Explicit Approval Gate)
            </div>
            {transfers.length === 0 ? (
              <div className="text-[11px] text-slate-400 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                No specialist transfer requests pending.
              </div>
            ) : (
              transfers.map((tr) => (
                <div key={tr.id} className="p-3 rounded-xl border border-sky-200 bg-sky-50/50 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900">
                      {tr.from_doctor_name} → {tr.to_doctor_name} ({tr.to_specialty})
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        tr.status === 'Consented & Transferred'
                          ? 'bg-emerald-100 text-emerald-800'
                          : tr.status === 'Declined'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {tr.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{tr.clinical_note}</p>
                  {tr.status === 'Awaiting Patient Consent' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => respondTransfer(tr.id, true)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve Transfer
                      </button>
                      <button
                        type="button"
                        onClick={() => respondTransfer(tr.id, false)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
