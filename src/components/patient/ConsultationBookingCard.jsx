import { useState, useEffect } from 'react';
import { CalendarPlus, MapPin, Stethoscope, CheckCircle2, XCircle, Search } from 'lucide-react';
import { apiRequest } from '../../api.js';

export default function ConsultationBookingCard({
  patient,
  currentDoctor,
  consultations = [],
  recommendedDoctors = [],
  onUpdated,
}) {
  const [cityQuery, setCityQuery] = useState(patient?.city || 'Shivamogga');
  const [condQuery, setCondQuery] = useState(patient?.diagnosis_label || '');
  const [suggestions, setSuggestions] = useState(recommendedDoctors);
  const [selectedDocId, setSelectedDocId] = useState(currentDoctor?.id || recommendedDoctors[0]?.id || '');
  const [appointmentDate, setAppointmentDate] = useState('2026-12-20');
  const [preferredTime, setPreferredTime] = useState('10:30 AM');
  const [mode, setMode] = useState('In-Clinic');
  const [reason, setReason] = useState('Routine chronic care follow-up');
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSuggestions(recommendedDoctors);
    if (!selectedDocId) {
      setSelectedDocId(currentDoctor?.id || recommendedDoctors[0]?.id || '');
    }
  }, [recommendedDoctors.length, currentDoctor?.id]);

  async function searchDoctors(e) {
    e?.preventDefault();
    setStatusMsg('');
    const res = await apiRequest(
      `/patient/${patient.id}/doctors/recommend?condition=${encodeURIComponent(condQuery)}&city=${encodeURIComponent(cityQuery)}`
    );
    setSuggestions(res.doctors || []);
    if (res.doctors?.[0]) {
      setSelectedDocId(res.doctors[0].id);
    }
  }

  async function handleBook(e) {
    e.preventDefault();
    setBusy(true);
    setStatusMsg('');
    try {
      await apiRequest(`/patient/${patient.id}/consultations`, {
        method: 'POST',
        body: JSON.stringify({
          doctor_id: Number(selectedDocId),
          appointment_date: appointmentDate,
          preferred_time: preferredTime,
          consultation_mode: mode,
          reason,
        }),
      });
      setStatusMsg(`Consultation requested for ${appointmentDate} at ${preferredTime}.`);
      onUpdated?.();
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel(consultId) {
    await apiRequest(`/patient/consultations/${consultId}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'cancel' }),
    });
    setStatusMsg('Consultation cancelled.');
    onUpdated?.();
  }

  async function handleRelocateConnect(docId) {
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await apiRequest(`/patient/${patient.id}/relocate`, {
        method: 'POST',
        body: JSON.stringify({ city: cityQuery, doctor_id: docId }),
      });
      setSelectedDocId(docId);
      setStatusMsg(`Updated city to ${res.city} and connected with ${res.assignedDoctor?.name}.`);
      onUpdated?.();
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  const doctorOptions = [
    ...(currentDoctor ? [{ ...currentDoctor, match_reasons: ['Current Attending'] }] : []),
    ...suggestions.filter((d) => d.id !== currentDoctor?.id),
  ];

  return (
    <div className="clinical-card p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarPlus className="w-5 h-5 text-teal-700" />
          <div>
            <h3 className="text-base font-bold text-slate-900">Consultation Pre-Booking &amp; Relocation Doctor Finder</h3>
            <p className="text-xs text-slate-500">
              Schedule in-clinic or tele-consults anytime, or discover verified specialists by condition and city
            </p>
          </div>
        </div>
        {patient?.city && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
            <MapPin className="w-3.5 h-3.5 text-teal-700" />
            Current City: {patient.city}
          </span>
        )}
      </div>

      {/* Find Recommended Doctors by Condition & City (Self-Signup or Relocation) */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <Stethoscope className="w-3.5 h-3.5 text-teal-700" />
          Suggested Verified Doctors (Condition &amp; Relocation Search)
        </div>
        <form onSubmit={searchDoctors} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={condQuery}
            onChange={(e) => setCondQuery(e.target.value)}
            placeholder="Condition (e.g. T2DM, Hypertension)"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
          />
          <input
            type="text"
            value={cityQuery}
            onChange={(e) => setCityQuery(e.target.value)}
            placeholder="City (e.g. Bengaluru, Shivamogga, Mysuru)"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            Find Matching Doctors
          </button>
        </form>

        {suggestions.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {suggestions.slice(0, 4).map((doc) => (
              <div key={doc.id} className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{doc.name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold">
                      {doc.city}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">{doc.specialty} · {doc.clinic_name}</div>
                  <div className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                    {(doc.match_reasons || []).join(' · ')}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedDocId(doc.id)}
                    className="px-2.5 py-1 rounded-lg border border-teal-600 text-teal-800 text-[11px] font-bold hover:bg-teal-50 cursor-pointer"
                  >
                    Select to Book
                  </button>
                  {doc.id !== currentDoctor?.id && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRelocateConnect(doc.id)}
                      className="px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Switch / Relocate Here
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pre-Book Consultation Form */}
      <form onSubmit={handleBook} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">Doctor</label>
          <select
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
            required
          >
            {doctorOptions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.specialty} · {d.city || d.clinic_name})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">Date</label>
          <input
            type="date"
            value={appointmentDate}
            onChange={(e) => setAppointmentDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            required
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">Preferred Time</label>
          <input
            type="text"
            value={preferredTime}
            onChange={(e) => setPreferredTime(e.target.value)}
            placeholder="e.g. 10:30 AM"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            required
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">Mode</label>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value="In-Clinic">In-Clinic</option>
            <option value="Tele-Consult">Tele-Consult</option>
          </select>
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Consultation reason (e.g. Review elevated HbA1c or medication adjustment)"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={busy || !selectedDocId}
          className="px-4 py-2 rounded-xl ct-btn-primary text-xs font-bold cursor-pointer"
        >
          Pre-Book Visit
        </button>
      </form>

      {statusMsg && (
        <div className="border-l-4 border-teal-600 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900">
          {statusMsg}
        </div>
      )}

      {/* Bookings List */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-slate-700">Your Scheduled &amp; Requested Consultations</div>
        {consultations.length === 0 ? (
          <div className="text-xs text-slate-500 p-3 rounded-xl bg-slate-50 border border-slate-200">
            No consultations pre-booked yet.
          </div>
        ) : (
          <div className="space-y-2">
            {consultations.map((c) => (
              <div key={c.id} className="p-3 rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-slate-900">
                    {c.appointment_date} at {c.preferred_time} · {c.doctor_name} ({c.consultation_mode})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {c.clinic_name} · {c.reason}
                  </div>
                  {c.doctor_notes && <div className="text-[11px] text-emerald-800 mt-0.5">Clinician Note: {c.doctor_notes}</div>}
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      c.status === 'Confirmed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : c.status === 'Completed'
                        ? 'bg-sky-100 text-sky-900'
                        : c.status === 'Cancelled'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {c.status}
                  </span>
                  {(c.status === 'Requested' || c.status === 'Confirmed') && (
                    <button
                      type="button"
                      onClick={() => handleCancel(c.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <XCircle className="w-3 h-3" />
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
