import { useState } from 'react';
import {
  Clock,
  AlertTriangle,
  Sparkles,
  FileText,
  Eye,
  CheckCircle2,
  Stethoscope,
  Printer,
  X,
} from 'lucide-react';
import BiomarkerTrendsChart from '../shared/BiomarkerTrendsChart.jsx';
import { apiRequest } from '../../api.js';
import ProtectedFileViewer from '../shared/ProtectedFileViewer.jsx';
import DateRecordInspector from '../shared/DateRecordInspector.jsx';
import ConsultationUploadCard from './ConsultationUploadCard.jsx';
import DualAiComparisonPanel, {
  buildInitialDecisions,
  hasPendingDisagreementDecisions,
  isDualAiComparisonActive,
} from '../shared/DualAiComparisonPanel.jsx';

export default function PreConsultBrief({ brief, activeDoctor, onUpdated }) {
  const [diagInput, setDiagInput] = useState('T2DM, Hypertension');
  const [previewUrl, setPreviewUrl] = useState(null);
  const [reportDecisions, setReportDecisions] = useState({});
  const [statusMsg, setStatusMsg] = useState('');

  if (!brief) return null;
  if (brief.consentRestricted) {
    return (
      <div className="clinical-card py-6 border-l-4 border-amber-500 pl-4 space-y-1">
        <h3 className="text-base font-bold text-slate-900">Clinical Record Access Restricted by Patient</h3>
        <p className="text-xs text-slate-600">
          {brief.patient?.name} ({brief.patient?.patient_code}) has restricted physician access to their labs and vitals in their Patient Portal consent controls.
        </p>
      </div>
    );
  }
  const { patient, clinical, shareScope = 'full_history', allowUpload = true, recordDates = [] } = brief;
  const prescriptions = brief.prescriptions || [];
  const summaryOnly = shareScope === 'summary_only';
  const pendingRx = prescriptions.filter((rx) => rx.verification_status !== 'Verified');
  const latestReport = clinical.reports?.[clinical.reports.length - 1];
  const pendingReports = (clinical.reports || []).filter(
    (r) => r.verification_status !== 'Verified' || r.doctor_approval_status !== 'Doctor Approved'
  );

  async function verifyPrescription(rx) {
    await apiRequest(`/doctor/prescriptions/${rx.id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ medications: rx.medications }),
    });
    setStatusMsg(`Verified handwritten prescription ${rx.file_name}.`);
    onUpdated?.();
  }

  async function confirmDiagnosis() {
    await apiRequest(`/doctor/patients/${patient.id}/confirm-diagnosis`, {
      method: 'PATCH',
      body: JSON.stringify({
        diagnosis_label: diagInput,
        doctor_name: activeDoctor?.name,
      }),
    });
    setStatusMsg(`Official diagnosis confirmed: ${diagInput}`);
    onUpdated?.();
  }

  function getDecisionsForReport(report) {
    return reportDecisions[report.id] || buildInitialDecisions(report.comparison, report.biomarkers);
  }

  function updateReportDecision(report, key, nextDecision) {
    const base = getDecisionsForReport(report);
    setReportDecisions((prev) => ({
      ...prev,
      [report.id]: base.map((d) => (d.key === key ? nextDecision : d)),
    }));
  }

  async function verifyReport(report) {
    const dualActive = isDualAiComparisonActive(report.comparison);
    const currentDecisions = dualActive ? getDecisionsForReport(report) : undefined;
    if (dualActive && hasPendingDisagreementDecisions(report.comparison, currentDecisions)) {
      setStatusMsg(`Resolve all Disagreement / Uncertain selections on ${report.file_name} before clinical approval.`);
      return;
    }
    await apiRequest(`/doctor/reports/${report.id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({
        decisions: currentDecisions,
        biomarkers: report.biomarkers,
        doctor_name: activeDoctor?.name,
      }),
    });
    setStatusMsg(`Doctor Approved: ${report.file_name} verified and logged to audit trail.`);
    onUpdated?.();
  }

  return (
    <div className="space-y-5">
      {/* 15-Second Pre-Consult Clinical Brief (Printable for Doctors) */}
      <div className="clinical-card py-5 space-y-4 print-only-brief">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold">15-Second Pre-Consult Clinical Brief</h3>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold ct-mono" style={{ color: 'var(--ct-muted)' }}>
                <Clock className="w-3 h-3" />
                15 sec view
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs" style={{ color: 'var(--ct-muted)' }}>
              <span>
                <strong style={{ color: 'var(--ct-ink)' }}>{patient.name}</strong> ({patient.patient_code}) · {patient.age} yrs · {patient.gender}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-900 border border-teal-300 font-bold">
                Primary Disease: {patient.diagnosis_label}
              </span>
              {summaryOnly && (
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-900 border border-indigo-200 font-bold">
                  Detailed Summary Only
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Clinical Brief
            </button>
            {latestReport && (
              <button
                type="button"
                onClick={() => setPreviewUrl(latestReport.file_url)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold hover:bg-black/5 cursor-pointer"
                style={{ borderColor: 'var(--ct-border)' }}
              >
                <FileText className="w-3.5 h-3.5 text-rose-600" />
                Original Lab Proof
                <Eye className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Triggered ICMR Rule Badge */}
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-rose-900">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{clinical.triggeredRule}</span>
        </div>

        {/* 3-Line AI Clinical Summary */}
        <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-3.5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-sky-950">
            <Sparkles className="w-4 h-4 text-sky-600" />
            AI Clinical Summary (3 lines)
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-800">
            {(clinical.summaryLines || []).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>

        {/* Patient at a Glance */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500">Diagnosis</div>
            <div className="text-xs font-bold text-slate-900 truncate">{patient.diagnosis_label}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500">Last Visit</div>
            <div className="text-xs font-bold text-slate-900">{patient.last_visit_date || '—'}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500">Next Follow-Up</div>
            <div className="text-xs font-bold text-slate-900">{patient.next_followup_date || '—'}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500">Adherence</div>
            <div className="text-xs font-bold text-emerald-700">~{patient.adherence_pct}%</div>
          </div>
        </div>
      </div>

      {/* Longitudinal Chart */}
      {!summaryOnly ? (
        <BiomarkerTrendsChart
          reports={clinical.reports}
          vitals={clinical.vitals}
          targets={clinical.targets}
          compact
        />
      ) : (
        <div className="clinical-card p-4 border-indigo-200 bg-indigo-50/50 text-xs text-indigo-950 font-semibold">
          Summary-Only Access Active: Patient shared their clinical status summary and current targets while keeping individual historical lab files private.
        </div>
      )}

      {/* Doctor Direct Record Upload During Consultation (#7) */}
      <ConsultationUploadCard patientId={patient.id} allowUpload={allowUpload} onUploaded={onUpdated} />

      {/* Date-Specific Record Inspector (#8) */}
      <DateRecordInspector
        patientId={patient.id}
        mode="doctor"
        recordDates={recordDates}
        summaryOnly={summaryOnly}
      />

      {/* Feature 5: Diagnosis Confirmation & Verification Assist */}
      {(patient.diagnosis_confirmed === 0 || pendingReports.length > 0 || pendingRx.length > 0 || statusMsg) && (
        <div className="clinical-card p-5 space-y-3 border-amber-200 bg-amber-50/30">
          <div className="flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-amber-700" />
            <h4 className="text-sm font-bold text-slate-900">Diagnosis Confirmation &amp; Verification Assist</h4>
          </div>

          {statusMsg && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              {statusMsg}
            </div>
          )}

          {patient.diagnosis_confirmed === 0 && (
            <div className="p-3 rounded-xl bg-white border border-amber-200 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-700">
                Patient onboarded in <strong>Unknown Diagnosis Mode</strong>. Confirm official diagnosis:
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={diagInput}
                  onChange={(e) => setDiagInput(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={confirmDiagnosis}
                  className="px-3 py-1.5 rounded-lg bg-sky-800 text-white text-xs font-bold hover:bg-sky-900 cursor-pointer"
                >
                  Confirm Diagnosis
                </button>
              </div>
            </div>
          )}

          {pendingReports.map((rep) => {
            const currentDecisions = getDecisionsForReport(rep);
            return (
              <div key={rep.id} className="p-3.5 rounded-xl bg-white border border-amber-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {rep.verification_status === 'Human Verified'
                        ? 'Human Transcription Verified — Pending Doctor Approval'
                        : `Pending Clinical Review (${rep.verification_status})`}
                      : {rep.file_name} ({rep.report_date})
                    </div>
                    {rep.human_verified_by && (
                      <div className="text-[11px] text-indigo-800 font-semibold mt-0.5">
                        Confirmed by {rep.human_verified_by} ({rep.human_verified_role || 'Human'})
                        {rep.human_verified_at ? ` at ${new Date(rep.human_verified_at).toLocaleString()}` : ''}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {rep.file_url && (
                      <button
                        type="button"
                        onClick={() => setPreviewUrl(rep.file_url)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Original Slip
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => verifyReport(rep)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve Report (Clinical Sign-Off)
                    </button>
                  </div>
                </div>

                {isDualAiComparisonActive(rep.comparison) ? (
                  <DualAiComparisonPanel
                    comparison={rep.comparison}
                    decisions={currentDecisions}
                    onDecisionChange={(key, nextDec) => updateReportDecision(rep, key, nextDec)}
                    roleNotice="Clinician final approval locks verified biomarkers and updates patient risk & care targets."
                    humanVerifiedInfo={
                      rep.human_verified_by
                        ? {
                            verified_by: rep.human_verified_by,
                            verified_role: rep.human_verified_role,
                            doctor_approval_status: rep.doctor_approval_status,
                          }
                        : null
                    }
                  />
                ) : (
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {(rep.biomarkers || []).map((b) => (
                      <span
                        key={b.key}
                        className={`px-2 py-0.5 rounded border ${
                          b.confidence < 0.9 ? 'bg-amber-100 border-amber-300 text-amber-950 font-semibold' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        {b.name}: {b.value} {b.unit} (conf {b.confidence})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {pendingRx.map((rx) => (
            <div key={rx.id} className="p-3 rounded-xl bg-white border border-amber-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900">
                  Handwritten Prescription ({rx.verification_status}): {rx.file_name}
                </div>
                <button
                  type="button"
                  onClick={() => verifyPrescription(rx)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Confirm Prescription
                </button>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px]">
                {(rx.medications || []).map((m, i) => (
                  <span key={i} className="px-2 py-0.5 rounded border bg-amber-50 border-amber-200 text-amber-950 font-semibold">
                    {m.medicine} {m.dosage} ({m.frequency})
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h4 className="font-bold text-slate-900 text-sm">1-Click Original Lab PDF Proof</h4>
              <button type="button" onClick={() => setPreviewUrl(null)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-3 max-h-[70vh] overflow-auto bg-slate-50 rounded-xl p-2 flex justify-center">
              <ProtectedFileViewer
                fileUrl={previewUrl}
                fileName="Lab Proof"
                title="Lab Proof"
                iframeClassName="w-full h-[60vh] rounded"
                imgClassName="max-w-full rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
