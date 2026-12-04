import { useEffect, useState } from 'react';
import {
  HeartPulse,
  Stethoscope,
  Users,
  ShieldCheck,
  ArrowRight,
  Mail,
  Phone,
  MapPin,
  Clock,
  Lock,
  Languages,
  Activity,
  Send,
} from 'lucide-react';
import { apiRequest } from '../../api.js';
import BrandLogo from './BrandLogo.jsx';

const PLATFORM_PILLARS = [
  {
    id: 'patient',
    title: 'For Patients',
    subtitle: 'Understand your health in plain language.',
    icon: HeartPulse,
    points: [
      'Inclusive onboarding including Unknown Diagnosis Mode',
      'Upload lab PDFs or printed slip photos for AI biomarker extraction',
      'Amber clarity alerts with English, Kannada & Hindi Voice Read-Aloud',
      '15-second home BP, fasting sugar & medication adherence logging',
    ],
  },
  {
    id: 'doctor',
    title: 'For Doctors & Clinics',
    subtitle: 'Focus OPD minutes where clinical trends demand action.',
    icon: Stethoscope,
    points: [
      'NMC / State Medical Council verified clinician workspace',
      'Exception-only triage surfacing rising, abnormal & overdue cases',
      '15-second pre-consult clinical brief with original lab proof',
      'Tier 2 per-patient overrides preserving national ICMR baselines',
    ],
  },
  {
    id: 'caregiver',
    title: 'For Family Caregivers',
    subtitle: 'Coordinate care for elderly relatives with explicit consent.',
    icon: Users,
    points: [
      'Consent-gated access controlled directly by the patient',
      'Assisted lab upload & pending extraction verification',
      'Shared doctor instructions, fasting prep & clinic visit questions',
      'Early escalation alerts when OPD follow-ups become overdue',
    ],
  },
  {
    id: 'admin',
    title: 'For Hospital Governance',
    subtitle: 'Auditable standards across every clinic and AI extraction.',
    icon: ShieldCheck,
    points: [
      'Clinician credential verification (Approve / Suspend)',
      'ICMR / MoHFW Tier 1 clinical standard compliance',
      'Immutable audit trail for overrides, consents & transfers',
      'Gemini extraction confidence monitoring across clinics',
    ],
  },
];

