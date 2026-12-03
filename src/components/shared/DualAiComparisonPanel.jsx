import { AlertTriangle, CheckCircle2, HelpCircle, ShieldAlert } from 'lucide-react';

const STATUS_STYLES = {
  AGREEMENT: {
    badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    row: '',
    label: 'Agreement',
  },
  DISAGREEMENT: {
    badge: 'bg-rose-100 text-rose-900 border-rose-300',
    row: 'bg-rose-50/70',
    label: 'Disagreement',
  },
  INCOMPLETE: {
    badge: 'bg-amber-100 text-amber-900 border-amber-300',
    row: 'bg-amber-50/70',
    label: 'Incomplete',
  },
  UNCERTAIN: {
    badge: 'bg-orange-100 text-orange-950 border-orange-300',
    row: 'bg-orange-50/70',
    label: 'Uncertain',
  },
};

function hasExtractedValue(entry) {
  return entry != null && entry.value !== null && entry.value !== undefined && entry.value !== '';
}

function formatResultValue(entry) {
  if (!hasExtractedValue(entry)) return 'Missing';
  return `${entry.value}${entry.unit ? ` ${entry.unit}` : ''}`;
}

export function buildInitialDecisions(comparison, biomarkers = []) {
  const items = comparison?.items || [];
  if (items.length === 0) {
    return (biomarkers || []).map((b) => ({
      key: b.key,
      standard_name: b.name || b.key,
      action: b.status === 'unreadable' ? 'unreadable' : b.status === 'not_present' ? 'not_present' : 'accept_ml',
      manual_value: b.value ?? '',
      unit: b.unit || '',
    }));
  }

  return items.map((item) => {
    const existingAction = item.decision?.action;
    if (existingAction && existingAction !== 'pending') {
      return {
        key: item.key,
        standard_name: item.standard_name || item.key,
        action: existingAction,
        manual_value: item.decision.selected_value ?? '',
        unit: item.decision.selected_unit || item.unit || item.local_ml?.unit || item.gemini?.unit || '',
      };
    }

    const mlHas = hasExtractedValue(item.local_ml);
    const gemHas = hasExtractedValue(item.gemini);
    let defaultAction = 'manual';
    let defaultManual = '';

    if (item.comparison_status === 'AGREEMENT' && mlHas) {
      defaultAction = 'accept_ml';
      defaultManual = item.local_ml.value;
    } else if (mlHas && !gemHas) {
      defaultAction = 'accept_ml';
      defaultManual = item.local_ml.value;
    } else if (!mlHas && gemHas) {
      defaultAction = 'accept_gemini';
      defaultManual = item.gemini.value;
    } else if (mlHas) {
      // Leave selection explicit or prefill Local ML numeric string in manual box if disagreement/uncertain
      defaultAction = item.comparison_status === 'DISAGREEMENT' || item.comparison_status === 'UNCERTAIN' ? 'pending' : 'accept_ml';
      defaultManual = item.local_ml.value;
    }

    return {
      key: item.key,
      standard_name: item.standard_name || item.key,
      action: defaultAction,
      manual_value: defaultManual,
      unit: item.unit || item.local_ml?.unit || item.gemini?.unit || '',
    };
  });
}

export function isDualAiComparisonActive(comparison) {
  return Boolean(comparison?.gemini_available && Array.isArray(comparison.items) && comparison.items.length > 0);
}

export function hasPendingDisagreementDecisions(comparison, decisions = []) {
  if (!isDualAiComparisonActive(comparison)) return false;
  return decisions.some((d) => !d.action || d.action === 'pending');
}

