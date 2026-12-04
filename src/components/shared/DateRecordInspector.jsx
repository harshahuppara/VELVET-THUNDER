import { useState, useEffect } from 'react';
import { Calendar, FileText, Activity, Pill, Eye, ClipboardList, Lock, X } from 'lucide-react';
import { apiRequest } from '../../api.js';
import ProtectedFileViewer from './ProtectedFileViewer.jsx';

export default function DateRecordInspector({
  patientId,
  mode = 'patient', // 'patient' | 'doctor'
  recordDates = [],
  summaryOnly = false,
}) {
  const [selectedDate, setSelectedDate] = useState(recordDates[0] || new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState(null);

  useEffect(() => {
    if (recordDates.length > 0 && !recordDates.includes(selectedDate)) {
      setSelectedDate(recordDates[0]);
    }
  }, [patientId, recordDates.join(',')]);

  async function fetchByDate(targetDate) {
    if (!patientId || !targetDate || summaryOnly) return;
    setLoading(true);
    setError('');
    try {
      const endpoint =
        mode === 'doctor'
          ? `/doctor/patients/${patientId}/records/by-date?date=${encodeURIComponent(targetDate)}`
          : `/patient/${patientId}/records/by-date?date=${encodeURIComponent(targetDate)}`;
      const res = await apiRequest(endpoint);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!summaryOnly && selectedDate) {
      fetchByDate(selectedDate);
    }
  }, [patientId, selectedDate, summaryOnly, mode]);

  if (summaryOnly) {
    return (
      <div className="clinical-card p-5 space-y-2 border-amber-200 bg-amber-50/40">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Lock className="w-4 h-4 text-amber-700" />
          Date-Level Records Restricted (Detailed Summary Only)
        </div>
        <p className="text-xs text-slate-600">
          This patient shared only a clinical summary. Individual date-level lab files, home vitals, and prescriptions remain private unless the patient upgrades access to Entire History.
        </p>
      </div>
    );
  }

  const totalItems =
    (data?.reports?.length || 0) +
    (data?.vitals?.length || 0) +
    (data?.prescriptions?.length || 0) +
    (data?.consultations?.length || 0) +
    (data?.instructions?.length || 0);

  return (
    <div className="clinical-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-teal-700" />
          <div>
            <h4 className="text-sm font-bold text-slate-900">Records by Specific Date</h4>
            <p className="text-xs text-slate-500">Inspect every lab slip, vital log, prescription, and booking from any date</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
          />
          <button
            type="button"
            onClick={() => fetchByDate(selectedDate)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
          >
            Fetch Date
          </button>
        </div>
      </div>

      {recordDates.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500 mr-1">Dates with activity:</span>
          {recordDates.slice(0, 10).map((dt) => (
            <button
              key={dt}
              type="button"
              onClick={() => setSelectedDate(dt)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition ${
                selectedDate === dt
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {dt}
            </button>
          ))}
        </div>
      )}

      {error && <div className="text-xs font-semibold text-rose-700">{error}</div>}
      {loading && <div className="text-xs text-slate-500">Loading clinical records for {selectedDate}...</div>}

      {!loading && data && totalItems === 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
          No lab reports, vitals, prescriptions, or consultations were recorded on <strong>{data.date}</strong>. Pick another date pill above.
        </div>
      )}

      {!loading && data && totalItems > 0 && (
        <div className="space-y-3">
          {data.reports?.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <FileText className="w-3.5 h-3.5 text-teal-700" />
                Lab Reports ({data.reports.length})
              </div>
              {data.reports.map((rep) => (
                <div key={rep.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900">
                      {rep.file_name}
                      <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 text-slate-700">
                        {rep.doctor_approval_status || rep.verification_status}
                      </span>
                    </div>
                    {rep.file_url && (
                      <button
                        type="button"
                        onClick={() => setPreviewUrl(rep.file_url)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        View Original
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {(rep.biomarkers || []).map((b) => (
                      <span key={b.key} className="px-2 py-0.5 rounded bg-white border border-slate-200 font-semibold ct-mono">
                        {b.name}: {b.value} {b.unit}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {data.vitals?.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Activity className="w-3.5 h-3.5 text-sky-700" />
                Home / Clinic Vitals ({data.vitals.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {data.vitals.map((v) => (
                  <div key={v.id} className="p-2.5 rounded-xl border border-slate-200 bg-white text-xs space-y-0.5">
                    <div className="font-bold text-slate-900">
                      BP {v.systolic_bp}/{v.diastolic_bp} mmHg · Fasting {v.fasting_sugar} mg/dL
                    </div>
                    <div className="text-[11px] text-slate-500">
                      PP: {v.pp_sugar ?? '—'} mg/dL · Medication Taken: {v.medication_taken ? 'Yes' : 'Missed'} ({v.source})
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.prescriptions?.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Pill className="w-3.5 h-3.5 text-indigo-700" />
                Prescriptions ({data.prescriptions.length})
              </div>
              {data.prescriptions.map((rx) => (
                <div key={rx.id} className="p-2.5 rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{rx.file_name} ({rx.verification_status})</div>
                    <div className="text-[11px] text-slate-600">
                      {(rx.medications || []).map((m) => `${m.medicine} ${m.dosage} (${m.frequency})`).join(' · ')}
                    </div>
                  </div>
                  {rx.file_url && (
                    <button
                      type="button"
                      onClick={() => setPreviewUrl(rx.file_url)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      View Rx
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {data.consultations?.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <ClipboardList className="w-3.5 h-3.5 text-emerald-700" />
                Consultations ({data.consultations.length})
              </div>
              {data.consultations.map((c) => (
                <div key={c.id} className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 text-xs">
                  <div className="font-bold text-slate-900">
                    {c.doctor_name} ({c.doctor_specialty}) — {c.consultation_mode} at {c.preferred_time} [{c.status}]
                  </div>
                  <div className="text-[11px] text-slate-600">Reason: {c.reason}</div>
                  {c.doctor_notes && <div className="text-[11px] text-emerald-900 mt-0.5">Note: {c.doctor_notes}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h4 className="font-bold text-slate-900 text-sm">Record Proof ({selectedDate})</h4>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-3 max-h-[70vh] overflow-auto bg-slate-50 rounded-xl p-2 flex justify-center">
              <ProtectedFileViewer
                fileUrl={previewUrl}
                fileName={`Record_${selectedDate}`}
                title="Clinical Record Proof"
                iframeClassName="w-full h-[60vh] rounded"
                imgClassName="max-w-full rounded shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
