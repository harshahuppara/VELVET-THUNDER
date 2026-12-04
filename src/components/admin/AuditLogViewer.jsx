import { ShieldCheck } from 'lucide-react';

const EVENT_TYPES = [
  'All',
  'Report Verification',
  'Tier 2 Rule Override',
  'Caregiver Consent',
  'Doctor-to-Doctor Transfer',
  'Doctor Verification',
  'Tier 1 Rules Update',
  'Diagnosis Confirmed',
];

export default function AuditLogViewer({
  logs = [],
  clinics = [],
  eventType,
  clinic,
  onEventTypeChange,
  onClinicChange,
}) {
  return (
    <div className="clinical-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-teal-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">3. Immutable Audit Log &amp; Compliance Viewer</h3>
            <p className="text-[11px] text-slate-500">Tracks verifications, Tier 2 overrides, consents &amp; transfers</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={eventType}
            onChange={(e) => onEventTypeChange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
          >
            {EVENT_TYPES.map((ev) => (
              <option key={ev} value={ev}>
                {ev === 'All' ? 'Event Type: All Events' : ev}
              </option>
            ))}
          </select>
          <select
            value={clinic}
            onChange={(e) => onClinicChange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
          >
            <option value="All">Clinic: All Clinics</option>
            {clinics.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-72 overflow-y-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 sticky top-0">
            <tr>
              <th className="px-3 py-2">Timestamp</th>
              <th className="px-3 py-2">Event</th>
              <th className="px-3 py-2">Details</th>
              <th className="px-3 py-2">User</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-slate-50/70">
                <td className="px-3 py-2 text-[11px] text-slate-500 whitespace-nowrap">
                  {log.timestamp.replace('T', ' ').slice(0, 16)}
                </td>
                <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{log.event_type}</td>
                <td className="px-3 py-2 text-slate-700">{log.details}</td>
                <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{log.actor_name}</td>
                <td className="px-3 py-2">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    {log.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
