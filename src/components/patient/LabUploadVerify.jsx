import { useState, useEffect } from 'react';
import { Upload, Sparkles, Volume2, HelpCircle, CheckCircle2, AlertTriangle, FileText, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../api.js';
import { ExtractionStepsLoader } from '../shared/ClinicalLoader.jsx';
import ProtectedFileViewer from '../shared/ProtectedFileViewer.jsx';
import DualAiComparisonPanel, {
  buildInitialDecisions,
  hasPendingDisagreementDecisions,
  isDualAiComparisonActive,
} from '../shared/DualAiComparisonPanel.jsx';
import { CLINICAL_PANELS, filterFetchedBiomarkers } from '../../constants/clinicalPanels.js';

export default function LabUploadVerify({ patientId, reports = [], onUpdated }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [prescribedTest, setPrescribedTest] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [activeDraft, setActiveDraft] = useState(null);
  const [decisions, setDecisions] = useState([]);
  const [voiceLang, setVoiceLang] = useState('EN');
  const [message, setMessage] = useState('');

  const unverifiedReport = reports.find(
    (r) => r.verification_status !== 'Verified' && r.verification_status !== 'Human Verified'
  );
  const awaitingDoctorReport = reports.find(
    (r) => r.verification_status === 'Human Verified' && r.doctor_approval_status !== 'Doctor Approved'
  );

  async function handleExtract(e) {
    e.preventDefault();
    if (!selectedFile) {
      setMessage('Please select a PDF or image lab report to upload.');
      return;
    }
    setExtracting(true);
    setMessage('');
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('uploadedByRole', 'patient');
      if (prescribedTest) {
        formData.append('prescribedTest', prescribedTest);
      }

      const res = await apiRequest(`/patient/${patientId}/reports/extract`, {
        method: 'POST',
        body: formData,
      });
      const fetched = filterFetchedBiomarkers(res.biomarkers);
      const nextDraft = {
        id: res.reportId,
        fileName: res.fileName,
        fileUrl: res.fileUrl,
        engine: res.engine,
        predictedPanel: res.effective_panel || res.predicted_panel,
        panelConfidence: res.panel_confidence,
        verification_status: res.verification_status,
        doctor_approval_status: res.doctor_approval_status,
        biomarkers: fetched,
        comparison: res.comparison || null,
        geminiExtraction: res.gemini_extraction || null,
      };
      setActiveDraft(nextDraft);
      setDecisions(buildInitialDecisions(nextDraft.comparison, fetched));
      setSelectedFile(null);
      setMessage(
        fetched.length > 0
          ? isDualAiComparisonActive(nextDraft.comparison)
            ? `Dual-AI extraction complete (${nextDraft.comparison.items.length} item(s))${
                res.effective_panel ? ` for ${res.effective_panel}` : ''
              }. Please review both AI outputs side-by-side.`
            : `Fetched ${fetched.length} biomarker(s)${
                res.effective_panel ? ` for ${res.effective_panel}` : ''
              }. Please review values against your uploaded slip.`
          : 'No matching numeric values were fetched for the selected panel. Try Auto-Detect or check slip clarity.'
      );
      onUpdated?.();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setExtracting(false);
    }
  }

  function updateDraftValue(idx, nextVal) {
    setActiveDraft((prev) => {
      if (!prev) return prev;
      const copy = [...prev.biomarkers];
      const item = copy[idx];
      const isNum = typeof item.value === 'number' || item.value_type === 'numeric';
      let parsed = nextVal;
      if (isNum) {
        if (nextVal === '' || nextVal === null || nextVal === undefined) {
          parsed = '';
        } else {
          const n = Number(nextVal);
          parsed = Number.isFinite(n) ? n : item.value;
        }
      }
      copy[idx] = { ...item, value: parsed, confidence: 1.0 };
      return { ...prev, biomarkers: copy };
    });
  }

  function speakSummary(biomarkers) {
    if (!window.speechSynthesis) {
      setMessage('Voice Read-Aloud requires a browser supporting Web Speech API.');
      return;
    }
    window.speechSynthesis.cancel();
    const list = filterFetchedBiomarkers(biomarkers);
    const spokenItems = list.slice(0, 4).map((b) => `${b.name} ${b.value} ${b.unit}`).join(', ');
    const scripts = {
      EN: spokenItems
        ? `Your extracted lab report shows ${spokenItems}. Values highlighted in amber have lower clarity. Tap confirm if correct.`
        : 'No numeric biomarker values were extracted from this lab slip.',
      KN: spokenItems
        ? `ನಿಮ್ಮ ಲ್ಯಾಬ್ ವರದಿಯಲ್ಲಿ ಕಂಡುಬಂದ ಮೌಲ್ಯಗಳು: ${spokenItems}. ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ ಖಚಿತಪಡಿಸಿ.`
        : 'ಈ ವರದಿಯಿಂದ ಯಾವುದೇ ಮೌಲ್ಯಗಳು ಲಭ್ಯವಾಗಲಿಲ್ಲ.',
      HI: spokenItems
        ? `आपकी लैब रिपोर्ट में ये मान प्राप्त हुए हैं: ${spokenItems}। कृपया जांच कर पुष्टि करें।`
        : 'इस रिपोर्ट से कोई मान प्राप्त नहीं हुआ।',
    };
    const utter = new SpeechSynthesisUtterance(scripts[voiceLang] || scripts.EN);
    utter.lang = voiceLang === 'KN' ? 'kn-IN' : voiceLang === 'HI' ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(utter);
  }

  async function handleVerify(reportId, biomarkers, comparison, action) {
    setMessage('');
    const dualActive = isDualAiComparisonActive(comparison);
    if (action === 'confirm' && dualActive && hasPendingDisagreementDecisions(comparison, decisions)) {
      setMessage('Please resolve every Disagreement or Uncertain item in the Human Selection column before confirming transcription.');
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
      setActiveDraft(null);
      setDecisions([]);
      setMessage(
        action === 'ask_help'
          ? 'Marked "Pending Verification" — your Caregiver and Doctor can now verify this report.'
          : res?.doctor_approval_status === 'Pending Doctor Approval'
          ? 'Transcription verified and saved! Clinical approval requires Doctor review.'
          : 'Lab report transcription confirmed!'
      );
      onUpdated?.();
    } catch (err) {
      setMessage(err.message);
    }
  }

  const displayReport =
    activeDraft ||
    (unverifiedReport
      ? {
          id: unverifiedReport.id,
          fileName: unverifiedReport.file_name,
          fileUrl: unverifiedReport.file_url,
          verification_status: unverifiedReport.verification_status,
          doctor_approval_status: unverifiedReport.doctor_approval_status,
          biomarkers: filterFetchedBiomarkers(unverifiedReport.biomarkers),
          comparison: unverifiedReport.comparison || null,
        }
      : null);

  useEffect(() => {
    if (!activeDraft && unverifiedReport) {
      setDecisions(buildInitialDecisions(unverifiedReport.comparison, filterFetchedBiomarkers(unverifiedReport.biomarkers)));
    }
  }, [activeDraft, unverifiedReport?.id]);

  function handleDecisionChange(key, nextDecision) {
    setDecisions((prev) => prev.map((d) => (d.key === key ? nextDecision : d)));
  }

  return (
    <div className="clinical-card py-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold">Lab Report Upload &amp; Side-by-Side Verification</h3>
          <p className="text-xs" style={{ color: 'var(--ct-muted)' }}>
            Select a doctor-prescribed test panel (or Auto-Detect), upload PDF/photo slips, and review fetched fields side-by-side
          </p>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--ct-primary)' }}>
          <Sparkles className="w-3.5 h-3.5" />
          ML Panel &amp; Biomarker Extraction
        </span>
      </div>

      <form
        onSubmit={handleExtract}
        className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end p-4 rounded-lg border"
        style={{ backgroundColor: 'var(--ct-band)', borderColor: 'var(--ct-border)' }}
      >
        <div>
          <label className="block text-xs font-semibold mb-1">Prescribed Test Panel</label>
          <select
            value={prescribedTest}
            onChange={(e) => setPrescribedTest(e.target.value)}
            className="w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold"
            style={{ borderColor: 'var(--ct-border)' }}
          >
            <option value="">Auto-Detect from Report (ML)</option>
            {CLINICAL_PANELS.map((panel) => (
              <option key={panel} value={panel}>
                {panel}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold mb-1">Upload Lab Report (PDF, JPG, or PNG)</label>
          <input
            type="file"
            accept=".pdf,image/*"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white hover:file:bg-slate-800"
            required
          />
        </div>
        <button
          type="submit"
          disabled={extracting}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          {extracting ? 'Extracting with AI...' : 'Upload & Extract'}
        </button>
      </form>

      {extracting && <ExtractionStepsLoader mode="lab" />}

      {message && (
        <div className="border-l-4 border-teal-600 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">
          {message}
        </div>
      )}

      {!displayReport && awaitingDoctorReport && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-950 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0" />
            <span>
              <strong>{awaitingDoctorReport.file_name}</strong> transcription confirmed by {awaitingDoctorReport.human_verified_by || 'you'} — <strong>Pending Doctor Approval</strong>.
            </span>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 font-bold text-[10px]">
            Awaiting Clinician Sign-Off
          </span>
        </div>
      )}

      {/* Side-by-Side Original Lab Slip + Dual-AI Comparison & Verification */}
      {displayReport && (
        <div className="border-t pt-4 space-y-4 ct-section-enter" style={{ borderColor: 'var(--ct-border)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold">Side-by-Side Confirm &amp; Edit: {displayReport.fileName}</span>
                {displayReport.predictedPanel && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
                    Panel: {displayReport.predictedPanel}
                  </span>
                )}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ct-muted)' }}>
                {isDualAiComparisonActive(displayReport.comparison)
                  ? 'Compare Local ML (Result A) and Gemini (Result B) side-by-side against the original report.'
                  : `Showing fetched biomarkers (${displayReport.biomarkers.length} detected). Values below 0.90 confidence are highlighted in amber.`}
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
                onClick={() => speakSummary(displayReport.biomarkers)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold hover:bg-black/5 cursor-pointer"
                style={{ borderColor: 'var(--ct-border)' }}
              >
                <Volume2 className="w-3.5 h-3.5" />
                Read Aloud
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left: Original Slip Proof */}
            <div className="lg:col-span-5 border rounded-lg overflow-hidden bg-slate-50" style={{ borderColor: 'var(--ct-border)' }}>
              <div className="px-3 py-2 border-b text-xs font-bold flex items-center gap-1.5" style={{ borderColor: 'var(--ct-border)', backgroundColor: 'var(--ct-band)' }}>
                <FileText className="w-3.5 h-3.5" />
                Original Lab Slip Proof
              </div>
              <div className="p-2 max-h-72 overflow-auto flex justify-center">
                <ProtectedFileViewer
                  fileUrl={displayReport.fileUrl}
                  fileName={displayReport.fileName}
                  title="Lab Slip"
                  iframeClassName="w-full h-64 rounded"
                  imgClassName="max-w-full rounded"
                />
              </div>
            </div>

            {/* Right: Dual-AI Comparison Table (only when Gemini comparison active) OR Clean Local ML Biomarkers Table */}
            <div className="lg:col-span-7 space-y-3">
              {isDualAiComparisonActive(displayReport.comparison) ? (
                <DualAiComparisonPanel
                  comparison={displayReport.comparison}
                  decisions={decisions}
                  onDecisionChange={handleDecisionChange}
                  roleNotice="Confirming confirms transcription accuracy; clinical approval requires Doctor review."
                />
              ) : displayReport.biomarkers.length === 0 ? (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs font-semibold text-amber-950">
                  No matching biomarker values were fetched for the selected panel. Empty fields are hidden — try switching to &ldquo;Auto-Detect from Report (ML)&rdquo; or upload a clearer photo.
                </div>
              ) : (
                <div className="overflow-x-auto border-y" style={{ borderColor: 'var(--ct-border)' }}>
                  <table className="w-full text-left text-xs">
                    <thead style={{ backgroundColor: 'var(--ct-band)', color: 'var(--ct-muted)' }}>
                      <tr>
                        <th className="px-3 py-2">Biomarker</th>
                        <th className="px-3 py-2">Extracted Value</th>
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2">AI Confidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--ct-border)' }}>
                      {displayReport.biomarkers.map((b, idx) => {
                        const lowConf = b.confidence < 0.9;
                        return (
                          <tr key={b.key} className={lowConf ? 'bg-amber-50/90' : ''}>
                            <td className="px-3 py-2 font-semibold">{b.name}</td>
                            <td className="px-3 py-2">
                              <input
                                type={typeof b.value === 'number' || b.value_type === 'numeric' ? 'number' : 'text'}
                                step="0.1"
                                maxLength={40}
                                value={b.value}
                                onChange={(e) => {
                                  const isNum = typeof b.value === 'number' || b.value_type === 'numeric';
                                  const nextVal = e.target.value;
                                  let parsed = nextVal;
                                  if (isNum) {
                                    parsed = nextVal === '' ? '' : Number.isFinite(Number(nextVal)) ? Number(nextVal) : b.value;
                                  }
                                  if (!activeDraft) {
                                    setActiveDraft({
                                      id: displayReport.id,
                                      fileName: displayReport.fileName,
                                      fileUrl: displayReport.fileUrl,
                                      biomarkers: displayReport.biomarkers.map((x, i) =>
                                        i === idx ? { ...x, value: parsed, confidence: 1.0 } : x
                                      ),
                                    });
                                  } else {
                                    updateDraftValue(idx, e.target.value);
                                  }
                                }}
                                className={`w-28 rounded border px-2 py-1 font-bold ct-mono ${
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
                  onClick={() => handleVerify(displayReport.id, displayReport.biomarkers, displayReport.comparison, 'confirm')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Confirm Transcription
                </button>
                <button
                  type="button"
                  onClick={() => handleVerify(displayReport.id, displayReport.biomarkers, displayReport.comparison, 'ask_help')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4" />
                  Not Sure — Ask Caregiver or Doctor to Verify
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
