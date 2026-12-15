import React, { useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import { hospitalApi, setAdminToken } from '../lib/api';
import type { AuthStatus } from '../types/hospital';

interface AdminAuthModalProps {
  open: boolean;
  authStatus: AuthStatus;
  onClose: () => void;
  onAuthenticated: (adminName: string) => void;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  open,
  authStatus,
  onClose,
  onAuthenticated,
}) => {
  const [adminName, setAdminName] = useState('Dr. Helena Vance (COO)');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const isFirstRun = authStatus.mode === 'unclaimed';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = isFirstRun
        ? await hospitalApi.bootstrapAdmin(adminName, passcode)
        : await hospitalApi.loginAdmin(passcode);
      setAdminToken(res.token);
      setPasscode('');
      onAuthenticated(res.adminName);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              {isFirstRun ? <ShieldCheck className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {isFirstRun ? 'Claim Head-Coordinator Access' : 'Head-Coordinator Sign In'}
              </h2>
              <p className="text-xs text-slate-500">
                {isFirstRun
                  ? 'First-run setup: create a Head-Coordinator passcode to unlock live clinical operations.'
                  : 'Enter the Head-Coordinator passcode to authorize operational changes.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {isFirstRun && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Head-Coordinator Name</label>
              <input
                type="text"
                required
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">
              {isFirstRun ? 'Create Passcode (min 6 characters)' : 'Head-Coordinator Passcode'}
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoFocus
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter passcode"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {submitting ? 'Verifying...' : isFirstRun ? 'Claim & Unlock' : 'Sign In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
