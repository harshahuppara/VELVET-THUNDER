import db from '../db.js';

const CONDITION_SPECIALTY_RULES = [
  {
    pattern: /diabet|t2dm|sugar|glucose|hba1c|insulin|thyroid|endocrin|metabolic/i,
    specialties: ['Endocrinology', 'Internal Medicine'],
    label: 'Diabetes / Endocrine care',
  },
  {
    pattern: /hypertens|bp|blood pressure|cardio|heart|lipid|cholesterol|dyslipid|ldl|triglycerid/i,
    specialties: ['Cardiology', 'Internal Medicine'],
    label: 'Cardiology / Hypertension & Lipid care',
  },
  {
    pattern: /renal|kidney|ckd|creatinine|nephro|egfr/i,
    specialties: ['Nephrology', 'Internal Medicine'],
    label: 'Renal / Chronic Kidney care',
  },
  {
    pattern: /asthma|copd|respirat|pulmon|lung/i,
    specialties: ['Pulmonology', 'Internal Medicine'],
    label: 'Respiratory care',
  },
  {
    pattern: /liver|hepatic|bilirubin|sgot|sgpt|fatty/i,
    specialties: ['Gastroenterology', 'Internal Medicine'],
    label: 'Hepatic / GI care',
  },
];

/**
 * Recommends verified ('Approved') doctors based on chronic condition/disorder and free-text city.
 * Used both for newly self-registered patients and for relocation recommendations.
 */
export function recommendDoctors({ condition = '', city = '', excludeDoctorId = null, limit = 8 } = {}) {
  const condText = String(condition || '').trim();
  const cityText = String(city || '').trim().toLowerCase();
  const excludeId = excludeDoctorId ? Number(excludeDoctorId) : null;

  const targetSpecs = new Set();
  const matchedLabels = [];
  for (const rule of CONDITION_SPECIALTY_RULES) {
    if (condText && rule.pattern.test(condText)) {
      rule.specialties.forEach((s) => targetSpecs.add(s.toLowerCase()));
      matchedLabels.push(rule.label);
    }
  }
  if (targetSpecs.size === 0) {
    targetSpecs.add('internal medicine');
    targetSpecs.add('general practice');
  }

  const rows = db
    .prepare(
      `SELECT d.id, d.name, d.qualification, d.specialty, d.clinic_id, d.clinic_name,
              COALESCE(NULLIF(TRIM(d.city), ''), c.city, 'Shivamogga') AS resolved_city,
              c.specialty_focus
       FROM doctors d
       LEFT JOIN clinics c ON d.clinic_id = c.id
       WHERE d.status = 'Approved'
       ORDER BY d.id ASC`
    )
    .all();

  const ranked = rows
    .filter((d) => !excludeId || d.id !== excludeId)
    .map((d) => {
      const specLower = `${d.specialty || ''} ${d.specialty_focus || ''}`.toLowerCase();
      const docCity = String(d.resolved_city || '').trim();
      const docCityLower = docCity.toLowerCase();
      const clinicLower = String(d.clinic_name || '').toLowerCase();

      let score = 0;
      const matchReasons = [];

      // Exact/strong specialty match
      for (const target of targetSpecs) {
        if (specLower.includes(target)) {
          score += target === 'internal medicine' ? 2 : 4;
          matchReasons.push(`Specialty match (${d.specialty})`);
          break;
        }
      }

      // Free-text condition word overlap against specialty/clinic focus
      if (condText && condText.split(/[\s,/]+/).some((w) => w.length >= 3 && specLower.includes(w.toLowerCase()))) {
        score += 2;
      }

      // Free-text city match
      let cityMatched = false;
      if (cityText) {
        if (docCityLower === cityText) {
          score += 6;
          cityMatched = true;
          matchReasons.push(`Same city (${docCity})`);
        } else if (docCityLower.includes(cityText) || cityText.includes(docCityLower) || clinicLower.includes(cityText)) {
          score += 4;
          cityMatched = true;
          matchReasons.push(`Location match (${docCity})`);
        }
      }

      if (matchReasons.length === 0) {
        matchReasons.push(`Verified ${d.specialty} clinician`);
      }

      return {
        id: d.id,
        name: d.name,
        qualification: d.qualification,
        specialty: d.specialty,
        clinic_name: d.clinic_name,
        city: docCity,
        city_matched: cityMatched,
        specialty_focus: d.specialty_focus || d.specialty,
        match_reasons: matchReasons,
        recommended_for: matchedLabels.length > 0 ? matchedLabels : ['Chronic Care'],
        score,
      };
    })
    .sort((a, b) => b.score - a.score || a.id - b.id);

  return ranked.slice(0, Math.max(1, Number(limit) || 8));
}
