import { useState } from 'react';
import { Upload, FileText, Pill, Lock } from 'lucide-react';
import { apiRequest } from '../../api.js';
import { CLINICAL_PANELS } from '../../constants/clinicalPanels.js';

export default function ConsultationUploadCard({ patientId, allowUpload = true, onUploaded }) {
  const [uploadKind, setUploadKind] = useState('auto'); // 'auto' | 'report' | 'rx'
  const [prescribedTest, setPrescribedTest] = useState('');
  const [file, setFile] = useState(null);
  const [autoApprove, setAutoApprove] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  if (!allowUpload) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 flex items-center gap-2">
        <Lock className="w-4 h-4 text-slate-500 shrink-0" />
        <span>Patient has disabled clinician uploads for this record grant.</span>
      </div>
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!file) {
      setMsg('Select a PDF or image file first.');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('autoApprove', autoApprove ? 'true' : 'false');
      if (uploadKind !== 'rx' && prescribedTest) {
        fd.append('prescribedTest', prescribedTest);
      }
      if (uploadKind === 'auto') {
        fd.append('preferredType', 'auto');
      }
      const endpoint =
        uploadKind === 'auto'
          ? `/doctor/patients/${patientId}/documents/upload`
          : uploadKind === 'report'
          ? `/doctor/patients/${patientId}/reports/upload`
          : `/doctor/patients/${patientId}/prescriptions/upload`;
      const res = await apiRequest(endpoint, { method: 'POST', body: fd });
      setFile(null);
      setMsg(
        uploadKind === 'auto'
          ? `Uploaded ${res.fileName} (${res.detectedType} via ${res.displaySource === 'gemini' ? res.geminiModelUsed || 'Gemini AI' : 'Local ML Fallback'}): ${res.biomarkers?.length || 0} biomarkers, ${res.medications?.length || 0} medications (${res.doctor_approval_status}).`
          : uploadKind === 'report'
          ? `Uploaded lab report ${res.fileName} (${res.doctor_approval_status}, ${res.biomarkers?.length || 0} biomarkers).`
          : `Uploaded prescription ${res.fileName} (${res.verification_status}, ${res.medications?.length || 0} medications).`
      );
      onUploaded?.();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="clinical-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900">Upload Recent Records During Consultation</h4>
          <p className="text-xs text-slate-500">Directly attach any lab report, prescription, or discharge summary and sign off in one step</p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setUploadKind('auto')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
              uploadKind === 'auto' ? 'bg-sky-900 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            Auto (Labs + Rx)
          </button>
          <button
            type="button"
            onClick={() => setUploadKind('report')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
              uploadKind === 'report' ? 'bg-sky-900 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Lab Report
          </button>
          <button
            type="button"
            onClick={() => setUploadKind('rx')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
              uploadKind === 'rx' ? 'bg-sky-900 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <Pill className="w-3.5 h-3.5" />
            Prescription
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end bg-slate-50 p-3 rounded-xl border border-slate-200">
        {uploadKind !== 'rx' && (
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Panel</label>
            <select
              value={prescribedTest}
              onChange={(e) => setPrescribedTest(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold"
            >
              <option value="">Auto-Detect (ML)</option>
              {CLINICAL_PANELS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        )}
        <div className={uploadKind !== 'rx' ? 'sm:col-span-2' : 'sm:col-span-3'}>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
            Choose {uploadKind === 'auto' ? 'Lab / Rx / Discharge File' : uploadKind === 'report' ? 'Lab Report' : 'Prescription'} (PDF / Image)
          </label>
          <input
            type="file"
            accept=".pdf,image/*"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-2.5 file:rounded-lg file:border-0 file:bg-sky-900 file:text-white file:text-xs file:font-semibold"
            required
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-900 hover:bg-sky-950 text-white text-xs font-bold cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          {busy ? 'Processing...' : 'Upload Record'}
        </button>

        <label className="sm:col-span-4 flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={autoApprove}
            onChange={(e) => setAutoApprove(e.target.checked)}
            className="accent-emerald-600"
          />
          Mark clinically Verified &amp; Doctor Approved immediately after security/ML extraction
        </label>
      </form>

      {msg && (
        <div className="border-l-4 border-sky-700 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-950">
          {msg}
        </div>
      )}
    </div>
  );
}
