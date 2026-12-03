import { useState } from 'react';
import {
  FileSignature,
  Upload,
  Volume2,
  CheckCircle2,
  HelpCircle,
  AlertTriangle,
  Plus,
  FileText,
} from 'lucide-react';
import { apiRequest } from '../../api.js';
import { ExtractionStepsLoader } from '../shared/ClinicalLoader.jsx';
import ProtectedFileViewer from '../shared/ProtectedFileViewer.jsx';

export default function PrescriptionUploadCard({ patientId, prescriptions = [], onUpdated }) {
  const [file, setFile] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [activeDraft, setActiveDraft] = useState(null);
  const [voiceLang, setVoiceLang] = useState('EN');
  const [message, setMessage] = useState('');

  const pendingRx = prescriptions.find((r) => r.verification_status !== 'Verified');

  async function handleExtract(e) {
    e.preventDefault();
    if (!file) {
      setMessage('Please select a handwritten or printed prescription photo/PDF.');
      return;
    }
    setExtracting(true);
    setMessage('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiRequest(`/patient/${patientId}/prescriptions/extract`, {
        method: 'POST',
        body: formData,
      });
      setActiveDraft({
        id: res.rxId,
        fileName: res.fileName,
        fileUrl: res.fileUrl,
        medications: res.medications,
      });
      setFile(null);
      setMessage('Prescription scanned! Review amber-highlighted handwritten items before confirming.');
      onUpdated?.();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setExtracting(false);
    }
  }

  function updateMed(idx, field, val) {
    setActiveDraft((prev) => {
      if (!prev) return prev;
      const copy = [...prev.medications];
      copy[idx] = { ...copy[idx], [field]: val, confidence: 1.0 };
      return { ...prev, medications: copy };
    });
  }

  function addRow() {
    setActiveDraft((prev) =>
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

  function speakPrescription(meds) {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const first = meds[0];
    const scripts = {
      EN: `Your prescription lists ${meds.length} medicine(s). First: ${first?.medicine} ${first?.dosage}, schedule ${first?.frequency}. Check amber highlighted entries carefully or ask your doctor to verify.`,
      KN: `ನಿಮ್ಮ ಪ್ರಿಸ್ಕ್ರಿಪ್ಷನ್‌ನಲ್ಲಿ ${meds.length} ಔಷಧಿಗಳಿವೆ: ${first?.medicine} ${first?.dosage}, ವೇಳಾಪಟ್ಟಿ ${first?.frequency}. ಹಳದಿ ಬಣ್ಣದಲ್ಲಿರುವುದನ್ನು ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ.`,
      HI: `आपकी पर्ची में ${meds.length} दवाइयां हैं: ${first?.medicine} ${first?.dosage}, समय ${first?.frequency}। पीले रंग में दिखाए गए नाम की जांच करें या डॉक्टर से पूछें।`,
    };
    const utter = new SpeechSynthesisUtterance(scripts[voiceLang] || scripts.EN);
    utter.lang = voiceLang === 'KN' ? 'kn-IN' : voiceLang === 'HI' ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(utter);
  }

  async function handleVerify(rxId, medications, action) {
    setMessage('');
    await apiRequest(`/patient/prescriptions/${rxId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ action, medications }),
    });
    setActiveDraft(null);
    setMessage(
      action === 'ask_help'
        ? 'Handwritten prescription flagged as "Pending Verification" for your Caregiver or Doctor.'
        : 'Prescription verified & medicines added to your active Doctor Instructions checklist!'
    );
    onUpdated?.();
  }

  const displayRx =
    activeDraft ||
    (pendingRx
      ? {
          id: pendingRx.id,
          fileName: pendingRx.file_name,
          fileUrl: pendingRx.file_url,
          medications: pendingRx.medications,
        }
      : null);

  return (
    <div className="clinical-card py-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold flex items-center gap-2">
            <FileSignature className="w-5 h-5" style={{ color: 'var(--ct-primary)' }} />
            Handwritten Prescription Upload &amp; Medicine Reader
          </h3>
          <p className="text-xs" style={{ color: 'var(--ct-muted)' }}>
            Upload handwritten or printed prescriptions (photo/PDF) to extract medicines, dosage &amp; schedule
          </p>
        </div>
      </div>

      <form
        onSubmit={handleExtract}
        className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end p-4 rounded-lg border"
        style={{ backgroundColor: 'var(--ct-band)', borderColor: 'var(--ct-border)' }}
      >
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold mb-1">Upload Handwritten Prescription (Photo JPG/PNG or PDF)</label>
          <input
            type="file"
            accept=".pdf,image/*"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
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
          {extracting ? 'Reading Handwriting...' : 'Scan Prescription'}
        </button>
      </form>

      {extracting && <ExtractionStepsLoader mode="rx" />}

      {message && (
        <div className="border-l-4 border-teal-600 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">
          {message}
        </div>
      )}

      {displayRx && (
        <div className="border-t pt-4 space-y-4 ct-section-enter" style={{ borderColor: 'var(--ct-border)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold">Verify Handwritten Medicines: {displayRx.fileName}</div>
              <div className="text-[11px]" style={{ color: 'var(--ct-muted)' }}>
                Handwritten prescriptions below 0.90 OCR clarity are highlighted in amber. Confirm or ask your doctor to verify.
              </div>
            </div>
            <div className="flex items-center gap-2">
              {['EN', 'KN', 'HI'].map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setVoiceLang(lang)}
                  className="px-2 py-0.5 text-[11px] font-bold border-b-2 cursor-pointer"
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
                onClick={() => speakPrescription(displayRx.medications)}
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
                Original Prescription
              </div>
              <div className="p-2 max-h-72 overflow-auto flex justify-center">
                <ProtectedFileViewer
                  fileUrl={displayRx.fileUrl}
                  fileName={displayRx.fileName}
                  title="Prescription"
                  iframeClassName="w-full h-64 rounded"
                  imgClassName="max-w-full rounded"
                />
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3">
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
                      const ensureDraft = (field, val) => {
                        if (!activeDraft) {
                          setActiveDraft({
                            id: displayRx.id,
                            fileName: displayRx.fileName,
                            fileUrl: displayRx.fileUrl,
                            medications: displayRx.medications.map((x, i) =>
                              i === idx ? { ...x, [field]: val, confidence: 1.0 } : x
                            ),
                          });
                        } else {
                          updateMed(idx, field, val);
                        }
                      };
                      return (
                        <tr key={idx} className={low ? 'bg-amber-50/90' : ''}>
                          <td className="px-2.5 py-2">
                            <input
                              type="text"
                              value={m.medicine}
                              onChange={(e) => ensureDraft('medicine', e.target.value)}
                              className="w-32 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                            />
                          </td>
                          <td className="px-2.5 py-2">
                            <input
                              type="text"
                              value={m.dosage}
                              onChange={(e) => ensureDraft('dosage', e.target.value)}
                              className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-xs ct-mono"
                            />
                          </td>
                          <td className="px-2.5 py-2">
                            <input
                              type="text"
                              value={m.frequency}
                              onChange={(e) => ensureDraft('frequency', e.target.value)}
                              className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-xs ct-mono"
                            />
                          </td>
                          <td className="px-2.5 py-2">
                            <input
                              type="text"
                              value={m.duration}
                              onChange={(e) => ensureDraft('duration', e.target.value)}
                              className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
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
                {activeDraft && (
                  <button
                    type="button"
                    onClick={addRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold hover:bg-black/5 cursor-pointer"
                    style={{ borderColor: 'var(--ct-border)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Medicine
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleVerify(displayRx.id, displayRx.medications, 'confirm')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Confirm &amp; Add to Checklist
                </button>
                <button
                  type="button"
                  onClick={() => handleVerify(displayRx.id, displayRx.medications, 'ask_help')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4" />
                  Not Sure — Ask Doctor to Verify
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
