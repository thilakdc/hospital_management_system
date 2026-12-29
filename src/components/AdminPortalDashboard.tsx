import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Siren,
  Stethoscope,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useRoleAuth } from '../context/RoleAuthContext';
import { hospitalApi } from '../lib/api';
import { roleHospitalApi } from '../lib/roleApi';
import type {
  AdminOverviewResponse,
  RoleDoctorItem,
  RoleEmergencyItem,
} from '../types/roleHospital';
import { AdminEnhancementPanels } from './AdminEnhancementPanels';
import { CrowdCharts } from './CrowdCharts';
import { LifePulseLogo } from './LifePulseLogo';
import { MlInsightsPanel } from './MlInsightsPanel';
import { ThemeToggle } from './ThemeToggle';
import lifepulseOceanBackdrop from '../assets/images/lifepulse_ocean_backdrop_1798477034391.jpg';

type AdminTab =
  | 'overview'
  | 'patients'
  | 'doctors'
  | 'appointments'
  | 'crowd'
  | 'emergencies'
  | 'reports'
  | 'notifications'
  | 'ml_model'
  | 'operations';

interface AdminPortalDashboardProps {
  onNotify: (kind: 'info' | 'error' | 'success', text: string) => void;
}

const CURATED_DOCTOR_PORTRAITS = [
  { label: 'General Medicine Portrait', url: '/src/assets/images/doctor_male_cardio_1797006944966.jpg' },
  { label: 'Orthopedics Portrait', url: '/src/assets/images/doctor_male_ortho_1797006943218.jpg' },
  { label: 'Pulmonology Portrait', url: '/src/assets/images/doctor_male_pulm_1797150548896.jpg' },
  { label: 'Psychiatry Portrait', url: '/src/assets/images/doctor_male_psych_1797150549043.jpg' },
  { label: 'Neurology Portrait', url: '/src/assets/images/doctor_female_neuro_1797006942612.jpg' },
  { label: 'Pediatrics Portrait', url: '/src/assets/images/doctor_female_peds_1797006943032.jpg' },
  { label: 'Endocrinology Portrait', url: '/src/assets/images/doctor_female_endo_1797150548435.jpg' },
  { label: 'Ophthalmology Portrait', url: '/src/assets/images/doctor_female_ophth_1797150549620.jpg' },
];

