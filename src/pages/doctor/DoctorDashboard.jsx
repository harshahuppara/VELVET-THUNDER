import { useEffect, useState, useCallback } from 'react';
import { BadgeCheck, Stethoscope, CalendarClock, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../../api.js';
import TriageQueue from '../../components/doctor/TriageQueue.jsx';
import PreConsultBrief from '../../components/doctor/PreConsultBrief.jsx';
import RuleOverridePanel from '../../components/doctor/RuleOverridePanel.jsx';
import TransferModal from '../../components/doctor/TransferModal.jsx';
import ClinicalLoader from '../../components/shared/ClinicalLoader.jsx';

export default function DoctorDashboard({ authenticatedDoctor }) {
  const [doctors, setDoctors] = useState([]);
  const [triageFilter, setTriageFilter] = useState('All');
  const [includeStable, setIncludeStable] = useState(false);
  const [triageData, setTriageData] = useState({ queue: [], counts: {} });
  const [consultations, setConsultations] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState(null);
  const [brief, setBrief] = useState(null);

  const loadClinicians = useCallback(async () => {
    const res = await apiRequest('/doctor/clinicians');
    setDoctors(res.doctors);
  }, []);

  const loadConsultations = useCallback(async () => {
    const res = await apiRequest('/doctor/consultations');
    setConsultations(res.consultations || []);
  }, []);

  const loadTriage = useCallback(async () => {
    const res = await apiRequest(`/doctor/triage?filter=${triageFilter}&includeStable=${includeStable ? '1' : '0'}`);
    setTriageData(res);
    setSelectedPatientId((prev) => prev || res.queue?.[0]?.id || null);
  }, [triageFilter, includeStable]);

  const loadBrief = useCallback(async (pid) => {
    const res = await apiRequest(`/doctor/patients/${pid}/brief`);
    setBrief(res);
  }, []);

  useEffect(() => {
    loadClinicians();
    loadConsultations();
  }, [loadClinicians, loadConsultations]);

  async function updateConsultStatus(consultId, status) {
    await apiRequest(`/doctor/consultations/${consultId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    loadConsultations();
    if (selectedPatientId) loadBrief(selectedPatientId);
  }

  useEffect(() => {
    loadTriage();
  }, [loadTriage]);

  useEffect(() => {
    if (selectedPatientId) loadBrief(selectedPatientId);
  }, [selectedPatientId, loadBrief]);

  const activeDoctor =
    doctors.find((d) => d.id === authenticatedDoctor?.id) || authenticatedDoctor || doctors[0];

  if (doctors.length === 0) {
    return <ClinicalLoader message="Loading verified clinician workspace & triage queue..." />;
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
      <div className="rounded-2xl bg-[#0f2942] text-white p-4 shadow-md flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center">
            <Stethoscope className="w-5 h-5 text-sky-300" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-base">{activeDoctor?.name}</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold">
                <BadgeCheck className="w-3.5 h-3.5" />
                Verified Clinician
              </span>
            </div>
            <div className="text-xs text-slate-300">
              {activeDoctor?.specialty} · NMC Reg. No.: {activeDoctor?.nmc_reg_no} · {activeDoctor?.clinic_name}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-5 no-print">
          <TriageQueue
            queue={triageData.queue}
            counts={triageData.counts}
            filter={triageFilter}
            onFilterChange={setTriageFilter}
            includeStable={includeStable}
            onToggleStable={setIncludeStable}
            selectedPatientId={selectedPatientId}
            onSelectPatient={setSelectedPatientId}
            activeDoctor={activeDoctor}
            onPatientCreated={async (newPid) => {
              await loadTriage();
              setSelectedPatientId(newPid);
            }}
          />

          {/* Pre-Booked Consultations Queue (#1) */}
          <div className="clinical-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-teal-700" />
              <div>
                <h4 className="text-sm font-bold text-slate-900">Pre-Booked Consultations ({consultations.length})</h4>
                <p className="text-[11px] text-slate-500">Confirm or complete scheduled patient visits</p>
              </div>
            </div>
            {consultations.length === 0 ? (
              <div className="text-xs text-slate-400 p-3 bg-slate-50 rounded-xl text-center">
                No consultation bookings yet.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {consultations.map((c) => (
                  <div key={c.id} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {c.patient_name} ({c.patient_code})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          c.status === 'Confirmed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : c.status === 'Completed'
                            ? 'bg-sky-100 text-sky-900'
                            : c.status === 'Cancelled'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {c.appointment_date} · {c.preferred_time} ({c.consultation_mode})
                    </div>
                    <div className="text-[10px] font-semibold text-teal-800">{c.diagnosis_label}</div>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setSelectedPatientId(c.patient_id)}
                        className="px-2 py-0.5 rounded border border-slate-300 bg-white text-[10px] font-bold hover:bg-slate-100 cursor-pointer"
                      >
                        Open Brief
                      </button>
                      {c.status === 'Requested' && (
                        <button
                          type="button"
                          onClick={() => updateConsultStatus(c.id, 'Confirmed')}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold hover:bg-emerald-700 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Confirm
                        </button>
                      )}
                      {c.status === 'Confirmed' && (
                        <button
                          type="button"
                          onClick={() => updateConsultStatus(c.id, 'Completed')}
                          className="px-2 py-0.5 rounded bg-sky-700 text-white text-[10px] font-bold hover:bg-sky-800 cursor-pointer"
                        >
                          Complete Visit
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-8 space-y-5">
          <PreConsultBrief
            brief={brief}
            activeDoctor={activeDoctor}
            onUpdated={() => {
              loadTriage();
              loadConsultations();
              if (selectedPatientId) loadBrief(selectedPatientId);
            }}
          />
          {brief && !brief.consentRestricted && brief.clinical && (
            <div className="no-print space-y-5">
              <RuleOverridePanel
                patient={brief.patient}
                targets={brief.clinical.targets}
                activeDoctor={activeDoctor}
                onUpdated={() => {
                  loadTriage();
                  loadBrief(selectedPatientId);
                }}
              />
              <TransferModal
                patient={brief.patient}
                doctors={doctors}
                activeDoctor={activeDoctor}
                transfers={brief.transfers}
                onUpdated={() => loadBrief(selectedPatientId)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
