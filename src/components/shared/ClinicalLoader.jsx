import { useEffect, useState } from 'react';

/**
 * Custom ECG waveform + shimmer skeleton loader for clinical portals.
 */
export default function ClinicalLoader({ message = 'Loading clinical workspace...' }) {
  return (
    <div className="max-w-7xl mx-auto px-4 py-12 space-y-8 ct-page-enter">
      <div className="flex flex-col items-center justify-center py-6 space-y-4">
        <div className="w-40 h-14 flex items-center justify-center">
          <svg viewBox="0 0 180 54" className="w-full h-full" aria-hidden="true">
            <path
              d="M4 28 H46 L58 14 L70 42 L84 6 L98 36 L108 28 H176"
              fill="none"
              stroke="var(--ct-border)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M4 28 H46 L58 14 L70 42 L84 6 L98 36 L108 28 H176"
              fill="none"
              stroke="var(--ct-primary)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="ct-ecg-trace"
            />
          </svg>
        </div>
        <div className="text-sm font-bold ct-heading" style={{ color: 'var(--ct-ink)' }}>
          {message}
        </div>
      </div>

      {/* Editorial skeleton lines */}
      <div className="space-y-4 border-t pt-6" style={{ borderColor: 'var(--ct-border)' }}>
        <div className="h-5 w-1/3 rounded animate-pulse" style={{ backgroundColor: 'var(--ct-band)' }} />
        <div className="h-3 w-2/3 rounded animate-pulse" style={{ backgroundColor: 'var(--ct-band)' }} />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4">
          <div className="h-20 rounded animate-pulse" style={{ backgroundColor: 'var(--ct-band)' }} />
          <div className="h-20 rounded animate-pulse" style={{ backgroundColor: 'var(--ct-band)' }} />
          <div className="h-20 rounded animate-pulse" style={{ backgroundColor: 'var(--ct-band)' }} />
        </div>
      </div>
    </div>
  );
}

/**
 * Multi-step animated progress indicator for lab report & handwritten prescription OCR/AI extraction.
 */
export function ExtractionStepsLoader({ mode = 'lab' }) {
  const [step, setStep] = useState(0);
  const steps =
    mode === 'rx'
      ? [
          'Encrypting & scanning handwritten prescription...',
          'Running OCR & medication schedule recognition...',
          'Checking dosage legibility & confidence flags...',
        ]
      : [
          'Uploading & encrypting lab document...',
          'Extracting biomarkers (HbA1c, Glucose, LDL)...',
          'Scoring OCR clarity against ICMR targets...',
        ];

  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s + 1) % steps.length), 1400);
    return () => clearInterval(id);
  }, [steps.length]);

  return (
    <div
      className="border-l-4 p-4 space-y-2.5 ct-section-enter"
      style={{ borderColor: 'var(--ct-primary)', backgroundColor: 'var(--ct-band)' }}
    >
      <div className="flex items-center justify-between text-xs font-bold">
        <span>{steps[step]}</span>
        <span className="ct-mono" style={{ color: 'var(--ct-primary)' }}>
          Step {step + 1} / {steps.length}
        </span>
      </div>
      <div className="h-1.5 bg-black/10 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{
            width: `${((step + 1) / steps.length) * 100}%`,
            backgroundColor: 'var(--ct-primary)',
          }}
        />
      </div>
    </div>
  );
}
