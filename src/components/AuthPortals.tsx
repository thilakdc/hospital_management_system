import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import type { GenderType } from '../types/firebaseHospital';

type PortalTab = 'patient' | 'doctor' | 'admin';
type PatientMode = 'login' | 'register' | 'reset';

interface AuthPortalsProps {
  onEnterPublicMonitor: () => void;
  onNotify: (kind: 'info' | 'error' | 'success', text: string) => void;
}

export const AuthPortals: React.FC<AuthPortalsProps> = ({
  onEnterPublicMonitor,
  onNotify,
}) => {
  const {
    authBusy,
    authError,
    clearAuthError,
    loginPatientEmail,
    registerPatientEmail,
    loginPatientGoogle,
    requestPasswordReset,
    loginDoctorEmail,
    loginDoctorGoogle,
    loginAdminGoogle,
  } = useFirebaseAuth();

  const [portal, setPortal] = useState<PortalTab>('patient');
  const [patientMode, setPatientMode] = useState<PatientMode>('login');

  // Patient login / reset
  const [patientEmail, setPatientEmail] = useState('');
  const [patientPassword, setPatientPassword] = useState('');
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);

  // Patient registration
  const [regName, setRegName] = useState('');
  const [regAge, setRegAge] = useState(30);
  const [regGender, setRegGender] = useState<GenderType>('Female');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCondition, setRegCondition] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Doctor login
  const [docEmail, setDocEmail] = useState('');
  const [docPassword, setDocPassword] = useState('');

  const switchPortal = (next: PortalTab) => {
    setPortal(next);
    setResetSentTo(null);
    clearAuthError();
  };

  async function handlePatientLogin(e: React.FormEvent) {
    e.preventDefault();
    try {
      await loginPatientEmail(patientEmail, patientPassword);
      onNotify('success', 'Signed in to Patient Dashboard.');
    } catch {
      // Error surfaced via authError
    }
  }

  async function handlePatientRegister(e: React.FormEvent) {
    e.preventDefault();
    try {
      await registerPatientEmail({
        fullName: regName,
        age: regAge,
        gender: regGender,
        email: regEmail,
        phone: regPhone,
        medicalCondition: regCondition,
        password: regPassword,
      });
      onNotify('success', 'Patient account registered and synced with Firestore.');
    } catch {
      // Error surfaced via authError
    }
  }

  async function handlePasswordReset(e: React.FormEvent) {
    e.preventDefault();
    try {
      await requestPasswordReset(patientEmail);
      setResetSentTo(patientEmail.trim());
      onNotify('success', 'Password reset email dispatched.');
    } catch {
      // Error surfaced via authError
    }
  }

  async function handleDoctorLogin(e: React.FormEvent) {
    e.preventDefault();
    try {
      await loginDoctorEmail(docEmail, docPassword);
      onNotify('success', 'Authenticated as Authorized Physician.');
    } catch {
      // Error surfaced via authError
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <Activity className="h-5 w-5 text-sky-600" />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              LifePulse
            </span>
          </div>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => switchPortal('patient')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                portal === 'patient' ? 'text-sky-700 font-semibold' : 'hover:text-slate-900'
              }`}
            >
              Patient Portal
            </button>
            <button
              type="button"
              onClick={() => switchPortal('doctor')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                portal === 'doctor' ? 'text-sky-700 font-semibold' : 'hover:text-slate-900'
              }`}
            >
              Doctor Portal
            </button>
            <button
              type="button"
              onClick={() => switchPortal('admin')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                portal === 'admin' ? 'text-sky-700 font-semibold' : 'hover:text-slate-900'
              }`}
            >
              Head-Coordinator
            </button>
          </nav>
          <button
            type="button"
            onClick={onEnterPublicMonitor}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100 whitespace-nowrap shrink-0 transition-colors"
          >
            Crowd Monitor &amp; ML
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-10">
        <div className="grid w-full grid-cols-1 gap-8 lg:grid-cols-12 items-stretch">
          {/* Left clinical overview column */}
          <div className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-8 lg:col-span-5">
            <div>
              <p className="text-xs font-semibold text-emerald-700">
                Smart Hospital Queue &amp; Crowd System
              </p>
              <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 text-balance">
                Real-Time Patient Flow &amp; Clinical Triage
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Role-separated hospital access powered by Firebase Authentication and real-time Cloud Firestore synchronization across patients, physicians, emergency triage, and crowd analytics.
              </p>

              <div className="mt-8 space-y-5 border-t border-slate-100 pt-6">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Patient Portal</h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Register securely, inspect live hospital wait queues, search available doctors by medical condition, and reserve your queue token.
                  </p>
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Doctor Portal</h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Manage personal availability status, review assigned patient queues, call next patients, and prioritize emergency escalations.
                  </p>
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Head-Coordinator &amp; Crowd Analytics</h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Provision authorized doctor accounts, dispatch emergency trauma teams, and run the Python ML crowd forecasting dashboard.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="text-xs font-semibold text-emerald-900">
                Clinical Data Privacy Enforced
              </div>
              <p className="mt-1 text-xs text-emerald-800">
                Patients only access their personal records and anonymized waiting metrics. Physicians only view patients assigned to their queue.
              </p>
            </div>
          </div>

          {/* Right interactive auth portal column */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7">
            {/* Portal switcher */}
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => switchPortal('patient')}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  portal === 'patient'
                    ? 'bg-white text-sky-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserCheck className="h-4 w-4 shrink-0" />
                Patient Login
              </button>
              <button
                type="button"
                onClick={() => switchPortal('doctor')}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  portal === 'doctor'
                    ? 'bg-white text-sky-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Stethoscope className="h-4 w-4 shrink-0" />
                Doctor Login
              </button>
              <button
                type="button"
                onClick={() => switchPortal('admin')}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  portal === 'admin'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Head-Coordinator
              </button>
            </div>

            {authError && (
              <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                {authError}
              </div>
            )}

            {/* PATIENT PORTAL */}
            {portal === 'patient' && (
              <div className="mt-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {patientMode === 'login'
                        ? 'Patient Sign In'
                        : patientMode === 'register'
                          ? 'New Patient Registration'
                          : 'Reset Patient Password'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {patientMode === 'login'
                        ? 'Access your live hospital queue position and doctor availability.'
                        : patientMode === 'register'
                          ? 'Create a secure patient record stored in Firebase Authentication & Cloud Firestore.'
                          : 'Receive a password recovery link at your registered email address.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPatientMode('login');
                        clearAuthError();
                      }}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        patientMode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPatientMode('register');
                        clearAuthError();
                      }}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        patientMode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Register
                    </button>
                  </div>
                </div>

                {patientMode === 'login' && (
                  <form onSubmit={handlePatientLogin} className="mt-5 space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Email Address</label>
                      <div className="relative mt-1">
                        <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <input
                          type="email"
                          required
                          value={patientEmail}
                          onChange={(e) => setPatientEmail(e.target.value)}
                          placeholder="patient@example.com"
                          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-medium text-slate-700">Password</label>
                        <button
                          type="button"
                          onClick={() => {
                            setPatientMode('reset');
                            clearAuthError();
                          }}
                          className="text-xs font-medium text-sky-700 hover:underline"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative mt-1">
                        <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                        <input
                          type="password"
                          required
                          value={patientPassword}
                          onChange={(e) => setPatientPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="flex-1 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 transition-colors"
                      >
                        {authBusy ? 'Signing In...' : 'Sign In to Patient Dashboard'}
                      </button>
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={() => void loginPatientGoogle().catch(() => {})}
                        className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        Continue with Google
                      </button>
                    </div>
                  </form>
                )}

                {patientMode === 'register' && (
                  <form onSubmit={handlePatientRegister} className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">Full Name</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="e.g., Riya Sharma"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700">Age</label>
                      <input
                        type="number"
                        required
                        min={0}
                        max={130}
                        value={regAge}
                        onChange={(e) => setRegAge(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-sky-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700">Gender</label>
                      <select
                        value={regGender}
                        onChange={(e) => setRegGender(e.target.value as GenderType)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                      >
                        <option value="Female">Female</option>
                        <option value="Male">Male</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700">Email</label>
                      <input
                        type="email"
                        required
                        maxLength={160}
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="riya@example.com"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700">Phone Number</label>
                      <input
                        type="tel"
                        required
                        minLength={3}
                        maxLength={30}
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+1 555 234 5678"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Medical Condition / Symptoms
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={400}
                        value={regCondition}
                        onChange={(e) => setRegCondition(e.target.value)}
                        placeholder="e.g., Persistent migraine, chest discomfort, pediatric fever"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700">Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2 flex flex-col gap-3 pt-1 sm:flex-row">
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                      >
                        <UserPlus className="h-4 w-4" />
                        {authBusy ? 'Registering Account...' : 'Create Patient Account'}
                      </button>
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={() => void loginPatientGoogle().catch(() => {})}
                        className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
                      >
                        Register via Google
                      </button>
                    </div>
                  </form>
                )}

                {patientMode === 'reset' && (
                  <form onSubmit={handlePasswordReset} className="mt-5 space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Registered Patient Email
                      </label>
                      <input
                        type="email"
                        required
                        value={patientEmail}
                        onChange={(e) => setPatientEmail(e.target.value)}
                        placeholder="patient@example.com"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                      />
                    </div>

                    {resetSentTo && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                        Password reset link sent to <span className="font-semibold">{resetSentTo}</span>.
                      </div>
                    )}

                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                      >
                        <KeyRound className="h-4 w-4" />
                        {authBusy ? 'Sending...' : 'Send Reset Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPatientMode('login')}
                        className="text-xs font-medium text-slate-600 hover:text-slate-900"
                      >
                        Back to Sign In
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* DOCTOR PORTAL */}
            {portal === 'doctor' && (
              <div className="mt-6">
                <div className="border-b border-slate-100 pb-4">
                  <h2 className="text-lg font-semibold text-slate-900">Authorized Doctor Login</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Separate clinical portal for hospital-verified physicians. Doctor accounts are provisioned exclusively by the Head-Coordinator.
                  </p>
                </div>

                <form onSubmit={handleDoctorLogin} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Hospital Doctor Email</label>
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={docEmail}
                        onChange={(e) => setDocEmail(e.target.value)}
                        placeholder="doctor@hospital.org"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 pl-9 text-sm focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">Password</label>
                    <div className="relative mt-1">
                      <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        type="password"
                        required
                        value={docPassword}
                        onChange={(e) => setDocPassword(e.target.value)}
                        placeholder="Enter administrator-issued password"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 pl-9 text-sm focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="flex-1 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50 transition-colors"
                    >
                      {authBusy ? 'Verifying Credentials...' : 'Sign In to Doctor Dashboard'}
                    </button>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void loginDoctorGoogle().catch(() => {})}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
                    >
                      Doctor Google Sign-In
                    </button>
                  </div>
                </form>

                <div className="mt-6 rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900">
                  Self-registration is disabled on the Doctor Portal to prevent unauthorized access to patient medical records. Ask your Head-Coordinator to create your credentials under Head-Coordinator Access.
                </div>
              </div>
            )}

            {/* ADMIN PORTAL */}
            {portal === 'admin' && (
              <div className="mt-6 space-y-5">
                <div className="border-b border-slate-100 pb-4">
                  <h2 className="text-lg font-semibold text-slate-900">Head-Coordinator Command</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Sign in with your verified Head-Coordinator Google account to create doctor accounts, seed hospital schedules, dispatch emergencies, and monitor hospital crowd flow.
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Firebase Head-Coordinator Authentication
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Grants full coordinator access to Firestore doctor provisioning, emergency triage dispatch, live queue oversight, and the Python ML Crowd Monitor.
                  </p>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void loginAdminGoogle().catch(() => {})}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {authBusy ? 'Connecting...' : 'Sign In with Google as Head-Coordinator'}
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Hospital Crowd Monitor &amp; ML Analytics
                    </div>
                    <div className="text-xs text-slate-500">
                      Open the existing department crowd monitor, ML model predictions, and Python OOP explorer.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onEnterPublicMonitor}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                  >
                    Open Crowd Monitor
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
