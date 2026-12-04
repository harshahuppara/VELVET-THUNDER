import { useState } from 'react';
import { ShieldAlert, KeyRound, ArrowRight } from 'lucide-react';
import { apiRequest } from '../../api.js';
import BrandLogo from '../shared/BrandLogo.jsx';

/**
 * Unlinked Website / Project Admin gateway rendered only on /platform-admin.
 * Never linked or advertised on the public homepage.
 */
export default function ProjectAdminGate({ onAuthenticated }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const session = await apiRequest('/public/auth/project-admin/signin', {
        method: 'POST',
        body: JSON.stringify({ email, password, accessKey }),
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-md mx-auto px-4 py-16 ct-page-enter">
      <div
        className="rounded-xl border p-6 shadow-xl space-y-5"
        style={{ backgroundColor: 'var(--ct-surface)', borderColor: 'var(--ct-border)' }}
      >
        <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: 'var(--ct-border)' }}>
          <BrandLogo size="sm" showText />
          <ShieldAlert className="w-5 h-5 text-amber-700" />
        </div>

        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-amber-800">
            Restricted Platform Governance
          </div>
          <h1 className="text-xl font-bold mt-1">Website / Project Admin Sign In</h1>
          <p className="text-xs mt-1" style={{ color: 'var(--ct-muted)' }}>
            Authorized platform owners only. Requires email, password, and server-side Platform Access Key.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Project Admin Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="platform@chronictracker.in"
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
              placeholder="Enter project admin password"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Platform Access Key</label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="password"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                placeholder="Server access key"
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm ct-mono"
                required
              />
            </div>
          </div>

          {error && (
            <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg ct-btn-primary text-xs font-bold cursor-pointer"
          >
            {submitting ? 'Verifying...' : 'Authenticate Platform Session'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-2 border-t text-center text-[11px]" style={{ borderColor: 'var(--ct-border)', color: 'var(--ct-muted)' }}>
          <a href="/" className="hover:underline">
            ← Return to Public Home
          </a>
        </div>
      </div>
    </div>
  );
}
