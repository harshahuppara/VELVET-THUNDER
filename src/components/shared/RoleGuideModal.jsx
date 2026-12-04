import { useState } from 'react';
import { X, ChevronRight, ChevronLeft, Volume2, BookOpen, CheckCircle2 } from 'lucide-react';

const GUIDES = {
  patient: {
    multilingual: true,
    EN: {
      heading: 'Welcome to Your Patient Portal',
      sub: '4 quick steps to upload reports, track home vitals, and stay in control of your data.',
      steps: [
        {
          title: '1. Upload Lab Reports & Verify Side-by-Side',
          body: 'Go to "Lab Reports & AI" to upload a lab PDF or slip photo. Compare the original slip on the left with extracted numbers on the right. Values below 0.90 confidence highlight in amber—tap "Read Aloud" or "Not Sure — Ask Caregiver or Doctor to Verify" anytime.',
        },
        {
          title: '2. Log 15-Second Home Vitals',
          body: 'Record Blood Pressure, Fasting Sugar, and whether you took your medicine. Your 7-entry dose streak updates automatically, and critical readings trigger an immediate safety alert.',
        },
        {
          title: '3. Simplified vs. Detailed Status & Visit Prep',
          body: 'Switch anytime between the calm traffic-light summary and the full ICMR biomarker table. Check "Before Visit & Consent" for 3 AI-tailored questions to ask your doctor in English, Kannada, or Hindi.',
        },
        {
          title: '4. Full Control Over Sharing & Consent',
          body: 'Toggle Caregiver sharing or Doctor clinical access on/off anytime, and explicitly approve or decline any specialist transfer request. Hospital Admins are blocked from viewing your medical data.',
        },
      ],
    },
    KN: {
      heading: 'ನಿಮ್ಮ ರೋಗಿ ಪೋರ್ಟಲ್‌ಗೆ ಸ್ವಾಗತ',
      sub: 'ಲ್ಯಾಬ್ ವರದಿಗಳು, ಮನೆಯ ಆರೋಗ್ಯ ದಾಖಲೆ ಮತ್ತು ಸಮ್ಮತಿ ನಿಯಂತ್ರಣಕ್ಕಾಗಿ 4 ಸರಳ ಹಂತಗಳು.',
      steps: [
        {
          title: '1. ಲ್ಯಾಬ್ ವರದಿ ಅಪ್‌ಲೋಡ್ ಮತ್ತು ಪರಿಶೀಲನೆ',
          body: 'ಲ್ಯಾಬ್ PDF ಅಥವಾ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ಎಡಭಾಗದಲ್ಲಿ ಮೂಲ ವರದಿ ಮತ್ತು ಬಲಭಾಗದಲ್ಲಿ AI ತೆಗೆದ ಮೌಲ್ಯಗಳನ್ನು ಹೋಲಿಸಿ. ಹಳದಿ ಬಣ್ಣದ ಮೌಲ್ಯಗಳಿಗೆ "Read Aloud" ಅಥವಾ "Not Sure" ಆಯ್ಕೆ ಬಳಸಿ.',
        },
        {
          title: '2. 15-ಸೆಕೆಂಡ್ ಮನೆಯ ವೈಟಲ್ಸ್ ದಾಖಲೆ',
          body: 'BP, ಉಪವಾಸ ಸಕ್ಕರೆ ಮತ್ತು ಔಷಧಿ ಸೇವನೆ ದಾಖಲಿಸಿ. ಗಂಭೀರ ಮೌಲ್ಯಗಳು ತಕ್ಷಣ ಎಚ್ಚರಿಕೆ ನೀಡುತ್ತವೆ.',
        },
        {
          title: '3. ಸರಳ ಸಾರಾಂಶ ಮತ್ತು ಭೇಟಿ ಸಿದ್ಧತೆ',
          body: 'ಸರಳ ಸ್ಥಿತಿ ಕಾರ್ಡ್ ಅಥವಾ ವಿವರವಾದ ICMR ಪಟ್ಟಿಯನ್ನು ನೋಡಿ. ವೈದ್ಯರನ್ನು ಕೇಳಲು 3 ಪ್ರಶ್ನೆಗಳನ್ನು ಕನ್ನಡ, ಇಂಗ್ಲಿಷ್ ಅಥವಾ ಹಿಂದಿಯಲ್ಲಿ ಪಡೆಯಿರಿ.',
        },
        {
          title: '4. ಹಂಚಿಕೆ ಮತ್ತು ಸಮ್ಮತಿ ನಿಯಂತ್ರಣ',
          body: 'ಕೇರ್‌ಗಿವರ್ ಮತ್ತು ವೈದ್ಯರ ಪ್ರವೇಶವನ್ನು ನೀವು ಯಾವಾಗ ಬೇಕಾದರೂ ಆನ್/ಆಫ್ ಮಾಡಬಹುದು.',
        },
      ],
    },
    HI: {
      heading: 'आपके पेशेंट पोर्टल में स्वागत है',
      sub: 'लैब रिपोर्ट अपलोड करने, होम वाइटल्स ट्रैक करने और डेटा कंट्रोल रखने के 4 आसान चरण।',
      steps: [
        {
          title: '1. लैब रिपोर्ट अपलोड और साइड-बाय-साइड जांच',
          body: 'लैब PDF या फोटो अपलोड करें। बाईं ओर असली रिपोर्ट और दाईं ओर निकाले गए मान देखें। पीले (Amber) मान के लिए "Read Aloud" या "Not Sure" का उपयोग करें।',
        },
        {
          title: '2. 15-सेकंड होम वाइटल्स लॉग',
          body: 'ब्लड प्रेशर, फास्टिंग शुगर और दवा की जानकारी दर्ज करें। गंभीर मान आने पर तुरंत अलर्ट दिखेगा।',
        },
        {
          title: '3. सरल सारांश और डॉक्टर विज़िट तैयारी',
          body: 'आसान ट्रैफिक-लाइट कार्ड या पूरी ICMR टेबल देखें और डॉक्टर से पूछने के 3 सवाल हिंदी, कन्नड़ या अंग्रेजी में पाएं।',
        },
        {
          title: '4. शेयरिंग और कंसेंट कंट्रोल',
          body: 'केयरगिवर और डॉक्टर की एक्सेस को कभी भी चालू/बंद करें और स्पेशलिस्ट ट्रांसफर को अपनी मंजूरी दें।',
        },
      ],
    },
  },
  caregiver: {
    multilingual: true,
    EN: {
      heading: 'Welcome to Caregiver View',
      sub: '4 steps to support and coordinate care with active patient consent.',
      steps: [
        {
          title: '1. Consent-Gated Family Access',
          body: 'You can view health records, labs, and instructions only while the patient keeps Caregiver Sharing enabled. If revoked, clinical access locks immediately.',
        },
        {
          title: '2. Assisted Lab Upload & Verification',
          body: 'Upload printed lab slips on behalf of elderly or low-literacy relatives and edit/confirm any amber low-confidence values.',
        },
        {
          title: '3. Track Doctor Instructions & Test Prep',
          body: 'Mark medication, home monitoring, and fasting test-prep reminders complete alongside the patient.',
        },
        {
          title: '4. Overdue OPD Escalation & Visit Questions',
          body: 'Watch for overdue follow-up alerts and use "Take Action" to reschedule missed OPD visits early, backed by shared clinic questions.',
        },
      ],
    },
    KN: {
      heading: 'ಕೇರ್‌ಗಿವರ್ ವೀಕ್ಷಣೆಗೆ ಸ್ವಾಗತ',
      sub: 'ರೋಗಿಯ ಸಮ್ಮತಿಯೊಂದಿಗೆ ಆರೈಕೆ ಸಂಯೋಜಿಸಲು 4 ಹಂತಗಳು.',
      steps: [
        {
          title: '1. ಸಮ್ಮತಿ ಆಧಾರಿತ ಕುಟುಂಬ ಪ್ರವೇಶ',
          body: 'ರೋಗಿಯು ಹಂಚಿಕೆ ಅನುಮತಿ ನೀಡಿದಾಗ ಮಾತ್ರ ಆರೋಗ್ಯ ವರದಿಗಳು ಕಾಣಿಸುತ್ತವೆ.',
        },
        {
          title: '2. ಸಹಾಯಕ ಲ್ಯಾಬ್ ಅಪ್‌ಲೋಡ್ ಮತ್ತು ದೃಢೀಕರಣ',
          body: 'ಹಿರಿಯ ರೋಗಿಗಳ ಪರವಾಗಿ ಲ್ಯಾಬ್ ಸ್ಲಿಪ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಮತ್ತು ಬಾಕಿ ಇರುವ ಮೌಲ್ಯಗಳನ್ನು ದೃಢೀಕರಿಸಿ.',
        },
        {
          title: '3. ವೈದ್ಯರ ಸೂಚನೆಗಳು ಮತ್ತು ಪರೀಕ್ಷಾ ಸಿದ್ಧತೆ',
          body: 'ಔಷಧಿ ಮತ್ತು ಉಪವಾಸ ಪರೀಕ್ಷಾ ಸಿದ್ಧತಾ ಪಟ್ಟಿಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.',
        },
        {
          title: '4. ವಿಳಂಬವಾದ OPD ಭೇಟಿ ಎಚ್ಚರಿಕೆ',
          body: 'ತಪ್ಪಿದ OPD ಭೇಟಿಗಳನ್ನು "Take Action" ಮೂಲಕ ಮರುಹೊಂದಿಸಿ.',
        },
      ],
    },
    HI: {
      heading: 'केयरगिवर व्यू में स्वागत है',
      sub: 'मरीज़ की सहमति से देखभाल समन्वय के 4 आसान चरण।',
      steps: [
        {
          title: '1. सहमति-आधारित फैमिली एक्सेस',
          body: 'मरीज़ द्वारा शेयरिंग चालू रखने पर ही आप मेडिकल रिकॉर्ड और निर्देश देख सकते हैं।',
        },
        {
          title: '2. असिस्टेड लैब अपलोड और वेरिफिकेशन',
          body: 'बुजुर्ग या कम-साक्षर मरीज़ों की ओर से लैब रिपोर्ट अपलोड करें और पेंडिंग मान कन्फर्म करें।',
        },
        {
          title: '3. डॉक्टर के निर्देश और टेस्ट तैयारी',
          body: 'दवाइयों और फास्टिंग टेस्ट की तैयारी चेकलिस्ट को साथ मिलकर पूरा करें।',
        },
        {
          title: '4. ओवरड्यू OPD फॉलो-अप एस्केलेशन',
          body: 'छूटी हुई OPD विज़िट पर "Take Action" से तुरंत नई तारीख शेड्यूल करें।',
        },
      ],
    },
  },
  doctor: {
    multilingual: false,
    EN: {
      heading: 'Clinician Quick-Start Guide',
      sub: 'Exception-driven OPD workflow aligned with ICMR / MoHFW targets.',
      steps: [
        {
          title: '1. Exception-Only Triage Queue',
          body: 'Stable patients stay quiet. Filter your assigned roster by All, Rising, Abnormal, or Overdue—including critical home vital alerts.',
        },
        {
          title: '2. 15-Second Pre-Consult Brief & Verification',
          body: 'Review the triggered ICMR rule, 3-line summary, trend graph, and original lab proof. Confirm official diagnoses for Unknown Diagnosis patients, verify pending slips, or click "Print Clinical Brief".',
        },
        {
          title: '3. 1-Click Next Actions & Tier 2 Overrides',
          body: 'Push preset follow-up instructions directly to Patient & Caregiver portals, or customize patient-specific Tier 2 targets (e.g., Elderly/CKD) while preserving Tier 1 ICMR baselines in audit logs.',
        },
        {
          title: '4. Consented Specialist Transfers',
          body: 'Initiate transfers to verified peer specialists with encrypted clinical notes; records transfer only after explicit patient approval.',
        },
      ],
    },
  },
  admin: {
    multilingual: false,
    EN: {
      heading: 'Hospital Admin Governance Guide',
      sub: 'Zero-PHI compliance, clinician credentialing, and AI telemetry.',
      steps: [
        {
          title: '1. Zero-PHI Privacy Boundary',
          body: 'Hospital Admins cannot access patient names, labs, vitals, or uploaded files (enforced on the backend with 403). You see aggregate KPIs and masked patient IDs (P•••56) only.',
        },
        {
          title: '2. Doctor Credential Verification',
          body: 'Review Pending NMC / SMC clinician registrations and Approve, Reject, or Suspend accounts before granting clinical portal access.',
        },
        {
          title: '3. Immutable Audit Log & Compliance',
          body: 'Filter append-only compliance events across clinics: report verifications, Tier 2 rule overrides, consent toggles, and specialist transfers.',
        },
        {
          title: '4. AI Quality & Clinic Inquiries',
          body: 'Monitor Gemini/OCR extraction confidence rates, low-confidence queues, and incoming clinic onboarding inquiries.',
        },
      ],
    },
  },
  project_admin: {
    multilingual: false,
    EN: {
      heading: 'Website / Project Admin Guide',
      sub: 'Global ICMR rules governance, partner clinic onboarding, and system compliance.',
      steps: [
        {
          title: '1. Publish Global Tier 1 ICMR Guidelines',
          body: 'Update universal targets for Diabetes (T2DM), Hypertension, and Lipids and publish new guideline versions (e.g., v3.2) with preserved history.',
        },
        {
          title: '2. Register Partner Clinics',
          body: 'Onboard new clinics and hospitals into the directory from the Project Admin provisioning panel at the bottom of your console.',
        },
        {
          title: '3. Oversee Verification & Audit Compliance',
          body: 'Audit all clinician approvals, Tier 2 overrides, consent changes, and extraction confidence metrics while maintaining Zero-PHI patient privacy.',
        },
        {
          title: '4. Review Clinic Onboarding Inquiries',
          body: 'Respond to partnership and onboarding requests submitted through the public Contact page.',
        },
      ],
    },
  },
};

