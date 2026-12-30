import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Calculator,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Eye,
  EyeOff,
  FileCheck2,
  HeartHandshake,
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
import { useAccessibilityLanguage } from '../context/AccessibilityLanguageContext';
import { roleHospitalApi } from '../lib/roleApi';
import type {
  DoctorInvitationDetails,
  PublicCatalogResponse,
  SlotStatus,
  UserRole,
} from '../types/roleHospital';
import { AccessibilityBar } from './AccessibilityBar';
import {
  HospitalLandingSections,
  LifePulseFooter,
  type PublicPageSection,
} from './HospitalLandingSections';
import { CriticalSymptomAiPanel } from './CriticalSymptomAiPanel';
import { LifePulseLogo } from './LifePulseLogo';
import { ThemeToggle } from './ThemeToggle';
const lifepulseHeroBackdrop = '/src/assets/images/doctors_discussing_backdrop_1798652037983.jpg';
const lifepulsePortalSanctuary = '/src/assets/images/doctors_discussing_backdrop_1798652037983.jpg';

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
  const { t } = useAccessibilityLanguage();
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
  const [siteSettings, setSiteSettings] = useState<Record<string, string>>({});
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
    roleHospitalApi
      .getPublicSiteSettings()
      .then((res) => {
        if (active && res?.settings) setSiteSettings(res.settings);
      })
      .catch(() => {});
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
    const priorityIds = ['DOC-609', 'DOC-610', 'DOC-611'];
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
    (
      doctorId: string,
      date?: string,
      slot?: string,
      symptomsText?: string,
      mode?: 'Online' | 'Offline'
    ) => {
      const doc = catalog?.doctors.find((d) => d.doctor_id === doctorId);
      const draft = {
        doctorId,
        date: date || previewDate || getTodayDateString(),
        slot: slot || '',
        symptoms: symptomsText || '',
        mode: mode || 'Offline',
      };
      sessionStorage.setItem(PENDING_BOOKING_KEY, JSON.stringify(draft));
      setPendingBookingNotice(
        doc
          ? `Selected ${doc.full_name} (${doc.department_name} · ${draft.mode}) on ${draft.date}${draft.slot ? ` at ${draft.slot}` : ''}. Sign in or register below to confirm your appointment.`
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
    { id: 'home', label: t('navHome') },
    { id: 'doctors', label: t('navDoctors') },
    { id: 'services', label: t('navServices') },
    { id: 'campus', label: t('navCampus') },
    { id: 'community', label: t('navCommunity') },
    { id: 'about', label: t('navAbout') },
  ];

  const openFloatingSlots = previewSlots.filter((s) => s.available);

  return (
    <div className="relative isolate flex min-h-screen flex-col text-[#04395E] transition-colors dark:text-slate-100">
      {/* Full-Website Fixed Ocean-Blue Hospital Background Image */}
      <img
        src={lifepulseHeroBackdrop}
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full object-cover object-[68%_20%] opacity-100 dark:opacity-45"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1] bg-gradient-to-r from-[#EDF6FC]/58 via-[#EBF5FB]/36 to-[#DCEEF8]/20 dark:from-[#06131D]/76 dark:via-[#081B29]/72 dark:to-[#04101A]/80"
      />
      <AccessibilityBar />
      {/* Top Navigation Bar (Strict 3-zone header, click-to-view sections) */}
      <header className="sticky top-0 z-30 border-b border-[#CBE6F5]/80 bg-white/80 shadow-xs backdrop-blur-xl transition-colors dark:border-slate-800 dark:bg-slate-950/85">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3.5">
          {/* Zone 1: Single-line brand lockup */}
          <button
            type="button"
            onClick={() => handleNavigateSection('home')}
            className="flex items-center whitespace-nowrap shrink-0 text-left"
          >
            <LifePulseLogo size="md" />
          </button>

          {/* Zone 2: Concise single-line section navigation */}
          <nav className="hidden items-center gap-4 text-xs font-semibold xl:gap-5 xl:text-sm lg:flex">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigateSection(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'font-bold text-[#075B8E] dark:text-sky-300'
                      : 'text-[#4E6980] hover:text-[#075B8E] dark:text-slate-300 dark:hover:text-sky-300'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-1 h-0.5 rounded-full bg-[#0D9488]" />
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
              className="rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] px-3.5 py-2 text-xs font-semibold text-[#04395E] transition-colors hover:bg-[#D5ECF7] whitespace-nowrap shrink-0 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200"
            >
              Sign Up
            </button>
            <button
              type="button"
              onMouseEnter={() => onPreloadPortal?.(role)}
              onClick={() => handleOpenPortalRole(role, 'login')}
              className="rounded-xl bg-[#075B8E] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#04395E] whitespace-nowrap shrink-0"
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
              className="rounded-xl border border-[#CBE6F5] p-2 text-[#04395E] hover:bg-[#EBF5FB] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-[#CBE6F5] bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900 lg:hidden">
            <div className="flex flex-col gap-2 text-sm font-medium text-[#04395E] dark:text-slate-200">
              {navItems.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigateSection(item.id)}
                    className={`rounded-xl px-3 py-2 text-left transition-colors ${
                      isActive
                        ? 'bg-[#E8F4FC] font-semibold text-[#075B8E] dark:bg-slate-800 dark:text-sky-300'
                        : 'hover:bg-[#EBF5FB] hover:text-[#075B8E] dark:hover:bg-slate-800 dark:hover:text-sky-300'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[#D5ECF7] pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => handleOpenPortalRole('patient', 'register')}
                  className="rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] px-3 py-2.5 text-xs font-semibold text-[#04395E] dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200"
                >
                  Sign Up
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPortalRole(role, 'login')}
                  className="rounded-xl bg-[#075B8E] px-3 py-2.5 text-xs font-semibold text-white"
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
        <main className="relative z-10 flex-1">
          {/* Photographic Ocean-Blue Hospital Hero Section */}
          <section id="home" className="relative overflow-hidden bg-[#04395E] text-white">
            <img
              src={lifepulseHeroBackdrop}
              alt="Team of doctors discussing patient care in a sunlit modern hospital atrium"
              className="absolute inset-0 h-full w-full object-cover object-[65%_22%] opacity-90"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#04395E]/84 via-[#04395E]/58 to-[#0D9488]/30"
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#04395E]/40 to-transparent"
            />

            <div className="relative mx-auto max-w-7xl px-6 pt-14 pb-16 lg:pt-18 lg:pb-20">
              <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
                {/* Left Hero Copy */}
                <div className="animate-fade-up flex flex-col justify-center space-y-6 lg:col-span-6">
                  <div className="inline-flex items-center gap-2.5 text-xs font-semibold tracking-wider text-[#7EF0DF] uppercase">
                    <span className="h-px w-8 bg-[#7EF0DF]" aria-hidden="true" />
                    <span>
                      {siteSettings.hospital_name
                        ? `${siteSettings.hospital_name} · ${siteSettings.hero_badge || t('heroEyebrow')}`
                        : siteSettings.hero_badge || t('heroEyebrow')}
                    </span>
                  </div>

                  <div className="space-y-3">
                    <h1 className="font-display text-balance text-3xl font-extrabold tracking-tight text-white drop-shadow-sm sm:text-5xl lg:text-[52px] lg:leading-[1.06]">
                      {t('heroTitle')}
                    </h1>
                    <p className="font-display text-base font-semibold tracking-wide text-[#7EF0DF] sm:text-lg">
                      {siteSettings.tagline || 'Every Appointment Planned Around Peace of Mind'}
                    </p>
                  </div>

                  <p className="max-w-xl text-base leading-relaxed text-[#EBF5FB] sm:text-lg">
                    {siteSettings.hero_description || t('heroSubtitle')}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => handleNavigateSection('appointments')}
                      className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#04395E] shadow-lg transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#E8F4FC]"
                    >
                      <CalendarPlus className="h-4 w-4 text-[#0D9488]" />
                      {t('bookNow')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigateSection('doctors')}
                      className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-white/35 bg-[#075B8E]/75 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#0D9488]"
                    >
                      <Stethoscope className="h-4 w-4 text-[#7EF0DF]" />
                      Smart Doctor Finder
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAiPrompt(null);
                        setAiTriageOpen(true);
                      }}
                      className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-[#7EF0DF]/55 bg-[#0D9488]/90 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#0A6B61]"
                    >
                      <Bot className="h-4 w-4" />
                      Symptom &amp; Campus AI
                    </button>
                  </div>

                  {/* Meaningful Live Care Strip */}
                  <div className="grid grid-cols-1 gap-4 rounded-2xl border border-white/20 bg-[#04395E]/40 p-4 backdrop-blur-md sm:grid-cols-3">
                    <div className="flex items-center gap-2.5 text-xs">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#7EF0DF]">
                        <Stethoscope className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-semibold text-white tabular-nums">
                          {siteSettings.stat_1_value
                            ? `${siteSettings.stat_1_value} ${siteSettings.stat_1_label || ''}`.trim()
                            : `${catalog?.stats.active_doctors ?? 0} ${siteSettings.stat_1_label || 'Verified Doctors'}`}
                        </div>
                        <div className="text-[#D5ECF7]/85">Dedicated specialists</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 text-xs">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#7EF0DF]">
                        <ShieldCheck className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-semibold text-white tabular-nums">
                          {siteSettings.stat_2_value
                            ? `${siteSettings.stat_2_value} ${siteSettings.stat_2_label || ''}`.trim()
                            : `${catalog?.stats.departments_count ?? 0} ${siteSettings.stat_2_label || 'Specialties'}`}
                        </div>
                        <div className="text-[#D5ECF7]/85">Coordinated departments</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 text-xs">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0D9488] text-white shadow-sm ring-1 ring-[#7EF0DF]/50">
                        <Clock className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-semibold text-white tabular-nums">
                          {catalog?.stats.open_slots_today ?? 0} Open Slots Today
                        </div>
                        <div className="text-[#D5ECF7]/85">Instant confirmation</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Quick Appointment Finder Card over Hero */}
                <div className="relative flex flex-col justify-center lg:col-span-6">
                  <div className="overflow-hidden rounded-3xl border border-white/65 bg-white/92 p-6 text-[#04395E] shadow-[0_24px_64px_-16px_rgba(4,57,94,0.42)] backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/92 dark:text-slate-100">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5ECF7] pb-4 dark:border-slate-800">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#075B8E] text-white shadow-sm">
                          <Calendar className="h-5 w-5" />
                        </div>
                        <div>
                          <h2 className="font-display text-base font-bold text-[#04395E] dark:text-white">
                            Quick Appointment Finder
                          </h2>
                          <p className="text-xs text-[#4E6980] dark:text-slate-400">
                            Live doctor schedule &amp; open queue slots
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D9488] tabular-nums dark:text-sky-300">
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
                        <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-300">
                          Specialty
                        </label>
                        <select
                          value={previewDeptId}
                          onChange={(e) => setPreviewDeptId(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-[#CBE6F5] bg-[#EBF5FB] px-3 py-2.5 text-xs font-medium text-[#04395E] focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
                        <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-300">
                          Doctor
                        </label>
                        <select
                          value={previewDoctorId}
                          onChange={(e) => setPreviewDoctorId(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-[#CBE6F5] bg-[#EBF5FB] px-3 py-2.5 text-xs font-medium text-[#04395E] focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {floatingDoctors.map((doc) => (
                            <option key={doc.doctor_id} value={doc.doctor_id}>
                              {doc.full_name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-300">
                          Date
                        </label>
                        <input
                          type="date"
                          value={previewDate}
                          min={getTodayDateString()}
                          onChange={(e) => setPreviewDate(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-[#CBE6F5] bg-[#EBF5FB] px-3 py-2.5 text-xs font-medium text-[#04395E] tabular-nums focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#D5ECF7] pt-4 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-2">
                        {openFloatingSlots.length > 0 ? (
                          openFloatingSlots.slice(0, 4).map((s) => (
                            <button
                              key={s.time}
                              type="button"
                              onClick={() => previewDoctorId && handleBookDoctor(previewDoctorId, previewDate, s.time)}
                              className="rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-2.5 py-1.5 font-mono text-xs font-semibold text-[#04395E] transition-colors hover:bg-[#075B8E] hover:text-white dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-300"
                            >
                              {s.time}
                            </button>
                          ))
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPreviewDate(getTodayDateString(1))}
                            className="rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-3 py-1.5 text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#D5ECF7]"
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
                        className="rounded-xl bg-[#075B8E] px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#04395E] whitespace-nowrap"
                      >
                        Continue to Book →
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Thoughtful Care Pathways & Direct Visitor Tools */}
          <section className="border-b border-[#CBE6F5]/80 bg-[#EBF5FB]/45 py-12 backdrop-blur-[1.5px] dark:border-slate-800 dark:bg-slate-900/50">
            <div className="mx-auto max-w-7xl space-y-6 px-6">
              <div>
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#0D9488] dark:text-teal-300">
                      Guided Care Experience
                    </div>
                    <h2 className="mt-1 font-display text-2xl font-bold text-[#04395E] sm:text-3xl dark:text-white">
                      Everything You Need for a Calm, Informed Visit
                    </h2>
                  </div>
                  <p className="max-w-md text-xs leading-relaxed text-[#4E6980] sm:text-sm dark:text-slate-400">
                    Choose a pathway below to explore trusted specialists, prepare ahead, understand expected costs, or follow your visit step by step.
                  </p>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    {
                      section: 'doctors' as PublicPageSection,
                      icon: Stethoscope,
                      title: 'Find a Specialist',
                      sub: 'Match care, language & slots',
                      accent: false,
                    },
                    {
                      section: 'campus' as PublicPageSection,
                      icon: Compass,
                      title: 'Campus Wayfinding',
                      sub: 'Floor-by-floor guidance',
                      accent: true,
                    },
                    {
                      section: 'doctors' as PublicPageSection,
                      icon: Clock,
                      title: 'Live Queue Clarity',
                      sub: 'Calm waiting-time updates',
                      accent: false,
                    },
                    {
                      section: 'services' as PublicPageSection,
                      icon: Calculator,
                      title: 'Treatment Costs',
                      sub: 'Honest procedure estimates',
                      accent: true,
                    },
                    {
                      section: 'campus' as PublicPageSection,
                      icon: FileCheck2,
                      title: 'Before You Visit',
                      sub: 'Simple prep & wellness tips',
                      accent: false,
                    },
                    {
                      section: 'community' as PublicPageSection,
                      icon: HeartHandshake,
                      title: 'Health Camps',
                      sub: 'Community care & learning',
                      accent: true,
                    },
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.title}
                        type="button"
                        onClick={() => handleNavigateSection(card.section)}
                        className={`rounded-2xl border p-4 text-left shadow-xs transition-all duration-200 hover:-translate-y-1 hover:shadow-md ${
                          card.accent
                            ? 'border-[#CBE6F5] bg-[#E8F4FC]/95 hover:border-[#075B8E] dark:border-sky-800/60 dark:bg-sky-950/35'
                            : 'border-[#CBE6F5] bg-white/95 hover:border-[#0D9488] dark:border-slate-800 dark:bg-slate-900'
                        }`}
                      >
                        <div className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${card.accent ? 'bg-[#0D9488]/12 text-[#0D9488] dark:text-teal-300' : 'bg-[#075B8E]/10 text-[#075B8E] dark:text-sky-400'}`}>
                          <Icon className="h-4.5 w-4.5" />
                        </div>
                        <div className="mt-3 font-display text-sm font-bold text-[#04395E] dark:text-white">
                          {card.title}
                        </div>
                        <div className="mt-1 text-[11px] leading-snug text-[#4E6980] dark:text-slate-400">{card.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Featured Specialists & Highlighted Doctor Availability Table */}
          {featuredDoctors.length > 0 && (
            <section className="relative overflow-hidden border-b border-[#CBE6F5]/80 bg-white/50 py-14 backdrop-blur-[1.5px] dark:border-slate-800 dark:bg-slate-950/60">
              <div className="relative mx-auto max-w-7xl px-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#0D9488] dark:text-teal-300">
                      Trusted Specialists · Real-Time Availability
                    </div>
                    <h2 className="mt-2 font-display text-balance text-2xl font-bold tracking-tight text-[#04395E] sm:text-3xl dark:text-white">
                      Meet Our Dedicated Physicians &amp; Today&apos;s Open Schedule
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleNavigateSection('doctors')}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] px-4 py-2 text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#D5ECF7] dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300"
                  >
                    Smart Doctor Finder ({catalog?.stats.active_doctors ?? featuredDoctors.length})
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Common Health Topics Bar into Clinical AI */}
                <div className="mt-6 flex flex-wrap items-center gap-2 border-y border-[#D5ECF7] py-4 dark:border-slate-800">
                  <span className="mr-2 text-xs font-semibold text-[#4E6980] dark:text-slate-400">
                    Ask Smart Hospital AI:
                  </span>
                  {[
                    { label: 'Fever & Viral Care', prompt: 'What are the symptoms of viral fever?' },
                    { label: 'Cold & Sinus', prompt: 'What are the symptoms of common cold?' },
                    { label: 'Where is Pharmacy?', prompt: 'Where is pharmacy located?' },
                    { label: 'MRI Cost Estimate', prompt: 'How much does MRI or consultation cost?' },
                    { label: 'Check Dr. Shashi Kiran', prompt: 'Is Dr. Shashi Kiran available?' },
                    { label: 'Check Dr. Vineeth', prompt: 'Is Dr. Vineeth available?' },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setQuickAiPrompt(item.prompt);
                        setAiTriageOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#CBE6F5] bg-[#EBF5FB] px-3 py-1.5 text-xs font-medium text-[#04395E] transition-colors hover:border-[#0D9488] hover:bg-[#D5ECF7] dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300"
                    >
                      <Sparkles className="h-3 w-3 text-[#0D9488]" />
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Highlighted Live Doctor Directory Table */}
                <div className="mt-8 overflow-hidden rounded-2xl border-2 border-[#0D9488]/35 bg-white shadow-md dark:border-sky-700/60 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#04395E] px-5 py-3 text-white">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <Stethoscope className="h-4 w-4 text-[#7EF0DF]" />
                      <span>Highlighted Doctor Schedule — Instant Slot Reservation</span>
                    </div>
                    <span className="rounded-lg bg-white/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums">
                      {featuredDoctors.length} Active Physicians
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#CBE6F5] bg-[#E8F4FC] text-[11px] font-bold uppercase tracking-wide text-[#04395E] dark:border-slate-800 dark:bg-slate-800/90 dark:text-sky-300">
                          <th className="px-4 py-2.5">Physician</th>
                          <th className="px-4 py-2.5">Specialty &amp; Department</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Experience</th>
                          <th className="px-4 py-2.5 text-right">Fee</th>
                          <th className="px-4 py-2.5">Next Open Slots</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5ECF7] dark:divide-slate-800">
                        {featuredDoctors.map((doc) => (
                          <tr
                            key={`home-table-${doc.doctor_id}`}
                            className="transition-colors hover:bg-[#EBF5FB] dark:hover:bg-slate-800/50"
                          >
                            <td className="px-4 py-3 align-middle">
                              <div className="flex items-center gap-3">
                                <img
                                  src={doc.photo_url}
                                  alt={doc.full_name}
                                  referrerPolicy="no-referrer"
                                  className="h-9 w-9 shrink-0 rounded-xl border border-[#CBE6F5] object-cover object-top dark:border-slate-700"
                                />
                                <div>
                                  <div className="font-display font-bold text-[#04395E] dark:text-white whitespace-nowrap">
                                    {doc.full_name}
                                  </div>
                                  <div className="text-[11px] text-[#4E6980] dark:text-slate-400">
                                    {doc.qualifications || 'MD'}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 align-middle">
                              <div className="font-semibold text-[#075B8E] dark:text-sky-400">{doc.specialty}</div>
                              <div className="text-[11px] text-[#4E6980] dark:text-slate-400">{doc.department_name}</div>
                            </td>
                            <td className="px-4 py-3 align-middle">
                              <span
                                className={`whitespace-nowrap font-semibold ${
                                  doc.status === 'Available'
                                    ? 'text-[#0D9488] dark:text-sky-400'
                                    : 'text-[#DC2626] dark:text-red-400'
                                }`}
                              >
                                {doc.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right align-middle font-mono font-semibold text-[#04395E] tabular-nums dark:text-slate-200 whitespace-nowrap">
                              {doc.experience_years} yrs
                            </td>
                            <td className="px-4 py-3 text-right align-middle font-mono font-bold text-[#075B8E] tabular-nums dark:text-sky-300">
                              ${doc.consultation_fee}
                            </td>
                            <td className="px-4 py-3 align-middle">
                              {doc.available_slots.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {doc.available_slots.slice(0, 3).map((slot) => (
                                    <button
                                      key={slot}
                                      type="button"
                                      onClick={() => handleBookDoctor(doc.doctor_id, doc.available_date, slot)}
                                      className="whitespace-nowrap rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-2.5 py-1 font-mono text-[11px] font-bold text-[#04395E] tabular-nums transition-colors hover:bg-[#075B8E] hover:text-white dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                                    >
                                      {slot}
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleBookDoctor(doc.doctor_id, doc.available_date)}
                                  className="rounded-lg bg-[#075B8E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#04395E]"
                                >
                                  View Dates
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {featuredDoctors.map((doc) => (
                    <article
                      key={doc.doctor_id}
                      className="flex flex-col justify-between rounded-2xl border border-[#CBE6F5] bg-[#EBF5FB]/60 p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0D9488] hover:bg-white hover:shadow-md dark:border-slate-800 dark:bg-slate-900/80 dark:hover:bg-slate-900"
                    >
                      <div>
                        <div className="flex items-start gap-4">
                          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] dark:border-slate-700">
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
                                    ? 'text-[#0D9488] dark:text-sky-400'
                                    : 'text-[#DC2626] dark:text-red-400'
                                }`}
                              >
                                {doc.status}
                              </span>
                              <span className="font-mono text-xs font-semibold text-[#075B8E] tabular-nums dark:text-sky-300">
                                ${doc.consultation_fee}
                              </span>
                            </div>
                            <h3 className="mt-0.5 truncate font-display text-base font-bold text-[#04395E] dark:text-white">
                              {doc.full_name}
                            </h3>
                            <p className="truncate text-xs font-medium text-[#0D9488] dark:text-sky-400">
                              {doc.specialty}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#4E6980] tabular-nums dark:text-slate-400">
                          <span>{doc.department_name}</span>
                          <span aria-hidden="true">·</span>
                          <span>{doc.experience_years} yrs exp</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#0D9488] dark:text-sky-400">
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
                                className="whitespace-nowrap shrink-0 rounded-lg border border-[#CBE6F5] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[#04395E] tabular-nums transition-colors hover:bg-[#075B8E] hover:text-white dark:border-sky-800/70 dark:bg-slate-800 dark:text-sky-300"
                              >
                                {slot}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-4 border-t border-[#D5ECF7] pt-3.5 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => handleBookDoctor(doc.doctor_id, doc.available_date)}
                          className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-[#075B8E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#04395E]"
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
              src={lifepulsePortalSanctuary}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-52 dark:opacity-28"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#EBF5FB]/64 via-white/56 to-[#D5ECF7]/66 dark:from-slate-950/84 dark:via-slate-950/78 dark:to-slate-900/84"
            />
            <div className="relative mx-auto max-w-7xl px-6">
              <div className="grid w-full grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
                {/* Left Portal Guide Card with Sanctuary Architectural Backdrop */}
                <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl bg-[#04395E] p-8 text-white shadow-lg lg:col-span-5">
                  <img
                    src={lifepulsePortalSanctuary}
                    alt="Doctors collaborating on patient care at LifePulse"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover object-[70%_20%]"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-[#04395E]/88"
                  />

                  <div className="relative">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#CBE6F5]">
                      <ShieldCheck className="h-4 w-4 text-[#7EF0DF]" />
                      <span>Private &amp; Secure Care Portals</span>
                    </div>
                    <h2 className="mt-4 font-display text-balance text-2xl font-bold sm:text-3xl">
                      One Calm Workspace for Patients, Physicians &amp; Care Teams
                    </h2>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#E8F4FC]/95">
                      Step inside your personal portal to reserve appointments, follow live consultation progress, and review care guidance in complete privacy.
                    </p>

                    {pendingBookingNotice && (
                      <div className="mt-5 rounded-2xl border border-[#7EF0DF]/50 bg-[#0D9488]/25 p-4 text-xs text-white backdrop-blur-sm">
                        <div className="font-semibold text-[#7EF0DF]">Pending Appointment Selected</div>
                        <p className="mt-1 text-[#E8F4FC]">{pendingBookingNotice}</p>
                      </div>
                    )}
                  </div>

                  <div className="relative mt-8 space-y-3 border-t border-white/20 pt-5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#D5ECF7]">Patient Portal</span>
                      <span className="font-semibold text-right">
                        Fast 4-Field Sign Up · Slot Booking · Voice AI
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#D5ECF7]">Doctor &amp; Admin Access</span>
                      <span className="font-semibold text-right">Head-Coordinator Dual Role Verified</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#D5ECF7]">Need Doctor Account Activation?</span>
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
                <div className="flex flex-col justify-between rounded-3xl border border-[#D5ECF7] bg-white/95 p-6 shadow-md backdrop-blur-sm sm:p-8 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900/95">
                  <div>
                    {/* Role Selector */}
                    <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#E8F4FC] p-1 dark:bg-slate-800">
                      <button
                        type="button"
                        onMouseEnter={() => onPreloadPortal?.('patient')}
                        onFocus={() => onPreloadPortal?.('patient')}
                        onClick={() => handleSelectRole('patient')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                          role === 'patient'
                            ? 'bg-[#075B8E] text-white shadow-xs'
                            : 'text-[#04395E]/75 hover:text-[#04395E] dark:text-slate-300 dark:hover:text-white'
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
                        className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                          role === 'doctor'
                            ? 'bg-[#075B8E] text-white shadow-xs'
                            : 'text-[#04395E]/75 hover:text-[#04395E] dark:text-slate-300 dark:hover:text-white'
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
                        className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-[11px] font-semibold transition-all whitespace-nowrap sm:text-xs ${
                          role === 'admin'
                            ? 'bg-[#075B8E] text-white shadow-xs'
                            : 'text-[#04395E]/75 hover:text-[#04395E] dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Head-Coordinator (Admin)</span>
                      </button>
                    </div>

                    {(role === 'doctor' || role === 'admin') && !recoveryMode && (
                      <div className="mt-3 rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] px-3.5 py-2 text-xs text-[#04395E] dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                        <strong>Head-Coordinator Dual Access:</strong> The Head-Coordinator is also registered as an active physician and can sign in to either <strong>Doctor</strong> or <strong>Head-Coordinator (Admin)</strong> with the same credentials.
                      </div>
                    )}

                    {/* Card Header */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E8F4FC] pb-4 dark:border-slate-800">
                      <div>
                        <h3 className="font-display text-xl font-bold text-[#04395E] dark:text-white">
                          {recoveryMode === 'activate'
                            ? inviteInfo?.purpose === 'reset_password'
                              ? 'Reset Account Password'
                              : 'Activate Doctor Account'
                            : recoveryMode === 'forgot'
                              ? role === 'doctor'
                                ? 'Doctor Password Recovery'
                                : role === 'admin'
                                  ? 'Head-Coordinator (Admin) Recovery'
                                  : 'Patient Password Recovery'
                              : role === 'patient'
                                ? patientMode === 'login'
                                  ? 'Patient Sign In'
                                  : 'Quick Patient Sign Up'
                                : role === 'doctor'
                                  ? 'Authorized Doctor Sign In'
                                  : 'Head-Coordinator (Administrator) Sign In'}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#04395E]/70 dark:text-slate-400">
                          {recoveryMode === 'activate'
                            ? 'Verify your Gmail reset/invitation link token and set a secure new password.'
                            : recoveryMode === 'forgot'
                              ? 'Enter your registered Gmail email to receive a password verification link.'
                              : role === 'patient'
                                ? patientMode === 'login'
                                  ? 'Access your LifePulse appointments, queue position, AI guide, and records.'
                                  : 'Register in seconds with just 4 essentials and optionally add medical details.'
                                : role === 'doctor'
                                  ? 'Sign in using the Gmail address authorized for verified physicians or the Head-Coordinator.'
                                  : 'Administrator console login restricted exclusively to the authorized Head-Coordinator.'}
                        </p>
                      </div>

                      {role === 'patient' && !recoveryMode && (
                        <div className="flex items-center gap-1 rounded-xl bg-[#E8F4FC] p-1 dark:bg-slate-800">
                          <button
                            type="button"
                            onClick={() => {
                              setPatientMode('login');
                              clearAuthError();
                            }}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                              patientMode === 'login'
                                ? 'bg-white text-[#075B8E] shadow-xs dark:bg-slate-900 dark:text-sky-300'
                                : 'text-[#04395E]/75 hover:text-[#04395E] dark:text-slate-300 dark:hover:text-white'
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
                                ? 'bg-white text-[#0D9488] shadow-xs dark:bg-slate-900 dark:text-teal-300'
                                : 'text-[#04395E]/75 hover:text-[#04395E] dark:text-slate-300 dark:hover:text-white'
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
                      <div className="mt-4 rounded-xl border border-[#0D9488]/40 bg-[#E8F4FC] px-4 py-3 text-xs font-medium text-[#04395E] dark:border-teal-800/60 dark:bg-teal-950/40 dark:text-teal-200">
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
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#075B8E] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#04395E]"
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
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
                            {role === 'doctor' ? 'Registered Gmail Address' : role === 'admin' ? 'Head-Coordinator Gmail Address' : 'Registered Email'}
                          </label>
                          <div className="relative mt-1.5">
                            <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type="email"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              inputMode="email"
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
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#04395E]/75 hover:text-[#04395E] dark:text-slate-300 dark:hover:text-white"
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
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105 disabled:opacity-60"
                        >
                          {recoveryBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          Send Verification Link to Gmail
                        </button>
                      </form>
                    ) : recoveryMode === 'activate' ? (
                      <form onSubmit={handleActivateOrResetSubmit} className="mt-5 space-y-4">
                        {inviteInfo && (
                          <div className="rounded-xl border border-[#E8F4FC] bg-[#EBF5FB] p-3.5 text-xs text-[#04395E] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            <div className="font-semibold">{inviteInfo.fullName}</div>
                            <div className="mt-0.5 text-[#075B8E] dark:text-sky-400">
                              {inviteInfo.specialty || (role === 'admin' ? 'Head-Coordinator Account' : 'Verified Portal Account')}
                              {inviteInfo.departmentName ? ` · ${inviteInfo.departmentName}` : ''}
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
                            Account Gmail Address
                          </label>
                          <input
                            type="email"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              inputMode="email"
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
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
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
                            <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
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
                            <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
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
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#04395E]/75 hover:text-[#04395E] dark:text-slate-300 dark:hover:text-white"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Sign In
                          </button>
                        </div>

                        <button
                          type="submit"
                          disabled={recoveryBusy}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105 disabled:opacity-60"
                        >
                          {recoveryBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          Save New Password
                        </button>
                      </form>
                    ) : role === 'doctor' ? (
                      /* STRICT DOCTOR LOGIN FORM: ONLY Gmail address, Password, Login button, Forgot Password */
                      <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
                            Gmail Address
                          </label>
                          <div className="relative mt-1.5">
                            <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type="email"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              inputMode="email"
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
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Password</label>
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
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
                        >
                          {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          {authBusy ? 'Authenticating...' : 'Login to Doctor Dashboard'}
                        </button>
                      </form>
                    ) : role === 'admin' ? (
                      /* HEAD-COORDINATOR LOGIN FORM */
                      <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
                            Head-Coordinator Email
                          </label>
                          <div className="relative mt-1.5">
                            <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type="email"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              inputMode="email"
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
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Password</label>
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
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
                        >
                          {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                          {authBusy ? 'Verifying Access...' : 'Sign In to Head-Coordinator Console'}
                        </button>
                      </form>
                    ) : patientMode === 'login' ? (
                      /* PATIENT SIGN IN FORM */
                      <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
                            Registered Email Address
                          </label>
                          <div className="relative mt-1.5">
                            <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                            <input
                              type="email"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              inputMode="email"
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
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Password</label>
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
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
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
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Full Name</label>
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
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Email</label>
                          <input
                            type="email"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              inputMode="email"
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
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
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
                          <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Password</label>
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
                              <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Age</label>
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
                              <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Gender</label>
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
                              <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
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
                              <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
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
                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105 disabled:opacity-60"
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

                  <div className="mt-6 border-t border-[#E8F4FC] pt-4 text-[11px] text-[#04395E]/65 dark:border-slate-800 dark:text-slate-400">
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
          siteSettings={siteSettings}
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#04395E]/70 p-3 backdrop-blur-sm sm:p-6 dark:bg-slate-950/85"
          role="dialog"
          aria-modal="true"
          aria-label="LifePulse Quick Portal Sign In"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuickAuthOpen(false);
          }}
        >
          <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#D5ECF7] bg-white shadow-2xl lg:grid lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
            {/* Left Sanctuary Image Column */}
            <div className="relative hidden flex-col justify-between overflow-hidden bg-[#04395E] p-7 text-white lg:col-span-5 lg:flex">
              <img
                src={lifepulsePortalSanctuary}
                alt="Doctors collaborating on patient care at LifePulse"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover object-[70%_20%]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-br from-[#04395E]/92 via-[#075B8E]/82 to-[#0D9488]/84"
              />
              <div className="relative">
                <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#CBE6F5]">
                  <ShieldCheck className="h-4 w-4 text-[#FCA5A5]" />
                  <span>Instant Portal Access</span>
                </div>
                <h2 className="mt-3 font-display text-2xl font-bold leading-snug">
                  Enter Your LifePulse Workspace
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#E8F4FC]/95">
                  Single-step sign in protected by signed HttpOnly session cookies and immediate dashboard hydration.
                </p>
                {pendingBookingNotice && (
                  <div className="mt-4 rounded-xl border border-white/25 bg-white/15 p-3 text-xs text-white backdrop-blur-xs">
                    <div className="font-semibold">Selected Appointment Ready</div>
                    <p className="mt-1 text-[#E8F4FC]">{pendingBookingNotice}</p>
                  </div>
                )}
              </div>
              <div className="relative space-y-2 border-t border-white/20 pt-4 text-xs text-[#E8F4FC]">
                <div className="flex justify-between">
                  <span>Patient Sign Up</span>
                  <span className="font-semibold text-white">4-Field Express</span>
                </div>
                <div className="flex justify-between">
                  <span>Doctor &amp; Coordinator</span>
                  <span className="font-semibold text-white">Dual-Role Verified</span>
                </div>
              </div>
            </div>

            {/* Right Quick Auth Form */}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-6 sm:p-7 lg:col-span-7">
              <div className="flex items-center justify-between gap-2 pb-3">
                <LifePulseLogo size="sm" />
                <button
                  type="button"
                  onClick={() => setQuickAuthOpen(false)}
                  aria-label="Close portal sign in dialog"
                  className="rounded-xl border border-[#D5ECF7] bg-[#EBF5FB] p-1.5 text-[#04395E] hover:bg-[#E8F4FC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#E8F4FC] p-1 dark:bg-slate-800">
                <button
                  type="button"
                  onMouseEnter={() => onPreloadPortal?.('patient')}
                  onClick={() => handleSelectRole('patient')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                    role === 'patient'
                      ? 'bg-gradient-to-r from-[#04395E] via-[#075B8E] to-[#0D9488] text-white shadow-xs'
                      : 'text-[#04395E]/75 hover:text-[#04395E] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5 shrink-0" />
                  Patient
                </button>
                <button
                  type="button"
                  onMouseEnter={() => onPreloadPortal?.('doctor')}
                  onClick={() => handleSelectRole('doctor')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                    role === 'doctor'
                      ? 'bg-gradient-to-r from-[#04395E] via-[#075B8E] to-[#0D9488] text-white shadow-xs'
                      : 'text-[#04395E]/75 hover:text-[#04395E] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Stethoscope className="h-3.5 w-3.5 shrink-0" />
                  Doctor
                </button>
                <button
                  type="button"
                  onMouseEnter={() => onPreloadPortal?.('admin')}
                  onClick={() => handleSelectRole('admin')}
                  className={`flex items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-[11px] font-semibold transition-all whitespace-nowrap ${
                    role === 'admin'
                      ? 'bg-gradient-to-r from-[#04395E] via-[#075B8E] to-[#0D9488] text-white shadow-xs'
                      : 'text-[#04395E]/75 hover:text-[#04395E] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Head-Coord (Admin)</span>
                </button>
              </div>

              {role === 'patient' && (
                <div className="mt-3 flex items-center gap-1 rounded-xl bg-[#EBF5FB] p-1 dark:bg-slate-800/70">
                  <button
                    type="button"
                    onClick={() => {
                      setPatientMode('login');
                      clearAuthError();
                    }}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                      patientMode === 'login'
                        ? 'bg-white text-[#075B8E] shadow-xs dark:bg-slate-900 dark:text-sky-300'
                        : 'text-[#04395E]/75 dark:text-slate-300'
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
                        ? 'bg-white text-[#0D9488] shadow-xs dark:bg-slate-900 dark:text-teal-300'
                        : 'text-[#04395E]/75 dark:text-slate-300'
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
                    <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Full Name</label>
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
                      <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Email</label>
                      <input
                        type="email"
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              inputMode="email"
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
                      <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Phone</label>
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
                    <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Password</label>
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
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105 disabled:opacity-60"
                  >
                    {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                    {authBusy ? 'Creating Account...' : 'Create Account & Enter Portal'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLoginSubmit} className="mt-4 space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">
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
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              inputMode="email"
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
                    <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Password</label>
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
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-60"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#04395E]/65 p-3 backdrop-blur-xs sm:p-6 dark:bg-slate-950/80"
          role="dialog"
          aria-modal="true"
          aria-label="LifePulse Critical Symptom AI Assistant"
        >
          <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-[#D5ECF7] bg-[#EBF5FB] p-4 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#04395E] dark:text-white">
                  Critical Symptom &amp; Live Doctor Finder (English Voice Enabled)
                </h2>
                <p className="text-xs text-[#064B76] dark:text-slate-400">
                  Check symptoms immediately, listen to guidance in English, and pick an available LifePulse doctor or emergency triage.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiTriageOpen(false)}
                aria-label="Close symptom AI assistant"
                className="rounded-xl border border-[#D5ECF7] bg-white p-2 text-[#04395E] hover:bg-[#E8F4FC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              <CriticalSymptomAiPanel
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
            </div>
          </div>
        </div>
      )}

      {/* Persistent Footer across all sections */}
      <LifePulseFooter
        siteSettings={siteSettings}
        onNavigateSection={handleNavigateSection}
        onOpenPortalRole={handleOpenPortalRole}
      />
    </div>
  );
};
