import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(rootDir, 'data');
const uploadsDir = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : path.join(rootDir, 'uploads');

fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(uploadsDir, { recursive: true });

const dbPath = path.join(dataDir, 'chronic_tracker.db');
const db = new DatabaseSync(dbPath);

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS clinics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    specialty_focus TEXT NOT NULL,
    active_doctors INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role_title TEXT NOT NULL DEFAULT 'System Governance Admin',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS doctors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT,
    password_hash TEXT,
    qualification TEXT NOT NULL,
    specialty TEXT NOT NULL,
    nmc_reg_no TEXT NOT NULL UNIQUE,
    clinic_id INTEGER REFERENCES clinics(id),
    clinic_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending',
    document_ref TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    email TEXT,
    password_hash TEXT,
    age INTEGER NOT NULL,
    gender TEXT NOT NULL,
    phone TEXT,
    diagnosis_mode TEXT NOT NULL DEFAULT 'known',
    diagnosis_label TEXT NOT NULL DEFAULT 'Unsure / Not Diagnosed Yet',
    diagnosis_confirmed INTEGER NOT NULL DEFAULT 0,
    assigned_doctor_id INTEGER REFERENCES doctors(id),
    clinic_name TEXT NOT NULL,
    caregiver_name TEXT,
    caregiver_relation TEXT,
    caregiver_consent INTEGER NOT NULL DEFAULT 1,
    caregiver_consent_date TEXT,
    caregiver_token TEXT,
    invite_code TEXT,
    invite_claimed INTEGER NOT NULL DEFAULT 1,
    last_visit_date TEXT,
    next_followup_date TEXT,
    adherence_pct INTEGER NOT NULL DEFAULT 85,
    preferred_lang TEXT NOT NULL DEFAULT 'EN',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lab_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    file_url TEXT NOT NULL,
    report_date TEXT NOT NULL,
    uploaded_by_role TEXT NOT NULL,
    verification_status TEXT NOT NULL DEFAULT 'Verified',
    avg_confidence REAL NOT NULL DEFAULT 0.95,
    biomarkers_json TEXT NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS vitals_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    log_date TEXT NOT NULL,
    systolic_bp INTEGER,
    diastolic_bp INTEGER,
    fasting_sugar INTEGER,
    pp_sugar INTEGER,
    weight_bmi REAL,
    medication_taken INTEGER NOT NULL DEFAULT 1,
    source TEXT NOT NULL DEFAULT 'home',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS doctor_instructions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id INTEGER REFERENCES doctors(id),
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'medication',
    due_date TEXT,
    completed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tier1_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version TEXT NOT NULL,
    effective_date TEXT NOT NULL,
    is_current INTEGER NOT NULL DEFAULT 0,
    condition_group TEXT NOT NULL,
    parameter_key TEXT NOT NULL,
    parameter_label TEXT NOT NULL,
    target_operator TEXT NOT NULL,
    target_min REAL,
    target_max REAL NOT NULL,
    unit TEXT NOT NULL,
    target_display TEXT NOT NULL,
    source_guideline TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tier2_overrides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id INTEGER NOT NULL REFERENCES doctors(id),
    parameter_key TEXT NOT NULL,
    parameter_label TEXT NOT NULL,
    tier1_baseline TEXT NOT NULL,
    custom_target_max REAL NOT NULL,
    custom_target_display TEXT NOT NULL,
    reason TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS doctor_transfers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    from_doctor_id INTEGER NOT NULL REFERENCES doctors(id),
    to_doctor_id INTEGER NOT NULL REFERENCES doctors(id),
    clinical_note TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Awaiting Patient Consent',
    created_at TEXT NOT NULL,
    consented_at TEXT
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    event_type TEXT NOT NULL,
    clinic_name TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    details TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Success'
  );

  CREATE TABLE IF NOT EXISTS contact_inquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    organization TEXT,
    inquiry_type TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS prescriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    file_url TEXT NOT NULL,
    rx_date TEXT NOT NULL,
    uploaded_by_role TEXT NOT NULL,
    verification_status TEXT NOT NULL DEFAULT 'Needs Review',
    avg_confidence REAL NOT NULL DEFAULT 0.82,
    medications_json TEXT NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lab_verification_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id INTEGER NOT NULL REFERENCES lab_reports(id) ON DELETE CASCADE,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    actor_role TEXT NOT NULL,
    actor_id INTEGER NOT NULL,
    actor_name TEXT NOT NULL,
    action TEXT NOT NULL,
    summary_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS consultations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    clinic_name TEXT NOT NULL,
    appointment_date TEXT NOT NULL,
    preferred_time TEXT NOT NULL,
    consultation_mode TEXT NOT NULL DEFAULT 'In-Clinic',
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Requested',
    doctor_notes TEXT,
    created_by_role TEXT NOT NULL DEFAULT 'patient',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS doctor_patient_access (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    share_scope TEXT NOT NULL DEFAULT 'full_history',
    allow_upload INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'Requested',
    request_reason TEXT,
    requested_by TEXT NOT NULL DEFAULT 'doctor',
    requested_at TEXT NOT NULL,
    responded_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_lab_reports_patient_date ON lab_reports(patient_id, report_date);
  CREATE INDEX IF NOT EXISTS idx_lab_verif_report ON lab_verification_events(report_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_lab_verif_patient ON lab_verification_events(patient_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_consult_patient ON consultations(patient_id, appointment_date);
  CREATE INDEX IF NOT EXISTS idx_consult_doctor ON consultations(doctor_id, appointment_date);
  CREATE INDEX IF NOT EXISTS idx_doc_access_patient ON doctor_patient_access(patient_id, status);
  CREATE INDEX IF NOT EXISTS idx_doc_access_doctor ON doctor_patient_access(doctor_id, status);
`);

function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('doctors', 'email', 'TEXT');
ensureColumn('doctors', 'password_hash', 'TEXT');
ensureColumn('doctors', 'city', "TEXT NOT NULL DEFAULT 'Shivamogga'");
ensureColumn('patients', 'email', 'TEXT');
ensureColumn('patients', 'password_hash', 'TEXT');
ensureColumn('patients', 'doctor_consent', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('patients', 'city', "TEXT NOT NULL DEFAULT 'Shivamogga'");
ensureColumn('doctor_transfers', 'relocation_city', 'TEXT');
ensureColumn('doctor_transfers', 'is_relocation', 'INTEGER NOT NULL DEFAULT 0');

// Additive Dual-AI extraction, comparison, human verification, and doctor approval columns
ensureColumn('lab_reports', 'dual_extraction_json', 'TEXT');
ensureColumn('lab_reports', 'comparison_summary_json', 'TEXT');
ensureColumn('lab_reports', 'human_verified_by', 'TEXT');
ensureColumn('lab_reports', 'human_verified_role', 'TEXT');
ensureColumn('lab_reports', 'human_verified_at', 'TEXT');
ensureColumn('lab_reports', 'doctor_approval_status', "TEXT NOT NULL DEFAULT 'Pending Doctor Approval'");
ensureColumn('lab_reports', 'doctor_approved_by', 'TEXT');
ensureColumn('lab_reports', 'doctor_approved_at', 'TEXT');

// Preserve historical seeded reports that were already clinically verified prior to migration
db.prepare(
  `UPDATE lab_reports SET doctor_approval_status = 'Doctor Approved'
   WHERE verification_status = 'Verified' AND doctor_approved_at IS NULL AND human_verified_at IS NULL`
).run();

function createSampleLabSvg(fileName, patientName, dateStr, items) {
  const fullPath = path.join(uploadsDir, fileName);
  if (fs.existsSync(fullPath)) return;
  const rows = items
    .map(
      (item, idx) => `
      <rect x="40" y="${210 + idx * 54}" width="620" height="44" rx="6" fill="${idx % 2 === 0 ? '#f8fafc' : '#ffffff'}" stroke="#e2e8f0"/>
      <text x="58" y="${237 + idx * 54}" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#0f172a">${item.name}</text>
      <text x="310" y="${237 + idx * 54}" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#0f766e">${item.value} ${item.unit}</text>
      <text x="470" y="${237 + idx * 54}" font-family="Arial, sans-serif" font-size="12" fill="#475569">ICMR Ref: ${item.ref}</text>
    `
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="540" viewBox="0 0 700 540">
    <rect width="700" height="540" fill="#ffffff"/>
    <rect x="0" y="0" width="700" height="86" fill="#0f2942"/>
    <text x="40" y="40" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#ffffff">SHIVAMOGGA DIAGNOSTIC &amp; PATHOLOGY LAB</text>
    <text x="40" y="64" font-family="Arial, sans-serif" font-size="12" fill="#94a3b8">NABL Accredited | ICMR-Aligned Chronic Care Partner Report</text>
    <rect x="40" y="106" width="620" height="62" rx="8" fill="#f1f5f9" stroke="#cbd5e1"/>
    <text x="56" y="132" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#0f172a">Patient: ${patientName}</text>
    <text x="56" y="154" font-family="Arial, sans-serif" font-size="12" fill="#475569">Report Date: ${dateStr} | Verified Clinical Specimen</text>
    <text x="42" y="196" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#334155">TEST PARAMETER</text>
    <text x="310" y="196" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#334155">RESULT</text>
    <text x="470" y="196" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#334155">REFERENCE</text>
    ${rows}
    <text x="40" y="505" font-family="Arial, sans-serif" font-size="11" fill="#64748b">Electronically signed by Pathologist • Original Lab Slip Proof attached in CareSuite / Chronic Tracker</text>
  </svg>`;
  fs.writeFileSync(fullPath, svg, 'utf8');
}

function seedDatabase() {
  // Ensure default admin exists
  const adminCount = db.prepare('SELECT COUNT(*) as c FROM admins').get().c;
  if (adminCount === 0) {
    db.prepare(
      `INSERT INTO admins (name, email, password_hash, role_title, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      'System Governance Admin',
      'admin@chronictracker.in',
      hashPassword('Admin@2026'),
      'Chief Clinical Compliance Officer',
      new Date().toISOString()
    );
  }

  // Backfill auth credentials if migrating from earlier seed
  const defaultHash = hashPassword('CareSuite@2026');
  db.prepare('UPDATE doctors SET password_hash = ? WHERE password_hash IS NULL').run(defaultHash);
  db.prepare("UPDATE doctors SET email = LOWER(REPLACE(nmc_reg_no, ' ', '')) || '@clinic.in' WHERE email IS NULL").run();
  db.prepare('UPDATE patients SET password_hash = ? WHERE password_hash IS NULL').run(defaultHash);
  db.prepare("UPDATE patients SET email = LOWER(patient_code) || '@patient.in' WHERE email IS NULL").run();

  const existingClinics = db.prepare('SELECT COUNT(*) as c FROM clinics').get().c;
  if (existingClinics > 0) return;

  createSampleLabSvg('sample_lab_rishith.svg', 'Rishith Sharma (Age 44, M)', '2026-11-18', [
    { name: 'HbA1c (Glycated Hemoglobin)', value: '7.2', unit: '%', ref: '< 7.0%' },
    { name: 'Fasting Plasma Glucose', value: '126', unit: 'mg/dL', ref: '70 - 99 mg/dL' },
    { name: 'Post-Prandial (PP) Glucose', value: '168', unit: 'mg/dL', ref: '< 140 mg/dL' },
    { name: 'LDL Cholesterol', value: '142', unit: 'mg/dL', ref: '< 100 mg/dL' },
  ]);
  createSampleLabSvg('sample_lab_ramesh.svg', 'Ramesh K. (Age 62, M)', '2026-11-15', [
    { name: 'HbA1c (Glycated Hemoglobin)', value: '8.1', unit: '%', ref: '< 7.0%' },
    { name: 'Fasting Plasma Glucose', value: '154', unit: 'mg/dL', ref: '80 - 130 mg/dL' },
    { name: 'LDL Cholesterol', value: '94', unit: 'mg/dL', ref: '< 100 mg/dL' },
    { name: 'Systolic / Diastolic BP', value: '150 / 96', unit: 'mmHg', ref: '< 140/90 mmHg' },
  ]);
  createSampleLabSvg('sample_lab_narasimha.svg', 'Narasimha Rao K. (Age 67, M)', '2026-11-10', [
    { name: 'HbA1c (Glycated Hemoglobin)', value: '7.1', unit: '%', ref: '< 7.5% (Elderly)' },
    { name: 'Fasting Plasma Glucose', value: '124', unit: 'mg/dL', ref: '80 - 130 mg/dL' },
    { name: 'LDL Cholesterol', value: '108', unit: 'mg/dL', ref: '< 100 mg/dL' },
    { name: 'Blood Pressure', value: '128 / 78', unit: 'mmHg', ref: '< 140/90 mmHg' },
  ]);

  const insertClinic = db.prepare(
    'INSERT INTO clinics (name, city, specialty_focus, active_doctors) VALUES (?, ?, ?, ?)'
  );
  insertClinic.run('Shivamogga Care Clinic', 'Shivamogga', 'Internal Medicine & Chronic Care', 4);
  insertClinic.run('City Diabetic Centre', 'Shivamogga', 'Endocrinology & Diabetes', 3);
  insertClinic.run('JNNCE Health Clinic', 'Shivamogga', 'Cardiology & Hypertension', 2);

  const insertDoc = db.prepare(
    `INSERT INTO doctors (name, email, password_hash, qualification, specialty, nmc_reg_no, clinic_id, clinic_name, status, document_ref, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertDoc.run('Dr. Ananya Rao', 'ananya.rao@shivamoggacare.in', defaultHash, 'MD (Internal Medicine)', 'Internal Medicine', 'NMC123456', 1, 'Shivamogga Care Clinic', 'Approved', 'KMC_REG_123456.pdf', '2026-01-10T09:00:00Z');
  insertDoc.run('Dr. Priya Kulkarni', 'priya.kulkarni@jnnceclinic.in', defaultHash, 'DM (Cardiology)', 'Cardiology', 'NMC998811', 3, 'JNNCE Health Clinic', 'Approved', 'KMC_REG_998811.pdf', '2026-02-14T10:30:00Z');
  insertDoc.run('Dr. Rakesh M.', 'rakesh.m@citydiabetic.in', defaultHash, 'MD (Endocrinology)', 'Endocrinology', 'NMC554422', 2, 'City Diabetic Centre', 'Approved', 'KMC_REG_554422.pdf', '2026-03-01T11:00:00Z');
  insertDoc.run('Dr. Meera S.', 'meera.s@citydiabetic.in', defaultHash, 'MD (Endocrinology)', 'Endocrinology', 'NMC1234567', 2, 'City Diabetic Centre', 'Pending', 'NMC_CERT_MEERA.pdf', '2026-11-28T09:15:00Z');
  insertDoc.run('Dr. Rohit K.', 'rohit.k@shivamoggacare.in', defaultHash, 'MD (Internal Medicine)', 'Internal Medicine', 'KMC9876543', 1, 'Shivamogga Care Clinic', 'Pending', 'KMC_CERT_ROHIT.pdf', '2026-11-29T14:20:00Z');
  insertDoc.run('Dr. Arjun P.', 'arjun.p@jnnceclinic.in', defaultHash, 'DM (Cardiology)', 'Cardiology', 'NMC7654321', 3, 'JNNCE Health Clinic', 'Pending', 'NMC_CERT_ARJUN.pdf', '2026-11-30T08:40:00Z');
  insertDoc.run('Dr. Vikram N.', 'vikram.n@shivamoggacare.in', defaultHash, 'MBBS', 'General Practice', 'NMC441100', 1, 'Shivamogga Care Clinic', 'Suspended', 'DOC_EXPIRED.pdf', '2026-05-12T12:00:00Z');

  const insertPatient = db.prepare(
    `INSERT INTO patients (
      patient_code, name, email, password_hash, age, gender, phone, diagnosis_mode, diagnosis_label, diagnosis_confirmed,
      assigned_doctor_id, clinic_name, caregiver_name, caregiver_relation, caregiver_consent,
      caregiver_consent_date, caregiver_token, invite_code, invite_claimed, last_visit_date,
      next_followup_date, adherence_pct, preferred_lang, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  insertPatient.run(
    'P10456', 'Rishith Sharma', 'rishith@patient.in', defaultHash, 44, 'Male', '+91-98450-11223', 'known', 'T2DM, Dyslipidemia', 1,
    1, 'Shivamogga Care Clinic', 'Kavya Sharma', 'Spouse', 1,
    '2026-11-28', 'CARE-RISH-882', 'INV-10456', 1, '2026-10-18',
    '2026-12-15', 92, 'EN', '2026-01-12T08:00:00Z'
  );
  insertPatient.run(
    'P10457', 'Ramesh K.', 'ramesh@patient.in', defaultHash, 62, 'Male', '+91-98450-33445', 'known', 'T2DM, Hypertension', 1,
    1, 'Shivamogga Care Clinic', 'Suresh K.', 'Son', 1,
    '2026-10-05', 'CARE-RAM-409', 'INV-10457', 1, '2026-08-15',
    '2026-11-28', 80, 'KN', '2026-01-15T08:00:00Z'
  );
  insertPatient.run(
    'P10458', 'Narasimha Rao K.', 'narasimha@patient.in', defaultHash, 67, 'Male', '+91-98450-55667', 'known', 'T2DM, Hypertension (Elderly)', 1,
    1, 'Shivamogga Care Clinic', 'Rohan K.', 'Son', 1,
    '2026-11-10', 'CARE-NAR-771', 'INV-10458', 1, '2026-09-10',
    '2026-11-15', 86, 'EN', '2026-02-01T08:00:00Z'
  );
  insertPatient.run(
    'P10459', 'Savita M.', 'savita@patient.in', defaultHash, 58, 'Female', '+91-98450-77889', 'known', 'Hypertension', 1,
    1, 'Shivamogga Care Clinic', 'Anil M.', 'Husband', 1,
    '2026-09-12', 'CARE-SAV-310', 'INV-10459', 1, '2026-10-02',
    '2026-12-10', 84, 'HI', '2026-03-01T08:00:00Z'
  );
  insertPatient.run(
    'P10460', 'Iqbal S.', 'iqbal@patient.in', defaultHash, 67, 'Male', '+91-98450-99001', 'unknown', 'Unsure / Not Diagnosed Yet', 0,
    1, 'Shivamogga Care Clinic', 'Zoya S.', 'Daughter', 1,
    '2026-10-20', 'CARE-IQB-520', 'INV-10460', 1, '2026-08-01',
    '2026-11-21', 74, 'EN', '2026-04-10T08:00:00Z'
  );
  insertPatient.run(
    'P10461', 'Meena P.', 'meena@patient.in', defaultHash, 49, 'Female', '+91-98450-22334', 'known', 'Dyslipidemia', 1,
    1, 'Shivamogga Care Clinic', 'Deepak P.', 'Spouse', 0,
    null, 'CARE-MEE-612', 'INV-10461', 1, '2026-10-25',
    '2026-12-20', 88, 'KN', '2026-05-12T08:00:00Z'
  );
  insertPatient.run(
    'P10462', 'Gopal R.', 'gopal@patient.in', defaultHash, 71, 'Male', '+91-98450-66778', 'unknown', 'Unsure / Not Diagnosed Yet', 0,
    1, 'Shivamogga Care Clinic', 'Lakshmi R.', 'Daughter', 1,
    '2026-11-01', 'CARE-GOP-901', 'INV-10462', 1, '2026-09-05',
    '2026-11-18', 68, 'KN', '2026-06-18T08:00:00Z'
  );

  const insertReport = db.prepare(
    `INSERT INTO lab_reports (
      patient_id, file_name, file_url, report_date, uploaded_by_role,
      verification_status, avg_confidence, biomarkers_json, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const rishithHistory = [
    ['2026-01-18', 8.1, 146, 192, 158, 0.96, 'Verified'],
    ['2026-02-20', 7.8, 138, 184, 152, 0.95, 'Verified'],
    ['2026-04-14', 7.5, 134, 176, 149, 0.97, 'Verified'],
    ['2026-06-19', 7.4, 130, 172, 146, 0.96, 'Verified'],
    ['2026-08-22', 7.3, 128, 170, 144, 0.98, 'Verified'],
    ['2026-11-18', 7.2, 126, 168, 142, 0.96, 'Verified'],
  ];
  for (const [dt, a1c, fg, pp, ldl, conf, st] of rishithHistory) {
    insertReport.run(
      1,
      dt === '2026-11-18' ? 'Lab_Report.pdf' : `Lab_Report_${dt}.pdf`,
      '/uploads/sample_lab_rishith.svg',
      dt,
      'patient',
      st,
      conf,
      JSON.stringify([
        { key: 'hba1c', name: 'HbA1c', value: a1c, unit: '%', confidence: 0.99 },
        { key: 'fasting_glucose', name: 'Fasting Glucose', value: fg, unit: 'mg/dL', confidence: 0.97 },
        { key: 'pp_glucose', name: 'PP Glucose', value: pp, unit: 'mg/dL', confidence: 0.94 },
        { key: 'ldl', name: 'LDL Cholesterol', value: ldl, unit: 'mg/dL', confidence: 0.93 },
      ]),
      'Routine quarterly metabolic panel',
      `${dt}T10:00:00Z`
    );
  }

  const rameshHistory = [
    ['2026-01-15', 7.0, 118, 156, 98],
    ['2026-03-18', 7.1, 124, 160, 96],
    ['2026-05-20', 7.2, 128, 168, 95],
    ['2026-08-15', 7.6, 142, 186, 95],
    ['2026-11-15', 8.1, 154, 210, 94],
  ];
  for (const [dt, a1c, fg, pp, ldl] of rameshHistory) {
    insertReport.run(
      2,
      dt === '2026-11-15' ? 'Lab_Report_15Nov26.pdf' : `Lab_Ramesh_${dt}.pdf`,
      '/uploads/sample_lab_ramesh.svg',
      dt,
      'patient',
      dt === '2026-11-15' ? 'Pending Verification' : 'Verified',
      dt === '2026-11-15' ? 0.87 : 0.96,
      JSON.stringify([
        { key: 'hba1c', name: 'HbA1c', value: a1c, unit: '%', confidence: dt === '2026-11-15' ? 0.86 : 0.98 },
        { key: 'fasting_glucose', name: 'Fasting Glucose', value: fg, unit: 'mg/dL', confidence: 0.94 },
        { key: 'pp_glucose', name: 'PP Glucose', value: pp, unit: 'mg/dL', confidence: 0.85 },
        { key: 'ldl', name: 'LDL Cholesterol', value: ldl, unit: 'mg/dL', confidence: 0.92 },
      ]),
      dt === '2026-11-15' ? 'Patient requested doctor verification for blurred slip' : 'Follow-up lab',
      `${dt}T11:30:00Z`
    );
  }

  const narasimhaHistory = [
    ['2026-03-10', 7.5, 136, 178, 118, 'Verified', 0.95],
    ['2026-06-12', 7.3, 130, 170, 112, 'Verified', 0.96],
    ['2026-09-10', 7.2, 126, 166, 110, 'Verified', 0.97],
    ['2026-11-10', 7.1, 124, 160, 108, 'Pending Verification', 0.89],
  ];
  for (const [dt, a1c, fg, pp, ldl, st, conf] of narasimhaHistory) {
    insertReport.run(
      3,
      `Lab_Narasimha_${dt}.pdf`,
      '/uploads/sample_lab_narasimha.svg',
      dt,
      'caregiver',
      st,
      conf,
      JSON.stringify([
        { key: 'hba1c', name: 'HbA1c', value: a1c, unit: '%', confidence: 0.98 },
        { key: 'fasting_glucose', name: 'Fasting Glucose', value: fg, unit: 'mg/dL', confidence: 0.94 },
        { key: 'pp_glucose', name: 'PP Glucose', value: pp, unit: 'mg/dL', confidence: 0.84 },
        { key: 'ldl', name: 'LDL Cholesterol', value: ldl, unit: 'mg/dL', confidence: 0.88 },
      ]),
      st === 'Pending Verification' ? 'Needs caregiver/doctor confirmation on LDL & PP Glucose' : 'Verified',
      `${dt}T09:15:00Z`
    );
  }

  insertReport.run(
    4, 'Savita_Lab_Nov.pdf', '/uploads/sample_lab_ramesh.svg', '2026-11-12', 'patient', 'Verified', 0.95,
    JSON.stringify([
      { key: 'hba1c', name: 'HbA1c', value: 6.2, unit: '%', confidence: 0.97 },
      { key: 'fasting_glucose', name: 'Fasting Glucose', value: 96, unit: 'mg/dL', confidence: 0.96 },
      { key: 'ldl', name: 'LDL Cholesterol', value: 112, unit: 'mg/dL', confidence: 0.93 },
    ]),
    'Hypertension panel', '2026-11-12T10:00:00Z'
  );
  insertReport.run(
    5, 'Iqbal_Lab_Aug.pdf', '/uploads/sample_lab_ramesh.svg', '2026-08-01', 'patient', 'Pending Verification', 0.84,
    JSON.stringify([
      { key: 'hba1c', name: 'HbA1c', value: 7.4, unit: '%', confidence: 0.83 },
      { key: 'fasting_glucose', name: 'Fasting Glucose', value: 138, unit: 'mg/dL', confidence: 0.85 },
      { key: 'ldl', name: 'LDL Cholesterol', value: 128, unit: 'mg/dL', confidence: 0.84 },
    ]),
    'Unknown diagnosis walk-in slip', '2026-08-01T10:00:00Z'
  );
  insertReport.run(
    6, 'Meena_Lipid_Nov.pdf', '/uploads/sample_lab_rishith.svg', '2026-11-19', 'patient', 'Verified', 0.94,
    JSON.stringify([
      { key: 'hba1c', name: 'HbA1c', value: 6.1, unit: '%', confidence: 0.97 },
      { key: 'fasting_glucose', name: 'Fasting Glucose', value: 94, unit: 'mg/dL', confidence: 0.95 },
      { key: 'ldl', name: 'LDL Cholesterol', value: 142, unit: 'mg/dL', confidence: 0.91 },
    ]),
    'LDL rose from 118 to 142 mg/dL', '2026-11-19T10:00:00Z'
  );
  insertReport.run(
    7, 'Gopal_Panel_Nov.pdf', '/uploads/sample_lab_ramesh.svg', '2026-11-14', 'caregiver', 'Pending Verification', 0.82,
    JSON.stringify([
      { key: 'hba1c', name: 'HbA1c', value: 8.6, unit: '%', confidence: 0.81 },
      { key: 'fasting_glucose', name: 'Fasting Glucose', value: 168, unit: 'mg/dL', confidence: 0.84 },
      { key: 'ldl', name: 'LDL Cholesterol', value: 152, unit: 'mg/dL', confidence: 0.80 },
    ]),
    'Multiple abnormal values, blurred photo', '2026-11-14T10:00:00Z'
  );

  const insertVital = db.prepare(
    `INSERT INTO vitals_logs (
      patient_id, log_date, systolic_bp, diastolic_bp, fasting_sugar, pp_sugar, weight_bmi, medication_taken, source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertVital.run(1, '2026-11-02', 124, 82, 116, 152, 24.8, 1, 'home', '2026-11-02T07:30:00Z');
  insertVital.run(1, '2026-11-16', 122, 80, 112, 148, 24.6, 1, 'home', '2026-11-16T07:30:00Z');
  insertVital.run(1, '2026-11-29', 120, 80, 110, 145, 24.5, 1, 'home', '2026-11-29T07:30:00Z');
  insertVital.run(2, '2026-01-15', 132, 84, 118, 156, 26.2, 1, 'clinic', '2026-01-15T10:00:00Z');
  insertVital.run(2, '2026-03-18', 136, 86, 124, 160, 26.3, 1, 'home', '2026-03-18T08:00:00Z');
  insertVital.run(2, '2026-05-20', 140, 88, 128, 168, 26.4, 1, 'home', '2026-05-20T08:00:00Z');
  insertVital.run(2, '2026-08-15', 144, 92, 142, 186, 26.5, 0, 'home', '2026-08-15T08:00:00Z');
  insertVital.run(2, '2026-11-26', 150, 96, 154, 210, 26.7, 0, 'home', '2026-11-26T08:00:00Z');
  insertVital.run(3, '2026-09-10', 130, 80, 126, 166, 24.2, 1, 'clinic', '2026-09-10T09:00:00Z');
  insertVital.run(3, '2026-11-10', 128, 78, 124, 160, 24.1, 1, 'home', '2026-11-10T08:00:00Z');
  insertVital.run(4, '2026-11-25', 150, 96, 98, 134, 25.0, 1, 'home', '2026-11-25T08:00:00Z');
  insertVital.run(5, '2026-10-12', 138, 86, 136, 178, 27.1, 0, 'home', '2026-10-12T08:00:00Z');
  insertVital.run(6, '2026-11-20', 124, 78, 94, 126, 23.4, 1, 'home', '2026-11-20T08:00:00Z');
  insertVital.run(7, '2026-11-24', 158, 98, 168, 224, 28.4, 0, 'home', '2026-11-24T08:00:00Z');

  const insertInst = db.prepare(
    `INSERT INTO doctor_instructions (patient_id, doctor_id, title, category, due_date, completed, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertInst.run(1, 1, 'Take Metformin 500 mg (BD)', 'medication', '2026-12-15', 1, '2026-11-18T10:30:00Z');
  insertInst.run(1, 1, 'Monitor BP for 1 week', 'vitals', '2026-11-25', 1, '2026-11-18T10:30:00Z');
  insertInst.run(1, 1, 'Repeat HbA1c in 3 months', 'lab', '2027-02-18', 0, '2026-11-18T10:30:00Z');
  insertInst.run(3, 1, 'Continue Metformin 500 mg (BD)', 'medication', '2026-12-01', 1, '2026-10-10T10:00:00Z');
  insertInst.run(3, 1, 'Log BP at home daily', 'vitals', '2026-12-01', 1, '2026-10-10T10:00:00Z');
  insertInst.run(3, 1, 'Repeat HbA1c (Lab test)', 'lab', '2026-12-05', 0, '2026-10-10T10:00:00Z');
  insertInst.run(3, 1, 'Book OPD review', 'appointment', '2026-11-15', 0, '2026-10-10T10:00:00Z');
  insertInst.run(2, 1, 'Log daily morning BP for 14 days', 'vitals', '2026-12-10', 0, '2026-11-15T12:00:00Z');

  const insertRule = db.prepare(
    `INSERT INTO tier1_rules (
      version, effective_date, is_current, condition_group, parameter_key, parameter_label,
      target_operator, target_min, target_max, unit, target_display, source_guideline
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertRule.run('v3.1', '2026-08-14', 1, 'Diabetes (T2DM)', 'hba1c', 'HbA1c', 'lt', null, 7.0, '%', '< 7.0%', 'ICMR / MoHFW Standard Treatment Workflow');
  insertRule.run('v3.1', '2026-08-14', 1, 'Diabetes (T2DM)', 'fasting_glucose', 'Fasting Glucose', 'range', 80, 130, 'mg/dL', '80 - 130 mg/dL', 'ICMR / MoHFW Standard Treatment Workflow');
  insertRule.run('v3.1', '2026-08-14', 1, 'Diabetes (T2DM)', 'pp_glucose', 'Post-Prandial Glucose', 'lt', null, 180, 'mg/dL', '< 180 mg/dL', 'ICMR / MoHFW Standard Treatment Workflow');
  insertRule.run('v3.1', '2026-08-14', 1, 'Hypertension', 'systolic_bp', 'Systolic BP', 'lt', null, 140, 'mmHg', '< 140 mmHg', 'ICMR Hypertension Guideline');
  insertRule.run('v3.1', '2026-08-14', 1, 'Hypertension', 'diastolic_bp', 'Diastolic BP', 'lt', null, 90, 'mmHg', '< 90 mmHg', 'ICMR Hypertension Guideline');
  insertRule.run('v3.1', '2026-08-14', 1, 'Lipids (Dyslipidemia)', 'ldl', 'LDL Cholesterol', 'lt', null, 100, 'mg/dL', '< 100 mg/dL', 'ICMR Lipid Management STW');
  insertRule.run('v3.0', '2025-01-01', 0, 'Diabetes (T2DM)', 'hba1c', 'HbA1c', 'lt', null, 7.0, '%', '< 7.0%', 'ICMR STW 2025');
  insertRule.run('v3.0', '2025-01-01', 0, 'Diabetes (T2DM)', 'fasting_glucose', 'Fasting Glucose', 'range', 70, 126, 'mg/dL', '70 - 126 mg/dL', 'ICMR STW 2025');
  insertRule.run('v2.0', '2023-03-10', 0, 'Diabetes (T2DM)', 'hba1c', 'HbA1c', 'lt', null, 7.5, '%', '< 7.5%', 'ICMR STW 2023');

  const insertOverride = db.prepare(
    `INSERT INTO tier2_overrides (
      patient_id, doctor_id, parameter_key, parameter_label, tier1_baseline,
      custom_target_max, custom_target_display, reason, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertOverride.run(2, 1, 'hba1c', 'HbA1c', '< 7.0%', 7.5, '< 7.5% (Elderly)', 'Elderly patient (62 yrs) — avoid hypoglycemia risk', '2026-11-15T11:45:00Z');
  insertOverride.run(2, 1, 'systolic_bp', 'BP (Systolic)', '< 140/90 mmHg', 130, '< 130/80 mmHg (CKD)', 'Early renal protection target', '2026-11-15T11:45:00Z');
  insertOverride.run(3, 1, 'hba1c', 'HbA1c', '< 7.0%', 7.5, '< 7.5% (Elderly)', 'Age 67 individualized glycemic target', '2026-11-10T10:00:00Z');

  const insertTransfer = db.prepare(
    `INSERT INTO doctor_transfers (
      patient_id, from_doctor_id, to_doctor_id, clinical_note, reason, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertTransfer.run(
    1, 1, 2,
    'LDL persistently 142 mg/dL on baseline statin; recommend lipid & cardiovascular risk specialist review.',
    'Specialist Cardiology / Lipid Consult',
    'Awaiting Patient Consent',
    '2026-11-27T16:40:00Z'
  );

  const insertAudit = db.prepare(
    `INSERT INTO audit_logs (timestamp, event_type, clinic_name, actor_name, actor_role, details, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertAudit.run('2026-11-30T10:24:00Z', 'Report Verification', 'Shivamogga Care Clinic', 'Dr. Ananya R.', 'Doctor', 'Lab report verified (HbA1c 7.1%)', 'Success');
  insertAudit.run('2026-11-29T18:18:00Z', 'Tier 2 Rule Override', 'City Diabetic Centre', 'Dr. Rakesh M.', 'Doctor', 'HbA1c target updated to < 7.5% (Age 72 yrs)', 'Success');
  insertAudit.run('2026-11-28T11:03:00Z', 'Caregiver Consent', 'Shivamogga Care Clinic', 'Patient (P10456)', 'Patient', 'Caregiver access enabled (Patient ID: P10456)', 'Success');
  insertAudit.run('2026-11-27T16:40:00Z', 'Doctor-to-Doctor Transfer', 'JNNCE Health Clinic', 'Dr. Ananya Rao', 'Doctor', 'Transfer initiated to Dr. Priya K. (Cardiology) — awaiting consent', 'Success');
  insertAudit.run('2026-11-26T09:15:00Z', 'Doctor Verification', 'Shivamogga Care Clinic', 'System Admin', 'Admin', 'Approved NMC123456 (Dr. Ananya Rao)', 'Success');
}

seedDatabase();

// Backfill multi-city demo clinicians/clinics & seed sample consultation if consultations table is empty
const consultCount = db.prepare('SELECT COUNT(*) as c FROM consultations').get().c;
if (consultCount === 0) {
  const p1 = db.prepare("SELECT id FROM patients WHERE patient_code = 'P10456'").get();
  const d1 = db.prepare("SELECT id, clinic_name FROM doctors WHERE status = 'Approved' ORDER BY id ASC LIMIT 1").get();
  if (p1 && d1) {
    db.prepare(
      `INSERT INTO consultations (
        patient_id, doctor_id, clinic_name, appointment_date, preferred_time, consultation_mode,
        reason, status, created_by_role, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      p1.id,
      d1.id,
      d1.clinic_name,
      '2026-12-15',
      '10:30 AM',
      'In-Clinic',
      'Quarterly HbA1c & Lipid follow-up review',
      'Confirmed',
      'patient',
      '2026-12-01T09:00:00Z',
      '2026-12-01T09:30:00Z'
    );
  }
}

// Seed extra regional verified specialists for condition + relocation matching if none outside Shivamogga exist yet
const bangaloreDoc = db.prepare("SELECT id FROM doctors WHERE LOWER(city) = 'bengaluru' LIMIT 1").get();
if (!bangaloreDoc) {
  const defaultHash = hashPassword('CareSuite@2026');
  const existingClinic = db.prepare("SELECT id FROM clinics WHERE LOWER(city) = 'bengaluru' LIMIT 1").get();
  const blrClinicId = existingClinic
    ? existingClinic.id
    : Number(
        db
          .prepare('INSERT INTO clinics (name, city, specialty_focus, active_doctors) VALUES (?, ?, ?, ?)')
          .run('Bengaluru Metro Endocrine Centre', 'Bengaluru', 'Diabetes, Thyroid & Lipid Care', 2).lastInsertRowid
      );
  db.prepare(
    `INSERT OR IGNORE INTO doctors (name, email, password_hash, qualification, specialty, nmc_reg_no, clinic_id, clinic_name, city, status, document_ref, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Approved', ?, ?)`
  ).run(
    'Dr. Kavitha Nair',
    'kavitha.nair@blrendo.in',
    defaultHash,
    'DM (Endocrinology)',
    'Endocrinology & Diabetes',
    'NMC881201',
    blrClinicId,
    'Bengaluru Metro Endocrine Centre',
    'Bengaluru',
    'KMC_REG_881201.pdf',
    '2026-06-01T09:00:00Z'
  );
  const mysClinicId = Number(
    db
      .prepare('INSERT INTO clinics (name, city, specialty_focus, active_doctors) VALUES (?, ?, ?, ?)')
      .run('Mysuru Heart & Chronic Care', 'Mysuru', 'Cardiology & Hypertension', 1).lastInsertRowid
  );
  db.prepare(
    `INSERT OR IGNORE INTO doctors (name, email, password_hash, qualification, specialty, nmc_reg_no, clinic_id, clinic_name, city, status, document_ref, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Approved', ?, ?)`
  ).run(
    'Dr. Siddharth Hegde',
    'siddharth.hegde@mysurucare.in',
    defaultHash,
    'DM (Cardiology)',
    'Cardiology & Hypertension',
    'NMC774410',
    mysClinicId,
    'Mysuru Heart & Chronic Care',
    'Mysuru',
    'KMC_REG_774410.pdf',
    '2026-06-15T09:00:00Z'
  );
}

export default db;
export { uploadsDir };
