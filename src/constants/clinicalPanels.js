export const CLINICAL_PANELS = [
  'Diabetes & Glycemic Panel',
  'Lipid Profile',
  'Complete Blood Count (CBC)',
  'Kidney Function & Electrolytes',
  'Liver Function Test (LFT)',
  'Thyroid Profile (TFT)',
  'Vitamins, Iron & Hematology Typing',
  'Coagulation & Thrombophilia Profile',
  'Inflammatory & Cardiac Markers',
  'Autoimmune & Rheumatology Panel',
  'Hormones, Fertility & Tumor Markers',
  'Urinalysis & Microscopy',
  'Stool Analysis & GI Panel',
  'Serology, Microbiology & Molecular',
  'Toxicology & Drugs of Abuse',
];

export function filterFetchedBiomarkers(biomarkers = []) {
  return (Array.isArray(biomarkers) ? biomarkers : []).filter((b) => {
    if (!b || b.value == null) return false;
    if (b.status === 'missing' || b.status === 'not_present' || b.status === 'unreadable') return false;
    const raw = String(b.value).trim();
    if (!raw || /^not\s*fetched$/i.test(raw)) return false;
    if (typeof b.value === 'number') return Number.isFinite(b.value) && b.value >= 0;
    return true;
  });
}
