import { useState } from 'react';

const METRIC_META = {
  hba1c: { label: 'HbA1c (%)', color: '#0d9488', defaultTarget: 7.0, unit: '%', minY: 5.5, maxY: 9.5 },
  fasting_glucose: { label: 'Fasting Glucose', color: '#2563eb', defaultTarget: 130, unit: 'mg/dL', minY: 70, maxY: 200 },
  pp_glucose: { label: 'PP Glucose', color: '#7c3aed', defaultTarget: 180, unit: 'mg/dL', minY: 100, maxY: 240 },
  systolic_bp: { label: 'Systolic BP', color: '#dc2626', defaultTarget: 140, unit: 'mmHg', minY: 100, maxY: 175 },
  ldl: { label: 'LDL Cholesterol', color: '#d97706', defaultTarget: 100, unit: 'mg/dL', minY: 60, maxY: 180 },
};

export default function BiomarkerTrendsChart({ reports = [], vitals = [], targets = [], compact = false }) {
  const [selectedMetric, setSelectedMetric] = useState('hba1c');
  const [showTarget, setShowTarget] = useState(true);

  const meta = METRIC_META[selectedMetric];
  const targetObj = targets.find((t) => t.parameter_key === selectedMetric);
  const targetVal = targetObj?.effective_max ?? meta.defaultTarget;

  let points = [];
  if (selectedMetric === 'systolic_bp') {
    points = vitals
      .filter((v) => v.systolic_bp != null)
      .map((v) => ({
        date: v.log_date,
        label: v.log_date.slice(5),
        value: Number(v.systolic_bp),
      }));
  } else {
    points = reports
      .map((r) => {
        const b = r.biomarkers?.find((x) => x.key === selectedMetric);
        return b ? { date: r.report_date, label: r.report_date.slice(5), value: Number(b.value) } : null;
      })
      .filter(Boolean);
  }

  const width = 560;
  const height = compact ? 180 : 220;
  const padL = 44;
  const padR = 24;
  const padT = 22;
  const padB = 34;

  const vals = points.map((p) => p.value);
  const minVal = Math.min(meta.minY, ...vals, targetVal - 5);
  const maxVal = Math.max(meta.maxY, ...vals, targetVal + 5);
  const span = Math.max(1, maxVal - minVal);

  const getX = (idx) => {
    if (points.length <= 1) return padL + (width - padL - padR) / 2;
    return padL + (idx / (points.length - 1)) * (width - padL - padR);
  };
  const getY = (val) => padT + ((maxVal - val) / span) * (height - padT - padB);

  const polyPoints = points.map((p, i) => `${getX(i)},${getY(p.value)}`).join(' ');
  const targetY = getY(targetVal);

  return (
    <div className="clinical-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h4 className="text-sm font-bold text-slate-800">Longitudinal Trend Graphs</h4>
          <p className="text-xs text-slate-500">Multi-visit trajectory plotted against official ICMR targets</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showTarget}
              onChange={(e) => setShowTarget(e.target.checked)}
              className="accent-teal-600"
            />
            ICMR Target ({targetObj?.effective_display || `< ${targetVal}`})
          </label>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-3">
        {Object.entries(METRIC_META).map(([key, info]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSelectedMetric(key)}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold transition ${
              selectedMetric === key
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {info.label}
          </button>
        ))}
      </div>

      {points.length === 0 ? (
        <div className="h-36 flex items-center justify-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
          No recorded data points yet for {meta.label}.
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[380px]">
            {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
              const y = padT + t * (height - padT - padB);
              const val = (maxVal - t * span).toFixed(selectedMetric === 'hba1c' ? 1 : 0);
              return (
                <g key={idx}>
                  <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeWidth="1" />
                  <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                    {val}
                  </text>
                </g>
              );
            })}

            {showTarget && (
              <g>
                <line
                  x1={padL}
                  y1={targetY}
                  x2={width - padR}
                  y2={targetY}
                  stroke="#059669"
                  strokeWidth="1.5"
                  strokeDasharray="5 4"
                />
                <text x={width - padR} y={targetY - 5} textAnchor="end" fontSize="10" fontWeight="bold" fill="#059669">
                  Target: {targetVal} {meta.unit}
                </text>
              </g>
            )}

            {points.length > 1 && (
              <polyline fill="none" stroke={meta.color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={polyPoints} />
            )}

            {points.map((p, idx) => {
              const cx = getX(idx);
              const cy = getY(p.value);
              const aboveTarget = p.value > targetVal;
              return (
                <g key={`${p.date}-${idx}`}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r="4.5"
                    fill={aboveTarget ? '#f59e0b' : meta.color}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text x={cx} y={cy - 9} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#1e293b">
                    {p.value}
                  </text>
                  <text x={cx} y={height - 10} textAnchor="middle" fontSize="10" fill="#64748b">
                    {p.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
