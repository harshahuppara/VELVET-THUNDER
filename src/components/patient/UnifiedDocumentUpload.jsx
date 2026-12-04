import { useState, useEffect } from 'react';
import {
  Upload,
  Sparkles,
  Volume2,
  HelpCircle,
  CheckCircle2,
  AlertTriangle,
  FileText,
  ShieldCheck,
  Plus,
  Layers,
} from 'lucide-react';
import { apiRequest } from '../../api.js';
import { ExtractionStepsLoader } from '../shared/ClinicalLoader.jsx';
import ProtectedFileViewer from '../shared/ProtectedFileViewer.jsx';
import DualAiComparisonPanel, {
  buildInitialDecisions,
  hasPendingDisagreementDecisions,
  isDualAiComparisonActive,
} from '../shared/DualAiComparisonPanel.jsx';
import { CLINICAL_PANELS, filterFetchedBiomarkers } from '../../constants/clinicalPanels.js';

export default function UnifiedDocumentUpload({ patientId, reports = [], prescriptions = [], onUpdated }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [preferredType, setPreferredType] = useState('auto'); // 'auto' | 'lab' | 'rx'
  const [prescribedTest, setPrescribedTest] = useState('');
  const [extracting, setExtracting] = useState(false);

  const [labDraft, setLabDraft] = useState(null);
  const [rxDraft, setRxDraft] = useState(null);
  const [decisions, setDecisions] = useState([]);
  const [voiceLang, setVoiceLang] = useState('EN');
  const [message, setMessage] = useState('');
  const [detectedBadge, setDetectedBadge] = useState('');
  const [sourceBadge, setSourceBadge] = useState('Gemini AI + Student Training');

  const unverifiedReport = reports.find(
    (r) => r.verification_status !== 'Verified' && r.verification_status !== 'Human Verified'
  );
  const awaitingDoctorReport = reports.find(
    (r) => r.verification_status === 'Human Verified' && r.doctor_approval_status !== 'Doctor Approved'
  );
  const pendingRx = prescriptions.find((r) => r.verification_status !== 'Verified');

  useEffect(() => {
    if (!labDraft && unverifiedReport) {
      setDecisions(
        buildInitialDecisions(unverifiedReport.comparison, filterFetchedBiomarkers(unverifiedReport.biomarkers))
      );
    }
  }, [labDraft, unverifiedReport?.id]);

  async function handleUnifiedExtract(e) {
    e.preventDefault();
    if (!selectedFile) {
      setMessage('Please choose any Lab Report, Prescription, or Hospital Discharge photo/PDF.');
      return;
    }
    setExtracting(true);
    setMessage('');
    setDetectedBadge('');
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('preferredType', preferredType);
      formData.append('uploadedByRole', 'patient');
      if (prescribedTest && preferredType !== 'rx') {
        formData.append('prescribedTest', prescribedTest);
      }

      const res = await apiRequest(`/patient/${patientId}/documents/extract`, {
        method: 'POST',
        body: formData,
      });

      let nextLab = null;
      if (res.labReport) {
        const fetched = filterFetchedBiomarkers(res.labReport.biomarkers);
        nextLab = {
          id: res.labReport.reportId,
          fileName: res.fileName,
          fileUrl: res.fileUrl,
          engine: res.labReport.engine,
          predictedPanel: res.labReport.effective_panel || res.labReport.predicted_panel,
          biomarkers: fetched,
          comparison: res.labReport.comparison || null,
        };
        setDecisions(buildInitialDecisions(nextLab.comparison, fetched));
      }
      setLabDraft(nextLab);

      let nextRx = null;
      if (res.prescription && (res.prescription.medications || []).length > 0) {
        nextRx = {
          id: res.prescription.rxId,
          fileName: res.fileName,
          fileUrl: res.fileUrl,
          medications: res.prescription.medications,
        };
      }
      setRxDraft(nextRx);
      setSelectedFile(null);

      const typeLabelMap = {
        discharge_combined: 'Hospital Discharge (Labs + Medicines)',
        lab: 'Laboratory Report',
        rx: 'Prescription / Medication Sheet',
        requisition: 'Lab Test Request Slip (No Results Yet)',
      };
      setDetectedBadge(typeLabelMap[res.detectedType] || 'Clinical Document');
      setSourceBadge(
        res.displaySource === 'gemini'
          ? `Gemini Extracted (${res.geminiModelUsed || 'gemini-ai'})`
          : 'Local ML Fallback'
      );

      if (res.detectedType === 'requisition') {
        setMessage('Detected a Test Request / Requisition Slip (advised checkboxes, no lab results yet).');
      } else if (nextLab && nextRx) {
        setMessage(
          `Extracted ${nextLab.biomarkers.length} lab biomarker(s) and ${nextRx.medications.length} medication(s) from your discharge document.`
        );
      } else if (nextLab) {
        setMessage(
          nextLab.biomarkers.length > 0
            ? `Extracted ${nextLab.biomarkers.length} biomarker(s)${
                nextLab.predictedPanel ? ` (${nextLab.predictedPanel})` : ''
              }. Review values below against your uploaded slip.`
            : 'No readable numeric biomarker values were found for that selection. Try Auto-Detect or a clearer photo.'
        );
      } else if (nextRx) {
        setMessage(
          `Extracted ${nextRx.medications.length} medication(s). Review clarity & dosages below before confirming.`
        );
      } else {
        setMessage('Document scanned, but no clinical values or medications matched cleanly.');
      }
      onUpdated?.();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setExtracting(false);
    }
  }

  function updateLabValue(idx, nextVal) {
    setLabDraft((prev) => {
      if (!prev) return prev;
      const copy = [...prev.biomarkers];
      const item = copy[idx];
      const isNum = typeof item.value === 'number' || item.value_type === 'numeric';
      let parsed = nextVal;
      if (isNum) {
        parsed = nextVal === '' || nextVal == null ? '' : Number.isFinite(Number(nextVal)) ? Number(nextVal) : item.value;
      }
      copy[idx] = { ...item, value: parsed, confidence: 1.0 };
      return { ...prev, biomarkers: copy };
    });
  }

  function updateRxValue(idx, field, val) {
    setRxDraft((prev) => {
      if (!prev) return prev;
      const copy = [...prev.medications];
      copy[idx] = { ...copy[idx], [field]: val, confidence: 1.0 };
      return { ...prev, medications: copy };
    });
  }

  function addRxRow() {
    setRxDraft((prev) =>
      prev
        ? {
            ...prev,
            medications: [
              ...prev.medications,
              { medicine: '', dosage: '500 mg', frequency: 'OD', duration: '30 days', confidence: 1.0 },
            ],
          }
        : prev
    );
  }

  function speakDocument({ biomarkers = [], medications = [] }) {
    if (!window.speechSynthesis) {
      setMessage('Voice Read-Aloud requires a browser supporting Web Speech API.');
      return;
    }
    window.speechSynthesis.cancel();
    const bioList = filterFetchedBiomarkers(biomarkers);
    const bioPart = bioList.slice(0, 4).map((b) => `${b.name} ${b.value} ${b.unit}`).join(', ');
    const rxPart = (medications || []).slice(0, 3).map((m) => `${m.medicine} ${m.dosage} ${m.frequency}`).join(', ');
    const spoken = [bioPart ? `Lab results: ${bioPart}.` : '', rxPart ? `Medicines: ${rxPart}.` : ''].filter(Boolean).join(' ');
    const scripts = {
      EN: spoken || 'No clinical results or medicines found to read aloud.',
      KN: bioPart ? `ನಿಮ್ಮ ವರದಿಯ ವಿವರಗಳು: ${bioPart}. ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ.` : 'ದಯವಿಟ್ಟು ಔಷಧಿಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.',
      HI: bioPart ? `आपकी रिपोर्ट का विवरण: ${bioPart}। कृपया जांच कर पुष्टि करें।` : 'कृपया दवाइयों की जांच कर पुष्टि करें।',
    };
    const utter = new SpeechSynthesisUtterance(scripts[voiceLang] || scripts.EN);
    utter.lang = voiceLang === 'KN' ? 'kn-IN' : voiceLang === 'HI' ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(utter);
  }

  async function handleVerifyLab(reportId, biomarkers, comparison, action) {
    setMessage('');
    const dualActive = isDualAiComparisonActive(comparison);
    if (action === 'confirm' && dualActive && hasPendingDisagreementDecisions(comparison, decisions)) {
      setMessage('Please resolve every Disagreement or Uncertain item in Human Selection before confirming.');
      return;
    }
    try {
      const res = await apiRequest(`/patient/reports/${reportId}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({
          action,
          decisions: dualActive ? decisions : undefined,
          biomarkers: filterFetchedBiomarkers(biomarkers),
          actorRole: 'Patient',
        }),
      });
      setLabDraft(null);
      setDecisions([]);
      setMessage(
        action === 'ask_help'
          ? 'Lab report marked "Pending Verification" for your Caregiver and Doctor.'
          : res?.doctor_approval_status === 'Pending Doctor Approval'
          ? 'Lab transcription confirmed! Pending Doctor clinical sign-off.'
          : 'Lab report verified and saved!'
      );
      onUpdated?.();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function handleVerifyRx(rxId, medications, action) {
    setMessage('');
    try {
      await apiRequest(`/patient/prescriptions/${rxId}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ action, medications }),
      });
      setRxDraft(null);
      setMessage(
        action === 'ask_help'
          ? 'Prescription flagged as "Pending Verification" for your Caregiver or Doctor.'
          : 'Medicines verified & added to your active Doctor Instructions checklist!'
      );
      onUpdated?.();
    } catch (err) {
      setMessage(err.message);
    }
  }

  const displayLab =
    labDraft ||
    (unverifiedReport
      ? {
          id: unverifiedReport.id,
          fileName: unverifiedReport.file_name,
          fileUrl: unverifiedReport.file_url,
          predictedPanel: unverifiedReport.effective_panel || unverifiedReport.predicted_panel,
          biomarkers: filterFetchedBiomarkers(unverifiedReport.biomarkers),
          comparison: unverifiedReport.comparison || null,
        }
      : null);

  const displayRx =
    rxDraft ||
    (pendingRx
      ? {
          id: pendingRx.id,
          fileName: pendingRx.file_name,
          fileUrl: pendingRx.file_url,
          medications: pendingRx.medications || [],
        }
      : null);

  const previewUrl = displayLab?.fileUrl || displayRx?.fileUrl;
  const previewName = displayLab?.fileName || displayRx?.fileName;

  return (
    <div className="clinical-card py-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold flex items-center gap-2">
            <Layers className="w-5 h-5" style={{ color: 'var(--ct-primary)' }} />
            Clinical Document AI Reader — Labs, Prescriptions &amp; Discharge Summaries
          </h3>
          <p className="text-xs" style={{ color: 'var(--ct-muted)' }}>
            Single unified uploader: drop any Lab Report, Handwritten/Printed Prescription, or Hospital Discharge sheet (PDF/JPG/PNG)
          </p>
        </div>
        <div className="flex items-center gap-2">
          {detectedBadge && (
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-900 border border-indigo-200">
              {detectedBadge}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--ct-primary)' }}>
            <Sparkles className="w-3.5 h-3.5" />
            {sourceBadge}
          </span>
        </div>
      </div>

      {/* Unified Upload Banner Form */}
      <form
        onSubmit={handleUnifiedExtract}
        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end p-4 rounded-xl border"
        style={{ backgroundColor: 'var(--ct-band)', borderColor: 'var(--ct-border)' }}
      >
        <div className="md:col-span-3">
          <label className="block text-xs font-semibold mb-1">Document Mode</label>
          <select
            value={preferredType}
            onChange={(e) => setPreferredType(e.target.value)}
            className="w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold"
            style={{ borderColor: 'var(--ct-border)' }}
          >
            <option value="auto">Auto-Detect (Labs + Rx)</option>
            <option value="lab">Lab Report Only</option>
            <option value="rx">Prescription Only</option>
          </select>
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-semibold mb-1">Test Panel Hint (Optional)</label>
          <select
            value={prescribedTest}
            disabled={preferredType === 'rx'}
            onChange={(e) => setPrescribedTest(e.target.value)}
            className="w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50"
            style={{ borderColor: 'var(--ct-border)' }}
          >
            <option value="">Auto-Detect All Panels</option>
            {CLINICAL_PANELS.map((panel) => (
              <option key={panel} value={panel}>
                {panel}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4">
          <label className="block text-xs font-semibold mb-1">Upload File (PDF, JPG, PNG)</label>
          <input
            type="file"
            accept=".pdf,image/*"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white hover:file:bg-slate-800"
            required
          />
        </div>

        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={extracting}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            {extracting ? 'Scanning...' : 'Scan & Extract'}
          </button>
        </div>
      </form>

      {extracting && <ExtractionStepsLoader mode={preferredType === 'rx' ? 'rx' : 'lab'} />}

      {message && (
        <div className="border-l-4 border-teal-600 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">
          {message}
        </div>
      )}

      {!displayLab && awaitingDoctorReport && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-950 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0" />
            <span>
              <strong>{awaitingDoctorReport.file_name}</strong> confirmed by {awaitingDoctorReport.human_verified_by || 'you'} —{' '}
              <strong>Pending Doctor Approval</strong>.
            </span>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 font-bold text-[10px]">
            Awaiting Clinician Sign-Off
          </span>
        </div>
      )}

      {/* Side-by-Side Verification Section (Shows Lab Values, Prescriptions, or Both on Discharge Sheets) */}
      {(displayLab || displayRx) && (
        <div className="border-t pt-4 space-y-4 ct-section-enter" style={{ borderColor: 'var(--ct-border)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold">Verify Extracted Record: {previewName}</span>
                {displayLab?.predictedPanel && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                    {displayLab.predictedPanel}
                  </span>
                )}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ct-muted)' }}>
                Values below 0.90 AI clarity are highlighted in amber. Edit directly before confirming.
              </div>
            </div>
            <div className="flex items-center gap-2">
              {['EN', 'KN', 'HI'].map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setVoiceLang(lang)}
                  className="px-2 py-1 text-[11px] font-bold border-b-2 cursor-pointer"
                  style={{
                    borderColor: voiceLang === lang ? 'var(--ct-primary)' : 'transparent',
                    color: voiceLang === lang ? 'var(--ct-primary)' : 'var(--ct-muted)',
                  }}
                >
                  {lang}
                </button>
              ))}
              <button
                type="button"
                onClick={() => speakDocument({ biomarkers: displayLab?.biomarkers, medications: displayRx?.medications })}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold hover:bg-black/5 cursor-pointer"
                style={{ borderColor: 'var(--ct-border)' }}
              >
                <Volume2 className="w-3.5 h-3.5" />
                Read Aloud
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 border rounded-lg overflow-hidden bg-slate-50" style={{ borderColor: 'var(--ct-border)' }}>
              <div className="px-3 py-2 border-b text-xs font-bold flex items-center gap-1.5" style={{ borderColor: 'var(--ct-border)', backgroundColor: 'var(--ct-band)' }}>
                <FileText className="w-3.5 h-3.5" />
                Original Document Proof
              </div>
              <div className="p-2 max-h-96 overflow-auto flex justify-center">
                <ProtectedFileViewer
                  fileUrl={previewUrl}
                  fileName={previewName}
                  title="Clinical Document"
                  iframeClassName="w-full h-80 rounded"
                  imgClassName="max-w-full rounded"
                />
              </div>
            </div>

            <div className="lg:col-span-7 space-y-5">
              {/* Lab Biomarkers Table */}
              {displayLab && (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-teal-900 uppercase tracking-wider">
                    Extracted Lab Biomarkers ({displayLab.biomarkers.length})
                  </div>
                  {isDualAiComparisonActive(displayLab.comparison) ? (
                    <DualAiComparisonPanel
                      comparison={displayLab.comparison}
                      decisions={decisions}
                      onDecisionChange={(key, next) =>
                        setDecisions((prev) => prev.map((d) => (d.key === key ? next : d)))
                      }
                      roleNotice="Confirming confirms transcription accuracy; clinical approval requires Doctor review."
                    />
                  ) : displayLab.biomarkers.length === 0 ? (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                      No numeric biomarkers matched cleanly in this file.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border-y" style={{ borderColor: 'var(--ct-border)' }}>
                      <table className="w-full text-left text-xs">
                        <thead style={{ backgroundColor: 'var(--ct-band)', color: 'var(--ct-muted)' }}>
                          <tr>
                            <th className="px-3 py-2">Biomarker</th>
                            <th className="px-3 py-2">Extracted Value</th>
                            <th className="px-3 py-2">Unit</th>
                            <th className="px-3 py-2">Clarity</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y" style={{ borderColor: 'var(--ct-border)' }}>
                          {displayLab.biomarkers.map((b, idx) => {
                            const lowConf = b.confidence < 0.9;
                            return (
                              <tr key={b.key} className={lowConf ? 'bg-amber-50/90' : ''}>
                                <td className="px-3 py-2 font-semibold">{b.name}</td>
                                <td className="px-3 py-2">
                                  <input
                                    type={typeof b.value === 'number' || b.value_type === 'numeric' ? 'number' : 'text'}
                                    step="0.01"
                                    value={b.value}
                                    onChange={(e) => {
                                      if (!labDraft) {
                                        const isNum = typeof b.value === 'number' || b.value_type === 'numeric';
                                        const nv = e.target.value;
                                        const parsed = isNum ? (nv === '' ? '' : Number(nv)) : nv;
                                        setLabDraft({
                                          ...displayLab,
                                          biomarkers: displayLab.biomarkers.map((x, i) =>
                                            i === idx ? { ...x, value: parsed, confidence: 1.0 } : x
                                          ),
                                        });
                                      } else {
                                        updateLabValue(idx, e.target.value);
                                      }
                                    }}
                                    className={`w-24 rounded border px-2 py-1 font-bold ct-mono ${
                                      lowConf ? 'border-amber-500 bg-amber-50 text-amber-950' : 'border-slate-300 bg-white'
                                    }`}
                                  />
                                </td>
                                <td className="px-3 py-2" style={{ color: 'var(--ct-muted)' }}>{b.unit}</td>
                                <td className="px-3 py-2 ct-mono">
                                  <span className={`inline-flex items-center gap-1 font-bold ${lowConf ? 'text-amber-800' : 'text-emerald-700'}`}>
                                    {lowConf && <AlertTriangle className="w-3 h-3" />}
                                    {Number(b.confidence).toFixed(2)}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleVerifyLab(displayLab.id, displayLab.biomarkers, displayLab.comparison, 'confirm')
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Confirm Lab Values
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleVerifyLab(displayLab.id, displayLab.biomarkers, displayLab.comparison, 'ask_help')
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold cursor-pointer"
                    >
                      <HelpCircle className="w-4 h-4" />
                      Ask Caregiver / Doctor
                    </button>
                  </div>
                </div>
              )}

              {/* Prescription Medications Table */}
              {displayRx && (
                <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--ct-border)' }}>
                  <div className="text-xs font-bold text-indigo-950 uppercase tracking-wider">
                    Extracted Medicines ({displayRx.medications.length})
                  </div>
                  <div className="overflow-x-auto border-y" style={{ borderColor: 'var(--ct-border)' }}>
                    <table className="w-full text-left text-xs">
                      <thead style={{ backgroundColor: 'var(--ct-band)', color: 'var(--ct-muted)' }}>
                        <tr>
                          <th className="px-2.5 py-2">Medicine</th>
                          <th className="px-2.5 py-2">Dosage</th>
                          <th className="px-2.5 py-2">Schedule</th>
                          <th className="px-2.5 py-2">Duration</th>
                          <th className="px-2.5 py-2">Clarity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--ct-border)' }}>
                        {displayRx.medications.map((m, idx) => {
                          const low = m.confidence < 0.9;
                          const ensureRxDraft = (field, val) => {
                            if (!rxDraft) {
                              setRxDraft({
                                ...displayRx,
                                medications: displayRx.medications.map((x, i) =>
                                  i === idx ? { ...x, [field]: val, confidence: 1.0 } : x
                                ),
                              });
                            } else {
                              updateRxValue(idx, field, val);
                            }
                          };
                          return (
                            <tr key={idx} className={low ? 'bg-amber-50/90' : ''}>
                              <td className="px-2.5 py-2">
                                <input
                                  type="text"
                                  value={m.medicine}
                                  onChange={(e) => ensureRxDraft('medicine', e.target.value)}
                                  className="w-36 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                                />
                              </td>
                              <td className="px-2.5 py-2">
                                <input
                                  type="text"
                                  value={m.dosage}
                                  onChange={(e) => ensureRxDraft('dosage', e.target.value)}
                                  className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-xs ct-mono"
                                />
                              </td>
                              <td className="px-2.5 py-2">
                                <input
                                  type="text"
                                  value={m.frequency}
                                  onChange={(e) => ensureRxDraft('frequency', e.target.value)}
                                  className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-xs ct-mono"
                                />
                              </td>
                              <td className="px-2.5 py-2">
                                <input
                                  type="text"
                                  value={m.duration}
                                  onChange={(e) => ensureRxDraft('duration', e.target.value)}
                                  className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="px-2.5 py-2 ct-mono">
                                <span className={`inline-flex items-center gap-1 font-bold ${low ? 'text-amber-800' : 'text-emerald-700'}`}>
                                  {low && <AlertTriangle className="w-3 h-3" />}
                                  {Number(m.confidence).toFixed(2)}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {rxDraft && (
                      <button
                        type="button"
                        onClick={addRxRow}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold hover:bg-black/5 cursor-pointer"
                        style={{ borderColor: 'var(--ct-border)' }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Medicine
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleVerifyRx(displayRx.id, displayRx.medications, 'confirm')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Confirm &amp; Add Medicines to Checklist
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVerifyRx(displayRx.id, displayRx.medications, 'ask_help')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold cursor-pointer"
                    >
                      <HelpCircle className="w-4 h-4" />
                      Not Sure — Ask Doctor
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
