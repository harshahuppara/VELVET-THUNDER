import { useState } from 'react';
import { BadgeCheck, XCircle, FileText, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../../api.js';

export default function CredentialVerification({ doctors = [], onUpdated }) {
  const [tab, setTab] = useState('Pending');

  const filtered = doctors.filter((d) => d.status === tab);
  const counts = {
    Pending: doctors.filter((d) => d.status === 'Pending').length,
    Approved: doctors.filter((d) => d.status === 'Approved').length,
    Suspended: doctors.filter((d) => d.status === 'Suspended').length,
  };

  async function updateStatus(id, status) {
    await apiRequest(`/admin/doctors/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    onUpdated?.();
  }

  return (
    <div className="clinical-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">1. Doctor Credential Verification</h3>
          <p className="text-[11px] text-slate-500">Approve or suspend NMC / State Medical Council registrations</p>
        </div>
        <div className="flex gap-1.5">
          {['Pending', 'Approved', 'Suspended'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                tab === t ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {t} ({counts[t]})
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2">Doctor Name</th>
              <th className="px-3 py-2">Specialty</th>
              <th className="px-3 py-2">Registration No.</th>
              <th className="px-3 py-2">Docs</th>
              <th className="px-3 py-2">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan="5" className="px-3 py-4 text-center text-slate-400">
                  No clinicians in {tab} state.
                </td>
              </tr>
            ) : (
              filtered.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2 font-bold text-slate-900">
                    {doc.name}
                    <div className="text-[10px] font-normal text-slate-500">{doc.clinic_name}</div>
                  </td>
                  <td className="px-3 py-2 text-slate-700">{doc.specialty}</td>
                  <td className="px-3 py-2 font-mono text-slate-800">{doc.nmc_reg_no}</td>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1 text-[11px] text-sky-700">
                      <FileText className="w-3.5 h-3.5" />
                      {doc.document_ref}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      {doc.status !== 'Approved' && (
                        <button
                          type="button"
                          onClick={() => updateStatus(doc.id, 'Approved')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          <BadgeCheck className="w-3 h-3" />
                          Approve
                        </button>
                      )}
                      {doc.status === 'Pending' && (
                        <button
                          type="button"
                          onClick={() => updateStatus(doc.id, 'Rejected')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold hover:bg-rose-100 cursor-pointer"
                        >
                          <XCircle className="w-3 h-3" />
                          Reject
                        </button>
                      )}
                      {doc.status === 'Approved' && (
                        <button
                          type="button"
                          onClick={() => updateStatus(doc.id, 'Suspended')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold hover:bg-amber-100 cursor-pointer"
                        >
                          <ShieldAlert className="w-3 h-3" />
                          Suspend
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
