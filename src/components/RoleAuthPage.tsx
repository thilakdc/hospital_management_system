import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bot,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Menu,
  PhoneCall,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { getRememberedLoginDefaults, useRoleAuth } from '../context/RoleAuthContext';
import { roleHospitalApi } from '../lib/roleApi';
import type {
  DoctorInvitationDetails,
  PublicCatalogResponse,
  SlotStatus,
  UserRole,
} from '../types/roleHospital';
import {
  HospitalLandingSections,
  LifePulseFooter,
  type PublicPageSection,
} from './HospitalLandingSections';
import { ThemeToggle } from './ThemeToggle';

const LazyCriticalSymptomAiPanel = React.lazy(() =>
  import('./CriticalSymptomAiPanel').then((m) => ({ default: m.CriticalSymptomAiPanel }))
);

interface RoleAuthPageProps {
  onNotify: (kind: 'info' | 'error' | 'success', text: string) => void;
  onPreloadPortal?: (role: UserRole) => void;
}

const PENDING_BOOKING_KEY = 'lifepulse_pending_booking';

function getTodayDateString(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const RoleAuthPage: React.FC<RoleAuthPageProps> = ({ onNotify, onPreloadPortal }) => {
  const { authBusy, authError, clearAuthError, loginWithRole, registerPatient } = useRoleAuth();
  const rememberedRef = useRef<{ email: string; role: UserRole } | null>(null);
  if (!rememberedRef.current) {
    rememberedRef.current = getRememberedLoginDefaults();
  }

  const [activeSection, setActiveSection] = useState<PublicPageSection>('home');
  const [sectionDepartmentFilter, setSectionDepartmentFilter] = useState<string>('ALL');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [aiTriageOpen, setAiTriageOpen] = useState(false);
  const [quickAiPrompt, setQuickAiPrompt] = useState<string | null>(null);
  const [quickAuthOpen, setQuickAuthOpen] = useState(false);
  const [showOptionalRegFields, setShowOptionalRegFields] = useState(false);

  // Public hospital catalog (real DB doctors, departments, slots)
  const [catalog, setCatalog] = useState<PublicCatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [previewDeptId, setPreviewDeptId] = useState('ALL');
  const [previewDoctorId, setPreviewDoctorId] = useState('');
  const [previewDate, setPreviewDate] = useState(getTodayDateString());
  const [previewSlots, setPreviewSlots] = useState<SlotStatus[]>([]);
  const [previewDayAvailable, setPreviewDayAvailable] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const skipNextSlotsFetchRef = useRef(false);

  // Selected booking draft carried into Patient Dashboard
  const [pendingBookingNotice, setPendingBookingNotice] = useState<string | null>(null);

  // Role auth state (seeded from remembered role & email for 1-step login)
  const [role, setRole] = useState<UserRole>(() => rememberedRef.current?.role || 'patient');
  const [patientMode, setPatientMode] = useState<'login' | 'register'>('login');
  const [showPassword, setShowPassword] = useState(false);

  // Login fields
  const [email, setEmail] = useState(() => rememberedRef.current?.email || '');
  const [password, setPassword] = useState('');

  // Patient Registration fields (4-field fast signup + optional clinical profile)
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState(28);
  const [gender, setGender] = useState<'Female' | 'Male' | 'Other'>('Female');
  const [phone, setPhone] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [medicalHistory, setMedicalHistory] = useState('');

  // Doctor Activation / Forgot Password sub-views
  const [recoveryMode, setRecoveryMode] = useState<null | 'forgot' | 'activate'>(null);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoverySuccess, setRecoverySuccess] = useState<string | null>(null);
  const [inviteInfo, setInviteInfo] = useState<DoctorInvitationDetails | null>(null);
  const [forgotSubmitted, setForgotSubmitted] = useState(false);

  // Gentle idle preload of remembered portal bundle so dashboard transition feels instant
  useEffect(() => {
    const targetRole = rememberedRef.current?.role || 'patient';
    const timer = window.setTimeout(() => {
      onPreloadPortal?.(targetRole);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [onPreloadPortal]);

  // Close Quick Auth modal on Escape
  useEffect(() => {
    if (!quickAuthOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQuickAuthOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickAuthOpen]);

  // Load real doctors & departments from SQLite
  useEffect(() => {
    let active = true;
    roleHospitalApi
      .getPublicCatalog()
      .then((data) => {
        if (!active) return;
        setCatalog(data);
        if (data.doctors.length > 0) {
          const firstDoc = data.doctors[0];
          const todayStr = getTodayDateString();
          if (firstDoc.available_date === todayStr && firstDoc.available_slots.length > 0) {
            skipNextSlotsFetchRef.current = true;
            setPreviewDayAvailable(true);
            setPreviewSlots(firstDoc.available_slots.map((time) => ({ time, available: true })));
          }
          setPreviewDoctorId(firstDoc.doctor_id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load live open slots for the selected preview doctor + date
  useEffect(() => {
    if (!previewDoctorId || !previewDate) return;
    if (skipNextSlotsFetchRef.current) {
      skipNextSlotsFetchRef.current = false;
      return;
    }
    let active = true;
    setSlotsLoading(true);
    roleHospitalApi
      .getPublicDoctorSlots(previewDoctorId, previewDate)
      .then((res) => {
        if (!active) return;
        setPreviewDayAvailable(res.isDayAvailable);
        setPreviewSlots(res.slots);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [previewDoctorId, previewDate]);

  // Detect ?activateToken=... or ?resetToken=... from invitation / Gmail reset links
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('resetToken') || params.get('activateToken');
    const urlRole = params.get('role') as UserRole | null;
    if (token) {
      setActiveSection('home');
      setRecoveryMode('activate');
      setRecoveryToken(token);
      setRecoveryBusy(true);
      roleHospitalApi
        .getInvitation(token)
        .then((details) => {
          setInviteInfo(details);
          setRecoveryEmail(details.email);
          const allowed = details.allowedRoles ?? [];
          if (urlRole && allowed.includes(urlRole)) {
            setRole(urlRole);
          } else if (details.specialty && allowed.includes('doctor')) {
            setRole('doctor');
          } else if (allowed.includes('admin')) {
            setRole('admin');
          } else {
            setRole('patient');
          }
        })
        .catch((err) => {
          setRecoveryError(err instanceof Error ? err.message : 'Invalid verification link.');
        })
        .finally(() => setRecoveryBusy(false));
      window.setTimeout(() => {
        document.getElementById('portal-login')?.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    }
  }, []);

  const floatingDoctors = useMemo(() => {
    const list = catalog?.doctors ?? [];
    if (previewDeptId === 'ALL') return list;
    return list.filter((d) => d.department_id === previewDeptId);
  }, [catalog, previewDeptId]);

  const featuredDoctors = useMemo(() => {
    const list = catalog?.doctors ?? [];
    if (list.length === 0) return [];
    const priorityIds = ['DOC-609', 'DOC-610'];
    const prioritized = priorityIds
      .map((id) => list.find((d) => d.doctor_id === id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d));
    const remaining = list.filter((d) => !priorityIds.includes(d.doctor_id));
    return [...prioritized, ...remaining].slice(0, 6);
  }, [catalog]);

  useEffect(() => {
    if (floatingDoctors.length > 0 && !floatingDoctors.some((d) => d.doctor_id === previewDoctorId)) {
      setPreviewDoctorId(floatingDoctors[0].doctor_id);
    }
  }, [floatingDoctors, previewDoctorId]);

  const handleNavigateSection = useCallback((section: PublicPageSection, deptId?: string) => {
    if (deptId) {
      setSectionDepartmentFilter(deptId);
    } else if (section === 'doctors') {
      setSectionDepartmentFilter('ALL');
    }
    setActiveSection(section);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectRole = useCallback(
    (nextRole: UserRole) => {
      onPreloadPortal?.(nextRole);
      setRole(nextRole);
      setRecoveryMode(null);
      setRecoveryError(null);
      setRecoverySuccess(null);
      setForgotSubmitted(false);
      if (nextRole !== 'patient') {
        setPatientMode('login');
      }
      clearAuthError();
    },
    [clearAuthError, onPreloadPortal]
  );

  const handleOpenPortalRole = useCallback(
    (targetRole: UserRole, mode: 'login' | 'register' = 'login') => {
      handleSelectRole(targetRole);
      if (targetRole === 'patient') {
        setPatientMode(mode);
      }
      setMobileMenuOpen(false);
      setQuickAuthOpen(true);
    },
    [handleSelectRole]
  );

  const handleBookDoctor = useCallback(
    (doctorId: string, date?: string, slot?: string, symptomsText?: string) => {
      const doc = catalog?.doctors.find((d) => d.doctor_id === doctorId);
      const draft = {
        doctorId,
        date: date || previewDate || getTodayDateString(),
        slot: slot || '',
        symptoms: symptomsText || '',
      };
      sessionStorage.setItem(PENDING_BOOKING_KEY, JSON.stringify(draft));
      setPendingBookingNotice(
        doc
          ? `Selected ${doc.full_name} (${doc.department_name}) on ${draft.date}${draft.slot ? ` at ${draft.slot}` : ''}. Sign in or register below to confirm your appointment.`
          : 'Sign in or register below to complete your appointment booking.'
      );
      handleOpenPortalRole('patient', 'login');
    },
    [catalog, handleOpenPortalRole, previewDate]
  );

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearAuthError();
    setRecoverySuccess(null);
    try {
      const user = await loginWithRole(email.trim(), password, role);
      onNotify('success', `Welcome back, ${user.fullName}. Redirected to ${role} dashboard.`);
    } catch {
      // Displayed via authError banner
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const user = await registerPatient({
        fullName,
        email,
        password,
        age,
        gender,
        phone,
        bloodGroup,
        medicalHistory,
      });
      onNotify('success', `Account created for ${user.fullName}. Redirected to Patient Dashboard.`);
    } catch {
      // Displayed via authError banner
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setRecoveryBusy(true);
    setRecoveryError(null);
    setRecoverySuccess(null);
    setForgotSubmitted(false);
    try {
      const res = await roleHospitalApi.forgotPassword({
        email: recoveryEmail.trim(),
        role,
      });
      setRecoverySuccess(res.message);
      setForgotSubmitted(true);
    } catch (err) {
      setRecoveryError(err instanceof Error ? err.message : 'Unable to initiate password reset.');
    } finally {
      setRecoveryBusy(false);
    }
  }

  async function handleActivateOrResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setRecoveryError(null);
    if (newPassword !== confirmPassword) {
      setRecoveryError('Passwords do not match.');
      return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setRecoveryError('Password must be at least 8 characters and include letters and numbers.');
      return;
    }
    setRecoveryBusy(true);
    try {
      await roleHospitalApi.activateDoctorAccount({
        token: recoveryToken.trim(),
        email: recoveryEmail.trim(),
        password: newPassword,
        role,
      });
      if (
        window.location.search.includes('activateToken') ||
        window.location.search.includes('resetToken')
      ) {
        window.history.replaceState({}, '', window.location.pathname);
      }
      setEmail(recoveryEmail.trim());
      setPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setRecoveryMode(null);
      setInviteInfo(null);
      setForgotSubmitted(false);
      setRecoverySuccess(
        'Password updated securely. You can now sign in with your registered email and new password.'
      );
      onNotify('success', 'Password updated! Sign in with your new password.');
    } catch (err) {
      setRecoveryError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setRecoveryBusy(false);
    }
  }

  const navItems: Array<{ id: PublicPageSection; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'about', label: 'About' },
    { id: 'services', label: 'Services' },
    { id: 'doctors', label: 'Doctors' },
    { id: 'appointments', label: 'Appointments' },
    { id: 'contact', label: 'Contact' },
  ];

  const openFloatingSlots = previewSlots.filter((s) => s.available);

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#183247] transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Top Navigation Bar (Strict 3-zone header, click-to-view sections) */}
      <header className="sticky top-0 z-30 border-b border-[#E8F6FC] bg-white/95 shadow-xs backdrop-blur-md transition-colors dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3.5">
          {/* Zone 1: Single-line brand lockup */}
          <button
            type="button"
            onClick={() => handleNavigateSection('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#075B8E] via-[#0EA5E9] to-[#12B8A6] text-white shadow-sm">
              <Activity className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-[#183247] dark:text-white">
              Life<span className="text-[#12B8A6]">Pulse</span>
            </span>
          </button>

          {/* Zone 2: Concise single-line section navigation */}
          <nav className="hidden items-center gap-6 text-sm font-medium lg:flex">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigateSection(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'font-semibold text-[#075B8E] dark:text-sky-400'
                      : 'text-[#183247]/75 hover:text-[#075B8E] dark:text-slate-300 dark:hover:text-sky-400'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-gradient-to-r from-[#075B8E] to-[#12B8A6]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Theme Switch + Instant Portal Sign-In & Sign-Up */}
          <div className="hidden items-center gap-2.5 md:flex shrink-0">
            <ThemeToggle compact />
            <button
              type="button"
              onMouseEnter={() => onPreloadPortal?.('patient')}
              onClick={() => handleOpenPortalRole('patient', 'register')}
              className="rounded-xl border border-[#CBE6F5] bg-[#F4FAFD] px-3.5 py-2 text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#E8F6FC] whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
            >
              Sign Up
            </button>
            <button
              type="button"
              onMouseEnter={() => onPreloadPortal?.(role)}
              onClick={() => handleOpenPortalRole(role, 'login')}
              className="rounded-xl bg-gradient-to-r from-[#075B8E] via-[#0284C7] to-[#12B8A6] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-105 whitespace-nowrap shrink-0"
            >
              Portal Sign In
            </button>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <ThemeToggle compact className="md:hidden" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="rounded-xl border border-[#E8F6FC] p-2 text-[#183247] hover:bg-[#F4FAFD] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-[#E8F6FC] bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900 lg:hidden">
            <div className="flex flex-col gap-2 text-sm font-medium text-[#183247] dark:text-slate-200">
              {navItems.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigateSection(item.id)}
                    className={`rounded-xl px-3 py-2 text-left transition-colors ${
                      isActive
                        ? 'bg-[#E8F6FC] font-semibold text-[#075B8E] dark:bg-slate-800 dark:text-sky-400'
                        : 'hover:bg-[#F4FAFD] hover:text-[#075B8E] dark:hover:bg-slate-800 dark:hover:text-sky-400'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[#E8F6FC] pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => handleOpenPortalRole('patient', 'register')}
                  className="rounded-xl border border-[#CBE6F5] bg-[#F4FAFD] px-3 py-2.5 text-xs font-semibold text-[#075B8E] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
                >
                  Sign Up
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPortalRole(role, 'login')}
                  className="rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-3 py-2.5 text-xs font-semibold text-white"
                >
                  Portal Sign In
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* HOME VIEW ONLY: Full-Bleed Colorful Background Hero + Quick Finder + Role Sign-In */}
      {activeSection === 'home' ? (
        <main className="flex-1">
          {/* Vibrant Full-Bleed Photographic Hero Section */}
          <section id="home" className="relative overflow-hidden bg-[#053D63] text-white">
            {/* Full-bleed background photography */}
            <img
              src="/src/assets/images/lifepulse_hero_backdrop_1797069765116.jpg"
              alt="Sunlit LifePulse modern medical hospital glass atrium"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
            {/* High-contrast multi-stop healthcare color gradient overlay */}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#053D63]/92 via-[#075B8E]/80 to-[#0D9488]/72"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-[#38BDF8]/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 left-1/4 h-80 w-80 rounded-full bg-[#12B8A6]/30 blur-3xl"
            />

            <div className="relative mx-auto max-w-7xl px-6 pt-12 pb-16 lg:pt-16 lg:pb-24">
              <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
                {/* Left Hero Copy */}
                <div className="animate-fade-up flex flex-col justify-center space-y-6 lg:col-span-6">
                  <div className="inline-flex items-center gap-2.5 text-xs font-semibold tracking-wide text-[#A7F3D0]">
                    <span className="h-px w-6 bg-[#5EEAD4]" aria-hidden="true" />
                    <span>LifePulse Smart Hospital Scheduling &amp; Triage</span>
                  </div>

                  <h1 className="font-display text-balance text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-[52px] lg:leading-[1.08]">
                    Your Health,{' '}
                    <span className="bg-gradient-to-r from-[#67E8F9] via-[#5EEAD4] to-[#A7F3D0] bg-clip-text text-transparent">
                      Our Priority.
                    </span>
                  </h1>

                  <p className="max-w-xl text-base leading-relaxed text-[#E8F6FC]/95 sm:text-lg">
                    Experience calm, coordinated care at LifePulse—verified specialists, transparent real-time queue estimates, and conversational symptom triage in one campus.
                  </p>

                  <div className="flex flex-wrap items-center gap-3.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleNavigateSection('appointments')}
                      className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-gradient-to-r from-[#12B8A6] via-[#06B6D4] to-[#38BDF8] px-6 py-3.5 text-sm font-semibold text-white shadow-lg transition-all hover:-translate-y-0.5 hover:brightness-105"
                    >
                      <CalendarPlus className="h-4 w-4" />
                      Book an Appointment
                    </button>
                    <button
                      type="button"
                      onMouseEnter={() => onPreloadPortal?.(role)}
                      onClick={() => handleOpenPortalRole(role, 'login')}
                      className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-white/40 bg-white/15 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur-sm transition-all hover:bg-white/25"
                    >
                      <UserCheck className="h-4 w-4 text-[#67E8F9]" />
                      Fast Portal Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAiPrompt(null);
                        setAiTriageOpen(true);
                      }}
                      className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-[#5EEAD4]/60 bg-[#053D63]/75 px-5 py-3.5 text-sm font-semibold text-[#DDF7EF] backdrop-blur-sm transition-colors hover:bg-[#075B8E]"
                    >
                      <Bot className="h-4 w-4 text-[#5EEAD4]" />
                      Symptom AI (Voice)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigateSection('services')}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-2 text-sm font-semibold text-white/95 underline-offset-4 transition-colors hover:text-[#67E8F9] hover:underline"
                    >
                      Explore Specialties
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Trust & Emergency Strip */}
                  <div className="grid grid-cols-1 gap-4 border-t border-white/20 pt-6 sm:grid-cols-3">
                    <div className="flex items-center gap-2.5 text-xs">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#67E8F9] backdrop-blur-xs">
                        <Stethoscope className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-semibold text-white tabular-nums">
                          {catalog?.stats.active_doctors ?? 19} Verified Doctors
                        </div>
                        <div className="text-[#E8F6FC]/80">Admin-authorized faculty</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 text-xs">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#5EEAD4] backdrop-blur-xs">
                        <ShieldCheck className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-semibold text-white tabular-nums">
                          {catalog?.stats.departments_count ?? 14} Specialties
                        </div>
                        <div className="text-[#E8F6FC]/80">Live queue wait times</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 text-xs">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/30 text-rose-200 backdrop-blur-xs">
                        <PhoneCall className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-semibold text-white">24/7 Emergency</div>
                        <div className="font-mono text-[#A7F3D0] tabular-nums">108 / 2699-0911</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Quick Appointment Finder Card over Hero */}
                <div className="relative flex flex-col justify-center lg:col-span-6">
                  <div className="overflow-hidden rounded-2xl border border-white/25 bg-white/95 p-6 text-[#183247] shadow-2xl backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95 dark:text-slate-100">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8F6FC] pb-4 dark:border-slate-800">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#075B8E] to-[#12B8A6] text-white shadow-sm">
                          <Calendar className="h-5 w-5" />
                        </div>
                        <div>
                          <h2 className="font-display text-base font-bold text-[#183247] dark:text-white">
                            Quick Appointment Finder
                          </h2>
                          <p className="text-xs text-[#183247]/65 dark:text-slate-400">
                            Live doctor schedule &amp; open queue slots
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D9488] tabular-nums dark:text-teal-300">
                        <Clock className="h-3.5 w-3.5" />
                        {slotsLoading
                          ? 'Checking...'
                          : previewDayAvailable
                            ? `${openFloatingSlots.length} open slots`
                            : 'Off duty'}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#183247]/80 dark:text-slate-300">
                          Specialty
                        </label>
                        <select
                          value={previewDeptId}
                          onChange={(e) => setPreviewDeptId(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#F4FAFD] px-3 py-2.5 text-xs font-medium text-[#183247] focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="ALL">All Specialties</option>
                          {(catalog?.departments ?? []).map((d) => (
                            <option key={d.department_id} value={d.department_id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#183247]/80 dark:text-slate-300">
                          Doctor
                        </label>
                        <select
                          value={previewDoctorId}
                          onChange={(e) => setPreviewDoctorId(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#F4FAFD] px-3 py-2.5 text-xs font-medium text-[#183247] focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {floatingDoctors.map((doc) => (
                            <option key={doc.doctor_id} value={doc.doctor_id}>
                              {doc.full_name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#183247]/80 dark:text-slate-300">
                          Date
                        </label>
                        <input
                          type="date"
                          value={previewDate}
                          min={getTodayDateString()}
                          onChange={(e) => setPreviewDate(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#F4FAFD] px-3 py-2.5 text-xs font-medium text-[#183247] tabular-nums focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E8F6FC] pt-4 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-2">
                        {openFloatingSlots.length > 0 ? (
                          openFloatingSlots.slice(0, 4).map((s) => (
                            <button
                              key={s.time}
                              type="button"
                              onClick={() => previewDoctorId && handleBookDoctor(previewDoctorId, previewDate, s.time)}
                              className="rounded-lg border border-[#12B8A6]/40 bg-[#DDF7EF]/75 px-2.5 py-1.5 font-mono text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#12B8A6] hover:text-white dark:border-teal-700/60 dark:bg-teal-950/50 dark:text-teal-300 dark:hover:bg-teal-600 dark:hover:text-white"
                            >
                              {s.time}
                            </button>
                          ))
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPreviewDate(getTodayDateString(1))}
                            className="rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                          >
                            No open slots left today · View Tomorrow →
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          previewDoctorId
                            ? handleBookDoctor(previewDoctorId, previewDate, openFloatingSlots[0]?.time)
                            : handleOpenPortalRole('patient', 'login')
                        }
                        className="rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-105 whitespace-nowrap"
                      >
                        Continue to Book →
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Featured Specialists & Symptom Care Shortcuts */}
          {featuredDoctors.length > 0 && (
            <section className="relative overflow-hidden border-b border-[#E8F6FC] bg-white py-14 lg:py-16 dark:border-slate-800 dark:bg-slate-950">
              <img
                src="/src/assets/images/hospital_login_atrium_1797067065354.jpg"
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-15 dark:opacity-10"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/95 via-white/88 to-[#F4FAFD]/95 dark:from-slate-950/95 dark:via-slate-950/90 dark:to-slate-950/95"
              />
              <div className="relative mx-auto max-w-7xl px-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold tracking-wide text-[#0D9488] dark:text-teal-400">
                      Verified Clinical Faculty · Real-Time Slots
                    </div>
                    <h2 className="mt-2 font-display text-balance text-2xl font-bold tracking-tight text-[#183247] sm:text-3xl dark:text-white">
                      Featured LifePulse Specialists Ready Today
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleNavigateSection('doctors')}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#CBE6F5] bg-[#F4FAFD] px-4 py-2 text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
                  >
                    View All {catalog?.stats.active_doctors ?? featuredDoctors.length} Specialists
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Common Health Topics Bar into Clinical AI */}
                <div className="mt-6 flex flex-wrap items-center gap-2 border-y border-[#E8F6FC] py-4 dark:border-slate-800">
                  <span className="mr-2 text-xs font-semibold text-[#4E6980] dark:text-slate-400">
                    Ask Clinical AI:
                  </span>
                  {[
                    { label: 'Fever & Viral Care', prompt: 'What are the symptoms of viral fever?' },
                    { label: 'Cold & Sinus', prompt: 'What are the symptoms of common cold?' },
                    { label: 'Orthopedics & Sciatica', prompt: 'What are the symptoms of sciatica?' },
                    { label: 'Check Dr. Shashi Kiran', prompt: 'Is Dr. Shashi Kiran available?' },
                    { label: 'Check Dr. Vineeth', prompt: 'Is Dr. Vineeth available?' },
                    { label: 'Vertigo & Dizziness', prompt: 'What are the symptoms of vertigo?' },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setQuickAiPrompt(item.prompt);
                        setAiTriageOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#CBE6F5] bg-[#F4FAFD] px-3 py-1.5 text-xs font-medium text-[#075B8E] transition-colors hover:border-[#12B8A6] hover:bg-[#DDF7EF]/70 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
                    >
                      <Sparkles className="h-3 w-3 text-[#12B8A6]" />
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {featuredDoctors.map((doc) => (
                    <article
                      key={doc.doctor_id}
                      className="flex flex-col justify-between rounded-2xl border border-[#E8F6FC] bg-[#F4FAFD]/55 p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#12B8A6]/60 hover:bg-white hover:shadow-md dark:border-slate-800 dark:bg-slate-900/80 dark:hover:bg-slate-900"
                    >
                      <div>
                        <div className="flex items-start gap-4">
                          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#CBE6F5] bg-gradient-to-br from-[#075B8E] to-[#12B8A6] dark:border-slate-700">
                            <img
                              src={doc.photo_url}
                              alt={doc.full_name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover object-top"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[11px] font-semibold ${
                                  doc.status === 'Available'
                                    ? 'text-[#0D9488] dark:text-teal-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {doc.status}
                              </span>
                              <span className="font-mono text-xs font-semibold text-[#075B8E] tabular-nums dark:text-sky-400">
                                ${doc.consultation_fee}
                              </span>
                            </div>
                            <h3 className="mt-0.5 truncate font-display text-base font-bold text-[#183247] dark:text-white">
                              {doc.full_name}
                            </h3>
                            <p className="truncate text-xs font-medium text-[#075B8E] dark:text-sky-400">
                              {doc.specialty}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#4E6980] tabular-nums dark:text-slate-400">
                          <span>{doc.department_name}</span>
                          <span aria-hidden="true">·</span>
                          <span>{doc.experience_years} yrs exp</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#0D9488] dark:text-teal-400">
                            {doc.available_slots.length} open slots
                          </span>
                        </div>

                        {doc.available_slots.length > 0 && (
                          <div className="mt-3.5 flex flex-wrap gap-1.5">
                            {doc.available_slots.slice(0, 3).map((slot) => (
                              <button
                                key={slot}
                                type="button"
                                onClick={() => handleBookDoctor(doc.doctor_id, doc.available_date, slot)}
                                className="whitespace-nowrap shrink-0 rounded-lg border border-[#12B8A6]/35 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[#075B8E] tabular-nums transition-colors hover:bg-[#12B8A6] hover:text-white dark:border-teal-800/70 dark:bg-slate-800 dark:text-teal-300 dark:hover:bg-teal-600 dark:hover:text-white"
                              >
                                {slot}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-4 border-t border-[#E8F6FC] pt-3.5 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => handleBookDoctor(doc.doctor_id, doc.available_date)}
                          className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2 text-xs font-semibold text-white transition-all hover:brightness-105"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          Book Consultation
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Portal Access & Role Sign-In Section (Patient / Doctor Gmail-Only / Head-Coordinator / Activation) */}
          <section
            id="portal-login"
            className="relative overflow-hidden py-14 lg:py-16"
          >
            <img
              src="/src/assets/images/lifepulse_login_sanctuary_1797339978176.jpg"
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35 dark:opacity-20"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#F4FAFD]/88 via-white/82 to-[#E8F6FC]/90 dark:from-slate-950/92 dark:via-slate-950/86 dark:to-slate-900/92"
            />
            <div className="relative mx-auto max-w-7xl px-6">
              <div className="grid w-full grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
                {/* Left Portal Guide Card with Sanctuary Architectural Backdrop */}
                <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl bg-[#075B8E] p-8 text-white shadow-lg lg:col-span-5">
                  <img
                    src="/src/assets/images/lifepulse_login_sanctuary_1797339978176.jpg"
                    alt="LifePulse sunlit medical wellness sanctuary"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-br from-[#053D63]/92 via-[#075B8E]/84 to-[#0D9488]/84"
                  />

                  <div className="relative">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#A7F3D0]">
                      <ShieldCheck className="h-4 w-4 text-[#5EEAD4]" />
                      <span>LifePulse Role-Secured Portals</span>
                    </div>
                    <h2 className="mt-4 font-display text-balance text-2xl font-bold sm:text-3xl">
                      Sign In to Manage Appointments, Clinical Queues &amp; Care
                    </h2>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#E8F6FC]/95">
                      Select your role portal on the right. Patients can register in seconds or book appointments; doctors sign in using Gmail credentials authorized by the Head-Coordinator.
                    </p>

                    {pendingBookingNotice && (
                      <div className="mt-5 rounded-2xl border border-white/30 bg-white/15 p-4 text-xs text-white backdrop-blur-sm">
                        <div className="font-semibold">Pending Appointment Selected</div>
                        <p className="mt-1 text-[#E8F6FC]">{pendingBookingNotice}</p>
                      </div>
                    )}
                  </div>

                  <div className="relative mt-8 space-y-3 border-t border-white/20 pt-5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#E8F6FC]">Patient Portal</span>
                      <span className="font-semibold text-right">
                        Fast 4-Field Sign Up · Slot Booking · AI Care Guide
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#E8F6FC]">Doctor Portal</span>
                      <span className="font-semibold text-right">Head-Coordinator Gmail Access</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#E8F6FC]">Need Doctor Account Activation?</span>
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectRole('doctor');
                          setRecoveryMode('activate');
                        }}
                        className="rounded-lg bg-white/20 px-2.5 py-1 font-semibold text-white transition-colors hover:bg-white/30"
                      >
                        Activate Token
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Role Authentication Card */}
                <div className="flex flex-col justify-between rounded-3xl border border-[#E8F6FC] bg-white/95 p-6 shadow-md backdrop-blur-sm sm:p-8 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900/95">
                  <div>
                    {/* Role Selector */}
                    <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#E8F6FC] p-1 dark:bg-slate-800">
                      <button
                        type="button"
                        onMouseEnter={() => onPreloadPortal?.('patient')}
                        onFocus={() => onPreloadPortal?.('patient')}
                        onClick={() => handleSelectRole('patient')}
                        className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                          role === 'patient'
                            ? 'bg-gradient-to-r from-[#075B8E] to-[#12B8A6] text-white shadow-xs'
                            : 'text-[#183247]/75 hover:text-[#183247] dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        <UserCheck className="h-4 w-4 shrink-0" />
                        Patient
                      </button>
                      <button
                        type="button"
                        onMouseEnter={() => onPreloadPortal?.('doctor')}
                        onFocus={() => onPreloadPortal?.('doctor')}
                        onClick={() => handleSelectRole('doctor')}
                        className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                          role === 'doctor'
                            ? 'bg-gradient-to-r from-[#075B8E] to-[#12B8A6] text-white shadow-xs'
                            : 'text-[#183247]/75 hover:text-[#183247] dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        <Stethoscope className="h-4 w-4 shrink-0" />
                        Doctor
                      </button>
                      <button
                        type="button"
                        onMouseEnter={() => onPreloadPortal?.('admin')}
                        onFocus={() => onPreloadPortal?.('admin')}
                        onClick={() => handleSelectRole('admin')}
                        className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                          role === 'admin'
                            ? 'bg-gradient-to-r from-[#075B8E] to-[#12B8A6] text-white shadow-xs'
                            : 'text-[#183247]/75 hover:text-[#183247] dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        Head-Coordinator
                      </button>
                    </div>

                    {/* Card Header */}
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-[#E8F6FC] pb-4 dark:border-slate-800">
                      <div>
                        <h3 className="font-display text-xl font-bold text-[#183247] dark:text-white">
                          {recoveryMode === 'activate'
                            ? inviteInfo?.purpose === 'reset_password'
                              ? 'Reset Account Password'
                              : 'Activate Doctor Account'
                            : recoveryMode === 'forgot'
                              ? role === 'doctor'
                                ? 'Doctor Password Recovery'
                                : role === 'admin'
                                  ? 'Head-Coordinator Recovery'
                                  : 'Patient Password Recovery'
                              : role === 'patient'
                                ? patientMode === 'login'
                                  ? 'Patient Sign In'
                                  : 'Quick Patient Sign Up'
                                : role === 'doctor'
                                  ? 'Authorized Doctor Sign In'
                                  : 'Head-Coordinator Sign In'}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#183247]/70 dark:text-slate-400">
                          {recoveryMode === 'activate'
                            ? 'Verify your Gmail reset/invitation link token and set a secure new password.'
                            : recoveryMode === 'forgot'
                              ? 'Enter your registered Gmail email to receive a password verification link.'
                              : role === 'patient'
                                ? patientMode === 'login'
                                  ? 'Access your LifePulse appointments, queue position, AI guide, and records.'
                                  : 'Register in seconds with just 4 essentials and optionally add medical details.'
                                : role === 'doctor'
                                  ? 'Sign in using the Gmail address authorized by the Head-Coordinator.'
                                  : 'Restricted exclusively to the authorized Head-Coordinator.'}
                        </p>
                      </div>

                      {role === 'patient' && !recoveryMode && (
                        <div className="flex items-center gap-1 rounded-xl bg-[#E8F6FC] p-1 dark:bg-slate-800">
                          <button
                            type="button"
                            onClick={() => {
                              setPatientMode('login');
                              clearAuthError();
                            }}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                              patientMode === 'login'
                                ? 'bg-white text-[#075B8E] shadow-xs dark:bg-slate-900 dark:text-sky-300'
                                : 'text-[#183247]/75 hover:text-[#183247] dark:text-slate-300 dark:hover:text-white'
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
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                              patientMode === 'register'
                                ? 'bg-white text-[#12B8A6] shadow-xs dark:bg-slate-900 dark:text-teal-300'
                                : 'text-[#183247]/75 hover:text-[#183247] dark:text-slate-300 dark:hover:text-white'
                            }`}
                          >
                            Register
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Alerts */}
                    {authError && !recoveryMode && (
                      <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300">
                        {authError}
                      </div>
                    )}
                    {recoveryError && recoveryMode && (
                      <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300">
                        {recoveryError}
                      </div>
                    )}
                    {recoverySuccess && (
                      <div className="mt-4 rounded-xl border border-[#12B8A6]/40 bg-[#DDF7EF] px-4 py-3 text-xs font-medium text-[#183247] dark:border-teal-800/60 dark:bg-teal-950/40 dark:text-teal-200">
                        <div className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#075B8E] dark:text-teal-400" />
                          <div className="space-y-2">
                            <div>{recoverySuccess}</div>
                            {forgotSubmitted && (
                              <div className="flex flex-wrap items-center gap-2">
                                <a
                                  href="https://mail.google.com"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#075B8E] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#053D63]"
                                >
                                  <Mail className="h-3.5 w-3.5" />
                                  Open Gmail Inbox
                                </a>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Recovery / Activation Sub-Flows */}
                    {recoveryMode === 'forgot' ? (
                      <form onSubmit={handleForgotSubmit} className="mt-5 space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                            {role === 'doctor' ? 'Registered Gmail Address' : role === 'admin' ? 'Head-Coordinator Gmail Address' : 'Registered Email'}
                          </label>
                          <div className="relative mt-1.5">
                            <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type="email"
                              name="email"
                              autoComplete="email"
                              required
                              value={recoveryEmail}
                              onChange={(e) => setRecoveryEmail(e.target.value)}
                              placeholder={role === 'doctor' ? 'doctor@gmail.com' : 'email@gmail.com'}
                              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none focus:ring-2 focus:ring-[#075B8E]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setRecoveryMode(null);
                              setRecoveryError(null);
                              setForgotSubmitted(false);
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#183247]/75 hover:text-[#183247] dark:text-slate-300 dark:hover:text-white"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Sign In
                          </button>
                          {role === 'doctor' && (
                            <button
                              type="button"
                              onClick={() => {
                                setRecoveryMode('activate');
                                setRecoveryError(null);
                              }}
                              className="text-xs font-semibold text-[#075B8E] hover:underline dark:text-sky-400"
                            >
                              Already have an activation token?
                            </button>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={recoveryBusy}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105 disabled:opacity-60"
                        >
                          {recoveryBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          Send Verification Link to Gmail
                        </button>
                      </form>
                    ) : recoveryMode === 'activate' ? (
                      <form onSubmit={handleActivateOrResetSubmit} className="mt-5 space-y-4">
                        {inviteInfo && (
                          <div className="rounded-xl border border-[#E8F6FC] bg-[#F4FAFD] p-3.5 text-xs text-[#183247] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            <div className="font-semibold">{inviteInfo.fullName}</div>
                            <div className="mt-0.5 text-[#075B8E] dark:text-sky-400">
                              {inviteInfo.specialty || (role === 'admin' ? 'Head-Coordinator Account' : 'Verified Portal Account')}
                              {inviteInfo.departmentName ? ` · ${inviteInfo.departmentName}` : ''}
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                            Account Gmail Address
                          </label>
                          <input
                            type="email"
                            name="email"
                            autoComplete="email"
                            required
                            value={recoveryEmail}
                            onChange={(e) => setRecoveryEmail(e.target.value)}
                            placeholder="account@gmail.com"
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                            Verification Token
                          </label>
                          <div className="relative mt-1">
                            <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type="text"
                              required
                              value={recoveryToken}
                              onChange={(e) => setRecoveryToken(e.target.value)}
                              placeholder="Paste token from your Gmail link"
                              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 font-mono text-xs text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                              New Password
                            </label>
                            <input
                              type="password"
                              name="new-password"
                              autoComplete="new-password"
                              required
                              minLength={8}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="8+ chars, letters & numbers"
                              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                              Confirm Password
                            </label>
                            <input
                              type="password"
                              name="confirm-password"
                              autoComplete="new-password"
                              required
                              minLength={8}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="Repeat password"
                              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setRecoveryMode(null);
                              setRecoveryError(null);
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#183247]/75 hover:text-[#183247] dark:text-slate-300 dark:hover:text-white"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Sign In
                          </button>
                        </div>

                        <button
                          type="submit"
                          disabled={recoveryBusy}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105 disabled:opacity-60"
                        >
                          {recoveryBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          Save New Password
                        </button>
                      </form>
                    ) : role === 'doctor' ? (
                      /* STRICT DOCTOR LOGIN FORM: ONLY Gmail address, Password, Login button, Forgot Password */
                      <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                            Gmail Address
                          </label>
                          <div className="relative mt-1.5">
                            <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type="email"
                              name="email"
                              autoComplete="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="doctor@gmail.com"
                              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none focus:ring-2 focus:ring-[#075B8E]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Password</label>
                          <div className="relative mt-1.5">
                            <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type={showPassword ? 'text' : 'password'}
                              name="password"
                              autoComplete="current-password"
                              required
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Enter your password"
                              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none focus:ring-2 focus:ring-[#075B8E]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setRecoveryMode('forgot');
                              setRecoveryEmail(email);
                              setRecoveryError(null);
                              setRecoverySuccess(null);
                            }}
                            className="text-xs font-semibold text-[#075B8E] hover:underline dark:text-sky-400"
                          >
                            Forgot Password?
                          </button>
                        </div>

                        <button
                          type="submit"
                          disabled={authBusy}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
                        >
                          {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          {authBusy ? 'Authenticating...' : 'Login to Doctor Dashboard'}
                        </button>
                      </form>
                    ) : role === 'admin' ? (
                      /* HEAD-COORDINATOR LOGIN FORM */
                      <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                            Head-Coordinator Email
                          </label>
                          <div className="relative mt-1.5">
                            <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type="email"
                              name="email"
                              autoComplete="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="Head-Coordinator email"
                              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none focus:ring-2 focus:ring-[#075B8E]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Password</label>
                          <div className="relative mt-1.5">
                            <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type={showPassword ? 'text' : 'password'}
                              name="password"
                              autoComplete="current-password"
                              required
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Enter Head-Coordinator password"
                              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none focus:ring-2 focus:ring-[#075B8E]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setRecoveryMode('forgot');
                              setRecoveryEmail(email);
                              setRecoveryError(null);
                              setRecoverySuccess(null);
                              setForgotSubmitted(false);
                            }}
                            className="text-xs font-semibold text-[#075B8E] hover:underline dark:text-sky-400"
                          >
                            Forgot Password?
                          </button>
                        </div>

                        <button
                          type="submit"
                          disabled={authBusy}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
                        >
                          {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          {authBusy ? 'Verifying Access...' : 'Sign In to Head-Coordinator Console'}
                        </button>
                      </form>
                    ) : patientMode === 'login' ? (
                      /* PATIENT SIGN IN FORM */
                      <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                            Registered Email Address
                          </label>
                          <div className="relative mt-1.5">
                            <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type="email"
                              name="email"
                              autoComplete="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="patient@example.com"
                              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none focus:ring-2 focus:ring-[#075B8E]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Password</label>
                          <div className="relative mt-1.5">
                            <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type={showPassword ? 'text' : 'password'}
                              name="password"
                              autoComplete="current-password"
                              required
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Enter your password"
                              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none focus:ring-2 focus:ring-[#075B8E]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setRecoveryMode('forgot');
                              setRecoveryEmail(email);
                              setRecoveryError(null);
                            }}
                            className="text-xs font-semibold text-[#075B8E] hover:underline dark:text-sky-400"
                          >
                            Forgot Password?
                          </button>
                        </div>

                        <button
                          type="submit"
                          disabled={authBusy}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
                        >
                          {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          {authBusy ? 'Signing In...' : 'Sign In to Patient Dashboard'}
                        </button>
                      </form>
                    ) : (
                      /* STREAMLINED 4-FIELD PATIENT REGISTRATION FORM + OPTIONAL HEALTH DETAILS */
                      <form
                        onSubmit={handleRegisterSubmit}
                        className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2"
                      >
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Full Name</label>
                          <input
                            type="text"
                            name="name"
                            autoComplete="name"
                            required
                            minLength={2}
                            maxLength={100}
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="e.g., Ananya Rao"
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Email</label>
                          <input
                            type="email"
                            name="email"
                            autoComplete="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="patient@example.com"
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                            Phone Number
                          </label>
                          <input
                            type="tel"
                            name="tel"
                            autoComplete="tel"
                            required
                            minLength={3}
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+91 98765 43210"
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Password</label>
                          <div className="relative mt-1">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              name="new-password"
                              autoComplete="new-password"
                              required
                              minLength={6}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Min 6 characters"
                              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-10 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <button
                            type="button"
                            onClick={() => setShowOptionalRegFields((v) => !v)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#075B8E] hover:underline dark:text-sky-400"
                          >
                            {showOptionalRegFields ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            Add Age, Gender, Blood Group &amp; History (Optional)
                          </button>
                        </div>

                        {showOptionalRegFields && (
                          <>
                            <div>
                              <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Age</label>
                              <input
                                type="number"
                                min={0}
                                max={130}
                                value={age}
                                onChange={(e) => setAge(Number(e.target.value))}
                                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Gender</label>
                              <select
                                value={gender}
                                onChange={(e) => setGender(e.target.value as 'Female' | 'Male' | 'Other')}
                                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                              >
                                <option value="Female">Female</option>
                                <option value="Male">Male</option>
                                <option value="Other">Other</option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                                Blood Group
                              </label>
                              <select
                                value={bloodGroup}
                                onChange={(e) => setBloodGroup(e.target.value)}
                                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                              >
                                {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                                  <option key={bg} value={bg}>
                                    {bg}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                                Medical History / Allergies
                              </label>
                              <input
                                type="text"
                                value={medicalHistory}
                                onChange={(e) => setMedicalHistory(e.target.value)}
                                placeholder="e.g., Mild asthma, penicillin allergy"
                                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                              />
                            </div>
                          </>
                        )}

                        <div className="sm:col-span-2 pt-1">
                          <button
                            type="submit"
                            disabled={authBusy}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105 disabled:opacity-60"
                          >
                            {authBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <UserPlus className="h-4 w-4" />
                            )}
                            {authBusy ? 'Creating Account...' : 'Create Account & Open Dashboard'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  <div className="mt-6 border-t border-[#E8F6FC] pt-4 text-[11px] text-[#183247]/65 dark:border-slate-800 dark:text-slate-400">
                    {role === 'doctor'
                      ? 'Doctor accounts are provisioned exclusively by the Head-Coordinator using verified Gmail invitations.'
                      : role === 'admin'
                        ? 'Protected by role-verified session tokens and single Head-Coordinator backend enforcement.'
                        : 'All LifePulse patient health data, slot bookings, and emergency triage alerts are securely handled.'}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>
      ) : (
        /* CLICKED SECTION VIEW ONLY (About / Services / Doctors / Appointments / Contact) */
        <HospitalLandingSections
          activeSection={activeSection}
          initialDepartmentFilter={sectionDepartmentFilter}
          catalog={catalog}
          catalogLoading={catalogLoading}
          selectedDoctorId={previewDoctorId}
          selectedDate={previewDate}
          slotList={previewSlots}
          slotsLoading={slotsLoading}
          isDayAvailable={previewDayAvailable}
          onSelectDoctorForPreview={setPreviewDoctorId}
          onChangePreviewDate={setPreviewDate}
          onBookDoctor={handleBookDoctor}
          onOpenPortalRole={handleOpenPortalRole}
          onNavigateSection={handleNavigateSection}
        />
      )}

      {/* Quick Portal Sign-In & Sign-Up Modal (Instant access from header/hero without scrolling) */}
      {quickAuthOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#053D63]/70 p-3 backdrop-blur-sm sm:p-6 dark:bg-slate-950/85"
          role="dialog"
          aria-modal="true"
          aria-label="LifePulse Quick Portal Sign In"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuickAuthOpen(false);
          }}
        >
          <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#CBE6F5] bg-white shadow-2xl lg:grid lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
            {/* Left Sanctuary Image Column */}
            <div className="relative hidden flex-col justify-between overflow-hidden bg-[#053D63] p-7 text-white lg:col-span-5 lg:flex">
              <img
                src="/src/assets/images/lifepulse_login_sanctuary_1797339978176.jpg"
                alt="LifePulse luminous healthcare sanctuary"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-br from-[#053D63]/90 via-[#075B8E]/82 to-[#0D9488]/84"
              />
              <div className="relative">
                <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#A7F3D0]">
                  <ShieldCheck className="h-4 w-4 text-[#5EEAD4]" />
                  <span>Instant Portal Access</span>
                </div>
                <h2 className="mt-3 font-display text-2xl font-bold leading-snug">
                  Enter Your LifePulse Workspace
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#E8F6FC]/95">
                  Single-step sign in with immediate dashboard hydration and zero extra loading screens.
                </p>
                {pendingBookingNotice && (
                  <div className="mt-4 rounded-xl border border-white/25 bg-white/15 p-3 text-xs text-white backdrop-blur-xs">
                    <div className="font-semibold">Selected Appointment Ready</div>
                    <p className="mt-1 text-[#E8F6FC]">{pendingBookingNotice}</p>
                  </div>
                )}
              </div>
              <div className="relative space-y-2 border-t border-white/20 pt-4 text-xs text-[#E8F6FC]">
                <div className="flex justify-between">
                  <span>Patient Sign Up</span>
                  <span className="font-semibold text-white">4-Field Express</span>
                </div>
                <div className="flex justify-between">
                  <span>Doctor &amp; Coordinator</span>
                  <span className="font-semibold text-white">Gmail Verified</span>
                </div>
              </div>
            </div>

            {/* Right Quick Auth Form */}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-6 sm:p-7 lg:col-span-7">
              <div className="flex items-center justify-between gap-2 pb-3">
                <span className="font-display text-lg font-bold text-[#183247] dark:text-white">
                  LifePulse Portal Access
                </span>
                <button
                  type="button"
                  onClick={() => setQuickAuthOpen(false)}
                  aria-label="Close portal sign in dialog"
                  className="rounded-xl border border-[#CBE6F5] bg-[#F4FAFD] p-1.5 text-[#183247] hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#E8F6FC] p-1 dark:bg-slate-800">
                <button
                  type="button"
                  onMouseEnter={() => onPreloadPortal?.('patient')}
                  onClick={() => handleSelectRole('patient')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                    role === 'patient'
                      ? 'bg-gradient-to-r from-[#075B8E] to-[#12B8A6] text-white shadow-xs'
                      : 'text-[#183247]/75 hover:text-[#183247] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5 shrink-0" />
                  Patient
                </button>
                <button
                  type="button"
                  onMouseEnter={() => onPreloadPortal?.('doctor')}
                  onClick={() => handleSelectRole('doctor')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                    role === 'doctor'
                      ? 'bg-gradient-to-r from-[#075B8E] to-[#12B8A6] text-white shadow-xs'
                      : 'text-[#183247]/75 hover:text-[#183247] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Stethoscope className="h-3.5 w-3.5 shrink-0" />
                  Doctor
                </button>
                <button
                  type="button"
                  onMouseEnter={() => onPreloadPortal?.('admin')}
                  onClick={() => handleSelectRole('admin')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                    role === 'admin'
                      ? 'bg-gradient-to-r from-[#075B8E] to-[#12B8A6] text-white shadow-xs'
                      : 'text-[#183247]/75 hover:text-[#183247] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  Coordinator
                </button>
              </div>

              {role === 'patient' && (
                <div className="mt-3 flex items-center gap-1 rounded-xl bg-[#F4FAFD] p-1 dark:bg-slate-800/70">
                  <button
                    type="button"
                    onClick={() => {
                      setPatientMode('login');
                      clearAuthError();
                    }}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                      patientMode === 'login'
                        ? 'bg-white text-[#075B8E] shadow-xs dark:bg-slate-900 dark:text-sky-300'
                        : 'text-[#183247]/75 dark:text-slate-300'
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
                    className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                      patientMode === 'register'
                        ? 'bg-white text-[#12B8A6] shadow-xs dark:bg-slate-900 dark:text-teal-300'
                        : 'text-[#183247]/75 dark:text-slate-300'
                    }`}
                  >
                    Quick Sign Up
                  </button>
                </div>
              )}

              {authError && (
                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300">
                  {authError}
                </div>
              )}

              {role === 'patient' && patientMode === 'register' ? (
                <form onSubmit={handleRegisterSubmit} className="mt-4 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Full Name</label>
                    <input
                      type="text"
                      name="name"
                      autoComplete="name"
                      autoFocus
                      required
                      minLength={2}
                      maxLength={100}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Ananya Rao"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Email</label>
                      <input
                        type="email"
                        name="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="patient@example.com"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Phone</label>
                      <input
                        type="tel"
                        name="tel"
                        autoComplete="tel"
                        required
                        minLength={3}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Password</label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="new-password"
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105 disabled:opacity-60"
                  >
                    {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                    {authBusy ? 'Creating Account...' : 'Create Account & Enter Portal'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLoginSubmit} className="mt-4 space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">
                      {role === 'doctor'
                        ? 'Authorized Doctor Gmail'
                        : role === 'admin'
                          ? 'Head-Coordinator Email'
                          : 'Registered Email'}
                    </label>
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type="email"
                        name="email"
                        autoComplete="email"
                        autoFocus
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={role === 'doctor' ? 'doctor@gmail.com' : 'you@example.com'}
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none focus:ring-2 focus:ring-[#075B8E]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#183247] dark:text-slate-200">Password</label>
                    <div className="relative mt-1">
                      <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        name="password"
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password"
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none focus:ring-2 focus:ring-[#075B8E]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAuthOpen(false);
                        setActiveSection('home');
                        setRecoveryMode('forgot');
                        setRecoveryEmail(email);
                        window.setTimeout(() => {
                          document.getElementById('portal-login')?.scrollIntoView({ behavior: 'smooth' });
                        }, 60);
                      }}
                      className="font-semibold text-[#075B8E] hover:underline dark:text-sky-400"
                    >
                      Forgot Password?
                    </button>
                    {role === 'doctor' && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickAuthOpen(false);
                          setActiveSection('home');
                          setRecoveryMode('activate');
                          window.setTimeout(() => {
                            document.getElementById('portal-login')?.scrollIntoView({ behavior: 'smooth' });
                          }, 60);
                        }}
                        className="font-semibold text-[#0D9488] hover:underline dark:text-teal-400"
                      >
                        Have Activation Token?
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
                  >
                    {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                    {authBusy
                      ? 'Authenticating...'
                      : role === 'doctor'
                        ? 'Login to Doctor Dashboard'
                        : role === 'admin'
                          ? 'Sign In as Head-Coordinator'
                          : 'Sign In to Patient Dashboard'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Critical Symptom AI & English Voice Assistant Modal */}
      {aiTriageOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#053D63]/65 p-3 backdrop-blur-xs sm:p-6 dark:bg-slate-950/80"
          role="dialog"
          aria-modal="true"
          aria-label="LifePulse Critical Symptom AI Assistant"
        >
          <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-[#CBE6F5] bg-[#F4FAFD] p-4 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#183247] dark:text-white">
                  Critical Symptom &amp; Live Doctor Finder (English Voice Enabled)
                </h2>
                <p className="text-xs text-[#4E6980] dark:text-slate-400">
                  Check symptoms immediately, listen to guidance in English, and pick an available LifePulse doctor or emergency triage.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiTriageOpen(false)}
                aria-label="Close symptom AI assistant"
                className="rounded-xl border border-[#CBE6F5] bg-white p-2 text-[#183247] hover:bg-[#E8F6FC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              <Suspense
                fallback={
                  <div className="flex h-64 items-center justify-center gap-2 text-sm font-medium text-[#075B8E] dark:text-sky-300">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Loading Clinical AI Triage...
                  </div>
                }
              >
                <LazyCriticalSymptomAiPanel
                  mode="public"
                  initialPrompt={quickAiPrompt}
                  onInitialPromptConsumed={() => setQuickAiPrompt(null)}
                  onSelectDoctorSlot={(doctorId, date, slot, symptomsText) => {
                    setAiTriageOpen(false);
                    handleBookDoctor(doctorId, date, slot, symptomsText);
                  }}
                  onTriggerEmergency={(symptomsText) => {
                    setAiTriageOpen(false);
                    setPendingBookingNotice(
                      `URGENT SYMPTOMS NOTED ("${symptomsText.slice(0, 80)}"). For immediate life-threatening emergencies call 108 / 2699-0911 right away, or sign in below to dispatch an Emergency Care triage request.`
                    );
                    onNotify(
                      'info',
                      'For immediate emergencies call 108 or sign in to submit an Emergency Care request.'
                    );
                    handleOpenPortalRole('patient', 'login');
                  }}
                  onNotify={onNotify}
                />
              </Suspense>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Footer across all sections */}
      <LifePulseFooter
        onNavigateSection={handleNavigateSection}
        onOpenPortalRole={handleOpenPortalRole}
      />
    </div>
  );
};
