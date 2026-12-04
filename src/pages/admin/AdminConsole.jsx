import { useEffect, useState, useCallback } from 'react';
import { Shield, Users, BadgeCheck, Building2, FileText, AlertTriangle, Clock } from 'lucide-react';
import { apiRequest } from '../../api.js';
import CredentialVerification from '../../components/admin/CredentialVerification.jsx';
import Tier1RulesManager from '../../components/admin/Tier1RulesManager.jsx';
import AuditLogViewer from '../../components/admin/AuditLogViewer.jsx';
import AiQualityMonitor from '../../components/admin/AiQualityMonitor.jsx';
import ClinicalLoader from '../../components/shared/ClinicalLoader.jsx';

export default function AdminConsole({ sessionRole = 'admin' }) {
  const isProjectAdmin = sessionRole === 'project_admin';
  const [overview, setOverview] = useState(null);
  const [rulesData, setRulesData] = useState(null);
  const [logs, setLogs] = useState([]);
  const [eventType, setEventType] = useState('All');
  const [clinic, setClinic] = useState('All');
  const [newClinicName, setNewClinicName] = useState('');
  const [newClinicCity, setNewClinicCity] = useState('Shivamogga');
  const [newClinicFocus, setNewClinicFocus] = useState('Internal Medicine & Chronic Care');
  const [clinicMsg, setClinicMsg] = useState('');

  const loadAll = useCallback(async () => {
    const [ov, rl] = await Promise.all([apiRequest('/admin/overview'), apiRequest('/admin/rules')]);
    setOverview(ov);
    setRulesData(rl);
  }, []);

  const loadLogs = useCallback(async () => {
    const res = await apiRequest(
      `/admin/audit-logs?eventType=${encodeURIComponent(eventType)}&clinic=${encodeURIComponent(clinic)}`
    );
    setLogs(res);
  }, [eventType, clinic]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  if (!overview) {
    return <ClinicalLoader message="Loading governance & compliance telemetry..." />;
  }

  const { kpis } = overview;
  const statCards = [
    { label: 'Total Users', value: kpis.totalUsers, icon: Users, color: 'text-sky-700 bg-sky-50' },
    { label: 'Doctors (Verified)', value: kpis.doctorsVerified, icon: BadgeCheck, color: 'text-emerald-700 bg-emerald-50' },
    { label: 'Clinics', value: kpis.clinicsCount, icon: Building2, color: 'text-indigo-700 bg-indigo-50' },
    { label: 'Lab Reports Processed', value: kpis.labReportsProcessed, icon: FileText, color: 'text-teal-700 bg-teal-50' },
    { label: 'Pending Verifications', value: kpis.pendingVerifications, icon: AlertTriangle, color: 'text-amber-700 bg-amber-50' },
    { label: 'Overdue Follow-ups', value: kpis.overdueFollowups, icon: Clock, color: 'text-rose-700 bg-rose-50' },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <div className="rounded-2xl bg-[#0f172a] text-white p-5 shadow-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center">
            <Shield className="w-5 h-5 text-teal-300" />
          </div>
          <div>
            <h2 className="text-lg font-bold">
              {isProjectAdmin ? 'Website / Project Admin Console' : 'Hospital Admin Console'}
            </h2>
            <p className="text-xs text-slate-300">
              {isProjectAdmin
                ? 'Platform governance · Global ICMR rules · Clinic onboarding · Compliance'
                : 'Hospital governance · Doctor NMC verification · Compliance · AI monitoring'}
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-semibold">
          ICMR | MoHFW Aligned · Auditable
        </span>
      </div>

      <div className="border-l-4 border-teal-700 bg-teal-50/70 px-4 py-3 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Zero-PHI Privacy Guarantee:</strong> Admin access to patient names, lab values, and vitals is{' '}
          <strong className="text-teal-900">blocked on the backend</strong>. Audit logs use masked codes (<code>P•••56</code>) and medical payloads are encrypted at rest (<strong>AES-256-GCM</strong>).
        </span>
      </div>

      {/* Non-bento horizontal KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 py-4 border-y" style={{ borderColor: 'var(--ct-border)' }}>
        {statCards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="border-l-2 pl-3" style={{ borderColor: 'var(--ct-border)' }}>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-medium" style={{ color: 'var(--ct-muted)' }}>{c.label}</span>
                <Icon className="w-3.5 h-3.5" style={{ color: 'var(--ct-primary)' }} />
              </div>
              <div className="text-2xl font-extrabold ct-mono mt-1">{c.value}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <CredentialVerification
          doctors={overview.doctors}
          onUpdated={() => {
            loadAll();
            loadLogs();
          }}
        />
        <Tier1RulesManager
          rulesData={rulesData}
          canEditRules={isProjectAdmin}
          onUpdated={() => {
            loadAll();
            loadLogs();
          }}
        />
      </div>

      <AuditLogViewer
        logs={logs}
        clinics={overview.clinics}
        eventType={eventType}
        clinic={clinic}
        onEventTypeChange={setEventType}
        onClinicChange={setClinic}
      />

      <AiQualityMonitor overview={overview} />

      {isProjectAdmin && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setClinicMsg('');
            await apiRequest('/admin/clinics', {
              method: 'POST',
              body: JSON.stringify({ name: newClinicName, city: newClinicCity, specialty_focus: newClinicFocus }),
            });
            setNewClinicName('');
            setClinicMsg('Partner clinic registered & added to directory.');
            loadAll();
            loadLogs();
          }}
          className="clinical-card py-5 space-y-3"
        >
          <h3 className="text-sm font-bold">Project Admin — Register New Partner Clinic</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              value={newClinicName}
              onChange={(e) => setNewClinicName(e.target.value)}
              placeholder="Clinic / Hospital Name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              required
            />
            <input
              type="text"
              value={newClinicCity}
              onChange={(e) => setNewClinicCity(e.target.value)}
              placeholder="City"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              required
            />
            <input
              type="text"
              value={newClinicFocus}
              onChange={(e) => setNewClinicFocus(e.target.value)}
              placeholder="Specialty Focus"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button type="submit" className="px-4 py-2 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer">
              Add Partner Clinic
            </button>
          </div>
          {clinicMsg && <div className="text-xs font-semibold text-emerald-700">{clinicMsg}</div>}
        </form>
      )}

      {overview.inquiries?.length > 0 && (
        <div className="clinical-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Clinic &amp; Contact Inquiries ({overview.inquiries.length})</h3>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Email / Phone</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.inquiries.map((inq) => (
                  <tr key={inq.id}>
                    <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{inq.created_at.slice(0, 10)}</td>
                    <td className="px-3 py-2 font-bold text-slate-900">
                      {inq.full_name}
                      {inq.organization && <div className="text-[10px] font-normal text-slate-500">{inq.organization}</div>}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {inq.email}
                      {inq.phone && <div className="text-[10px] text-slate-500">{inq.phone}</div>}
                    </td>
                    <td className="px-3 py-2 font-semibold text-teal-800">{inq.inquiry_type}</td>
                    <td className="px-3 py-2 text-slate-700">{inq.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
