import { useEffect, useState, useCallback } from 'react';
import {
  Home,
  FileUp,
  Activity,
  TrendingUp,
  ClipboardList,
  ShieldCheck,
  Calendar,
  CalendarPlus,
  History,
  AlertCircle,
} from 'lucide-react';
import { apiRequest } from '../../api.js';
import UnifiedDocumentUpload from '../../components/patient/UnifiedDocumentUpload.jsx';
import VitalsLogger from '../../components/patient/VitalsLogger.jsx';
import VisitPrepSheet from '../../components/patient/VisitPrepSheet.jsx';
import ConsultationBookingCard from '../../components/patient/ConsultationBookingCard.jsx';
import DateRecordInspector from '../../components/shared/DateRecordInspector.jsx';
import StatusSummaryCard from '../../components/shared/StatusSummaryCard.jsx';
import BiomarkerTrendsChart from '../../components/shared/BiomarkerTrendsChart.jsx';
import ClinicalLoader from '../../components/shared/ClinicalLoader.jsx';

export default function PatientPortal({ initialPatientId = 1 }) {
  const [data, setData] = useState(null);
  const [lang, setLang] = useState('EN');
  const [activeSection, setActiveSection] = useState('overview');

  const loadDashboard = useCallback(async (id, language) => {
    const res = await apiRequest(`/patient/${id}/dashboard?lang=${language}`);
    setData(res);
  }, []);

  useEffect(() => {
    if (initialPatientId) loadDashboard(initialPatientId, lang);
  }, [initialPatientId, lang, loadDashboard]);

  if (!data) {
    return <ClinicalLoader message="Loading your Patient Portal..." />;
  }

  const {
    patient,
    doctor,
    clinical,
    instructions,
    transfers,
    consultations = [],
    accessGrants = [],
    recordDates = [],
    recommendedDoctors = [],
    prescriptions = [],
    prepSheet,
  } = data || {};

  const navItems = [
    { id: 'overview', label: 'Home & Status', icon: Home },
    { id: 'consultations', label: 'Consults & Doctors', icon: CalendarPlus },
    { id: 'bydate', label: 'Records by Date', icon: History },
    { id: 'reports', label: 'Documents & AI', icon: FileUp },
    { id: 'vitals', label: '15s Vitals Log', icon: Activity },
    { id: 'trends', label: 'Trends', icon: TrendingUp },
    { id: 'prep', label: 'Visit Prep & Privacy', icon: ClipboardList },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-3 space-y-4">
          <div className="rounded-2xl bg-[#0f4c5c] text-white p-4 shadow-md space-y-4">
            <div>
              <div className="text-xs uppercase tracking-wider text-teal-200 font-semibold">Patient Portal</div>
              <div className="text-lg font-bold mt-0.5">{patient.name}</div>
              <div className="text-xs text-teal-100 mt-0.5">
                ID: <strong className="ct-mono text-white">{patient.patient_code}</strong> · Age {patient.age} · {patient.city || 'Shivamogga'}
              </div>
              <div className="mt-2 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] text-teal-50">
                Primary Condition: <strong className="text-white">{patient.diagnosis_label}</strong>
              </div>
              {patient.caregiver_token && (
                <div className="mt-1.5 text-[11px] text-teal-100 bg-white/10 rounded-lg px-2.5 py-1.5">
                  Caregiver Token: <span className="font-mono font-bold text-white">{patient.caregiver_token}</span>
                </div>
              )}
            </div>

            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      activeSection === item.id ? 'bg-white text-teal-900' : 'text-teal-50 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        <main className="lg:col-span-9 space-y-6">
          <div className="clinical-card p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500">
                Your Health Summary · Attending: {doctor?.name || 'No Primary Doctor Selected'} ({patient.clinic_name})
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <h2 className="text-lg font-bold text-slate-900">Welcome, {patient.name.split(' ')[0]}</h2>
                {patient.diagnosis_mode === 'unknown' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-950 border border-amber-300 text-xs font-bold">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Condition: Unknown Diagnosis Mode (Awaiting Doctor Confirmation)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-900 border border-teal-300 text-xs font-bold">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
                    Main Condition: {patient.diagnosis_label}
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950">
                Patient ID: <strong className="ct-mono">{patient.patient_code}</strong>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-teal-700" />
                <span>
                  Next Visit: <strong>{patient.next_followup_date || 'To Be Scheduled'}</strong>
                </span>
              </div>
            </div>
          </div>

          {(activeSection === 'overview' || activeSection === 'trends') && (
            <div className="grid grid-cols-1 gap-6">
              {activeSection === 'overview' && <StatusSummaryCard clinical={clinical} roleLabel="Your" />}
              <BiomarkerTrendsChart
                reports={clinical.reports}
                vitals={clinical.vitals}
                targets={clinical.targets}
              />
            </div>
          )}

          {(activeSection === 'overview' || activeSection === 'consultations') && (
            <ConsultationBookingCard
              patient={patient}
              currentDoctor={doctor}
              consultations={consultations}
              recommendedDoctors={recommendedDoctors}
              onUpdated={() => loadDashboard(patient.id, lang)}
            />
          )}

          {(activeSection === 'overview' || activeSection === 'bydate') && (
            <DateRecordInspector
              patientId={patient.id}
              mode="patient"
              recordDates={recordDates}
            />
          )}

          {(activeSection === 'overview' || activeSection === 'vitals') && (
            <VitalsLogger
              patientId={patient.id}
              adherencePct={patient.adherence_pct}
              vitals={clinical.vitals}
              onSaved={() => loadDashboard(patient.id, lang)}
            />
          )}

          {(activeSection === 'overview' || activeSection === 'reports') && (
            <UnifiedDocumentUpload
              patientId={patient.id}
              reports={clinical.reports}
              prescriptions={prescriptions}
              onUpdated={() => loadDashboard(patient.id, lang)}
            />
          )}

          {(activeSection === 'overview' || activeSection === 'prep') && (
            <VisitPrepSheet
              patient={patient}
              doctor={doctor}
              prepSheet={prepSheet}
              lang={lang}
              onLangChange={setLang}
              instructions={instructions}
              transfers={transfers}
              accessGrants={accessGrants}
              onUpdated={() => loadDashboard(patient.id, lang)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