export default function DualAiComparisonPanel({
  comparison,
  decisions = [],
  onDecisionChange,
  readOnly = false,
  roleNotice = 'Confirming confirms transcription accuracy; clinical approval requires Doctor review.',
  humanVerifiedInfo = null,
}) {
  if (!isDualAiComparisonActive(comparison)) {
    return null;
  }

  const decisionByKey = Object.fromEntries((decisions || []).map((d) => [d.key, d]));
  const counts = comparison.counts || {};

  return (
    <div className="space-y-3">
      {!comparison.gemini_available && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
          <div>
            <span className="font-bold">Gemini Unavailable — displaying Local ML only; comparison did not run.</span>
            {comparison.gemini_reason ? <span className="ml-1 text-amber-900">({comparison.gemini_reason})</span> : null}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 font-semibold border border-slate-200">
            Total: {counts.total ?? comparison.items.length}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">
            Agreement: {counts.AGREEMENT ?? 0}
          </span>
          {(counts.DISAGREEMENT ?? 0) > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 font-bold border border-rose-200">
              Disagreement: {counts.DISAGREEMENT}
            </span>
          )}
          {(counts.INCOMPLETE ?? 0) > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 font-bold border border-amber-200">
              Incomplete: {counts.INCOMPLETE}
            </span>
          )}
          {(counts.UNCERTAIN ?? 0) > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-900 font-bold border border-orange-200">
              Uncertain: {counts.UNCERTAIN}
            </span>
          )}
        </div>

        {humanVerifiedInfo?.verified_by && (
          <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-900 border border-indigo-200 font-semibold">
            <CheckCircle2 className="w-3 h-3 text-indigo-700" />
            Transcription verified by {humanVerifiedInfo.verified_by}
            {humanVerifiedInfo.verified_role ? ` (${humanVerifiedInfo.verified_role})` : ''}
            {humanVerifiedInfo.doctor_approval_status ? ` · ${humanVerifiedInfo.doctor_approval_status}` : ''}
          </div>
        )}
      </div>

      {roleNotice && (
        <div className="rounded-lg border border-sky-200 bg-sky-50/80 px-3 py-2 text-[11px] font-semibold text-sky-950 flex items-center gap-2">
          <ShieldAlert className="w-3.5 h-3.5 text-sky-700 shrink-0" />
          <span>{roleNotice}</span>
        </div>
      )}

      <div className="overflow-x-auto border rounded-lg" style={{ borderColor: 'var(--ct-border)' }}>
        <table className="w-full text-left text-xs">
          <thead style={{ backgroundColor: 'var(--ct-band)', color: 'var(--ct-muted)' }}>
            <tr>
              <th className="px-3 py-2">Biomarker</th>
              <th className="px-3 py-2">Local ML (Result A)</th>
              <th className="px-3 py-2">Gemini (Result B)</th>
              <th className="px-3 py-2">Comparison</th>
              {!readOnly && <th className="px-3 py-2">Human Selection</th>}
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: 'var(--ct-border)' }}>
            {comparison.items.map((item) => {
              const style = STATUS_STYLES[item.comparison_status] || STATUS_STYLES.UNCERTAIN;
              const current = decisionByKey[item.key] || {
                key: item.key,
                standard_name: item.standard_name || item.key,
                action: 'pending',
                manual_value: '',
                unit: item.unit || '',
              };
              const mlReady = hasExtractedValue(item.local_ml);
              const gemReady = comparison.gemini_available && hasExtractedValue(item.gemini);

              return (
                <tr key={item.key} className={style.row}>
                  <td className="px-3 py-2 align-top">
                    <div className="font-bold text-slate-900">{item.standard_name || item.key}</div>
                    {item.reference_range && (
                      <div className="text-[10px] text-slate-500">Ref: {item.reference_range}</div>
                    )}
                    {item.conversion_applied && (
                      <div className="text-[10px] text-teal-800 font-semibold">{item.conversion_applied}</div>
                    )}
                    {item.duplicate_detected && (
                      <div className="text-[10px] text-orange-800 font-semibold">Duplicate readings detected</div>
                    )}
                    {item.unknown_term && (
                      <div className="text-[10px] text-orange-800 font-semibold">Unmapped lab term</div>
                    )}
                  </td>
                  <td className="px-3 py-2 align-top ct-mono font-semibold text-slate-900">
                    {formatResultValue(item.local_ml)}
                    {item.local_ml?.original_name && (
                      <div className="text-[10px] font-sans text-slate-500 font-normal">
                        {item.local_ml.original_name}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 align-top ct-mono font-semibold text-slate-900">
                    {comparison.gemini_available ? formatResultValue(item.gemini) : 'Unavailable'}
                    {comparison.gemini_available && item.gemini?.original_name && (
                      <div className="text-[10px] font-sans text-slate-500 font-normal">
                        {item.gemini.original_name}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${style.badge}`}>
                      {item.comparison_status === 'AGREEMENT' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : item.comparison_status === 'INCOMPLETE' ? (
                        <HelpCircle className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      {style.label}
                    </span>
                    {item.reason && (
                      <div className="text-[10px] text-slate-600 mt-1 max-w-xs">{item.reason}</div>
                    )}
                    {readOnly && item.decision?.action && item.decision.action !== 'pending' && (
                      <div className="text-[10px] text-indigo-800 font-semibold mt-1">
                        Selected: {item.decision.selected_value ?? item.decision.action}
                        {item.decision.selected_unit ? ` ${item.decision.selected_unit}` : ''}
                      </div>
                    )}
                  </td>
                  {!readOnly && (
                    <td className="px-3 py-2 align-top space-y-1.5 min-w-[190px]">
                      <select
                        aria-label={`Select resolution for ${item.standard_name || item.key}`}
                        value={current.action || 'pending'}
                        onChange={(e) => {
                          const nextAction = e.target.value;
                          const nextVal =
                            nextAction === 'accept_ml'
                              ? item.local_ml?.value ?? ''
                              : nextAction === 'accept_gemini'
                              ? item.gemini?.value ?? ''
                              : current.manual_value;
                          const nextUnit =
                            nextAction === 'accept_ml'
                              ? item.local_ml?.unit || item.unit || ''
                              : nextAction === 'accept_gemini'
                              ? item.gemini?.unit || item.unit || ''
                              : current.unit || item.unit || '';
                          onDecisionChange?.(item.key, {
                            ...current,
                            action: nextAction,
                            manual_value: nextVal,
                            unit: nextUnit,
                          });
                        }}
                        className={`w-full rounded border px-2 py-1 text-xs font-semibold ${
                          current.action === 'pending'
                            ? 'border-rose-400 bg-rose-50 text-rose-950'
                            : 'border-slate-300 bg-white text-slate-900'
                        }`}
                      >
                        {current.action === 'pending' && <option value="pending">-- Select Verification Action --</option>}
                        {mlReady && (
                          <option value="accept_ml">
                            Accept Local ML ({item.local_ml.value} {item.local_ml.unit || ''})
                          </option>
                        )}
                        {gemReady && (
                          <option value="accept_gemini">
                            Accept Gemini ({item.gemini.value} {item.gemini.unit || ''})
                          </option>
                        )}
                        <option value="manual">Manual Edit</option>
                        <option value="unreadable">Mark Unreadable</option>
                        <option value="not_present">Mark Not Present</option>
                      </select>

                      {current.action === 'manual' && (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            placeholder="Exact value"
                            value={current.manual_value ?? ''}
                            onChange={(e) =>
                              onDecisionChange?.(item.key, {
                                ...current,
                                action: 'manual',
                                manual_value: e.target.value,
                              })
                            }
                            className="w-24 rounded border border-indigo-400 bg-white px-2 py-1 text-xs font-bold ct-mono"
                          />
                          <input
                            type="text"
                            placeholder="Unit"
                            value={current.unit ?? ''}
                            onChange={(e) =>
                              onDecisionChange?.(item.key, {
                                ...current,
                                action: 'manual',
                                unit: e.target.value,
                              })
                            }
                            className="w-16 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                          />
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
