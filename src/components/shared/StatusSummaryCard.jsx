import { useState } from 'react';
import { CheckCircle2, AlertTriangle, FileText, Eye, LayoutList, ShieldCheck, X } from 'lucide-react';
import ProtectedFileViewer from './ProtectedFileViewer.jsx';

export default function StatusSummaryCard({ clinical, roleLabel = 'Your' }) {
  const [viewMode, setViewMode] = useState('simplified');
  const [previewUrl, setPreviewUrl] = useState(null);

  if (!clinical) return null;

  const latestReport = clinical.reports?.[clinical.reports.length - 1];
  const { overallStatus, plainExplanation, latestValues, targets } = clinical;

  const statusTone =
    overallStatus === 'Controlled'
      ? { bg: 'bg-emerald-50/70 border-emerald-500', badge: 'bg-emerald-700 text-white', iconColor: 'text-emerald-700' }
      : overallStatus === 'Needs Attention'
      ? { bg: 'bg-amber-50/70 border-amber-500', badge: 'bg-amber-600 text-white', iconColor: 'text-amber-700' }
      : { bg: 'bg-rose-50/70 border-rose-600', badge: 'bg-rose-700 text-white', iconColor: 'text-rose-700' };

  const targetMap = Object.fromEntries((targets || []).map((t) => [t.parameter_key, t]));

  const detailedRows = [
    {
      name: 'HbA1c',
      num: latestValues.hba1c,
      maxRef: targetMap.hba1c?.effective_max ?? 7.0,
      scaleMax: 11,
      value: latestValues.hba1c != null ? `${latestValues.hba1c} %` : '—',
      target: targetMap.hba1c?.effective_display || '< 7.0%',
      ok: latestValues.hba1c == null || latestValues.hba1c <= (targetMap.hba1c?.effective_max ?? 7.0),
    },
    {
      name: 'Fasting Glucose',
      num: latestValues.fasting_glucose,
      maxRef: targetMap.fasting_glucose?.effective_max ?? 130,
      scaleMax: 220,
      value: latestValues.fasting_glucose != null ? `${latestValues.fasting_glucose} mg/dL` : '—',
      target: targetMap.fasting_glucose?.effective_display || '80 - 130 mg/dL',
      ok: latestValues.fasting_glucose == null || latestValues.fasting_glucose <= (targetMap.fasting_glucose?.effective_max ?? 130),
    },
    {
      name: 'PP Glucose',
      num: latestValues.pp_glucose,
      maxRef: targetMap.pp_glucose?.effective_max ?? 180,
      scaleMax: 260,
      value: latestValues.pp_glucose != null ? `${latestValues.pp_glucose} mg/dL` : '—',
      target: targetMap.pp_glucose?.effective_display || '< 180 mg/dL',
      ok: latestValues.pp_glucose == null || latestValues.pp_glucose <= (targetMap.pp_glucose?.effective_max ?? 180),
    },
    {
      name: 'Blood Pressure',
      num: latestValues.systolic_bp,
      maxRef: targetMap.systolic_bp?.effective_max ?? 140,
      scaleMax: 190,
      value: latestValues.systolic_bp != null ? `${latestValues.systolic_bp}/${latestValues.diastolic_bp} mmHg` : '—',
      target: targetMap.systolic_bp?.effective_display || '< 140/90 mmHg',
      ok: latestValues.systolic_bp == null || latestValues.systolic_bp < (targetMap.systolic_bp?.effective_max ?? 140),
    },
    {
      name: 'LDL Cholesterol',
      num: latestValues.ldl,
      maxRef: targetMap.ldl?.effective_max ?? 100,
      scaleMax: 200,
      value: latestValues.ldl != null ? `${latestValues.ldl} mg/dL` : '—',
      target: targetMap.ldl?.effective_display || '< 100 mg/dL',
      ok: latestValues.ldl == null || latestValues.ldl <= (targetMap.ldl?.effective_max ?? 100),
    },
  ];

  return (
    <div className="clinical-card py-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck className="w-5 h-5" style={{ color: 'var(--ct-primary)' }} />
          <h3 className="text-lg font-bold">Health Status Overview</h3>
          {clinical.primaryDiagnosis && (
            <span className="px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-900 border border-teal-200 text-xs font-bold">
              {clinical.primaryDiagnosis}
            </span>
          )}
        </div>
        <div className="flex border-b text-xs font-bold" style={{ borderColor: 'var(--ct-border)' }}>
          <button
            type="button"
            onClick={() => setViewMode('simplified')}
            className="flex items-center gap-1.5 px-3 py-1.5 border-b-2 transition cursor-pointer"
            style={{
              borderColor: viewMode === 'simplified' ? 'var(--ct-primary)' : 'transparent',
              color: viewMode === 'simplified' ? 'var(--ct-primary)' : 'var(--ct-muted)',
            }}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Simplified View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('detailed')}
            className="flex items-center gap-1.5 px-3 py-1.5 border-b-2 transition cursor-pointer"
            style={{
              borderColor: viewMode === 'detailed' ? 'var(--ct-primary)' : 'transparent',
              color: viewMode === 'detailed' ? 'var(--ct-primary)' : 'var(--ct-muted)',
            }}
          >
            <LayoutList className="w-3.5 h-3.5" />
            Detailed ICMR Table
          </button>
        </div>
      </div>

      {viewMode === 'simplified' ? (
        <div className="space-y-5 ct-section-enter">
          <div className={`border-l-4 p-4 ${statusTone.bg}`}>
            <div className="flex items-start gap-3">
              {overallStatus === 'Controlled' ? (
                <CheckCircle2 className={`w-7 h-7 shrink-0 ${statusTone.iconColor}`} />
              ) : (
                <AlertTriangle className={`w-7 h-7 shrink-0 ${statusTone.iconColor}`} />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">Overall Status:</span>
                  <span className={`px-2.5 py-0.5 rounded text-xs font-bold ${statusTone.badge}`}>
                    {overallStatus}
                  </span>
                </div>
                <p className="text-sm text-slate-700 mt-1">{plainExplanation}</p>
              </div>
            </div>
          </div>

          {/* Non-bento horizontal metric strip with visual target bars */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-2">
            {detailedRows.slice(0, 4).map((m) => {
              const pct = m.num != null ? Math.min(100, Math.round((m.num / m.scaleMax) * 100)) : 0;
              const targetPct = Math.min(100, Math.round((m.maxRef / m.scaleMax) * 100));
              return (
                <div key={m.name} className="border-l-2 pl-3 space-y-1.5" style={{ borderColor: m.ok ? '#059669' : '#d97706' }}>
                  <div className="text-xs font-semibold" style={{ color: 'var(--ct-muted)' }}>{m.name}</div>
                  <div className="text-xl font-bold ct-mono">{m.value}</div>
                  <div className="relative h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${m.ok ? 'bg-emerald-600' : 'bg-amber-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-900/60"
                      style={{ left: `${targetPct}%` }}
                      title={`Target: ${m.target}`}
                    />
                  </div>
                  <div className="text-[11px] ct-mono" style={{ color: 'var(--ct-muted)' }}>
                    Target: {m.target}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4 ct-section-enter">
          <div className="overflow-x-auto border-y" style={{ borderColor: 'var(--ct-border)' }}>
            <table className="w-full text-left text-xs">
              <thead style={{ backgroundColor: 'var(--ct-band)', color: 'var(--ct-muted)' }} className="uppercase">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Biomarker</th>
                  <th className="px-3.5 py-2.5 font-semibold">{roleLabel} Value</th>
                  <th className="px-3.5 py-2.5 font-semibold">Visual Gauge</th>
                  <th className="px-3.5 py-2.5 font-semibold">Target (ICMR)</th>
                  <th className="px-3.5 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--ct-border)' }}>
                {detailedRows.map((row) => {
                  const pct = row.num != null ? Math.min(100, Math.round((row.num / row.scaleMax) * 100)) : 0;
                  return (
                    <tr key={row.name}>
                      <td className="px-3.5 py-2.5 font-semibold">{row.name}</td>
                      <td className="px-3.5 py-2.5 font-bold ct-mono">{row.value}</td>
                      <td className="px-3.5 py-2.5 w-36">
                        <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${row.ok ? 'bg-emerald-600' : 'bg-amber-500'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 ct-mono" style={{ color: 'var(--ct-muted)' }}>{row.target}</td>
                      <td className="px-3.5 py-2.5">
                        <span className={`text-xs font-bold ${row.ok ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {row.ok ? 'Within Target' : 'Above Target'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {latestReport?.biomarkers?.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-900">
              Latest Lab Report Findings ({latestReport.file_name} · {latestReport.report_date})
            </span>
            <span className="text-[11px] font-semibold text-teal-800">
              {latestReport.biomarkers.length} parameter(s) recorded
            </span>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            {latestReport.biomarkers.map((b) => (
              <span
                key={b.key}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-slate-800 ct-mono"
              >
                {b.name}: <strong>{b.value}</strong> {b.unit}
              </span>
            ))}
          </div>
        </div>
      )}

      {latestReport && (
        <div className="flex items-center justify-between py-2 border-b text-xs" style={{ borderColor: 'var(--ct-border)' }}>
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-rose-600" />
            <span className="font-semibold">Original Report:</span>
            <span className="ct-mono">{latestReport.file_name}</span>
            <span style={{ color: 'var(--ct-muted)' }}>
              ({latestReport.doctor_approval_status || latestReport.verification_status})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPreviewUrl(latestReport.file_url)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold hover:bg-black/5 cursor-pointer"
            style={{ borderColor: 'var(--ct-border)' }}
          >
            <Eye className="w-3.5 h-3.5" />
            View Proof
          </button>
        </div>
      )}

      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 shadow-2xl ct-page-enter">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h4 className="font-bold text-slate-900 text-sm">Original Lab Report Proof</h4>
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
                fileName="Original Lab Report"
                title="Original Lab Report"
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
