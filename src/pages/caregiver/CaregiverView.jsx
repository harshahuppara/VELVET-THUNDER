import { useEffect, useState, useCallback } from 'react';
import { HeartHandshake } from 'lucide-react';
import { apiRequest } from '../../api.js';
import ConsentGateCard from '../../components/caregiver/ConsentGateCard.jsx';
import AssistedUploadCard from '../../components/caregiver/AssistedUploadCard.jsx';
import OverdueEscalation from '../../components/caregiver/OverdueEscalation.jsx';
import StatusSummaryCard from '../../components/shared/StatusSummaryCard.jsx';
import BiomarkerTrendsChart from '../../components/shared/BiomarkerTrendsChart.jsx';
import ClinicalLoader from '../../components/shared/ClinicalLoader.jsx';

export default function CaregiverView({ initialPatientId = 3 }) {
  const [viewData, setViewData] = useState(null);
  const [lang, setLang] = useState('EN');

  const loadView = useCallback(async (id, language) => {
    const res = await apiRequest(`/caregiver/patients/${id}/view?lang=${language}`);
    setViewData(res);
  }, []);

  useEffect(() => {
    if (initialPatientId) loadView(initialPatientId, lang);
  }, [initialPatientId, lang, loadView]);

  if (!viewData) {
    return <ClinicalLoader message="Verifying caregiver consent & loading care summary..." />;
  }

  const { consentActive, patient, clinical, instructions, prepSheet } = viewData;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-[#0f4c5c] to-[#1d3557] text-white p-5 shadow-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center">
            <HeartHandshake className="w-6 h-6 text-teal-200" />
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-teal-200 font-semibold">
              Caregiver View · Support · Monitor · Coordinate Care
            </div>
            <h2 className="text-xl font-bold mt-0.5">
              {patient.name}{' '}
              <span className="text-sm font-normal text-slate-200">
                (Age {patient.age} · Caregiver: {patient.caregiver_name}, {patient.caregiver_relation})
              </span>
            </h2>
            <div className="mt-1 inline-flex items-center px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-xs font-bold text-teal-100">
              Primary Condition: {patient.diagnosis_label}
            </div>
          </div>
        </div>
      </div>

      <ConsentGateCard patient={patient} consentActive={consentActive} />

      {consentActive && clinical && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <StatusSummaryCard clinical={clinical} roleLabel="Patient" />
            <BiomarkerTrendsChart
              reports={clinical.reports}
              vitals={clinical.vitals}
              targets={clinical.targets}
            />
          </div>

          <AssistedUploadCard
            patientId={patient.id}
            reports={clinical.reports}
            onUpdated={() => loadView(patient.id, lang)}
          />

          <OverdueEscalation
            patient={patient}
            overdueDays={clinical.overdueDays}
            instructions={instructions}
            prepSheet={prepSheet}
            lang={lang}
            onLangChange={setLang}
            onUpdated={() => loadView(patient.id, lang)}
          />
        </div>
      )}
    </div>
  );
}
