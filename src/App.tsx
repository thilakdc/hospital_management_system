import React, { useCallback, useState } from 'react';
import { AdminPortalDashboard } from './components/AdminPortalDashboard';
import { DoctorPortalDashboard } from './components/DoctorPortalDashboard';
import { PatientPortalDashboard } from './components/PatientPortalDashboard';
import { RoleAuthPage } from './components/RoleAuthPage';
import { useRoleAuth } from './context/RoleAuthContext';
import type { UserRole } from './types/roleHospital';

export function preloadPortalChunk(_role: UserRole): void {
  // All portal views are statically linked into the primary bundle for instant switching
}

export default function App() {
  const { sessionUser } = useRoleAuth();
  const [toast, setToast] = useState<{ kind: 'info' | 'error' | 'success'; text: string } | null>(
    null
  );

  const showToast = useCallback((kind: 'info' | 'error' | 'success', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  return (
    <>
      {!sessionUser ? (
        <RoleAuthPage onNotify={showToast} onPreloadPortal={preloadPortalChunk} />
      ) : sessionUser.role === 'patient' ? (
        <PatientPortalDashboard onNotify={showToast} />
      ) : sessionUser.role === 'doctor' ? (
        <DoctorPortalDashboard onNotify={showToast} />
      ) : (
        <AdminPortalDashboard onNotify={showToast} />
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs font-medium shadow-lg ${
            toast.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/90 dark:text-red-200'
              : toast.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-200'
                : 'border-sky-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
          }`}
        >
          {toast.text}
        </div>
      )}
    </>
  );
}
