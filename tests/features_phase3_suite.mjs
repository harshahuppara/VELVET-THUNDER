import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from '../server/db.js';
import { signSessionToken } from '../server/services/securityService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const BASE_URL = 'http://localhost:5000';

const results = [];
function record(id, name, passed, details) {
  results.push({ id, name, passed, details });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id} | ${name} -> ${details}`);
}

async function runSuite() {
  const doc1 = db.prepare("SELECT id, name FROM doctors WHERE status = 'Approved' ORDER BY id ASC LIMIT 1").get();
  const doc2 = db.prepare("SELECT id, name FROM doctors WHERE status = 'Approved' AND id != ? ORDER BY id ASC LIMIT 1").get(doc1.id);
  const doc1Token = signSessionToken({ role: 'doctor', id: doc1.id, name: doc1.name });
  const doc2Token = signSessionToken({ role: 'doctor', id: doc2.id, name: doc2.name });

  let createdPatientId = null;
  let createdPatientCode = null;
  let createdConsultId = null;
  let createdReportUrl = null;
  const testEmail = `__p3_test_${Date.now()}@example.com`;

  try {
    // FEAT-01: Condition & city doctor recommendations + self-registration without forced Dr #1 lock
    const recRes = await fetch(`${BASE_URL}/api/public/doctors/recommend?condition=${encodeURIComponent('T2DM')}&city=${encodeURIComponent('Bengaluru')}`);
    const recBody = await recRes.json();
    const blrTop = recBody.doctors?.[0];

    const signupRes = await fetch(`${BASE_URL}/api/public/auth/patient/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test SelfRegistered',
        email: testEmail,
        phone: '+91-9000011111',
        password: 'TestPass@2026',
        age: 50,
        gender: 'Female',
        city: 'Bengaluru',
        diagnosisMode: 'known',
        diagnosisLabel: 'Type 2 Diabetes (T2DM)',
      }),
    });
    const signupBody = await signupRes.json();
    createdPatientId = signupBody.user?.id;
    createdPatientCode = signupBody.user?.code;
    const patToken = signupBody.token;

    const dashInitRes = await fetch(`${BASE_URL}/api/patient/${createdPatientId}/dashboard`, {
      headers: { Authorization: `Bearer ${patToken}` },
    });
    const dashInit = await dashInitRes.json();

    record(
      'FEAT-01',
      'Self-registration recommends condition/city doctors without locking to default doctor',
      recRes.status === 200 &&
        Boolean(blrTop?.city?.toLowerCase().includes('bengaluru')) &&
        signupRes.status === 201 &&
        dashInit.doctor === null &&
        Array.isArray(signupBody.recommendedDoctors) &&
        signupBody.recommendedDoctors.length >= 1,
      `recCity=${blrTop?.city}, code=${createdPatientCode}, initDoc=${dashInit.doctor}, recs=${signupBody.recommendedDoctors?.length}`
    );

    // FEAT-02: Patient pre-books consultation -> Doctor confirms & completes
    const bookRes = await fetch(`${BASE_URL}/api/patient/${createdPatientId}/consultations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patToken}` },
      body: JSON.stringify({
        doctor_id: doc2.id,
        appointment_date: '2026-12-22',
        preferred_time: '11:15 AM',
        consultation_mode: 'Tele-Consult',
        reason: 'New diabetes baseline review',
      }),
    });
    const bookBody = await bookRes.json();
    createdConsultId = bookBody.consultation?.id;

    const docConsultConfirm = await fetch(`${BASE_URL}/api/doctor/consultations/${createdConsultId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc2Token}` },
      body: JSON.stringify({ status: 'Confirmed', doctor_notes: 'Bring morning fasting sugar.' }),
    });
    const docConsultConfirmBody = await docConsultConfirm.json();

    record(
      'FEAT-02',
      'Consultation pre-booking created by patient and confirmed by doctor',
      bookRes.status === 201 &&
        bookBody.consultation?.status === 'Requested' &&
        docConsultConfirm.status === 200 &&
        docConsultConfirmBody.status === 'Confirmed',
      `consultId=${createdConsultId}, confirmed=${docConsultConfirmBody.status}`
    );

    // FEAT-03: Doctor searches patient by Unique Patient ID & requests access -> Patient approves Summary Only -> verified isolation
    const lookupRes = await fetch(`${BASE_URL}/api/doctor/patients/lookup?patientCode=${encodeURIComponent(createdPatientCode)}`, {
      headers: { Authorization: `Bearer ${doc1Token}` },
    });
    const lookupBody = await lookupRes.json();

    const reqAccessRes = await fetch(`${BASE_URL}/api/doctor/access-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({
        patient_code: createdPatientCode,
        requested_scope: 'full_history',
        reason: 'Second opinion endocrine review',
      }),
    });
    const reqAccessBody = await reqAccessRes.json();

    // Patient approves ONLY summary_only and disables upload for doc1 initially
    const respondGrantRes = await fetch(`${BASE_URL}/api/patient/access-grants/${reqAccessBody.id}/respond`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patToken}` },
      body: JSON.stringify({
        status: 'Approved',
        share_scope: 'summary_only',
        allow_upload: false,
      }),
    });
    const respondGrantBody = await respondGrantRes.json();

    const briefSummaryRes = await fetch(`${BASE_URL}/api/doctor/patients/${createdPatientId}/brief`, {
      headers: { Authorization: `Bearer ${doc1Token}` },
    });
    const briefSummary = await briefSummaryRes.json();

    const byDateBlockedRes = await fetch(`${BASE_URL}/api/doctor/patients/${createdPatientId}/records/by-date?date=2026-12-22`, {
      headers: { Authorization: `Bearer ${doc1Token}` },
    });
    const byDateBlocked = await byDateBlockedRes.json();

    record(
      'FEAT-03',
      'Unique ID lookup + Summary-Only share scope isolates history & blocks unauthorized doctor upload',
      lookupRes.status === 200 &&
        !lookupBody.patient?.reports &&
        reqAccessRes.status === 201 &&
        respondGrantRes.status === 200 &&
        respondGrantBody.share_scope === 'summary_only' &&
        briefSummary.shareScope === 'summary_only' &&
        briefSummary.allowUpload === false &&
        byDateBlocked.summaryOnlyRestricted === true,
      `lookup=${lookupBody.patient?.patient_code}, scope=${briefSummary.shareScope}, allowUp=${briefSummary.allowUpload}, dateBlocked=${byDateBlocked.summaryOnlyRestricted}`
    );

    // FEAT-04: Patient upgrades grant to full_history + allow_upload -> Doctor uploads consultation lab slip + auto Doctor Approved
    await fetch(`${BASE_URL}/api/patient/access-grants/${reqAccessBody.id}/respond`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patToken}` },
      body: JSON.stringify({ status: 'Approved', share_scope: 'full_history', allow_upload: true }),
    });

    const tmpLab = path.join(os.tmpdir(), `doc_consult_lab_${Date.now()}.txt`);
    fs.writeFileSync(tmpLab, 'Patient Report\nHbA1c: 7.3 %\nFasting Glucose: 121 mg/dL\n', 'utf8');
    let docUploadRes;
    let docUploadBody;
    try {
      const fd = new FormData();
      fd.append('file', new Blob([fs.readFileSync(tmpLab)], { type: 'text/plain' }), 'consult_lab.txt');
      fd.append('autoApprove', 'true');
      docUploadRes = await fetch(`${BASE_URL}/api/doctor/patients/${createdPatientId}/reports/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${doc1Token}` },
        body: fd,
      });
      docUploadBody = await docUploadRes.json();
      createdReportUrl = docUploadBody.fileUrl;
    } finally {
      if (fs.existsSync(tmpLab)) fs.unlinkSync(tmpLab);
    }

    // Fetch particular date records in detail (#8)
    const todayStr = new Date().toISOString().slice(0, 10);
    const patDateRes = await fetch(`${BASE_URL}/api/patient/${createdPatientId}/records/by-date?date=${todayStr}`, {
      headers: { Authorization: `Bearer ${patToken}` },
    });
    const patDateBody = await patDateRes.json();

    record(
      'FEAT-04',
      'Doctor consultation upload (auto Doctor Approved) + Date-specific record inspector work cleanly',
      docUploadRes.status === 201 &&
        docUploadBody.doctor_approval_status === 'Doctor Approved' &&
        patDateRes.status === 200 &&
        patDateBody.reports?.length >= 1,
      `docUp=${docUploadBody.doctor_approval_status}, bio=${docUploadBody.biomarkers?.length}, dateReports=${patDateBody.reports?.length}`
    );

    // FEAT-05: Relocation recommendations + Patient record export + Remove Doctor & Purge From Doctor History
    const relocRecRes = await fetch(`${BASE_URL}/api/doctor/recommend?condition=Cardiology&city=Mysuru`, {
      headers: { Authorization: `Bearer ${doc1Token}` },
    });
    const relocRecBody = await relocRecRes.json();

    const exportRes = await fetch(`${BASE_URL}/api/patient/${createdPatientId}/records/export`, {
      headers: { Authorization: `Bearer ${patToken}` },
    });
    const exportBody = await exportRes.json();

    const purgeDocRes = await fetch(`${BASE_URL}/api/patient/${createdPatientId}/doctors/${doc1.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${patToken}` },
    });
    const purgeDocBody = await purgeDocRes.json();

    const doc1BlockedAfterPurge = await fetch(`${BASE_URL}/api/doctor/patients/${createdPatientId}/brief`, {
      headers: { Authorization: `Bearer ${doc1Token}` },
    });
    const patStillHasReports = await fetch(`${BASE_URL}/api/patient/${createdPatientId}/dashboard`, {
      headers: { Authorization: `Bearer ${patToken}` },
    });
    const patDashAfter = await patStillHasReports.json();

    record(
      'FEAT-05',
      'Relocation city recommender + Record export + Remove Doctor purges doctor access while keeping patient vault',
      relocRecRes.status === 200 &&
        relocRecBody.doctors?.some((d) => String(d.city).toLowerCase().includes('mysuru')) &&
        exportRes.status === 200 &&
        exportBody.lab_reports?.length >= 1 &&
        purgeDocRes.status === 200 &&
        purgeDocBody.removed === true &&
        doc1BlockedAfterPurge.status === 403 &&
        patDashAfter.clinical?.reports?.length >= 1,
      `reloc=${relocRecBody.doctors?.[0]?.city}, exported=${exportBody.lab_reports?.length}, postPurgeDoc=${doc1BlockedAfterPurge.status}, vaultReports=${patDashAfter.clinical?.reports?.length}`
    );
  } finally {
    if (createdReportUrl) {
      const fname = path.basename(createdReportUrl);
      const fullPath = path.join(rootDir, 'server', 'uploads', fname);
      if (fs.existsSync(fullPath)) {
        try { fs.unlinkSync(fullPath); } catch { /* ignore */ }
      }
    }
    if (createdPatientId) {
      db.prepare('DELETE FROM consultations WHERE patient_id = ?').run(createdPatientId);
      db.prepare('DELETE FROM doctor_patient_access WHERE patient_id = ?').run(createdPatientId);
      db.prepare('DELETE FROM lab_verification_events WHERE patient_id = ?').run(createdPatientId);
      db.prepare('DELETE FROM lab_reports WHERE patient_id = ?').run(createdPatientId);
      db.prepare('DELETE FROM patients WHERE id = ?').run(createdPatientId);
    }
    if (createdPatientCode) {
      db.prepare('DELETE FROM audit_logs WHERE details LIKE ?').run(`%${createdPatientCode.slice(-3)}%`);
    }
  }

  const failed = results.filter((r) => !r.passed);
  console.log(`\nPhase 3 Feature Suite Summary: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed.`);
  if (failed.length > 0) process.exit(1);
}

runSuite().catch((err) => {
  console.error('Fatal feature test error:', err);
  process.exit(1);
});
