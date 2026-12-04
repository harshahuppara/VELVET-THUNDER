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

  const width = 580;
  const height = compact ? 190 : 230;
  const padL = 44;
  const padR = 26;
  const padT = 24;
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
  const areaPoints =
    points.length > 1
      ? `${getX(0)},${height - padB} ${polyPoints} ${getX(points.length - 1)},${height - padB}`
      : '';
  const targetY = getY(targetVal);

  const latest = points[points.length - 1]?.value;
  const first = points[0]?.value;
  const delta = latest != null && first != null && points.length > 1 ? (latest - first).toFixed(1) : null;

  return (
    <div className="clinical-card py-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-base font-bold">Longitudinal Biomarker Trajectory</h4>
          <p className="text-xs" style={{ color: 'var(--ct-muted)' }}>
            Multi-visit history plotted against ICMR target
            {delta !== null && (
              <span className="ml-2 ct-mono font-bold" style={{ color: Number(delta) <= 0 ? '#059669' : '#d97706' }}>
                ({Number(delta) > 0 ? `+${delta}` : delta} {meta.unit} net change)
              </span>
            )}
          </p>
        </div>
        <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer" style={{ color: 'var(--ct-muted)' }}>
          <input
            type="checkbox"
            checked={showTarget}
            onChange={(e) => setShowTarget(e.target.checked)}
            className="accent-teal-700"
          />
          ICMR Target (<span className="ct-mono">{targetObj?.effective_display || `< ${targetVal}`}</span>)
        </label>
      </div>

      {/* Underline metric tabs */}
      <div className="flex flex-wrap gap-4 border-b text-xs font-bold" style={{ borderColor: 'var(--ct-border)' }}>
        {Object.entries(METRIC_META).map(([key, info]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSelectedMetric(key)}
            className="pb-2 border-b-2 transition cursor-pointer"
            style={{
              borderColor: selectedMetric === key ? 'var(--ct-primary)' : 'transparent',
              color: selectedMetric === key ? 'var(--ct-primary)' : 'var(--ct-muted)',
            }}
          >
            {info.label}
          </button>
        ))}
      </div>

      {points.length === 0 ? (
        <div className="h-36 flex items-center justify-center text-xs border border-dashed rounded-lg" style={{ color: 'var(--ct-muted)', borderColor: 'var(--ct-border)' }}>
          No recorded data points yet for {meta.label}.
        </div>
      ) : (
        <div className="w-full overflow-x-auto ct-section-enter" key={selectedMetric}>
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[380px]">
            <defs>
              <linearGradient id={`area-${selectedMetric}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={meta.color} stopOpacity="0.22" />
                <stop offset="100%" stopColor={meta.color} stopOpacity="0.01" />
              </linearGradient>
            </defs>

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

            {points.length > 1 && <polygon points={areaPoints} fill={`url(#area-${selectedMetric})`} />}

            {points.length > 1 && (
              <polyline
                fill="none"
                stroke={meta.color}
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="ct-trend-line"
                points={polyPoints}
              />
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
                    r="4.8"
                    fill={aboveTarget ? '#f59e0b' : meta.color}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text x={cx} y={cy - 10} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#1e293b">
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