export const AdminPortalDashboard: React.FC<AdminPortalDashboardProps> = ({ onNotify }) => {
  const { sessionUser, consumeInitialOverview, logout } = useRoleAuth();

  const initialOverviewRef = useRef<AdminOverviewResponse | null>(undefined as never);
  if (initialOverviewRef.current === undefined) {
    initialOverviewRef.current = consumeInitialOverview<AdminOverviewResponse>('admin');
  }

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(
    () => initialOverviewRef.current
  );
  const [loading, setLoading] = useState(() => !initialOverviewRef.current);
  const [busy, setBusy] = useState(false);

  // Patient Management filters & detail modal
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<
    AdminOverviewResponse['patients'][number] | null
  >(null);

  // Doctor Add / Edit / Deactivate / Invite state
  const [doctorSearch, setDoctorSearch] = useState('');
  const [doctorDeptFilter, setDoctorDeptFilter] = useState('ALL');
  const [addDoctorOpen, setAddDoctorOpen] = useState(false);
  const [newDocName, setNewDocName] = useState('');
  const [newDocEmail, setNewDocEmail] = useState('');
  const [newDocSpecialty, setNewDocSpecialty] = useState('');
  const [newDocDeptId, setNewDocDeptId] = useState('DEPT-CRD');
  const [newDocExp, setNewDocExp] = useState(6);
  const [newDocFee, setNewDocFee] = useState(110);
  const [newDocPhone, setNewDocPhone] = useState('');
  const [issuedInvite, setIssuedInvite] = useState<{
    fullName: string;
    email: string;
    doctorId: string;
    token: string;
    expiresAt: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [editDoctor, setEditDoctor] = useState<RoleDoctorItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editSpecialty, setEditSpecialty] = useState('');
  const [editDeptId, setEditDeptId] = useState('');
  const [editExp, setEditExp] = useState(0);
  const [editFee, setEditFee] = useState(100);
  const [editStatus, setEditStatus] = useState('Available');
  const [editActive, setEditActive] = useState(true);
  const [editPhotoUrl, setEditPhotoUrl] = useState('');
  const [deactivateTarget, setDeactivateTarget] = useState<RoleDoctorItem | null>(null);

  // Account security (Gmail password reset link)
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [passwordLinkLoading, setPasswordLinkLoading] = useState(false);
  const [passwordLinkInfo, setPasswordLinkInfo] = useState<{
    email: string;
    resetUrl: string;
    gmailLink: string;
    expiresAt: string;
  } | null>(null);

  // Appointment Management multi-filters
  const [apptDoctorFilter, setApptDoctorFilter] = useState('ALL');
  const [apptDeptFilter, setApptDeptFilter] = useState('ALL');
  const [apptStatusFilter, setApptStatusFilter] = useState('ALL');
  const [apptDateFilter, setApptDateFilter] = useState('');
  const [apptPatientQuery, setApptPatientQuery] = useState('');

  // Report filter
  const [reportWindow, setReportWindow] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const fetchOverview = useCallback(async () => {
    try {
      const data = await roleHospitalApi.getAdminOverview();
      setOverview(data);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load Head-Coordinator overview.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    if (initialOverviewRef.current) {
      initialOverviewRef.current = null;
    } else {
      fetchOverview();
    }
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      roleHospitalApi
        .getAdminOverview()
        .then(setOverview)
        .catch(() => {});
    }, 10000);
    return () => clearInterval(timer);
  }, [fetchOverview]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileNavOpen]);

  const filteredPatients = useMemo(() => {
    if (!overview) return [];
    if (!patientSearch.trim()) return overview.patients;
    const q = patientSearch.toLowerCase();
    return overview.patients.filter(
      (p) =>
        p.full_name.toLowerCase().includes(q) ||
        p.patient_id.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
    );
  }, [overview, patientSearch]);

  const filteredDoctors = useMemo(() => {
    if (!overview) return [];
    return overview.doctors.filter((d) => {
      if (doctorDeptFilter !== 'ALL' && d.department_id !== doctorDeptFilter) return false;
      if (doctorSearch.trim()) {
        const q = doctorSearch.toLowerCase();
        return (
          d.full_name.toLowerCase().includes(q) ||
          d.email.toLowerCase().includes(q) ||
          d.specialty.toLowerCase().includes(q) ||
          d.doctor_id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [overview, doctorSearch, doctorDeptFilter]);

  const filteredAppointments = useMemo(() => {
    if (!overview) return [];
    return overview.appointments.filter((a) => {
      if (apptDoctorFilter !== 'ALL' && a.doctor_id !== apptDoctorFilter) return false;
      if (apptDeptFilter !== 'ALL' && a.department_id !== apptDeptFilter) return false;
      if (apptStatusFilter !== 'ALL' && a.status !== apptStatusFilter) return false;
      if (apptDateFilter && a.appointment_date !== apptDateFilter) return false;
      if (apptPatientQuery.trim()) {
        const q = apptPatientQuery.toLowerCase();
        if (
          !(a.patient_name || '').toLowerCase().includes(q) &&
          !a.patient_id.toLowerCase().includes(q) &&
          !a.appointment_id.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    overview,
    apptDoctorFilter,
    apptDeptFilter,
    apptStatusFilter,
    apptDateFilter,
    apptPatientQuery,
  ]);

  // Detect any high-load doctor/date slot clusters (>=4 active appointments on same doctor+date)
  const overbookedClusters = useMemo(() => {
    if (!overview) return new Set<string>();
    const counts = new Map<string, number>();
    for (const a of overview.appointments) {
      if (a.status === 'Pending' || a.status === 'Confirmed') {
        const k = `${a.doctor_id}|${a.appointment_date}`;
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    const flagged = new Set<string>();
    for (const [k, c] of counts.entries()) {
      if (c >= 4) flagged.add(k);
    }
    return flagged;
  }, [overview]);

  const unreadCount = useMemo(
    () => (overview?.notifications ?? []).filter((n) => n.is_read === 0).length,
    [overview]
  );

  async function handleTogglePatientLogin(patientId: string, currentActive: number) {
    setBusy(true);
    try {
      await roleHospitalApi.updateAdminPatient(patientId, { login_active: currentActive === 0 });
      onNotify(
        'success',
        `Patient ${patientId} login ${currentActive === 0 ? 'enabled' : 'disabled'}.`
      );
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update patient status.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyValue(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  }

  async function handleCreateDoctor(e: React.FormEvent) {
    e.preventDefault();
    const trimmedEmail = newDocEmail.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@gmail\.com$/i.test(trimmedEmail)) {
      onNotify('error', 'Doctors must be registered with a valid Gmail address (@gmail.com).');
      return;
    }
    setBusy(true);
    try {
      const createdName = newDocName.trim();
      const res = await roleHospitalApi.createAdminDoctor({
        full_name: createdName,
        email: trimmedEmail,
        specialty: newDocSpecialty.trim(),
        department_id: newDocDeptId,
        experience_years: Number(newDocExp),
        consultation_fee: Number(newDocFee),
        phone: newDocPhone.trim(),
      });
      setIssuedInvite({
        fullName: createdName,
        email: res.email,
        doctorId: res.doctor_id,
        token: res.activation_token,
        expiresAt: res.expires_at,
      });
      onNotify(
        'success',
        `Doctor ${createdName} (${res.doctor_id}) registered! Share the activation link so they can set their password.`
      );
      setAddDoctorOpen(false);
      setNewDocName('');
      setNewDocEmail('');
      setNewDocSpecialty('');
      setNewDocPhone('');
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to add doctor.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResendInvite(doc: RoleDoctorItem) {
    setBusy(true);
    try {
      const res = await roleHospitalApi.resendDoctorInvite(doc.doctor_id);
      setIssuedInvite({
        fullName: doc.full_name,
        email: res.email,
        doctorId: res.doctor_id,
        token: res.activation_token,
        expiresAt: res.expires_at,
      });
      onNotify('success', `New activation invitation generated for ${doc.email}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to generate invitation.');
    } finally {
      setBusy(false);
    }
  }

  function handleEditPhotoFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'Please choose a valid image file (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 1_400_000) {
      onNotify('error', 'Uploaded doctor photo must be smaller than 1.4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEditPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleRequestPasswordLink() {
    setPasswordLinkLoading(true);
    try {
      const res = await roleHospitalApi.requestPasswordLink();
      setPasswordLinkInfo({
        email: res.email,
        resetUrl: res.resetUrl,
        gmailLink: res.gmailLink,
        expiresAt: res.expiresAt,
      });
      onNotify('success', `Password reset link generated for ${res.email}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to generate Gmail password link.');
    } finally {
      setPasswordLinkLoading(false);
    }
  }

  async function handleSaveDoctorEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editDoctor) return;
    setBusy(true);
    try {
      await roleHospitalApi.editAdminDoctor(editDoctor.doctor_id, {
        full_name: editName.trim(),
        phone: editPhone.trim(),
        specialty: editSpecialty.trim(),
        department_id: editDeptId,
        experience_years: Number(editExp),
        consultation_fee: Number(editFee),
        status: editStatus,
        is_active: editActive,
        photo_url: editPhotoUrl.trim() || editDoctor.photo_url,
      });
      onNotify('success', `Updated ${editName.trim() || editDoctor.full_name}.`);
      setEditDoctor(null);
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update doctor.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeactivateDoctor() {
    if (!deactivateTarget) return;
    setBusy(true);
    try {
      await roleHospitalApi.deactivateAdminDoctor(deactivateTarget.doctor_id);
      onNotify('success', `Doctor ${deactivateTarget.full_name} deactivated.`);
      setDeactivateTarget(null);
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to deactivate doctor.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminAppointmentAction(
    appointmentId: string,
    status: 'Confirmed' | 'Completed' | 'Cancelled'
  ) {
    setBusy(true);
    try {
      await roleHospitalApi.updateDoctorAppointment(appointmentId, {
        status,
        cancel_reason: status === 'Cancelled' ? 'Adjusted by Head-Coordinator' : undefined,
      });
      onNotify('success', `Appointment ${appointmentId} marked ${status}.`);
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update appointment.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminEmergencyStage(
    emg: RoleEmergencyItem,
    nextStatus: 'In Treatment' | 'Stabilized' | 'Resolved'
  ) {
    setBusy(true);
    try {
      await roleHospitalApi.triageEmergency(emg.emergency_id, {
        status: nextStatus,
        treatment_stage:
          nextStatus === 'Resolved'
            ? 'Emergency Discharged / Closed'
            : nextStatus === 'Stabilized'
              ? 'Patient Stabilized'
              : 'Immediate Clinical Triage',
      });
      onNotify('success', `Emergency ${emg.emergency_id} updated to ${nextStatus}.`);
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update emergency.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveReportSnapshot() {
    if (!overview) return;
    setBusy(true);
    try {
      const res = await roleHospitalApi.saveAdminReport(
        `${reportWindow.toUpperCase()}_HOSPITAL_AUDIT`,
        {
          summary: overview.adminSummary,
          window: reportWindow,
          departments: overview.departments.map((d) => ({
            name: d.name,
            crowd_level: d.crowd_level,
            utilization_pct: d.utilization_pct,
          })),
        }
      );
      onNotify('success', `Saved operational report snapshot (${res.report_id}).`);
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save report.');
    } finally {
      setBusy(false);
    }
  }

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Coordinator Overview', icon: LayoutDashboard },
    { id: 'patients', label: 'Patient Management', icon: Users },
    { id: 'doctors', label: 'Doctor Management', icon: Stethoscope },
    { id: 'appointments', label: 'Appointments', icon: CalendarClock },
    { id: 'crowd', label: 'Crowd Monitor', icon: Activity },
    {
      id: 'emergencies',
      label: 'Emergency Priority',
      icon: Siren,
      badge: overview?.adminSummary.active_emergencies ?? 0,
    },
    { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { id: 'ml_model', label: 'ML Crowd Model', icon: Cpu },
    { id: 'operations', label: 'Smart Campus & Content', icon: Layers },
  ];

  const activeNav = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  const activeReportSeries = useMemo(() => {
    if (!overview) return [];
    if (reportWindow === 'weekly') return overview.reports.weeklyAppointments;
    if (reportWindow === 'monthly') return overview.reports.monthlyAppointments;
    return overview.reports.dailyAppointments;
  }, [overview, reportWindow]);

  return (
    <div className="relative isolate flex min-h-screen bg-[#EBF5FB] text-[#04395E] transition-colors dark:bg-slate-950 dark:text-slate-100">
      <img
        src={lifepulseOceanBackdrop}
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-20 h-full w-full object-cover opacity-48 dark:opacity-25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[#EBF5FB]/72 backdrop-blur-[1px] dark:bg-slate-950/84"
      />
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#04395E]/55 backdrop-blur-[2px] transition-opacity dark:bg-black/65 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Head-Coordinator Sliding Sidebar Drawer (Mobile Slide-Over + Desktop Sticky/Collapsible) */}
      <aside
        aria-label="Head-Coordinator navigation"
        className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-72 max-w-[85vw] shrink-0 flex-col overflow-hidden bg-gradient-to-b from-[#04395E] via-[#075B8E] to-[#0D9488] text-white shadow-2xl transition-all duration-300 ease-out dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 dark:border-r dark:border-slate-800 lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:shadow-none ${
          mobileNavOpen ? 'translate-x-0 pointer-events-auto' : '-translate-x-full pointer-events-none lg:pointer-events-auto'
        } ${
          desktopSidebarOpen ? 'lg:w-72 lg:translate-x-0 lg:opacity-100' : 'lg:w-0 lg:-translate-x-full lg:opacity-0 lg:border-r-0 lg:pointer-events-none'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/15 px-4">
          <LifePulseLogo size="sm" inverted showTagline tagline="Coordinator Console" />
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-sky-100 hover:bg-white/15 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setDesktopSidebarOpen(false)}
            aria-label="Collapse sidebar"
            className="hidden rounded-lg p-1.5 text-sky-100 hover:bg-white/15 hover:text-white lg:inline-flex"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="shrink-0 border-b border-white/15 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#7EF0DF]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Head-Coordinator
          </div>
          <div className="mt-0.5 truncate text-sm font-bold text-white">
            {sessionUser?.fullName || 'Head-Coordinator'}
          </div>
          <div className="truncate text-xs text-sky-100/90">{sessionUser?.email}</div>
        </div>

        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-[#04395E] shadow-sm font-bold'
                    : 'text-sky-50/95 hover:bg-white/15 hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
                      item.id === 'emergencies'
                        ? 'bg-red-600 text-white'
                        : isActive
                          ? 'bg-[#E8F4FC] text-[#04395E]'
                          : 'bg-white/20 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-white/15 p-4">
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
          >
            <LogOut className="h-4 w-4 text-[#7EF0DF]" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#CBE6F5] bg-white/95 backdrop-blur-xs px-5 dark:border-slate-800 dark:bg-slate-900/95 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="rounded-lg border border-[#CBE6F5] p-2 text-[#04395E] hover:bg-[#D5ECF7] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((v) => !v)}
              aria-label={desktopSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              className="hidden rounded-lg border border-[#CBE6F5] p-2 text-[#04395E] hover:bg-[#D5ECF7] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 lg:inline-flex"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="truncate">
              <div className="text-xs font-semibold text-[#0D9488] dark:text-sky-400">
                Head-Coordinator Command
              </div>
              <h1 className="font-display text-base font-bold text-[#04395E] truncate dark:text-white">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSecurityModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-3 py-2 text-xs font-semibold text-[#04395E] hover:bg-[#D5ECF7] whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Change Password</span>
            </button>
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => fetchOverview()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] px-3 py-2 text-xs font-medium text-[#04395E] hover:bg-[#D5ECF7] whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-3 py-2 text-xs font-semibold text-[#04395E] hover:bg-[#D5ECF7] whitespace-nowrap shrink-0 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/60"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8">
          {loading || !overview ? (
            <div className="rounded-xl border border-[#CBE6F5] bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              Loading hospital-wide telemetry, crowd reports, and directory...
            </div>
          ) : (
            <div className="space-y-6">
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {overview.adminSummary.active_emergencies > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-300 bg-red-50 px-5 py-4 dark:border-red-900/60 dark:bg-red-950/40">
                      <div className="flex items-center gap-3">
                        <Siren className="h-5 w-5 text-red-700 dark:text-red-400 shrink-0" />
                        <div>
                          <div className="text-sm font-bold text-red-900 dark:text-red-200">
                            HIGH PRIORITY · {overview.adminSummary.active_emergencies} Active Emergency Case(s)
                          </div>
                          <div className="text-xs text-red-800 dark:text-red-300">
                            Emergency priority requests are pinned at the front of clinical triage and queue dispatch.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('emergencies')}
                        className="rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
                      >
                        Review Emergencies
                      </button>
                    </div>
                  )}

                  {/* Clinical Command Visual Hero Banner */}
                  <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-[#CBE6F5] bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-12">
                    <div className="flex flex-col justify-between bg-gradient-to-br from-[#04395E] via-[#075B8E] to-[#0D9488] p-6 text-white dark:from-slate-900 dark:via-[#04395E] dark:to-[#075B8E] lg:col-span-7">
                      <div>
                        <p className="text-xs font-semibold tracking-wide text-[#D5ECF7]">
                          Hospital Operations Command · Real-Time Clinical Oversight
                        </p>
                        <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
                          Centralized Patient Flow, Doctor Provisioning &amp; Smart Campus Control
                        </h2>
                        <p className="mt-2 max-w-2xl text-xs leading-relaxed text-sky-50/90">
                          Monitor real-time department occupancy, verify emergency triage priority, manage authorized Gmail physician accounts, and oversee floor navigation, pricing, reviews, and recruitment.
                        </p>
                      </div>
                      <div className="mt-5 flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          onClick={() => setActiveTab('doctors')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#E8F4FC] px-4 py-2 text-xs font-semibold text-[#04395E] shadow-xs transition-all hover:bg-[#D5ECF7]"
                        >
                          <Stethoscope className="h-3.5 w-3.5" />
                          Manage Doctors
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('operations')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/25"
                        >
                          <Layers className="h-3.5 w-3.5 text-[#D5ECF7]" />
                          Smart Campus &amp; Content
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('crowd')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                        >
                          <Activity className="h-3.5 w-3.5 text-sky-200" />
                          Live Crowd Monitor
                        </button>
                      </div>
                    </div>
                    <div className="relative min-h-[190px] lg:col-span-5">
                      <img
                        src="/src/assets/images/clinical_command_suite_1797067686325.jpg"
                        alt="Hospital clinical command and diagnostics center"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-[#04395E]/35 via-transparent to-transparent dark:from-slate-900/60" />
                    </div>
                  </div>

                  {/* Admin KPI Grid with Icons */}
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                    <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Total Patients
                        </span>
                        <div className="rounded-lg bg-sky-50 p-1.5 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
                          <Users className="h-4 w-4" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                        {overview.adminSummary.total_patients}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Total Doctors
                        </span>
                        <div className="rounded-lg bg-teal-50 p-1.5 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400">
                          <Stethoscope className="h-4 w-4" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                        {overview.adminSummary.total_doctors}
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-teal-700 dark:text-teal-400">
                        {overview.adminSummary.available_doctors} available now
                      </div>
                    </div>
                    <div className="rounded-xl border border-sky-200 bg-gradient-to-br from-sky-50/80 to-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-sky-900/50 dark:from-sky-950/40 dark:to-slate-900">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-sky-800 dark:text-sky-300">
                          Appointments
                        </span>
                        <div className="rounded-lg bg-sky-100 p-1.5 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300">
                          <CalendarClock className="h-4 w-4" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-bold text-sky-700 tabular-nums dark:text-sky-300">
                        {overview.adminSummary.total_appointments}
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-400">
                        {overview.adminSummary.today_appointments} scheduled today
                      </div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/70 to-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-amber-900/50 dark:from-amber-950/30 dark:to-slate-900">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                          Pending / Done
                        </span>
                        <div className="rounded-lg bg-amber-100 p-1.5 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300">
                          <Clock className="h-4 w-4" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-white">
                        {overview.adminSummary.pending_appointments} /{' '}
                        {overview.adminSummary.completed_appointments}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {overview.adminSummary.cancelled_appointments} cancelled
                      </div>
                    </div>
                    <div className="rounded-xl border border-red-200 bg-gradient-to-br from-red-50/80 to-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-red-900/50 dark:from-red-950/35 dark:to-slate-900">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-red-800 dark:text-red-300">
                          Emergencies
                        </span>
                        <div className="rounded-lg bg-red-100 p-1.5 text-red-700 dark:bg-red-900/60 dark:text-red-300">
                          <Siren className="h-4 w-4" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-bold text-red-700 tabular-nums dark:text-red-400">
                        {overview.adminSummary.total_emergencies}
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-red-700 dark:text-red-400">
                        {overview.adminSummary.active_emergencies} active now
                      </div>
                    </div>
                    <div
                      className={`rounded-xl border p-4 shadow-xs transition-shadow hover:shadow-sm ${
                        overview.adminSummary.hospital_crowd_level === 'High'
                          ? 'border-red-300 bg-red-50 dark:border-red-900/60 dark:bg-red-950/35'
                          : overview.adminSummary.hospital_crowd_level === 'Moderate'
                            ? 'border-amber-300 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/35'
                            : 'border-teal-200 bg-gradient-to-br from-teal-50/70 to-white dark:border-teal-900/50 dark:from-teal-950/35 dark:to-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          Crowd Level
                        </span>
                        <div className="rounded-lg bg-teal-100 p-1.5 text-teal-700 dark:bg-teal-900/60 dark:text-teal-300">
                          <Activity className="h-4 w-4" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-white">
                        {overview.adminSummary.hospital_crowd_level} ({overview.adminSummary.hospital_occupancy_pct}%)
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                        Queue {overview.adminSummary.current_queue_count} · {overview.adminSummary.avg_wait_minutes}m avg
                      </div>
                    </div>
                  </div>

                  {/* Department Crowd Cards (Green/Yellow/Red) */}
                  <section>
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                          Department Crowd Indicators
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Green: Low (&lt;50%) · Yellow: Moderate (50–79%) · Red: High Capacity Alert (≥80%)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('crowd')}
                        className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                      >
                        Open Live Queue &amp; Crowd Monitor →
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {overview.departments.map((dept) => {
                        const cardTone =
                          dept.crowd_level === 'High'
                            ? 'border-red-300 bg-red-50/40 dark:border-red-900/60 dark:bg-red-950/30'
                            : dept.crowd_level === 'Moderate'
                              ? 'border-amber-300 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/30'
                              : 'border-sky-200 bg-white dark:border-slate-800 dark:bg-slate-900';
                        const labelTone =
                          dept.crowd_level === 'High'
                            ? 'text-red-700 dark:text-red-400'
                            : dept.crowd_level === 'Moderate'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-sky-700 dark:text-sky-400';

                        return (
                          <div key={dept.department_id} className={`rounded-xl border p-4 ${cardTone}`}>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                  Floor {dept.floor} · {dept.available_doctors} Available Doctor(s)
                                </div>
                                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                                  {dept.name}
                                </h3>
                              </div>
                              <span className={`text-xs font-bold ${labelTone}`}>
                                {dept.crowd_level} ({dept.utilization_pct}%)
                              </span>
                            </div>
                            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-3 text-xs tabular-nums dark:border-slate-800">
                              <div>
                                <div className="text-slate-500 dark:text-slate-400">Load</div>
                                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                  {dept.active_count}/{dept.max_capacity}
                                </div>
                              </div>
                              <div>
                                <div className="text-slate-500 dark:text-slate-400">Waiting</div>
                                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                  {dept.waiting_count}
                                </div>
                              </div>
                              <div>
                                <div className="text-slate-500 dark:text-slate-400">Est. Wait</div>
                                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                  {dept.estimated_wait_minutes} min
                                </div>
                              </div>
                            </div>
                            {dept.suggested_diversion && (
                              <div className="mt-2.5 rounded-lg border border-red-200 bg-white p-2 text-[11px] text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                                Divert non-urgent intake to{' '}
                                <span className="font-semibold">{dept.suggested_diversion.name}</span> (
                                {dept.suggested_diversion.utilization_pct}% load).
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <CrowdCharts
                    departments={overview.departments.map((d) => ({
                      ...d,
                      active_doctors: d.available_doctors,
                      occupied_beds: 0,
                      total_beds: 0,
                      avg_consult_minutes: 15,
                      clinical_group: 'general',
                    }))}
                    hourlyForecast={overview.hourlyForecast}
                  />
                </div>
              )}

              {activeTab === 'patients' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Registered Patients ({overview.patients.length})
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Search by name or ID, inspect medical history, and manage portal login access.
                      </p>
                    </div>
                    <input
                      type="text"
                      value={patientSearch}
                      onChange={(e) => setPatientSearch(e.target.value)}
                      placeholder="Search patient name, ID, or email..."
                      className="w-full sm:w-72 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
                    />
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Patient ID</th>
                            <th className="px-4 py-3 font-semibold">Full Name &amp; Contact</th>
                            <th className="px-4 py-3 font-semibold">Age / Blood</th>
                            <th className="px-4 py-3 font-semibold">Triage / Status</th>
                            <th className="px-4 py-3 font-semibold">Appointments</th>
                            <th className="px-4 py-3 font-semibold">Login Access</th>
                            <th className="px-4 py-3 font-semibold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredPatients.map((p) => (
                            <tr key={p.patient_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                              <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-white">
                                {p.patient_id}
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {p.full_name}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {p.email || p.phone}
                                </div>
                              </td>
                              <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-300">
                                {p.age} yrs · {p.gender} · {p.blood_group}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`font-semibold ${
                                    p.triage_level === 'Emergency'
                                      ? 'text-red-700 dark:text-red-400'
                                      : p.triage_level === 'Urgent'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {p.triage_level}
                                </span>
                                <span className="ml-1.5 text-slate-500 dark:text-slate-400">
                                  ({p.status})
                                </span>
                              </td>
                              <td className="px-4 py-3 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                                {p.appointment_count}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`font-semibold ${
                                    p.login_active
                                      ? 'text-sky-700 dark:text-sky-400'
                                      : 'text-red-700 dark:text-red-400'
                                  }`}
                                >
                                  {p.login_active ? 'Active' : 'Disabled'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right space-x-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedPatient(p)}
                                  className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-900/60"
                                >
                                  Details
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleTogglePatientLogin(p.patient_id, p.login_active)
                                  }
                                  className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  {p.login_active ? 'Disable Login' : 'Enable Login'}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'doctors' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        Head-Coordinator Doctor Registration &amp; Management
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Only doctors authorized here with a Gmail address can activate their account, update their photo, and sign in to the Doctor Dashboard.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (overview.departments.length > 0 && !newDocDeptId) {
                          setNewDocDeptId(overview.departments[0].department_id);
                        }
                        setAddDoctorOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-xs font-semibold text-white hover:from-[#064B76] hover:to-[#0FA393] shadow-xs transition-all"
                    >
                      <Plus className="h-4 w-4" />
                      Register Authorized Doctor
                    </button>
                  </div>

                  {/* Invitation Banner after adding or re-issuing invite */}
                  {issuedInvite && (
                    <div className="rounded-xl border border-teal-300 bg-gradient-to-r from-teal-50 to-sky-50 p-5 shadow-xs dark:border-teal-800 dark:from-teal-950/50 dark:to-sky-950/40">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="rounded-xl bg-teal-600 p-2 text-white shrink-0">
                            <KeyRound className="h-5 w-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                              Secure Activation Invitation Ready · {issuedInvite.fullName}
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                              Share this activation link or token with{' '}
                              <span className="font-semibold text-teal-800 dark:text-teal-300">
                                {issuedInvite.email}
                              </span>{' '}
                              so they can set their own password securely. Expires{' '}
                              {issuedInvite.expiresAt.slice(0, 16).replace('T', ' ')}.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIssuedInvite(null)}
                          className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-white px-3 py-2 text-xs dark:border-teal-800 dark:bg-slate-900">
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              ACTIVATION TOKEN
                            </div>
                            <div className="truncate font-mono font-semibold text-teal-800 dark:text-teal-300">
                              {issuedInvite.token}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyValue('token', issuedInvite.token)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 shrink-0"
                          >
                            {copiedKey === 'token' ? (
                              <Check className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedKey === 'token' ? 'Copied' : 'Copy Token'}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs dark:border-sky-800 dark:bg-slate-900">
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              INVITATION LINK
                            </div>
                            <div className="truncate font-mono text-sky-800 dark:text-sky-300">
                              {`${window.location.origin}/?activateToken=${issuedInvite.token}`}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyValue(
                                'link',
                                `${window.location.origin}/?activateToken=${issuedInvite.token}`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 shrink-0"
                          >
                            {copiedKey === 'link' ? (
                              <Check className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedKey === 'link' ? 'Copied' : 'Copy Link'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Search & Department Filter */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <input
                      type="text"
                      value={doctorSearch}
                      onChange={(e) => setDoctorSearch(e.target.value)}
                      placeholder="Search doctor name, Gmail, specialization, or ID..."
                      className="w-full sm:w-80 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
                    />
                    <select
                      value={doctorDeptFilter}
                      onChange={(e) => setDoctorDeptFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <option value="ALL">All Departments ({overview.doctors.length})</option>
                      {overview.departments.map((d) => (
                        <option key={d.department_id} value={d.department_id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {filteredDoctors.map((doc) => {
                      const isPendingActivation = doc.activation_status === 'Pending Activation';
                      return (
                        <div
                          key={doc.doctor_id}
                          className={`rounded-xl border bg-white p-5 shadow-xs transition-shadow hover:shadow-sm dark:bg-slate-900 ${
                            doc.is_active
                              ? 'border-slate-200/90 dark:border-slate-800'
                              : 'border-slate-200 opacity-70 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-start gap-3.5">
                            <img
                              src={doc.photo_url}
                              alt={doc.full_name}
                              referrerPolicy="no-referrer"
                              className="h-14 w-14 rounded-full object-cover border border-sky-100 dark:border-slate-700 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                                  {doc.full_name}
                                </h3>
                                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  {doc.doctor_id}
                                </span>
                              </div>
                              <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                                {doc.specialty}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {doc.department_name} · {doc.phone || 'No phone'}
                              </p>
                              <p className="mt-0.5 truncate font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                {doc.email || 'System Seed Physician'}
                              </p>
                              {doc.address && (
                                <p className="mt-1 flex items-center gap-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  <MapPin className="h-3 w-3 shrink-0 text-sky-600 dark:text-sky-400" />
                                  <span className="truncate">{doc.address}</span>
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] dark:border-slate-800">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                !doc.is_active
                                  ? 'text-red-700 dark:text-red-400'
                                  : isPendingActivation
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-teal-700 dark:text-teal-400'
                              }`}
                            >
                              {!doc.is_active ? (
                                'Account Disabled'
                              ) : isPendingActivation ? (
                                <>
                                  <Clock className="h-3.5 w-3.5" />
                                  Pending Password Activation
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Account Active
                                </>
                              )}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">{doc.status}</span>
                          </div>

                          <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs tabular-nums dark:bg-slate-800/70">
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">Experience</div>
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {doc.experience_years} yrs
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">Consult Fee</div>
                              <div className="font-mono font-semibold text-slate-900 dark:text-white">
                                ${doc.consultation_fee}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500 dark:text-slate-400">Active / Done</div>
                              <div className="font-mono font-semibold text-slate-900 dark:text-white">
                                {doc.active_appointments ?? 0} / {doc.completed_appointments ?? 0}
                              </div>
                            </div>
                          </div>

                          <div className="mt-4 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditDoctor(doc);
                                setEditName(doc.full_name);
                                setEditPhone(doc.phone);
                                setEditSpecialty(doc.specialty);
                                setEditDeptId(doc.department_id);
                                setEditExp(doc.experience_years);
                                setEditFee(doc.consultation_fee);
                                setEditStatus(doc.status);
                                setEditActive(doc.is_active === 1);
                                setEditPhotoUrl(doc.photo_url || CURATED_DOCTOR_PORTRAITS[0].url);
                              }}
                              className="flex-1 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 whitespace-nowrap dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-900/60"
                            >
                              Edit Details &amp; Photo
                            </button>
                            {doc.email && doc.is_active === 1 && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleResendInvite(doc)}
                                className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 whitespace-nowrap dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300 dark:hover:bg-teal-900/60"
                              >
                                <Send className="h-3 w-3" />
                                Invite
                              </button>
                            )}
                            {doc.is_active === 1 && (
                              <button
                                type="button"
                                onClick={() => setDeactivateTarget(doc)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Deactivate
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'appointments' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-5">
                    <input
                      type="text"
                      value={apptPatientQuery}
                      onChange={(e) => setApptPatientQuery(e.target.value)}
                      placeholder="Search patient or Appt ID..."
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400"
                    />
                    <select
                      value={apptDoctorFilter}
                      onChange={(e) => setApptDoctorFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="ALL">All Doctors</option>
                      {overview.doctors.map((d) => (
                        <option key={d.doctor_id} value={d.doctor_id}>
                          {d.full_name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={apptDeptFilter}
                      onChange={(e) => setApptDeptFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="ALL">All Departments</option>
                      {overview.departments.map((d) => (
                        <option key={d.department_id} value={d.department_id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={apptDateFilter}
                      onChange={(e) => setApptDateFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <select
                      value={apptStatusFilter}
                      onChange={(e) => setApptStatusFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="Pending">Pending</option>
                      <option value="Confirmed">Confirmed</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Appointment</th>
                            <th className="px-4 py-3 font-semibold">Patient</th>
                            <th className="px-4 py-3 font-semibold">Doctor &amp; Dept</th>
                            <th className="px-4 py-3 font-semibold">Date &amp; Slot</th>
                            <th className="px-4 py-3 font-semibold">Priority</th>
                            <th className="px-4 py-3 font-semibold">Status</th>
                            <th className="px-4 py-3 font-semibold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredAppointments.map((appt) => {
                            const highCluster = overbookedClusters.has(
                              `${appt.doctor_id}|${appt.appointment_date}`
                            );
                            const isClosed =
                              appt.status === 'Completed' || appt.status === 'Cancelled';
                            return (
                              <tr
                                key={appt.appointment_id}
                                className={
                                  appt.appointment_type === 'Emergency'
                                    ? 'bg-red-50/40 dark:bg-red-950/25'
                                    : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                                }
                              >
                                <td className="px-4 py-3 font-mono tabular-nums">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {appt.appointment_id}
                                  </div>
                                  <div className="text-[11px] text-sky-700 dark:text-sky-400">
                                    Queue {appt.queue_number || '—'}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {appt.patient_name}
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {appt.patient_id}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-medium text-slate-900 dark:text-slate-100">
                                    {appt.doctor_name}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {appt.department_name}
                                  </div>
                                </td>
                                <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  <div>
                                    {appt.appointment_date} · {appt.time_slot}
                                  </div>
                                  {highCluster && (
                                    <div className="font-sans text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                      High-density doctor schedule
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  {appt.appointment_type === 'Emergency' ? (
                                    <span className="font-bold text-red-700 dark:text-red-400">
                                      HIGH PRIORITY ({appt.priority_level})
                                    </span>
                                  ) : (
                                    <span className="text-slate-700 dark:text-slate-300">
                                      {appt.priority_level}
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-200">
                                  {appt.status}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {!isClosed ? (
                                    <div className="inline-flex gap-1.5">
                                      {appt.status === 'Pending' && (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            handleAdminAppointmentAction(
                                              appt.appointment_id,
                                              'Confirmed'
                                            )
                                          }
                                          className="rounded-md bg-sky-600 px-2 py-1 font-semibold text-white hover:bg-sky-700"
                                        >
                                          Confirm
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          handleAdminAppointmentAction(
                                            appt.appointment_id,
                                            'Completed'
                                          )
                                        }
                                        className="rounded-md bg-sky-600 px-2 py-1 font-semibold text-white hover:bg-sky-700"
                                      >
                                        Complete
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          handleAdminAppointmentAction(
                                            appt.appointment_id,
                                            'Cancelled'
                                          )
                                        }
                                        className="rounded-md border border-red-200 px-2 py-1 font-medium text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-slate-400 dark:text-slate-600">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'crowd' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Hospital Occupancy
                      </div>
                      <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                        {overview.adminSummary.hospital_occupancy_pct}%
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Live Waiting Queue
                      </div>
                      <div className="mt-1 font-mono text-2xl font-bold text-sky-700 tabular-nums dark:text-sky-400">
                        {overview.adminSummary.current_queue_count}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Average Wait Time
                      </div>
                      <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                        {overview.adminSummary.avg_wait_minutes} min
                      </div>
                    </div>
                    <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 dark:border-sky-900/60 dark:bg-sky-950/35">
                      <div className="text-xs text-sky-800 dark:text-sky-300">
                        Overall Crowd State
                      </div>
                      <div className="mt-1 text-xl font-bold text-sky-700 dark:text-sky-400">
                        {overview.adminSummary.hospital_crowd_level}
                      </div>
                    </div>
                  </div>

                  {/* Live Queue + Alerts */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        Live Hospital Queue
                      </h3>
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                            <tr>
                              <th className="px-3 py-2 font-semibold">Token</th>
                              <th className="px-3 py-2 font-semibold">Patient</th>
                              <th className="px-3 py-2 font-semibold">Department</th>
                              <th className="px-3 py-2 font-semibold">Priority</th>
                              <th className="px-3 py-2 font-semibold">Status</th>
                              <th className="px-3 py-2 font-semibold">Wait</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {overview.queue.slice(0, 15).map((q) => (
                              <tr key={q.token_id}>
                                <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-white">
                                  {q.token_number}
                                </td>
                                <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                                  {q.patient_name}
                                </td>
                                <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                                  {q.department_name}
                                </td>
                                <td className="px-3 py-2">
                                  <span
                                    className={
                                      q.priority_label === 'Emergency'
                                        ? 'font-bold text-red-700 dark:text-red-400'
                                        : q.priority_label === 'Urgent'
                                          ? 'font-semibold text-amber-700 dark:text-amber-400'
                                          : 'text-slate-700 dark:text-slate-300'
                                    }
                                  >
                                    {q.priority_label}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                                  {q.status}
                                </td>
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {q.estimated_wait_minutes}m
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        Overcrowding &amp; Capacity Alerts
                      </h3>
                      <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                        {overview.alerts.length === 0 ? (
                          <p className="py-6 text-xs text-slate-500 dark:text-slate-400">
                            No department capacity alerts triggered.
                          </p>
                        ) : (
                          overview.alerts.map((a) => (
                            <div key={a.id} className="py-3 text-xs">
                              <div className="flex justify-between">
                                <span
                                  className={`font-bold ${
                                    a.severity === 'Emergency' || a.severity === 'High Crowd'
                                      ? 'text-red-700 dark:text-red-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {a.severity} · {a.department_name}
                                </span>
                                <span className="font-mono text-slate-400 dark:text-slate-500">
                                  {a.timestamp.slice(11, 16)}
                                </span>
                              </div>
                              <p className="mt-1 text-slate-700 dark:text-slate-300">{a.message}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Doctor-Wise Workload */}
                  <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Doctor-Wise Workload Distribution
                    </h3>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {overview.reports.doctorWorkload.map((w) => (
                        <div
                          key={w.doctor_id}
                          className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                        >
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {w.full_name}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {w.department_name}
                          </div>
                          <div className="mt-2 flex justify-between font-mono tabular-nums dark:text-slate-300">
                            <span>Total: {w.total_appointments}</span>
                            <span className="text-sky-700 dark:text-sky-400">
                              Active: {w.active_load}
                            </span>
                            <span className="text-sky-700 dark:text-sky-400">
                              Done: {w.completed}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'emergencies' && (
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Emergency Priority Control &amp; Clinical Triage Verification
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      All critical and urgent emergency requests across departments
                    </p>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.emergencies.length === 0 ? (
                      <p className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        No emergency records recorded.
                      </p>
                    ) : (
                      overview.emergencies.map((emg) => (
                        <div
                          key={emg.emergency_id}
                          className={`flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs ${
                            emg.status !== 'Resolved' ? 'bg-red-50/40 dark:bg-red-950/25' : ''
                          }`}
                        >
                          <div className="max-w-2xl">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-red-700 dark:text-red-400">
                                HIGH PRIORITY · {emg.emergency_id} ({emg.priority_level})
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {emg.status}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">
                                {emg.triage_verified ? 'Triage Verified' : 'Pending Verification'}
                              </span>
                            </div>
                            <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                              {emg.patient_name} ({emg.patient_id}) · {emg.department_name} · Physician:{' '}
                              {emg.doctor_name || 'On-Call'}
                            </div>
                            <p className="mt-0.5 text-slate-700 dark:text-slate-300">{emg.symptoms}</p>
                          </div>
                          {emg.status !== 'Resolved' && (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleAdminEmergencyStage(emg, 'In Treatment')}
                                className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
                              >
                                Verify &amp; Treat
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleAdminEmergencyStage(emg, 'Stabilized')}
                                className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                              >
                                Stabilize
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleAdminEmergencyStage(emg, 'Resolved')}
                                className="rounded-lg bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-700"
                              >
                                Resolve
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'reports' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Reports &amp; Hospital Analytics
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Daily, weekly, and monthly appointment trends, emergency reports, doctor workload, registrations, and cancellations
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(['daily', 'weekly', 'monthly'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setReportWindow(w)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                            reportWindow === w
                              ? 'bg-sky-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSaveReportSnapshot}
                        className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                      >
                        Save Report Snapshot
                      </button>
                    </div>
                  </div>

                  {/* Period Appointment & Cancellation Bar Chart + Table */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
                      <h3 className="text-sm font-semibold text-slate-900 capitalize dark:text-white">
                        {reportWindow} Appointments, Completions &amp; Cancellations
                      </h3>
                      <div className="mt-4 space-y-3">
                        {activeReportSeries.length === 0 ? (
                          <p className="py-6 text-xs text-slate-500 dark:text-slate-400">
                            No appointment periods recorded.
                          </p>
                        ) : (
                          activeReportSeries.map((row) => {
                            const maxT = Math.max(1, ...activeReportSeries.map((r) => r.total));
                            const pct = Math.round((row.total / maxT) * 100);
                            return (
                              <div key={row.period} className="text-xs">
                                <div className="flex justify-between font-mono tabular-nums">
                                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                                    {row.period}
                                  </span>
                                  <span className="text-slate-600 dark:text-slate-400">
                                    Total {row.total} · Completed {row.completed} · Cancelled{' '}
                                    {row.cancelled}
                                  </span>
                                </div>
                                <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                  <div
                                    className="h-full rounded-full bg-sky-600 dark:bg-sky-500"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Patient Registration Trend &amp; Cancellations
                      </h3>
                      <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                        {overview.reports.patientRegistrations.map((r) => (
                          <div key={r.date} className="flex justify-between py-2 font-mono tabular-nums">
                            <span className="text-slate-700 dark:text-slate-300">{r.date}</span>
                            <span className="font-semibold text-sky-700 dark:text-sky-400">
                              +{r.registrations} registered
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800/70">
                        <div className="flex justify-between">
                          <span className="text-slate-600 dark:text-slate-400">
                            Cancellation Rate
                          </span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">
                            {overview.adminSummary.total_appointments > 0
                              ? Math.round(
                                  (overview.adminSummary.cancelled_appointments /
                                    overview.adminSummary.total_appointments) *
                                    100
                                )
                              : 0}
                            %
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between">
                          <span className="text-slate-600 dark:text-slate-400">
                            Emergency Share
                          </span>
                          <span className="font-mono font-semibold text-red-700 dark:text-red-400">
                            {overview.adminSummary.total_emergencies} case(s)
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Saved Reports Log */}
                  <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Saved Audit Reports
                    </h3>
                    <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                      {overview.reports.savedReports.length === 0 ? (
                        <p className="py-4 text-slate-500 dark:text-slate-400">
                          Click &ldquo;Save Report Snapshot&rdquo; to archive an operational summary.
                        </p>
                      ) : (
                        overview.reports.savedReports.map((rep) => (
                          <div key={rep.report_id} className="flex flex-wrap justify-between gap-2 py-2.5">
                            <span className="font-mono font-semibold text-slate-900 dark:text-white">
                              {rep.report_id} · {rep.report_type}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              By {rep.generated_by} · {rep.created_at.slice(0, 16).replace('T', ' ')}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'notifications' && (
                <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Coordinator System Alerts
                    </h2>
                    <button
                      type="button"
                      onClick={() => roleHospitalApi.markNotificationsRead().then(fetchOverview)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Mark All Read
                    </button>
                  </div>
                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.notifications.map((n) => (
                      <div key={n.notification_id} className="py-3.5 text-xs">
                        <div className="flex justify-between gap-2">
                          <span
                            className={`font-semibold ${
                              n.severity === 'Emergency'
                                ? 'text-red-700 dark:text-red-400'
                                : n.severity === 'Warning'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-sky-800 dark:text-sky-400'
                            }`}
                          >
                            {n.title}
                          </span>
                          <span className="font-mono text-slate-400 dark:text-slate-500">
                            {n.created_at.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-700 dark:text-slate-300">{n.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'ml_model' && (
                <MlInsightsPanel
                  onRetrainWithAuth={async () => {
                    const updated = await hospitalApi.retrainMlModel();
                    onNotify('success', 'Hospital crowd forecast model retrained on appointments dataset.');
                    return updated;
                  }}
                />
              )}

              {activeTab === 'operations' && <AdminEnhancementPanels onNotify={onNotify} />}
            </div>
          )}
        </main>
      </div>

      {/* Patient Details Drawer/Modal */}
      {selectedPatient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs dark:bg-black/70">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-3 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {selectedPatient.full_name}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 dark:text-slate-200">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Patient ID:</span>{' '}
                <span className="font-mono font-semibold">{selectedPatient.patient_id}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Blood Group:</span>{' '}
                <span className="font-semibold">{selectedPatient.blood_group}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Age / Gender:</span>{' '}
                {selectedPatient.age} / {selectedPatient.gender}
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Phone:</span>{' '}
                {selectedPatient.phone}
              </div>
            </div>
            <div>
              <div className="font-semibold text-slate-700 dark:text-slate-300">Medical History</div>
              <p className="mt-1 rounded-lg bg-slate-50 p-2.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {selectedPatient.medical_history || 'No chronic medical history documented.'}
              </p>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                className="rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Doctor Modal (Gmail + Secure Activation Invitation) */}
      {addDoctorOpen && overview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs dark:bg-black/70">
          <form
            onSubmit={handleCreateDoctor}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Register &amp; Invite Authorized Doctor
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Generates a secure activation invitation so the doctor sets their own password.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddDoctorOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newDocName}
                  onChange={(e) => setNewDocName(e.target.value)}
                  placeholder="Dr. Kavya Nair"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Department
                </label>
                <select
                  value={newDocDeptId}
                  onChange={(e) => setNewDocDeptId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {overview.departments.map((d) => (
                    <option key={d.department_id} value={d.department_id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Authorized Gmail Address (@gmail.com)
                </label>
                <input
                  type="email"
                  required
                  pattern="^[a-zA-Z0-9._%+-]+@gmail\.com$"
                  title="Enter a valid @gmail.com address"
                  value={newDocEmail}
                  onChange={(e) => setNewDocEmail(e.target.value)}
                  placeholder="doctor.name@gmail.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Specialization
                </label>
                <input
                  type="text"
                  required
                  value={newDocSpecialty}
                  onChange={(e) => setNewDocSpecialty(e.target.value)}
                  placeholder="Interventional Cardiology"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Phone Number
                </label>
                <input
                  type="tel"
                  required
                  value={newDocPhone}
                  onChange={(e) => setNewDocPhone(e.target.value)}
                  placeholder="+91 98450 11223"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Experience (Years)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={newDocExp}
                  onChange={(e) => setNewDocExp(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Consult Fee ($)
                </label>
                <input
                  type="number"
                  min={10}
                  max={2000}
                  value={newDocFee}
                  onChange={(e) => setNewDocFee(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-[11px] text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200">
              No plaintext password is created by the Head-Coordinator. After saving, an activation token and link are issued so the doctor sets their password securely.
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAddDoctorOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-xs font-semibold text-white hover:from-sky-700 hover:to-teal-700 disabled:opacity-60"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Authorize &amp; Generate Invitation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Doctor Modal */}
      {editDoctor && overview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs dark:bg-black/70">
          <form
            onSubmit={handleSaveDoctorEdit}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-3.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Edit Doctor · {editDoctor.full_name}
              </h3>
              <button
                type="button"
                onClick={() => setEditDoctor(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Doctor Photo Editor */}
            <div className="rounded-xl border border-[#CBE6F5] bg-[#F4FAFD] p-3.5 space-y-3 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="flex items-center gap-3.5">
                <img
                  src={editPhotoUrl || editDoctor.photo_url}
                  alt={editName || editDoctor.full_name}
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 shrink-0 rounded-xl border-2 border-white object-cover object-top shadow-xs dark:border-slate-700"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Doctor Profile Photo
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#12B8A6] bg-white px-3 py-1.5 text-xs font-semibold text-[#075B8E] hover:bg-[#E8F6FC] dark:border-teal-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800">
                    <Upload className="h-3.5 w-3.5 text-[#12B8A6]" />
                    Upload Photo (PNG/JPG, max 1.4 MB)
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleEditPhotoFileUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Or pick a clinical portrait
                </div>
                <div className="mt-1.5 grid grid-cols-4 gap-2 sm:grid-cols-8">
                  {CURATED_DOCTOR_PORTRAITS.map((portrait) => {
                    const selected = editPhotoUrl === portrait.url;
                    return (
                      <button
                        key={portrait.url}
                        type="button"
                        title={portrait.label}
                        onClick={() => setEditPhotoUrl(portrait.url)}
                        className={`overflow-hidden rounded-lg border-2 transition-all ${
                          selected
                            ? 'border-[#12B8A6] ring-2 ring-[#12B8A6]/30'
                            : 'border-slate-200 hover:border-sky-400 dark:border-slate-700'
                        }`}
                      >
                        <img
                          src={portrait.url}
                          alt={portrait.label}
                          referrerPolicy="no-referrer"
                          className="h-10 w-full object-cover object-top"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <Camera className="h-3 w-3 text-sky-600 dark:text-sky-400" />
                  Direct Photo URL
                </label>
                <input
                  type="text"
                  value={editPhotoUrl}
                  onChange={(e) => setEditPhotoUrl(e.target.value)}
                  placeholder="https://... or /src/assets/images/..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Phone
                </label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Specialization
              </label>
              <input
                type="text"
                required
                value={editSpecialty}
                onChange={(e) => setEditSpecialty(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Department
              </label>
              <select
                value={editDeptId}
                onChange={(e) => setEditDeptId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {overview.departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Exp (yrs)
                </label>
                <input
                  type="number"
                  value={editExp}
                  onChange={(e) => setEditExp(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Fee ($)
                </label>
                <input
                  type="number"
                  value={editFee}
                  onChange={(e) => setEditFee(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Duty Status
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="Available">Available</option>
                  <option value="In Consultation">In Consultation</option>
                  <option value="Emergency Duty">Emergency Duty</option>
                  <option value="Off Shift">Off Shift</option>
                </select>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/70">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Portal Login Access Enabled
              </span>
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditDoctor(null)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-xs font-semibold text-white hover:from-sky-700 hover:to-teal-700"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Head-Coordinator Account Security (Gmail Password Reset Link Modal) */}
      {securityModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs dark:bg-black/70">
          <div className="w-full max-w-md rounded-2xl border border-[#CBE6F5] bg-white p-6 shadow-xl space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 text-[#075B8E] dark:text-sky-400">
                <KeyRound className="h-5 w-5" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Head-Coordinator Password Security
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSecurityModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              To change your Head-Coordinator password securely, generate a single-use verification link sent to{' '}
              <span className="font-semibold text-slate-900 dark:text-white">{sessionUser?.email}</span> in Gmail.
            </p>
            <button
              type="button"
              disabled={passwordLinkLoading}
              onClick={handleRequestPasswordLink}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:brightness-105 disabled:opacity-60"
            >
              {passwordLinkLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Mail className="h-4 w-4" />
              )}
              {passwordLinkLoading ? 'Generating Gmail Link...' : 'Generate Password Reset Link in Gmail'}
            </button>
            {passwordLinkInfo && (
              <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 space-y-2.5 text-xs dark:border-teal-800 dark:bg-teal-950/40">
                <div className="font-semibold text-teal-900 dark:text-teal-200">
                  Gmail Verification Link Ready (Expires {passwordLinkInfo.expiresAt.slice(0, 16).replace('T', ' ')})
                </div>
                <p className="text-teal-800 dark:text-teal-300">
                  Open Gmail with the pre-addressed verification email containing your reset link, or open the verification link directly.
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={passwordLinkInfo.gmailLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#075B8E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#064B76]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Verification Link in Gmail
                  </a>
                  <a
                    href={passwordLinkInfo.resetUrl}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-300"
                  >
                    Open Reset Page
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Deactivate Doctor Confirmation */}
      {deactivateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs dark:bg-black/70">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Deactivate Doctor Account?
              </h3>
            </div>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              {deactivateTarget.full_name} will be marked Off Shift and removed from patient booking availability while preserving historical medical records.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeactivateTarget(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeactivateDoctor}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Confirm Deactivate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