export default function LandingHome({ onAuthenticated }) {
  const [overview, setOverview] = useState(null);

  const [authRole, setAuthRole] = useState('patient');
  const [authMode, setAuthMode] = useState('signin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [age, setAge] = useState('45');
  const [gender, setGender] = useState('Male');
  const [diagnosisMode, setDiagnosisMode] = useState('known');
  const [diagnosisLabel, setDiagnosisLabel] = useState('Type 2 Diabetes (T2DM)');
  const [caregiverName, setCaregiverName] = useState('');
  const [qualification, setQualification] = useState('MD (Internal Medicine)');
  const [specialty, setSpecialty] = useState('Internal Medicine');
  const [nmcRegNo, setNmcRegNo] = useState('');
  const [clinicName, setClinicName] = useState('Shivamogga Care Clinic');
  const [city, setCity] = useState('Shivamogga');
  const [suggestedDoctors, setSuggestedDoctors] = useState([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [caregiverToken, setCaregiverToken] = useState('');
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactOrg, setContactOrg] = useState('');
  const [inquiryType, setInquiryType] = useState('Clinic Onboarding');
  const [contactMessage, setContactMessage] = useState('');
  const [contactStatus, setContactStatus] = useState('');
  const [contactError, setContactError] = useState('');
  const [sendingContact, setSendingContact] = useState(false);

  useEffect(() => {
    apiRequest('/public/overview')
      .then(setOverview)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (authRole === 'patient' && authMode === 'signup') {
      const cond = diagnosisMode === 'known' ? diagnosisLabel : 'General Chronic Care';
      apiRequest(`/public/doctors/recommend?condition=${encodeURIComponent(cond)}&city=${encodeURIComponent(city)}`)
        .then((res) => setSuggestedDoctors(res.doctors || []))
        .catch(() => {});
    }
  }, [authRole, authMode, diagnosisMode, diagnosisLabel, city]);

  function switchRole(role) {
    setAuthRole(role);
    setAuthMode('signin');
    setAuthError('');
    setAuthNotice('');
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setSubmittingAuth(true);

    try {
      if (authRole === 'patient') {
        if (authMode === 'signup') {
          const session = await apiRequest('/public/auth/patient/signup', {
            method: 'POST',
            body: JSON.stringify({
              name: fullName,
              email,
              phone,
              password,
              age,
              gender,
              city,
              diagnosisMode,
              diagnosisLabel,
              caregiverName,
              assigned_doctor_id: selectedDoctorId ? Number(selectedDoctorId) : null,
            }),
          });
          onAuthenticated(session);
        } else if (authMode === 'invite') {
          const session = await apiRequest('/public/auth/patient/signin', {
            method: 'POST',
            body: JSON.stringify({ mode: 'invite', inviteCode }),
          });
          onAuthenticated(session);
        } else {
          const session = await apiRequest('/public/auth/patient/signin', {
            method: 'POST',
            body: JSON.stringify({ mode: 'password', identifier, password }),
          });
          onAuthenticated(session);
        }
      } else if (authRole === 'doctor') {
        if (authMode === 'signup') {
          const res = await apiRequest('/public/auth/doctor/signup', {
            method: 'POST',
            body: JSON.stringify({
              name: fullName,
              email,
              password,
              qualification,
              specialty,
              nmc_reg_no: nmcRegNo,
              clinic_name: clinicName,
              city,
            }),
          });
          setAuthNotice(res.message);
          setAuthMode('signin');
        } else {
          const session = await apiRequest('/public/auth/doctor/signin', {
            method: 'POST',
            body: JSON.stringify({ identifier, password }),
          });
          onAuthenticated(session);
        }
      } else if (authRole === 'caregiver') {
        const session = await apiRequest('/public/auth/caregiver/signin', {
          method: 'POST',
          body: JSON.stringify({ token: caregiverToken, caregiverName }),
        });
        onAuthenticated(session);
      } else if (authRole === 'admin') {
        const session = await apiRequest('/public/auth/admin/signin', {
          method: 'POST',
          body: JSON.stringify({ email: identifier, password }),
        });
        onAuthenticated(session);
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setSubmittingAuth(false);
    }
  }

  async function handleContactSubmit(e) {
    e.preventDefault();
    setContactError('');
    setContactStatus('');
    setSendingContact(true);
    try {
      const res = await apiRequest('/public/contact', {
        method: 'POST',
        body: JSON.stringify({
          full_name: contactName,
          email: contactEmail,
          phone: contactPhone,
          organization: contactOrg,
          inquiry_type: inquiryType,
          message: contactMessage,
        }),
      });
      setContactStatus(res.message);
      setContactName('');
      setContactEmail('');
      setContactPhone('');
      setContactOrg('');
      setContactMessage('');
    } catch (err) {
      setContactError(err.message);
    } finally {
      setSendingContact(false);
    }
  }

  const currentRules = overview?.currentRules || [];

  return (
    <div>
      {/* HERO BAND: Editorial Advertisement + Embedded Sign-In Portal */}
      <section id="about" className="ct-hero text-white border-b border-black/15">
        <div className="max-w-7xl mx-auto px-4 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-7 space-y-6 pt-2">
            <div className="flex items-center gap-4">
              <BrandLogo size="xl" showText={false} />
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-teal-200">
                Chronic Tracker · ICMR &amp; MoHFW Aligned Chronic Care
              </div>
            </div>

            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.12]">
              Continuous Chronic Care Between Home and Clinic.
            </h1>

            <p className="text-slate-100/90 text-base sm:text-lg leading-relaxed max-w-2xl">
              <strong>Chronic Tracker</strong> unites patients, family caregivers, physicians, and hospital
              administrators on one clinical platform for chronic diseases—turning printed lab slips, handwritten
              prescriptions, and home readings into structured, actionable care.
            </p>

            {/* Non-bento vertical-hairline metric strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-white/20">
              <div className="sm:border-r sm:border-white/15 sm:pr-4">
                <div className="text-xs text-teal-200 font-semibold uppercase tracking-wider">AI Lab Extraction</div>
                <div className="text-sm font-bold text-white mt-1">PDF &amp; Slip OCR + Amber Checks</div>
              </div>
              <div className="sm:border-r sm:border-white/15 sm:pr-4">
                <div className="text-xs text-teal-200 font-semibold uppercase tracking-wider">Multilingual Access</div>
                <div className="text-sm font-bold text-white mt-1">English · ಕನ್ನಡ · हिन्दी Voice</div>
              </div>
              <div>
                <div className="text-xs text-teal-200 font-semibold uppercase tracking-wider">Clinical Governance</div>
                <div className="text-sm font-bold text-white mt-1 ct-mono">
                  ICMR {overview?.activeVersion || 'v3.1'} · Auditable
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-8 pt-2 text-sm">
              <a
                href="#features"
                className="font-semibold text-white border-b-2 border-emerald-300 pb-1 hover:text-emerald-200 transition"
              >
                Explore Platform Capabilities
              </a>
              <a
                href="#contact"
                className="font-semibold text-slate-200 border-b border-white/40 pb-1 hover:text-white transition"
              >
                Onboard Your Clinic →
              </a>
            </div>
          </div>

          {/* Right: Sign-In Portal */}
          <div id="signin" className="lg:col-span-5">
            <div
              className="rounded-xl shadow-2xl border p-6 space-y-5"
              style={{ backgroundColor: 'var(--ct-surface)', color: 'var(--ct-ink)', borderColor: 'var(--ct-border)' }}
            >
              <div>
                <h2 className="text-xl font-bold">Sign In to Chronic Tracker</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--ct-muted)' }}>
                  Select your clinical role to access your workspace
                </p>
              </div>

              <div className="grid grid-cols-4 border-b text-xs font-bold" style={{ borderColor: 'var(--ct-border)' }}>
                {[
                  { id: 'patient', label: 'Patient' },
                  { id: 'doctor', label: 'Doctor' },
                  { id: 'caregiver', label: 'Caregiver' },
                  { id: 'admin', label: 'Hospital Admin' },
                ].map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => switchRole(r.id)}
                    className="pb-2.5 text-center border-b-2 transition cursor-pointer"
                    style={{
                      borderColor: authRole === r.id ? 'var(--ct-primary)' : 'transparent',
                      color: authRole === r.id ? 'var(--ct-primary)' : 'var(--ct-muted)',
                    }}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              {(authRole === 'patient' || authRole === 'doctor') && (
                <div className="flex gap-5 text-xs font-semibold border-b pb-2" style={{ borderColor: 'var(--ct-border)' }}>
                  <button
                    type="button"
                    onClick={() => setAuthMode('signin')}
                    className="cursor-pointer"
                    style={{
                      color: authMode === 'signin' ? 'var(--ct-primary)' : 'var(--ct-muted)',
                      textDecoration: authMode === 'signin' ? 'underline' : 'none',
                      textUnderlineOffset: '4px',
                    }}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode('signup')}
                    className="cursor-pointer"
                    style={{
                      color: authMode === 'signup' ? 'var(--ct-primary)' : 'var(--ct-muted)',
                      textDecoration: authMode === 'signup' ? 'underline' : 'none',
                      textUnderlineOffset: '4px',
                    }}
                  >
                    {authRole === 'doctor' ? 'Register (NMC)' : 'Create Account'}
                  </button>
                  {authRole === 'patient' && (
                    <button
                      type="button"
                      onClick={() => setAuthMode('invite')}
                      className="cursor-pointer"
                      style={{
                        color: authMode === 'invite' ? 'var(--ct-primary)' : 'var(--ct-muted)',
                        textDecoration: authMode === 'invite' ? 'underline' : 'none',
                        textUnderlineOffset: '4px',
                      }}
                    >
                      Claim Clinic Invite
                    </button>
                  )}
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="space-y-3 ct-section-enter" key={`${authRole}-${authMode}`}>
                {authRole === 'patient' && authMode === 'signin' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Email, Phone, or Patient ID</label>
                      <input
                        type="text"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Password</label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        required
                      />
                    </div>
                  </>
                )}

                {authRole === 'patient' && authMode === 'invite' && (
                  <div>
                    <label className="block text-xs font-semibold mb-1">Clinic Invite Code</label>
                    <input
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="Enter invite code from your doctor"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      required
                    />
                  </div>
                )}

                {authRole === 'patient' && authMode === 'signup' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Full Name"
                      className="col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      required
                    />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email address"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      required
                    />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Mobile number"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="number"
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder="Age"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      required
                    />
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                    >
                      <option>Male</option>
                      <option>Female</option>
                      <option>Other</option>
                    </select>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create password"
                      className="col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      required
                    />
                    <select
                      value={diagnosisMode}
                      onChange={(e) => setDiagnosisMode(e.target.value)}
                      className="col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                    >
                      <option value="known">I know my diagnosis</option>
                      <option value="unknown">I am not sure / Not Diagnosed Yet</option>
                    </select>
                    {diagnosisMode === 'known' && (
                      <input
                        type="text"
                        value={diagnosisLabel}
                        onChange={(e) => setDiagnosisLabel(e.target.value)}
                        placeholder="Condition (e.g. T2DM, Hypertension)"
                        className="col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    )}
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="City / Location (e.g. Shivamogga, Bengaluru)"
                      className="col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={caregiverName}
                      onChange={(e) => setCaregiverName(e.target.value)}
                      placeholder="Family caregiver name (optional)"
                      className="col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    {suggestedDoctors.length > 0 && (
                      <div className="col-span-2 space-y-1">
                        <label className="block text-[11px] font-bold text-teal-800">
                          Suggested Verified Doctors for Your Condition &amp; City
                        </label>
                        <select
                          value={selectedDoctorId}
                          onChange={(e) => setSelectedDoctorId(e.target.value)}
                          className="w-full rounded-lg border border-teal-300 bg-teal-50/50 px-2.5 py-1.5 text-xs font-semibold"
                        >
                          <option value="">Choose later inside Patient Portal</option>
                          {suggestedDoctors.map((doc) => (
                            <option key={doc.id} value={doc.id}>
                              {doc.name} · {doc.specialty} ({doc.city}) — {doc.match_reasons?.[0]}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {authRole === 'doctor' && authMode === 'signin' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold mb-1">NMC Registration No. or Email</label>
                      <input
                        type="text"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="NMC Registration Number"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Password</label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        required
                      />
                    </div>
                  </>
                )}

                {authRole === 'doctor' && authMode === 'signup' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Dr. Full Name"
                      className="col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      required
                    />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Clinic email"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      required
                    />
                    <input
                      type="text"
                      value={nmcRegNo}
                      onChange={(e) => setNmcRegNo(e.target.value)}
                      placeholder="NMC / SMC Reg. No."
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      required
                    />
                    <input
                      type="text"
                      value={qualification}
                      onChange={(e) => setQualification(e.target.value)}
                      placeholder="Qualification"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      placeholder="Specialty"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={clinicName}
                      onChange={(e) => setClinicName(e.target.value)}
                      placeholder="Clinic / Hospital Name"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="City"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create password"
                      className="col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      required
                    />
                  </div>
                )}

                {authRole === 'caregiver' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Caregiver Full Name</label>
                      <input
                        type="text"
                        value={caregiverName}
                        onChange={(e) => setCaregiverName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Patient Consent Token</label>
                      <input
                        type="text"
                        value={caregiverToken}
                        onChange={(e) => setCaregiverToken(e.target.value)}
                        placeholder="Enter family token shared by patient"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        required
                      />
                    </div>
                  </>
                )}

                {authRole === 'admin' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Hospital Admin Email</label>
                      <input
                        type="email"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="Hospital admin email"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Password</label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter hospital admin password"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        required
                      />
                    </div>
                  </>
                )}

                {authError && (
                  <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    {authError}
                  </div>
                )}
                {authNotice && (
                  <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    {authNotice}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingAuth}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
                >
                  {submittingAuth
                    ? 'Signing in...'
                    : authMode === 'signup'
                    ? 'Submit Registration'
                    : authMode === 'invite'
                    ? 'Claim Invite & Enter Portal'
                    : 'Sign In'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* WHAT IS A CHRONIC DISEASE & VERIFIED STATS BAND */}
      <section className="ct-band py-14">
        <div className="max-w-7xl mx-auto px-4 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-[0.16em]" style={{ color: 'var(--ct-accent)' }}>
                Why Continuous Care Matters
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold leading-tight">
                What Is a Chronic Disease?
              </h2>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--ct-muted)' }}>
                A <strong>chronic disease</strong> (or noncommunicable disease, NCD) is a long-duration health
                condition—often progressing slowly over years—such as cardiovascular disease, diabetes, chronic
                respiratory illness, kidney disease, or lipid disorders. Unlike acute infections cured by a single
                course of medicine, chronic conditions require continuous home tracking, routine lab monitoring,
                prescription adherence, and timely physician follow-ups.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
              {[
                {
                  stat: '71%–75%',
                  pct: 74,
                  label: 'Share of Global Deaths from Chronic Diseases',
                  source: 'World Health Organization (WHO) — ~41M+ lives annually',
                  accent: 'var(--ct-primary)',
                },
                {
                  stat: '61.8%+',
                  pct: 62,
                  label: 'Deaths in India Caused by Chronic NCDs',
                  source: 'ICMR / PHFI — risen sharply from 37.9% in 1990',
                  accent: 'var(--ct-accent)',
                },
                {
                  stat: '80%+',
                  pct: 82,
                  label: 'Premature Chronic Deaths in LMICs',
                  source: 'WHO — deaths before age 70 in low- & middle-income regions',
                  accent: 'var(--ct-primary)',
                },
                {
                  stat: '32%+',
                  pct: 32,
                  label: 'Indian Mortality from Cardiovascular Conditions',
                  source: 'WHO / ICMR — single largest chronic disease contributor',
                  accent: 'var(--ct-accent)',
                },
              ].map((item) => (
                <div key={item.label} className="border-l-2 pl-4 space-y-1.5" style={{ borderColor: item.accent }}>
                  <div className="text-2xl font-extrabold ct-mono" style={{ color: item.accent }}>
                    {item.stat}
                  </div>
                  <div className="text-xs font-bold" style={{ color: 'var(--ct-ink)' }}>
                    {item.label}
                  </div>
                  <div className="h-1.5 bg-black/10 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${item.pct}%`, backgroundColor: item.accent }}
                    />
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--ct-muted)' }}>
                    {item.source}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* NON-BENTO EDITORIAL CAPABILITIES SECTION (Hairline List Rows, Zero Box Grids) */}
      <section id="features" className="max-w-7xl mx-auto px-4 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4 lg:sticky lg:top-24 self-start space-y-3">
            <div className="text-xs font-bold uppercase tracking-[0.16em]" style={{ color: 'var(--ct-accent)' }}>
              Platform Capabilities
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold leading-tight">
              Built for Every Stakeholder in Chronic Care
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--ct-muted)' }}>
              A unified care narrative connecting home monitoring, OPD clinical briefs, family support, and national guideline governance—without cluttered dashboards.
            </p>
          </div>

          <div className="lg:col-span-8 divide-y" style={{ borderColor: 'var(--ct-border)' }}>
            {PLATFORM_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div key={pillar.id} className="py-7 first:pt-0 grid grid-cols-1 sm:grid-cols-12 gap-4">
                  <div className="sm:col-span-5 flex items-start gap-3">
                    <Icon className="w-5 h-5 mt-1 shrink-0" style={{ color: 'var(--ct-primary)' }} />
                    <div>
                      <h3 className="text-lg font-bold">{pillar.title}</h3>
                      <p className="text-xs mt-1" style={{ color: 'var(--ct-muted)' }}>
                        {pillar.subtitle}
                      </p>
                    </div>
                  </div>
                  <ul className="sm:col-span-7 space-y-2 text-xs leading-relaxed" style={{ color: 'var(--ct-ink)' }}>
                    {pillar.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <span className="font-bold" style={{ color: 'var(--ct-accent)' }}>—</span>
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* CLINICAL STANDARDS BAND */}
      <section id="standards" className="ct-band py-16">
        <div className="max-w-7xl mx-auto px-4 space-y-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pb-8 border-b" style={{ borderColor: 'var(--ct-border)' }}>
            <div className="border-l-2 pl-4 space-y-1.5" style={{ borderColor: 'var(--ct-primary)' }}>
              <Languages className="w-5 h-5" style={{ color: 'var(--ct-primary)' }} />
              <h3 className="text-base font-bold">Literacy-Safe Multilingual Care</h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--ct-muted)' }}>
                Lab verification and pre-visit questions are delivered in English, Kannada, and Hindi with built-in voice read-aloud.
              </p>
            </div>
            <div className="border-l-2 pl-4 space-y-1.5" style={{ borderColor: 'var(--ct-accent)' }}>
              <Activity className="w-5 h-5" style={{ color: 'var(--ct-accent)' }} />
              <h3 className="text-base font-bold">Exception-Driven Triage</h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--ct-muted)' }}>
                Clinicians focus on rising HbA1c, elevated BP, and overdue follow-ups instead of sifting through stable charts.
              </p>
            </div>
            <div className="border-l-2 pl-4 space-y-1.5" style={{ borderColor: 'var(--ct-primary)' }}>
              <Lock className="w-5 h-5" style={{ color: 'var(--ct-primary)' }} />
              <h3 className="text-base font-bold">Consent-First Privacy</h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--ct-muted)' }}>
                Caregiver sharing is revocable in one tap, and specialist doctor transfers remain locked until the patient approves.
              </p>
            </div>
          </div>

          {currentRules.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xl font-bold">
                  ICMR / MoHFW Tier 1 Clinical Targets ({overview?.activeVersion || 'v3.1'})
                </h3>
                <span className="text-xs ct-mono" style={{ color: 'var(--ct-muted)' }}>
                  {overview?.clinicsCount ?? 0} Clinics · {overview?.doctorsVerified ?? 0} Verified Clinicians
                </span>
              </div>
              <div className="overflow-x-auto border-y bg-white" style={{ borderColor: 'var(--ct-border)' }}>
                <table className="w-full text-left text-xs">
                  <thead className="uppercase" style={{ backgroundColor: 'var(--ct-band)', color: 'var(--ct-muted)' }}>
                    <tr>
                      <th className="px-4 py-3">Condition</th>
                      <th className="px-4 py-3">Parameter</th>
                      <th className="px-4 py-3">Target Limit</th>
                      <th className="px-4 py-3">Guideline Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--ct-border)' }}>
                    {currentRules.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-semibold">{r.condition_group}</td>
                        <td className="px-4 py-3 font-bold">{r.parameter_label}</td>
                        <td className="px-4 py-3 font-bold ct-mono" style={{ color: 'var(--ct-primary)' }}>
                          {r.target_display}
                        </td>
                        <td className="px-4 py-3" style={{ color: 'var(--ct-muted)' }}>
                          {r.source_guideline}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* CONTACT & CLINIC ONBOARDING */}
      <section id="contact" className="max-w-7xl mx-auto px-4 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.16em]" style={{ color: 'var(--ct-accent)' }}>
                Contact &amp; Onboarding
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold mt-1">Partner With Chronic Tracker</h2>
              <p className="text-sm mt-2 leading-relaxed" style={{ color: 'var(--ct-muted)' }}>
                Deploy CareSuite across your OPD clinic, diagnostic centre, or community chronic care program.
              </p>
            </div>

            <div className="space-y-4 pt-2 border-t text-sm" style={{ borderColor: 'var(--ct-border)' }}>
              <div className="flex items-start gap-3">
                <Mail className="w-4 h-4 mt-1 shrink-0" style={{ color: 'var(--ct-primary)' }} />
                <div>
                  <div className="text-xs font-bold">Clinical Support &amp; Partnerships</div>
                  <div className="text-xs" style={{ color: 'var(--ct-muted)' }}>support@chronictracker.in</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="w-4 h-4 mt-1 shrink-0" style={{ color: 'var(--ct-primary)' }} />
                <div>
                  <div className="text-xs font-bold">Clinic Onboarding Desk</div>
                  <div className="text-xs ct-mono" style={{ color: 'var(--ct-muted)' }}>+91 8182-240-900</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 mt-1 shrink-0" style={{ color: 'var(--ct-primary)' }} />
                <div>
                  <div className="text-xs font-bold">Headquarters</div>
                  <div className="text-xs" style={{ color: 'var(--ct-muted)' }}>
                    Shivamogga Health Innovation Hub, Karnataka 577201
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 mt-1 shrink-0" style={{ color: 'var(--ct-primary)' }} />
                <div>
                  <div className="text-xs font-bold">Support Hours</div>
                  <div className="text-xs" style={{ color: 'var(--ct-muted)' }}>
                    Monday – Saturday, 9:00 AM – 7:00 PM IST
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <form
              onSubmit={handleContactSubmit}
              className="rounded-xl border p-6 space-y-4"
              style={{ backgroundColor: 'var(--ct-surface)', borderColor: 'var(--ct-border)' }}
            >
              <h3 className="text-lg font-bold">Send an Inquiry</h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Full Name</label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Dr. / Mr. / Ms. Full Name"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Email Address</label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="name@clinic.in"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+91-9XXXXXXXXX"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Clinic / Organization</label>
                  <input
                    type="text"
                    value={contactOrg}
                    onChange={(e) => setContactOrg(e.target.value)}
                    placeholder="Clinic or Hospital name"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Inquiry Type</label>
                <select
                  value={inquiryType}
                  onChange={(e) => setInquiryType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option>Clinic Onboarding</option>
                  <option>Doctor NMC Verification Help</option>
                  <option>Patient / Caregiver Support</option>
                  <option>General Partnership</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Message</label>
                <textarea
                  rows="3"
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Tell us about your clinic, team size, or support request..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>

              {contactError && (
                <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {contactError}
                </div>
              )}
              {contactStatus && (
                <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  {contactStatus}
                </div>
              )}

              <button
                type="submit"
                disabled={sendingContact}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingContact ? 'Sending...' : 'Submit Inquiry'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
