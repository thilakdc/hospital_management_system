import React, { Suspense, lazy, useCallback, useState } from 'react';
import { Activity } from 'lucide-react';
import { RoleAuthPage } from './components/RoleAuthPage';
import { useRoleAuth } from './context/RoleAuthContext';
import type { UserRole } from './types/roleHospital';

const PatientPortalDashboard = lazy(() =>
  import('./components/PatientPortalDashboard').then((m) => ({ default: m.PatientPortalDashboard }))
);
const DoctorPortalDashboard = lazy(() =>
  import('./components/DoctorPortalDashboard').then((m) => ({ default: m.DoctorPortalDashboard }))
);
const AdminPortalDashboard = lazy(() =>
  import('./components/AdminPortalDashboard').then((m) => ({ default: m.AdminPortalDashboard }))
);

export function preloadPortalChunk(role: UserRole): void {
  if (role === 'patient') {
    void import('./components/PatientPortalDashboard');
  } else if (role === 'doctor') {
    void import('./components/DoctorPortalDashboard');
  } else {
    void import('./components/AdminPortalDashboard');
  }
}

const PortalSuspenseFallback: React.FC = () => (
  <div className="flex min-h-screen items-center justify-center bg-[#F4FAFD] dark:bg-slate-950">
    <div className="flex items-center gap-3 rounded-2xl border border-[#CBE6F5] bg-white px-5 py-3.5 text-sm font-semibold text-[#075B8E] shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-sky-300">
      <Activity className="h-5 w-5 animate-pulse text-[#12B8A6]" />
      Opening LifePulse Portal...
    </div>
  </div>
);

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
      ) : (
        <Suspense fallback={<PortalSuspenseFallback />}>
          {sessionUser.role === 'patient' ? (
            <PatientPortalDashboard onNotify={showToast} />
          ) : sessionUser.role === 'doctor' ? (
            <DoctorPortalDashboard onNotify={showToast} />
          ) : (
            <AdminPortalDashboard onNotify={showToast} />
          )}
        </Suspense>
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
