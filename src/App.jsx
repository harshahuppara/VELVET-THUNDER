import { useState, useEffect } from 'react';
import { LogOut, Bell, HelpCircle } from 'lucide-react';
import BrandLogo from './components/shared/BrandLogo.jsx';
import RoleGuideModal from './components/shared/RoleGuideModal.jsx';
import LandingHome from './components/shared/LandingHome.jsx';
import PatientPortal from './pages/patient/PatientPortal.jsx';
import DoctorDashboard from './pages/doctor/DoctorDashboard.jsx';
import CaregiverView from './pages/caregiver/CaregiverView.jsx';
import AdminConsole from './pages/admin/AdminConsole.jsx';
import ProjectAdminGate from './components/admin/ProjectAdminGate.jsx';
import { apiRequest } from './api.js';

const SESSION_KEY = 'chronic_tracker_session';

export default function App() {
  const [session, setSession] = useState(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [notifications, setNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'warm-editorial');
  }, []);

  useEffect(() => {
    if (session) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      const targetId =
        session.role === 'patient'
          ? session.user.id
          : session.role === 'caregiver'
          ? session.user.patientId
          : '';
      apiRequest(`/public/notifications?role=${session.role}&id=${targetId}`)
        .then(setNotifications)
        .catch(() => {});

      const userKey = session.user?.id ?? session.user?.patientId ?? '0';
      const dismissedKey = `ct_guide_dismissed_${session.role}_${userKey}`;
      if (!localStorage.getItem(dismissedKey)) {
        setGuideOpen(true);
      }
    } else {
      sessionStorage.removeItem(SESSION_KEY);
      setNotifications([]);
      setNotifOpen(false);
      setGuideOpen(false);
    }
  }, [session]);

  function handleCloseGuide(dontShowAgain) {
    if (dontShowAgain && session) {
      const userKey = session.user?.id ?? session.user?.patientId ?? '0';
      localStorage.setItem(`ct_guide_dismissed_${session.role}_${userKey}`, '1');
    }
    setGuideOpen(false);
  }

  const isProjectAdminRoute =
    typeof window !== 'undefined' &&
    window.location.pathname.replace(/\/+$/, '') === '/platform-admin';

  function handleSignOut() {
    setSession(null);
  }

  const viewKey = session
    ? `${session.role}-${session.user?.id || session.user?.patientId}`
    : isProjectAdminRoute
    ? 'platform-admin'
    : 'home';

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--ct-bg)', color: 'var(--ct-ink)' }}>
      <header
        className="sticky top-0 z-40 backdrop-blur border-b"
        style={{ backgroundColor: 'color-mix(in srgb, var(--ct-bg) 92%, transparent)', borderColor: 'var(--ct-border)' }}
      >
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <a
            href="#about"
            onClick={(e) => {
              if (session) {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            className="text-left"
          >
            <BrandLogo size="md" showText />
          </a>

          {!session ? (
            <nav className="flex flex-wrap items-center gap-6 text-sm font-semibold" style={{ color: 'var(--ct-muted)' }}>
              <a href="#about" className="hover:opacity-100 transition border-b-2 border-transparent hover:border-current py-1">
                About
              </a>
              <a href="#features" className="hover:opacity-100 transition border-b-2 border-transparent hover:border-current py-1">
                Features
              </a>
              <a href="#standards" className="hover:opacity-100 transition border-b-2 border-transparent hover:border-current py-1">
                Clinical Standards
              </a>
              <a href="#contact" className="hover:opacity-100 transition border-b-2 border-transparent hover:border-current py-1">
                Contact
              </a>
              <a href="#signin" className="px-4 py-2 rounded-lg ct-btn-primary text-xs font-bold">
                Sign In
              </a>
            </nav>
          ) : (
            <div className="flex items-center gap-3 text-xs relative">
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-semibold hover:bg-black/5 cursor-pointer"
                style={{ borderColor: 'var(--ct-border)' }}
                title="Open Role Quick-Start Guide"
              >
                <HelpCircle className="w-4 h-4" />
                <span className="hidden sm:inline">Guide</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative p-2 rounded-lg border transition cursor-pointer hover:bg-black/5"
                  style={{ borderColor: 'var(--ct-border)' }}
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {notifications.length > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {notifications.length}
                    </span>
                  )}
                </button>
                {notifOpen && (
                  <div
                    className="absolute right-0 mt-2 w-80 bg-white border rounded-xl shadow-xl p-3 z-50 space-y-2 ct-section-enter"
                    style={{ borderColor: 'var(--ct-border)' }}
                  >
                    <div className="text-xs font-bold text-slate-900 border-b border-slate-100 pb-1.5">
                      Notifications ({notifications.length})
                    </div>
                    {notifications.length === 0 ? (
                      <div className="text-xs text-slate-500 py-2">All caught up. No pending alerts.</div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-2 rounded-lg text-xs border-l-4 ${
                            n.level === 'rose'
                              ? 'bg-rose-50 border-rose-600 text-rose-900'
                              : n.level === 'amber'
                              ? 'bg-amber-50 border-amber-500 text-amber-900'
                              : 'bg-sky-50 border-sky-600 text-sky-900'
                          }`}
                        >
                          {n.text}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="text-right">
                <div className="font-bold">{session.user?.name || session.user?.caregiverName}</div>
                <div className="capitalize" style={{ color: 'var(--ct-muted)' }}>
                  {session.role} Workspace
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold hover:bg-black/5 cursor-pointer"
                style={{ borderColor: 'var(--ct-border)' }}
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </header>

      <main key={viewKey} className="flex-1 ct-page-enter">
        {!session && isProjectAdminRoute && <ProjectAdminGate onAuthenticated={setSession} />}
        {!session && !isProjectAdminRoute && <LandingHome onAuthenticated={setSession} />}
        {session?.role === 'patient' && <PatientPortal initialPatientId={session.user.id} />}
        {session?.role === 'doctor' && <DoctorDashboard authenticatedDoctor={session.user} />}
        {session?.role === 'caregiver' && <CaregiverView initialPatientId={session.user.patientId} />}
        {(session?.role === 'admin' || session?.role === 'project_admin') && (
          <AdminConsole sessionRole={session.role} />
        )}
      </main>

      <footer
        className="border-t py-5 text-center text-xs"
        style={{ backgroundColor: 'var(--ct-band)', borderColor: 'var(--ct-border)', color: 'var(--ct-muted)' }}
      >
        Chronic Tracker — ICMR / MoHFW Standard Treatment Workflow Aligned · support@chronictracker.in
      </footer>

      <RoleGuideModal open={guideOpen} role={session?.role} onClose={handleCloseGuide} />
    </div>
  );
}
