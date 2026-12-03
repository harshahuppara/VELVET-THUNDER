import { useState, useEffect } from 'react';
import { Upload, CheckCircle2, Edit3, AlertTriangle, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../api.js';
import { ExtractionStepsLoader } from '../shared/ClinicalLoader.jsx';
import ProtectedFileViewer from '../shared/ProtectedFileViewer.jsx';
import DualAiComparisonPanel, {
  buildInitialDecisions,
  hasPendingDisagreementDecisions,
  isDualAiComparisonActive,
} from '../shared/DualAiComparisonPanel.jsx';
import { CLINICAL_PANELS, filterFetchedBiomarkers } from '../../constants/clinicalPanels.js';

export default function AssistedUploadCard({ patientId, reports = [], onUpdated }) {
  const [file, setFile] = useState(null);
  const [prescribedTest, setPrescribedTest] = useState('');
  const [uploading, setUploading] = useState(false);
  const [editingBio, setEditingBio] = useState(null);
  const [decisions, setDecisions] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');

  const pendingReports = reports.filter(
    (r) => r.verification_status !== 'Verified' && r.verification_status !== 'Human Verified'
  );
  const awaitingDoctor = reports.filter(
    (r) => r.verification_status === 'Human Verified' && r.doctor_approval_status !== 'Doctor Approved'
  );
  const activePending = pendingReports[0];
  const pendingBiomarkers = filterFetchedBiomarkers(activePending?.biomarkers);

  useEffect(() => {
    if (activePending) {
      setDecisions(buildInitialDecisions(activePending.comparison, pendingBiomarkers));
    } else {
      setDecisions([]);
    }
  }, [activePending?.id]);

  async function handleAssistedUpload(e) {
    e.preventDefault();
    if (!file) {
      setStatusMsg('Please choose a lab report PDF or image file.');
      return;
    }
    setUploading(true);
    setStatusMsg('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('uploadedByRole', 'caregiver');
      if (prescribedTest) {
        formData.append('prescribedTest', prescribedTest);
      }

      const res = await apiRequest(`/patient/${patientId}/reports/extract`, {
        method: 'POST',
        body: formData,
      });
      const fetchedCount = filterFetchedBiomarkers(res.biomarkers).length;
      setFile(null);
      setStatusMsg(
        fetchedCount > 0
          ? `Fetched ${fetchedCount} value(s)${res.effective_panel ? ` (${res.effective_panel})` : ''}. Please confirm below.`
          : 'Uploaded slip, but no matching fields were fetched for the selected panel.'
      );
      onUpdated?.();
    } finally {
      setUploading(false);
    }
  }

  async function handleConfirm(report) {
    const dualActive = isDualAiComparisonActive(report.comparison);
    if (dualActive && hasPendingDisagreementDecisions(report.comparison, decisions)) {
      setStatusMsg('Please resolve all Disagreement or Uncertain items before confirming transcription.');
      return;
    }
    const bio = editingBio?.reportId === report.id ? editingBio.biomarkers : report.biomarkers;
    await apiRequest(`/caregiver/reports/${report.id}/confirm`, {
      method: 'PATCH',
      body: JSON.stringify({
        decisions: dualActive ? decisions : undefined,
        biomarkers: bio,
      }),
    });
    setEditingBio(null);
    setStatusMsg(`Transcription confirmed for ${report.file_name} — Pending Doctor Approval.`);
    onUpdated?.();
  }

  return (
    <div className="clinical-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">Assisted Upload &amp; Verification</h3>
          <p className="text-xs text-slate-500">Upload lab slips and confirm pending values for elderly or low-literacy patients</p>
        </div>
        {pendingReports.length > 0 && (
          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
            {pendingReports.length} Needs Confirmation
          </span>
        )}
      </div>

      <form onSubmit={handleAssistedUpload} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end bg-slate-50 p-3 rounded-xl border border-slate-200">
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">Prescribed Test Panel</label>
          <select
            value={prescribedTest}
            onChange={(e) => setPrescribedTest(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold"
          >
            <option value="">Auto-Detect (ML)</option>
            {CLINICAL_PANELS.map((panel) => (
              <option key={panel} value={panel}>
                {panel}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">Choose Lab PDF / Photo</label>
          <input
            type="file"
            accept=".pdf,image/*"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-indigo-700 file:text-white file:text-xs file:font-semibold"
            required
          />
        </div>
        <button
          type="submit"
          disabled={uploading}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          {uploading ? 'Extracting...' : 'Assisted Upload'}
        </button>
      </form>

      {uploading && <ExtractionStepsLoader mode="lab" />}

      {statusMsg && <div className="text-xs font-semibold text-emerald-700">{statusMsg}</div>}

      {activePending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-slate-900">
              Pending Extracted Results: {activePending.file_name}
            </div>
            <button
              type="button"
              onClick={() =>
                setEditingBio(
                  editingBio?.reportId === activePending.id
                    ? null
                    : { reportId: activePending.id, biomarkers: [...pendingBiomarkers] }
                )
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {editingBio?.reportId === activePending.id ? 'Done Editing' : 'Edit Values'}
            </button>
          </div>

          {isDualAiComparisonActive(activePending.comparison) ? (
            <div className="space-y-3">
              {activePending.file_url && (
                <div className="rounded-lg border border-slate-200 bg-white p-2 max-h-56 overflow-auto flex justify-center">
                  <ProtectedFileViewer
                    fileUrl={activePending.file_url}
                    fileName={activePending.file_name}
                    title="Original Lab Report"
                    iframeClassName="w-full h-48 rounded"
                    imgClassName="max-w-full rounded"
                  />
                </div>
              )}
              <DualAiComparisonPanel
                comparison={activePending.comparison}
                decisions={decisions}
                onDecisionChange={(key, nextDecision) =>
                  setDecisions((prev) => prev.map((d) => (d.key === key ? nextDecision : d)))
                }
                roleNotice="Caregiver confirmation verifies transcription only; clinical sign-off requires Doctor approval."
              />
            </div>
          ) : pendingBiomarkers.length === 0 ? (
            <div className="rounded-lg border border-amber-300 bg-white p-3 text-xs text-slate-600">
              No matching biomarker values were fetched for the selected panel. Empty fields are hidden.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(editingBio?.reportId === activePending.id ? editingBio.biomarkers : pendingBiomarkers).map(
                (b, idx) => {
                  const low = b.confidence < 0.9;
                  return (
                    <div
                      key={b.key}
                      className={`p-2.5 rounded-lg border flex items-center justify-between ${
                        low ? 'bg-amber-100/70 border-amber-300' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-800">{b.name}</div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-1">
                          {low && <AlertTriangle className="w-3 h-3 text-amber-700" />}
                          Confidence: {Number(b.confidence).toFixed(2)}
                        </div>
                      </div>
                      {editingBio?.reportId === activePending.id ? (
                        <input
                          type={typeof b.value === 'number' || b.value_type === 'numeric' ? 'number' : 'text'}
                          step="0.1"
                          maxLength={40}
                          value={b.value}
                          onChange={(e) => {
                            const next = [...editingBio.biomarkers];
                            const isNum = typeof b.value === 'number' || b.value_type === 'numeric';
                            const raw = e.target.value;
                            const parsed = isNum
                              ? raw === ''
                                ? ''
                                : Number.isFinite(Number(raw))
                                ? Number(raw)
                                : b.value
                              : raw;
                            next[idx] = {
                              ...next[idx],
                              value: parsed,
                              confidence: 1.0,
                            };
                            setEditingBio({ reportId: activePending.id, biomarkers: next });
                          }}
                          className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-right"
                        />
                      ) : (
                        <div className="text-sm font-bold text-slate-900">
                          {b.value} <span className="text-xs font-normal text-slate-500">{b.unit}</span>
                        </div>
                      )}
                    </div>
                  );
                }
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => handleConfirm(activePending)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            Confirm Transcription for Patient
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {awaitingDoctor.length > 0 && (
            <div className="text-xs font-semibold text-indigo-900 bg-indigo-50 p-3 rounded-xl border border-indigo-200 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0" />
              <span>
                {awaitingDoctor.length} report(s) transcription-verified — <strong>Pending Doctor Approval</strong>.
              </span>
            </div>
          )}
          <div className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-200">
            No reports currently awaiting caregiver transcription verification.
          </div>
        </div>
      )}
    </div>
  );
}
