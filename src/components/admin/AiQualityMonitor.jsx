import { useState, useEffect } from 'react';
import { Sparkles, Building2, Users, RefreshCw, BrainCircuit } from 'lucide-react';
import { apiRequest } from '../../api.js';

export default function AiQualityMonitor({ overview }) {
  const [distill, setDistill] = useState(null);
  const [retraining, setRetraining] = useState(false);
  const [distillMsg, setDistillMsg] = useState('');

  async function loadDistillation() {
    try {
      const res = await apiRequest('/admin/distillation');
      setDistill(res);
    } catch {
      // ignore optional telemetry fetch failure
    }
  }

  useEffect(() => {
    loadDistillation();
  }, []);

  async function handleRetrainNow() {
    setRetraining(true);
    setDistillMsg('');
    try {
      const res = await apiRequest('/admin/distillation/retrain', { method: 'POST' });
      if (res.telemetry) setDistill(res.telemetry);
      setDistillMsg(
        res.ok
          ? `Student ML retrained (${res.metrics?.total_distilled_documents || 0} Gemini distilled docs · Line GBDT Acc ${(Number(res.metrics?.line_gbdt_accuracy || 0) * 100).toFixed(2)}%).`
          : `Retrain warning: ${res.error || res.reason || 'failed'}`
      );
    } catch (err) {
      setDistillMsg(err.message);
    } finally {
      setRetraining(false);
    }
  }

  if (!overview) return null;
  const { kpis, confidenceTrend = [], rolesSummary = [], clinics = [] } = overview;

  const pct = Number(kpis.avgConfidence || 0);
  const radius = 40;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ - (pct / 100) * circ;
  const totalReports = Math.max(1, kpis.labReportsProcessed);
  const highPct = Math.round((kpis.highConfCount / totalReports) * 100);
  const lowPct = Math.round((kpis.lowConfCount / totalReports) * 100);

  return (
    <div className="space-y-8">
      <div className="clinical-card py-5 space-y-5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4" style={{ color: 'var(--ct-primary)' }} />
          <div>
            <h3 className="text-base font-bold">4. System &amp; AI Quality Monitoring</h3>
            <p className="text-xs" style={{ color: 'var(--ct-muted)' }}>
              Gemini extraction confidence rates, low-confidence flags &amp; pending queues
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* SVG Circular Gauge */}
          <div className="md:col-span-3 flex flex-col items-center justify-center py-2">
            <svg viewBox="0 0 100 100" className="w-28 h-28">
              <circle cx="50" cy="50" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="9" />
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke="#0d9488"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 50 50)"
              />
              <text x="50" y="54" textAnchor="middle" fontSize="16" fontWeight="bold" fill="#0f172a">
                {pct}%
              </text>
            </svg>
            <div className="text-xs font-semibold mt-1" style={{ color: 'var(--ct-muted)' }}>
              Avg Extraction Confidence
            </div>
          </div>

          {/* Visual Horizontal Distribution Bars */}
          <div className="md:col-span-5 space-y-3 text-xs border-l pl-5" style={{ borderColor: 'var(--ct-border)' }}>
            <div>
              <div className="flex justify-between mb-1">
                <span>High Confidence (≥ 0.90)</span>
                <span className="ct-mono font-bold text-emerald-700">{kpis.highConfCount} ({highPct}%)</span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${highPct}%` }} />
              </div>
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span>Low Confidence (&lt; 0.90)</span>
                <span className="ct-mono font-bold text-amber-700">{kpis.lowConfCount} ({lowPct}%)</span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div className="h-full bg-amber-500 rounded-full" style={{ width: `${lowPct}%` }} />
              </div>
            </div>

            <div className="flex justify-between pt-2 border-t text-xs" style={{ borderColor: 'var(--ct-border)' }}>
              <span style={{ color: 'var(--ct-muted)' }}>Total Lab Reports Processed</span>
              <span className="ct-mono font-bold">{kpis.labReportsProcessed}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-rose-700 font-semibold">Pending Verification Queue</span>
              <span className="ct-mono font-bold text-rose-700">{kpis.pendingVerifications}</span>
            </div>
          </div>

          {/* Trend Sparkline */}
          <div className="md:col-span-4 border-l pl-5" style={{ borderColor: 'var(--ct-border)' }}>
            <div className="text-xs font-bold mb-2">Confidence Trend</div>
            <svg viewBox="0 0 240 100" className="w-full h-24">
              {[80, 90, 100].map((v, i) => (
                <line key={v} x1="25" y1={80 - i * 32} x2="225" y2={80 - i * 32} stroke="#e2e8f0" strokeWidth="1" />
              ))}
              {confidenceTrend.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#059669"
                  strokeWidth="2.5"
                  className="ct-trend-line"
                  points={confidenceTrend
                    .map((pt, idx) => {
                      const x = 32 + idx * 45;
                      const y = 80 - ((pt.score - 80) / 20) * 64;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
              )}
              {confidenceTrend.map((pt, idx) => {
                const x = 32 + idx * 45;
                const y = 80 - ((pt.score - 80) / 20) * 64;
                return (
                  <g key={pt.month}>
                    <circle cx={x} cy={y} r="3.5" fill="#059669" />
                    <text x={x} y={96} textAnchor="middle" fontSize="9" fill="#64748b">
                      {pt.month}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* Teacher -> Student Self-Training Telemetry */}
      <div className="clinical-card py-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BrainCircuit className="w-4 h-4" style={{ color: 'var(--ct-primary)' }} />
            <div>
              <h3 className="text-base font-bold">Gemini Teacher -&gt; Local ML Student Self-Training Loop</h3>
              <p className="text-xs" style={{ color: 'var(--ct-muted)' }}>
                Uploads show verified Gemini outputs while silently training local LinearSVC/GBDT &amp; discovering new aliases/drugs (auto-retrains every {distill?.autoThreshold || 5} samples)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRetrainNow}
            disabled={retraining || distill?.retrainingInProgress}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${retraining ? 'animate-spin' : ''}`} />
            {retraining ? 'Retraining Student ML...' : 'Retrain Student ML Now'}
          </button>
        </div>

        {distillMsg && (
          <div className="border-l-4 border-teal-600 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">
            {distillMsg}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div className="p-3 rounded-xl border" style={{ backgroundColor: 'var(--ct-band)', borderColor: 'var(--ct-border)' }}>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--ct-muted)' }}>Distilled Docs</div>
            <div className="text-lg font-extrabold ct-mono">{distill?.metrics?.total_distilled_documents ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl border" style={{ backgroundColor: 'var(--ct-band)', borderColor: 'var(--ct-border)' }}>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--ct-muted)' }}>Human Gold Edits</div>
            <div className="text-lg font-extrabold ct-mono text-emerald-700">{distill?.metrics?.human_verified_gold_documents ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl border" style={{ backgroundColor: 'var(--ct-band)', borderColor: 'var(--ct-border)' }}>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--ct-muted)' }}>Student vs Gemini</div>
            <div className="text-lg font-extrabold ct-mono">{distill?.metrics?.avg_student_teacher_agreement_pct ?? 100}%</div>
          </div>
          <div className="p-3 rounded-xl border" style={{ backgroundColor: 'var(--ct-band)', borderColor: 'var(--ct-border)' }}>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--ct-muted)' }}>Queued Since Train</div>
            <div className="text-lg font-extrabold ct-mono text-amber-700">
              {distill?.samplesSinceLastTrain ?? 0} / {distill?.autoThreshold ?? 5}
            </div>
          </div>
          <div className="p-3 rounded-xl border" style={{ backgroundColor: 'var(--ct-band)', borderColor: 'var(--ct-border)' }}>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--ct-muted)' }}>Biomarker Schemas</div>
            <div className="text-lg font-extrabold ct-mono">{distill?.metrics?.total_biomarker_definitions ?? 157}</div>
          </div>
        </div>
      </div>

      <div className="clinical-card py-5 space-y-4">
        <h3 className="text-base font-bold">5. Role-Based Access &amp; Clinic Directory</h3>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 overflow-x-auto border-y" style={{ borderColor: 'var(--ct-border)' }}>
            <div className="py-2 flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--ct-primary)' }}>
              <Users className="w-3.5 h-3.5" />
              Manage User Roles
            </div>
            <table className="w-full text-left text-xs">
              <thead style={{ backgroundColor: 'var(--ct-band)', color: 'var(--ct-muted)' }}>
                <tr>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Description</th>
                  <th className="px-3 py-2">Users</th>
                  <th className="px-3 py-2">Permissions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--ct-border)' }}>
                {rolesSummary.map((r) => (
                  <tr key={r.role}>
                    <td className="px-3 py-2 font-bold">{r.role}</td>
                    <td className="px-3 py-2" style={{ color: 'var(--ct-muted)' }}>{r.description}</td>
                    <td className="px-3 py-2 font-bold ct-mono" style={{ color: 'var(--ct-primary)' }}>{r.users}</td>
                    <td className="px-3 py-2" style={{ color: 'var(--ct-muted)' }}>{r.permissions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-5 border-l pl-5 space-y-2" style={{ borderColor: 'var(--ct-border)' }}>
            <div className="py-1 flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--ct-primary)' }}>
              <Building2 className="w-3.5 h-3.5" />
              Clinic Directory ({clinics.length} Clinics)
            </div>
            <div className="divide-y" style={{ borderColor: 'var(--ct-border)' }}>
              {clinics.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold">{c.name}</div>
                    <div className="text-[11px]" style={{ color: 'var(--ct-muted)' }}>{c.specialty_focus}</div>
                  </div>
                  <span className="ct-mono text-[11px]" style={{ color: 'var(--ct-muted)' }}>{c.city}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
