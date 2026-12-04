import { useState } from 'react';
import { ArrowRightLeft, ShieldCheck, MapPin } from 'lucide-react';
import { apiRequest } from '../../api.js';

export default function TransferModal({ patient, doctors = [], activeDoctor, transfers = [], onUpdated }) {
  const verifiedPeers = doctors.filter((d) => d.status === 'Approved' && d.id !== activeDoctor?.id);
  const [relocationCity, setRelocationCity] = useState('');
  const [isRelocation, setIsRelocation] = useState(false);
  const [recommendedPeers, setRecommendedPeers] = useState(verifiedPeers);
  const [toDoctorId, setToDoctorId] = useState(verifiedPeers[0]?.id || 2);
  const [reason, setReason] = useState('Specialist Cardiology / Lipid Handoff');
  const [note, setNote] = useState('Sharing verified longitudinal history pending patient consent.');
  const [msg, setMsg] = useState('');

  async function findForRelocation() {
    const res = await apiRequest(
      `/doctor/recommend?condition=${encodeURIComponent(patient?.diagnosis_label || '')}&city=${encodeURIComponent(
        relocationCity
      )}&patientId=${patient?.id || ''}`
    );
    const list = res.doctors || verifiedPeers;
    setRecommendedPeers(list);
    if (list[0]) {
      setToDoctorId(list[0].id);
      setIsRelocation(Boolean(relocationCity.trim()));
      if (relocationCity.trim()) {
        setReason(`Relocation Care Continuity (${relocationCity.trim()})`);
      }
    }
  }

  async function handleTransfer(e) {
    e.preventDefault();
    await apiRequest(`/doctor/patients/${patient.id}/transfer`, {
      method: 'POST',
      body: JSON.stringify({
        from_doctor_id: activeDoctor?.id || 1,
        to_doctor_id: Number(toDoctorId),
        reason,
        clinical_note: note,
        is_relocation: isRelocation,
        relocation_city: relocationCity.trim(),
      }),
    });
    setMsg('Transfer initiated! Full verified history unlocks only after explicit patient consent.');
    onUpdated?.();
  }

  return (
    <div className="clinical-card p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ArrowRightLeft className="w-4 h-4 text-sky-700" />
          <div>
            <h4 className="text-sm font-bold text-slate-900">Consented Doctor-to-Doctor Transfer</h4>
            <p className="text-[11px] text-slate-500">Initiate specialist/clinic handoff — shared only after patient approval</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[11px] font-semibold">
          <ShieldCheck className="w-3.5 h-3.5" />
          Consent Gated
        </span>
      </div>

      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-700">
          <MapPin className="w-3.5 h-3.5 text-teal-700" />
          Patient or Doctor Relocating? Find Recommended Specialists in New City
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <input
            type="text"
            value={relocationCity}
            onChange={(e) => setRelocationCity(e.target.value)}
            placeholder="Target city (e.g. Bengaluru, Mysuru)"
            className="flex-1 min-w-[180px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
          />
          <button
            type="button"
            onClick={findForRelocation}
            className="px-3 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer"
          >
            Recommend Doctors
          </button>
          <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isRelocation}
              onChange={(e) => setIsRelocation(e.target.checked)}
              className="accent-teal-700"
            />
            Relocation Referral
          </label>
        </div>
      </div>

      <form onSubmit={handleTransfer} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <select
          value={toDoctorId}
          onChange={(e) => setToDoctorId(e.target.value)}
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
        >
          {(recommendedPeers.length > 0 ? recommendedPeers : verifiedPeers).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.specialty} · {d.city || d.clinic_name})
            </option>
          ))}
        </select>
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Transfer reason"
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
        />
        <button
          type="submit"
          className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
        >
          Initiate Transfer Request
        </button>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Clinical handoff note..."
          className="sm:col-span-3 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
        />
      </form>

      {msg && <div className="text-xs font-semibold text-teal-700">{msg}</div>}

      {transfers.length > 0 && (
        <div className="space-y-1.5 pt-1">
          {transfers.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-xs p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <span>
                To <strong>{t.to_doctor_name}</strong> ({t.to_clinic}) — {t.reason}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  t.status === 'Consented & Transferred'
                    ? 'bg-emerald-100 text-emerald-800'
                    : t.status === 'Declined'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {t.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
