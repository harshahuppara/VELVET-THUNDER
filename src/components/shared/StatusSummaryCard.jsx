import { useState } from 'react';
import { CheckCircle2, AlertTriangle, FileText, Eye, LayoutList, ShieldCheck, X } from 'lucide-react';

export default function StatusSummaryCard({ clinical, roleLabel = 'Your' }) {
  const [viewMode, setViewMode] = useState('simplified'); // simplified | detailed
  const [previewUrl, setPreviewUrl] = useState(null);

  if (!clinical) return null;

  const latestReport = clinical.reports?.[clinical.reports.length - 1];
  const { overallStatus, plainExplanation, latestValues, targets } = clinical;

  const statusTone =
    overallStatus === 'Controlled'
      ? { bg: 'bg-emerald-50 border-emerald-200', badge: 'bg-emerald-600 text-white', iconColor: 'text-emerald-600' }
      : overallStatus === 'Needs Attention'
      ? { bg: 'bg-amber-50 border-amber-200', badge: 'bg-amber-500 text-white', iconColor: 'text-amber-600' }
      : { bg: 'bg-rose-50 border-rose-200', badge: 'bg-rose-600 text-white', iconColor: 'text-rose-600' };

  const targetMap = Object.fromEntries((targets || []).map((t) => [t.parameter_key, t]));

  const detailedRows = [
    {
      name: 'HbA1c',
      value: latestValues.hba1c != null ? `${latestValues.hba1c} %` : '—',
      target: targetMap.hba1c?.effective_display || '< 7.0%',
      ok: latestValues.hba1c == null || latestValues.hba1c <= (targetMap.hba1c?.effective_max ?? 7.0),
    },
    {
      name: 'Fasting Glucose',
      value: latestValues.fasting_glucose != null ? `${latestValues.fasting_glucose} mg/dL` : '—',
      target: targetMap.fasting_glucose?.effective_display || '80 - 130 mg/dL',
      ok: latestValues.fasting_glucose == null || latestValues.fasting_glucose <= (targetMap.fasting_glucose?.effective_max ?? 130),
    },
    {
      name: 'PP Glucose',
      value: latestValues.pp_glucose != null ? `${latestValues.pp_glucose} mg/dL` : '—',
      target: targetMap.pp_glucose?.effective_display || '< 180 mg/dL',
      ok: latestValues.pp_glucose == null || latestValues.pp_glucose <= (targetMap.pp_glucose?.effective_max ?? 180),
    },
    {
      name: 'Blood Pressure',
      value: latestValues.systolic_bp != null ? `${latestValues.systolic_bp}/${latestValues.diastolic_bp} mmHg` : '—',
      target: targetMap.systolic_bp?.effective_display || '< 140/90 mmHg',
      ok: latestValues.systolic_bp == null || latestValues.systolic_bp < (targetMap.systolic_bp?.effective_max ?? 140),
    },
    {
      name: 'LDL Cholesterol',
      value: latestValues.ldl != null ? `${latestValues.ldl} mg/dL` : '—',
      target: targetMap.ldl?.effective_display || '< 100 mg/dL',
      ok: latestValues.ldl == null || latestValues.ldl <= (targetMap.ldl?.effective_max ?? 100),
    },
  ];

  return (
    <div className="clinical-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-teal-600" />
          <h3 className="text-base font-bold text-slate-900">Health Status Card</h3>
        </div>
        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setViewMode('simplified')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
              viewMode === 'simplified' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Simplified View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('detailed')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
              viewMode === 'detailed' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutList className="w-3.5 h-3.5" />
            Detailed View
          </button>
        </div>
      </div>

      {viewMode === 'simplified' ? (
        <div className={`rounded-xl border p-4 ${statusTone.bg}`}>
          <div className="flex items-start gap-3">
            {overallStatus === 'Controlled' ? (
              <CheckCircle2 className={`w-8 h-8 shrink-0 ${statusTone.iconColor}`} />
            ) : (
              <AlertTriangle className={`w-8 h-8 shrink-0 ${statusTone.iconColor}`} />
            )}
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-900">Overall Status:</span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${statusTone.badge}`}>
                  {overallStatus}
                </span>
              </div>
              <p className="text-sm text-slate-700 mt-1.5">{plainExplanation}</p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
                <div className="bg-white/90 rounded-lg p-2.5 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500 font-medium">HbA1c (Sugar Avg)</div>
                  <div className="text-base font-bold text-slate-900">{latestValues.hba1c ?? '—'}%</div>
                </div>
                <div className="bg-white/90 rounded-lg p-2.5 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500 font-medium">Blood Pressure</div>
                  <div className="text-base font-bold text-slate-900">
                    {latestValues.systolic_bp ? `${latestValues.systolic_bp}/${latestValues.diastolic_bp}` : '—'}
                  </div>
                </div>
                <div className="bg-white/90 rounded-lg p-2.5 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500 font-medium">Fasting Sugar</div>
                  <div className="text-base font-bold text-slate-900">{latestValues.fasting_glucose ?? '—'} mg/dL</div>
                </div>
                <div className="bg-white/90 rounded-lg p-2.5 border border-slate-200/80">
                  <div className="text-[11px] text-slate-500 font-medium">LDL Cholesterol</div>
                  <div className="text-base font-bold text-slate-900">{latestValues.ldl ?? '—'} mg/dL</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Biomarker</th>
                  <th className="px-3.5 py-2.5 font-semibold">{roleLabel} Value</th>
                  <th className="px-3.5 py-2.5 font-semibold">Target (ICMR)</th>
                  <th className="px-3.5 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {detailedRows.map((row) => (
                  <tr key={row.name} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2.5 font-semibold text-slate-800">{row.name}</td>
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">{row.value}</td>
                    <td className="px-3.5 py-2.5 text-slate-600">{row.target}</td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          row.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {row.ok ? 'Within Target' : 'Above Target'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {latestReport && (
            <div className="flex items-center justify-between bg-slate-50 rounded-xl px-3.5 py-2.5 border border-slate-200">
              <div className="flex items-center gap-2 text-xs">
                <FileText className="w-4 h-4 text-rose-600" />
                <span className="font-semibold text-slate-800">Original Report:</span>
                <span className="text-slate-600">{latestReport.file_name}</span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] text-slate-600">
                  {latestReport.verification_status}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewUrl(latestReport.file_url)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Eye className="w-3.5 h-3.5" />
                View Proof
              </button>
            </div>
          )}
        </div>
      )}

      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h4 className="font-bold text-slate-900 text-sm">Original Lab Report Proof</h4>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-3 max-h-[70vh] overflow-auto bg-slate-50 rounded-xl p-2 flex justify-center">
              {previewUrl.endsWith('.pdf') ? (
                <iframe src={previewUrl} title="Original Lab Report" className="w-full h-[60vh] rounded" />
              ) : (
                <img src={previewUrl} alt="Original Lab Report" className="max-w-full rounded shadow-sm" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