export default function RoleGuideModal({ open, role, onClose }) {
  const [lang, setLang] = useState('EN');
  const [stepIdx, setStepIdx] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(true);

  if (!open || !role) return null;

  const config = GUIDES[role] || GUIDES.patient;
  const activeLang = config.multilingual && config[lang] ? lang : 'EN';
  const content = config[activeLang];
  const steps = content.steps;
  const currentStep = steps[Math.min(stepIdx, steps.length - 1)];

  function speakCurrent() {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(`${currentStep.title}. ${currentStep.body}`);
    utter.lang = activeLang === 'KN' ? 'kn-IN' : activeLang === 'HI' ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(utter);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4 no-print">
      <div
        className="w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden ct-page-enter"
        style={{ backgroundColor: 'var(--ct-surface)', color: 'var(--ct-ink)', borderColor: 'var(--ct-border)' }}
      >
        {/* Top bar */}
        <div className="ct-hero text-white px-6 py-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <BookOpen className="w-5 h-5 text-teal-200 mt-1 shrink-0" />
            <div>
              <h2 className="text-lg font-bold">{content.heading}</h2>
              <p className="text-xs text-slate-200 mt-0.5">{content.sub}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onClose(dontShowAgain)}
            className="p-1 rounded-lg hover:bg-white/15 text-white cursor-pointer"
            aria-label="Close guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Language & Step Progress */}
        <div className="px-6 pt-4 flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--ct-border)' }}>
          <div className="flex items-center gap-1.5">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStepIdx(idx)}
                className="h-2 rounded-full transition-all cursor-pointer"
                style={{
                  width: idx === stepIdx ? '24px' : '10px',
                  backgroundColor: idx <= stepIdx ? 'var(--ct-primary)' : 'var(--ct-border)',
                }}
                aria-label={`Step ${idx + 1}`}
              />
            ))}
            <span className="text-xs font-bold ct-mono ml-2" style={{ color: 'var(--ct-muted)' }}>
              Step {stepIdx + 1} / {steps.length}
            </span>
          </div>

          {config.multilingual && (
            <div className="flex items-center gap-2">
              {['EN', 'KN', 'HI'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setLang(c)}
                  className="px-2 py-0.5 text-xs font-bold border-b-2 cursor-pointer"
                  style={{
                    borderColor: activeLang === c ? 'var(--ct-primary)' : 'transparent',
                    color: activeLang === c ? 'var(--ct-primary)' : 'var(--ct-muted)',
                  }}
                >
                  {c}
                </button>
              ))}
              <button
                type="button"
                onClick={speakCurrent}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border text-xs font-semibold hover:bg-black/5 cursor-pointer"
                style={{ borderColor: 'var(--ct-border)' }}
              >
                <Volume2 className="w-3.5 h-3.5" />
                Listen
              </button>
            </div>
          )}
        </div>

        {/* Active Step Content */}
        <div className="p-6 space-y-4 ct-section-enter" key={`${role}-${activeLang}-${stepIdx}`}>
          <div className="border-l-4 pl-4 space-y-2" style={{ borderColor: 'var(--ct-primary)' }}>
            <h3 className="text-base font-bold">{currentStep.title}</h3>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--ct-muted)' }}>
              {currentStep.body}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
            {steps.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStepIdx(idx)}
                className="text-left p-2 rounded-lg border text-[11px] font-semibold transition cursor-pointer"
                style={{
                  borderColor: idx === stepIdx ? 'var(--ct-primary)' : 'var(--ct-border)',
                  backgroundColor: idx === stepIdx ? 'var(--ct-band)' : 'transparent',
                }}
              >
                {s.title.split('.')[0]}. {s.title.split('. ')[1]?.split(' ').slice(0, 2).join(' ')}
              </button>
            ))}
          </div>
        </div>

        {/* Footer Controls */}
        <div
          className="px-6 py-4 border-t flex flex-wrap items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--ct-band)', borderColor: 'var(--ct-border)' }}
        >
          <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--ct-muted)' }}>
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="accent-teal-700"
            />
            Don&apos;t show automatically again
          </label>

          <div className="flex items-center gap-2">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => i - 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold hover:bg-black/5 cursor-pointer"
                style={{ borderColor: 'var(--ct-border)' }}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Back
              </button>
            )}
            {stepIdx < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => i + 1)}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onClose(dontShowAgain)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Start Using Portal
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
