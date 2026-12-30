import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  HeartHandshake,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Plus,
  RefreshCw,
  Save,
  Siren,
  Stethoscope,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useRoleAuth } from '../context/RoleAuthContext';
import { downloadAuthenticatedPdf, roleHospitalApi } from '../lib/roleApi';
import type {
  DoctorOverviewResponse,
  FamilyDoctorRequestItem,
  RoleAppointmentItem,
  RoleEmergencyItem,
  SlotStatus,
} from '../types/roleHospital';
import { LifePulseLogo } from './LifePulseLogo';
import { ThemeToggle } from './ThemeToggle';
const lifepulseOceanBackdrop = '/src/assets/images/doctors_discussing_backdrop_1798652037983.jpg';

type DoctorTab =
  | 'overview'
  | 'registrations'
  | 'appointments'
  | 'family_requests'
  | 'availability'
  | 'records'
  | 'profile'
  | 'notifications';

interface DoctorPortalDashboardProps {
  onNotify: (kind: 'info' | 'error' | 'success', text: string) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const CURATED_DOCTOR_PORTRAITS = [
  { label: 'Cardiology Portrait', url: '/src/assets/images/doctor_male_cardio_1797006944966.jpg' },
  { label: 'Neurology Portrait', url: '/src/assets/images/doctor_female_neuro_1797006942612.jpg' },
  { label: 'Endocrinology Portrait', url: '/src/assets/images/doctor_female_endo_1797150548435.jpg' },
  { label: 'Pulmonology Portrait', url: '/src/assets/images/doctor_male_pulm_1797150548896.jpg' },
  { label: 'Ophthalmology Portrait', url: '/src/assets/images/doctor_female_ophth_1797150549620.jpg' },
  { label: 'Psychiatry Portrait', url: '/src/assets/images/doctor_male_psych_1797150549043.jpg' },
  { label: 'Pediatrics Portrait', url: '/src/assets/images/doctor_female_peds_1797006943032.jpg' },
  { label: 'Orthopedics Portrait', url: '/src/assets/images/doctor_male_ortho_1797006943218.jpg' },
];

function getLocalTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalTomorrowDateString(): string {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getAppointmentRowClass(
  status: string,
  queueStage: string | undefined,
  isEmergency: boolean
): string {
  if (status === 'Completed') {
    return 'bg-emerald-50/90 hover:bg-emerald-100/80 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50';
  }
  if (status === 'Cancelled') {
    return 'bg-slate-100/85 hover:bg-slate-200/70 dark:bg-slate-800/60 dark:hover:bg-slate-800/80';
  }
  if (queueStage === 'In Consultation') {
    return 'bg-teal-50/90 hover:bg-teal-100/80 dark:bg-teal-950/35 dark:hover:bg-teal-950/55';
  }
  if (isEmergency) {
    return 'bg-red-50/85 hover:bg-red-100/80 dark:bg-red-950/35 dark:hover:bg-red-950/55';
  }
  if (status === 'Confirmed') {
    return 'bg-sky-50/85 hover:bg-sky-100/80 dark:bg-sky-950/30 dark:hover:bg-sky-950/50';
  }
  return 'bg-amber-50/85 hover:bg-amber-100/80 dark:bg-amber-950/30 dark:hover:bg-amber-950/50';
}

function getStatusBadgeClass(status: string, queueStage?: string): string {
  if (status === 'Completed') {
    return 'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-200';
  }
  if (status === 'Cancelled') {
    return 'border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-800 dark:bg-rose-900/50 dark:text-rose-200';
  }
  if (queueStage === 'In Consultation') {
    return 'border-teal-300 bg-teal-100 text-teal-900 dark:border-teal-700 dark:bg-teal-900/60 dark:text-teal-200';
  }
  if (status === 'Confirmed') {
    return 'border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-700 dark:bg-sky-900/60 dark:text-sky-200';
  }
  return 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-900/60 dark:text-amber-200';
}

export const DoctorPortalDashboard: React.FC<DoctorPortalDashboardProps> = ({ onNotify }) => {
  const { sessionUser, consumeInitialOverview, logout } = useRoleAuth();

  const initialOverviewRef = useRef<DoctorOverviewResponse | null>(undefined as never);
  if (initialOverviewRef.current === undefined) {
    initialOverviewRef.current = consumeInitialOverview<DoctorOverviewResponse>('doctor');
  }

  const [activeTab, setActiveTab] = useState<DoctorTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [overview, setOverview] = useState<DoctorOverviewResponse | null>(
    () => initialOverviewRef.current
  );
  const [loading, setLoading] = useState(() => !initialOverviewRef.current);
  const [busy, setBusy] = useState(false);

  // Appointment search/filter
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Complete appointment modal
  const [completeTarget, setCompleteTarget] = useState<RoleAppointmentItem | null>(null);
  const [diagnosis, setDiagnosis] = useState('');
  const [prescription, setPrescription] = useState('');
  const [notes, setNotes] = useState('');

  // Reschedule modal
  const [rescheduleTarget, setRescheduleTarget] = useState<RoleAppointmentItem | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleSlot, setRescheduleSlot] = useState('');
  const [reschedSlotsLoading, setReschedSlotsLoading] = useState(false);
  const [reschedDayAvailable, setReschedDayAvailable] = useState(true);
  const [reschedSlots, setReschedSlots] = useState<SlotStatus[]>([]);

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState<RoleAppointmentItem | null>(null);
  const [cancelReason, setCancelReason] = useState('Physician called into emergency procedure');

  // Emergency triage modal
  const [triageTarget, setTriageTarget] = useState<RoleEmergencyItem | null>(null);
  const [triageStatus, setTriageStatus] = useState<
    'Pending Triage' | 'In Treatment' | 'Stabilized' | 'Resolved'
  >('In Treatment');
  const [treatmentStage, setTreatmentStage] = useState('Immediate Stabilization');
  const [triageNotes, setTriageNotes] = useState('');

  // Availability editor state
  const [availDays, setAvailDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  const [workStart, setWorkStart] = useState('09:00');
  const [workEnd, setWorkEnd] = useState('17:00');
  const [breakStart, setBreakStart] = useState('13:00');
  const [breakEnd, setBreakEnd] = useState('14:00');
  const [customSlots, setCustomSlots] = useState<string[]>([]);
  const [blockedSlots, setBlockedSlots] = useState<string[]>([]);
  const [doctorStatus, setDoctorStatus] = useState('Available');
  const [newSlotInput, setNewSlotInput] = useState('17:00');
  const [blockDateInput, setBlockDateInput] = useState(() => getLocalTodayDateString());
  const [blockTimeInput, setBlockTimeInput] = useState('10:00');
  const [availabilityHydrated, setAvailabilityHydrated] = useState(false);

  // Account security (Gmail password reset link)
  const [passwordLinkLoading, setPasswordLinkLoading] = useState(false);
  const [passwordLinkInfo, setPasswordLinkInfo] = useState<{
    email: string;
    resetUrl: string;
    gmailLink: string;
    expiresAt: string;
  } | null>(null);

  // Medical record quick form
  const [recordPatientId, setRecordPatientId] = useState('');
  const [recordDiagnosis, setRecordDiagnosis] = useState('');
  const [recordSymptoms, setRecordSymptoms] = useState('');
  const [recordPrescription, setRecordPrescription] = useState('');
  const [recordNotes, setRecordNotes] = useState('');

  // Doctor Self-Profile editor (name & email strictly locked)
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileQualifications, setProfileQualifications] = useState('');
  const [profileLanguages, setProfileLanguages] = useState('English');
  const [profileBio, setProfileBio] = useState('');
  const [profileExp, setProfileExp] = useState(8);
  const [profileFee, setProfileFee] = useState(110);
  const [profileStatus, setProfileStatus] = useState('Available');
  const [profileModes, setProfileModes] = useState('Online,Offline');
  const [profileHydrated, setProfileHydrated] = useState(false);

  // Family Doctor Requests state
  const [familyRequests, setFamilyRequests] = useState<FamilyDoctorRequestItem[]>([]);
  const [familyResponseDraft, setFamilyResponseDraft] = useState<Record<string, string>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const hydrateFromOverview = useCallback(
    (data: DoctorOverviewResponse) => {
      if (!availabilityHydrated && data.availability) {
        setAvailDays(data.availability.available_days);
        setWorkStart(data.availability.work_start);
        setWorkEnd(data.availability.work_end);
        setBreakStart(data.availability.break_start);
        setBreakEnd(data.availability.break_end);
        setCustomSlots(data.availability.custom_slots);
        setBlockedSlots(data.availability.blocked_slots);
        setDoctorStatus(data.doctor.status);
        setAvailabilityHydrated(true);
      }
      if (!profileHydrated) {
        setProfilePhotoUrl(data.doctor.photo_url || '');
        setProfileAddress(data.doctor.address || '');
        setProfilePhone(data.doctor.phone || '');
        setProfileQualifications(data.doctor.qualifications || '');
        setProfileLanguages(data.doctor.languages || 'English');
        setProfileBio(data.doctor.bio || '');
        setProfileExp(data.doctor.experience_years);
        setProfileFee(data.doctor.consultation_fee);
        setProfileStatus(data.doctor.status);
        setProfileModes(data.doctor.consultation_modes || 'Online,Offline');
        setProfileHydrated(true);
      }
    },
    [availabilityHydrated, profileHydrated]
  );

  const fetchFamilyRequests = useCallback(async () => {
    try {
      const res = await roleHospitalApi.getDoctorFamilyRequests();
      setFamilyRequests(res.requests || []);
    } catch {
      // Keep existing requests on silent refresh failure
    }
  }, []);

  const fetchOverview = useCallback(async () => {
    try {
      const [data, famRes] = await Promise.all([
        roleHospitalApi.getDoctorOverview(),
        roleHospitalApi.getDoctorFamilyRequests().catch(() => ({ requests: [] as FamilyDoctorRequestItem[] })),
      ]);
      setOverview(data);
      setFamilyRequests(famRes.requests || []);
      hydrateFromOverview(data);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load doctor dashboard.');
    } finally {
      setLoading(false);
    }
  }, [hydrateFromOverview, onNotify]);

  useEffect(() => {
    if (initialOverviewRef.current) {
      hydrateFromOverview(initialOverviewRef.current);
      initialOverviewRef.current = null;
      void fetchFamilyRequests();
    } else {
      void fetchOverview();
    }
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      roleHospitalApi
        .getDoctorOverview()
        .then(setOverview)
        .catch(() => {});
      void fetchFamilyRequests();
    }, 10000);
    return () => clearInterval(timer);
  }, [fetchFamilyRequests, fetchOverview, hydrateFromOverview]);

  useEffect(() => {
    if (!rescheduleTarget || !rescheduleDate || !overview?.doctor.doctor_id) return;
    let active = true;
    setReschedSlotsLoading(true);
    roleHospitalApi
      .getDoctorSlots(overview.doctor.doctor_id, rescheduleDate)
      .then((res) => {
        if (!active) return;
        setReschedDayAvailable(res.isDayAvailable);
        setReschedSlots(res.slots);
        if (!res.slots.some((s) => s.time === rescheduleSlot && s.available)) {
          const firstOpen = res.slots.find((s) => s.available);
          setRescheduleSlot(firstOpen ? firstOpen.time : '');
        }
      })
      .catch(() => {
        if (!active) return;
        setReschedSlots([]);
      })
      .finally(() => {
        if (active) setReschedSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [rescheduleTarget, rescheduleDate, overview?.doctor.doctor_id]);

  const sortedAppointments = useMemo(() => {
    if (!overview) return [];
    const list = overview.appointments.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          (a.patient_name || '').toLowerCase().includes(q) ||
          a.patient_id.toLowerCase().includes(q) ||
          a.appointment_id.toLowerCase().includes(q)
        );
      }
      return true;
    });
    return [...list].sort((a, b) => {
      const aEmg = a.appointment_type === 'Emergency' && a.status !== 'Completed' ? 0 : 1;
      const bEmg = b.appointment_type === 'Emergency' && b.status !== 'Completed' ? 0 : 1;
      if (aEmg !== bEmg) return aEmg - bEmg;
      return `${b.appointment_date}${b.time_slot}`.localeCompare(`${a.appointment_date}${a.time_slot}`);
    });
  }, [overview, statusFilter, searchTerm]);

  const uniquePatients = useMemo(() => {
    if (!overview) return [];
    const map = new Map<string, RoleAppointmentItem>();
    for (const appt of overview.appointments) {
      if (!map.has(appt.patient_id)) {
        map.set(appt.patient_id, appt);
      }
    }
    return Array.from(map.values());
  }, [overview]);

  const activeEmergencies = useMemo(
    () => (overview?.emergencies ?? []).filter((e) => e.status !== 'Resolved'),
    [overview]
  );

  const unreadCount = useMemo(
    () => (overview?.notifications ?? []).filter((n) => n.is_read === 0).length,
    [overview]
  );

  async function handleConfirmAppointment(appointmentId: string) {
    setBusy(true);
    try {
      await roleHospitalApi.updateDoctorAppointment(appointmentId, { status: 'Confirmed' });
      onNotify('success', `Appointment ${appointmentId} confirmed.`);
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to confirm appointment.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!completeTarget) return;
    setBusy(true);
    try {
      await roleHospitalApi.updateDoctorAppointment(completeTarget.appointment_id, {
        status: 'Completed',
        diagnosis: diagnosis.trim() || 'Clinical consultation completed',
        prescription: prescription.trim(),
        notes: notes.trim(),
      });
      onNotify('success', `Appointment ${completeTarget.appointment_id} completed and medical record saved.`);
      setCompleteTarget(null);
      setDiagnosis('');
      setPrescription('');
      setNotes('');
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to complete appointment.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRescheduleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleDate || !rescheduleSlot) return;
    setBusy(true);
    try {
      await roleHospitalApi.updateDoctorAppointment(rescheduleTarget.appointment_id, {
        appointment_date: rescheduleDate,
        time_slot: rescheduleSlot,
      });
      onNotify(
        'success',
        `Rescheduled ${rescheduleTarget.appointment_id} to ${rescheduleDate} at ${rescheduleSlot}.`
      );
      setRescheduleTarget(null);
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to reschedule slot.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setBusy(true);
    try {
      await roleHospitalApi.updateDoctorAppointment(cancelTarget.appointment_id, {
        status: 'Cancelled',
        cancel_reason: cancelReason.trim() || 'Cancelled by physician',
      });
      onNotify('success', `Appointment ${cancelTarget.appointment_id} cancelled.`);
      setCancelTarget(null);
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to cancel appointment.');
    } finally {
      setBusy(false);
    }
  }

  async function handleTriageSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!triageTarget) return;
    setBusy(true);
    try {
      await roleHospitalApi.triageEmergency(triageTarget.emergency_id, {
        status: triageStatus,
        treatment_stage: treatmentStage,
        triage_notes: triageNotes,
      });
      onNotify('success', `Emergency ${triageTarget.emergency_id} triage updated to ${triageStatus}.`);
      setTriageTarget(null);
      setTriageNotes('');
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update triage.');
    } finally {
      setBusy(false);
    }
  }

  function handleGenerate30MinSlots() {
    if (!workStart || !workEnd || workStart >= workEnd) {
      onNotify('error', 'Work Start time must be earlier than Work End time.');
      return;
    }
    const toMins = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const startM = toMins(workStart);
    const endM = toMins(workEnd);
    const bStartM = breakStart && breakEnd && breakStart < breakEnd ? toMins(breakStart) : -1;
    const bEndM = breakStart && breakEnd && breakStart < breakEnd ? toMins(breakEnd) : -1;
    const generated: string[] = [];
    for (let m = startM; m + 30 <= endM; m += 30) {
      if (bStartM >= 0 && m >= bStartM && m < bEndM) continue;
      const hh = String(Math.floor(m / 60)).padStart(2, '0');
      const mm = String(m % 60).padStart(2, '0');
      generated.push(`${hh}:${mm}`);
    }
    if (generated.length === 0) {
      onNotify('error', 'No 30-minute slots fit inside the configured working hours.');
      return;
    }
    setCustomSlots(generated);
    onNotify('success', `Generated ${generated.length} 30-minute consultation slots.`);
  }

  async function handleSaveAvailability(e: React.FormEvent) {
    e.preventDefault();
    if (availDays.length === 0) {
      onNotify('error', 'Select at least one working day.');
      return;
    }
    if (workStart >= workEnd) {
      onNotify('error', 'Work Start time must be earlier than Work End time.');
      return;
    }
    if (breakStart && breakEnd) {
      if (breakStart >= breakEnd) {
        onNotify('error', 'Break Start time must be earlier than Break End time.');
        return;
      }
      if (breakStart < workStart || breakEnd > workEnd) {
        onNotify('error', 'Break window must fall inside working hours.');
        return;
      }
    }
    setBusy(true);
    try {
      await roleHospitalApi.saveDoctorAvailability({
        available_days: availDays,
        work_start: workStart,
        work_end: workEnd,
        break_start: breakStart,
        break_end: breakEnd,
        custom_slots: customSlots,
        blocked_slots: blockedSlots,
        status: doctorStatus,
      });
      onNotify('success', 'Working schedule, break times, and blocked slots saved.');
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save schedule.');
    } finally {
      setBusy(false);
    }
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

  async function handleCreateRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!recordPatientId || !recordDiagnosis.trim()) return;
    setBusy(true);
    try {
      await roleHospitalApi.addMedicalRecord({
        patient_id: recordPatientId,
        diagnosis: recordDiagnosis.trim(),
        symptoms: recordSymptoms.trim(),
        prescription: recordPrescription.trim(),
        notes: recordNotes.trim(),
      });
      onNotify('success', 'Clinical medical record saved.');
      setRecordDiagnosis('');
      setRecordSymptoms('');
      setRecordPrescription('');
      setRecordNotes('');
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save medical record.');
    } finally {
      setBusy(false);
    }
  }

  function handlePhotoFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'Please choose a valid image file (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 1_400_000) {
      onNotify('error', 'Uploaded photo must be smaller than 1.4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfilePhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await roleHospitalApi.updateDoctorProfile({
        photo_url: profilePhotoUrl.trim(),
        address: profileAddress.trim(),
        phone: profilePhone.trim(),
        qualifications: profileQualifications.trim(),
        languages: profileLanguages.trim(),
        bio: profileBio.trim(),
        experience_years: Number(profileExp),
        consultation_fee: Number(profileFee),
        status: profileStatus,
        consultation_modes: profileModes,
      });
      setOverview((prev) => (prev ? { ...prev, doctor: res.doctor } : prev));
      setDoctorStatus(res.doctor.status);
      onNotify('success', 'Your doctor profile, photo, consultation modes, and clinic address were updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update doctor profile.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdvanceQueue() {
    setBusy(true);
    try {
      const res = await roleHospitalApi.advanceDoctorQueue();
      onNotify(
        'success',
        res.called_token ? `Called next queue token: ${res.called_token}` : 'Queue advanced cleanly.'
      );
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to advance queue.');
    } finally {
      setBusy(false);
    }
  }

  async function handleQueueStageChange(
    appointmentId: string,
    queueStage: string,
    delayMinutes?: number,
    delayReason?: string
  ) {
    setBusy(true);
    try {
      await roleHospitalApi.updateDoctorQueueStage(appointmentId, {
        queue_stage: queueStage,
        ...(typeof delayMinutes === 'number' ? { delay_minutes: delayMinutes } : {}),
        ...(delayReason ? { delay_reason: delayReason } : {}),
      });
      onNotify(
        'success',
        delayMinutes
          ? `Added +${delayMinutes}m delay update for ${appointmentId}.`
          : `Updated ${appointmentId} queue stage to ${queueStage}.`
      );
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update queue stage.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRespondFamilyRequest(requestId: string, status: 'Accepted' | 'Declined') {
    setBusy(true);
    try {
      const doctor_response = (familyResponseDraft[requestId] || '').trim();
      await roleHospitalApi.respondFamilyDoctorRequest(requestId, { status, doctor_response });
      onNotify(
        'success',
        `Family doctor request ${status.toLowerCase()}. The patient has been notified.`
      );
      await fetchFamilyRequests();
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to respond to family doctor request.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadPdf(id: string, url: string, filename: string) {
    setDownloadingId(id);
    try {
      await downloadAuthenticatedPdf(url, filename);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to download PDF document.');
    } finally {
      setDownloadingId(null);
    }
  }

  const pendingFamilyRequestCount = familyRequests.filter((r) => r.status === 'Pending').length;

  const navItems: Array<{
    id: DoctorTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Doctor Overview', icon: LayoutDashboard },
    { id: 'registrations', label: 'My Patient Registrations', icon: Users },
    {
      id: 'appointments',
      label: 'Appointments & Triage',
      icon: CalendarClock,
      badge: activeEmergencies.length,
    },
    {
      id: 'family_requests',
      label: 'Family Doctor Requests',
      icon: HeartHandshake,
      badge: pendingFamilyRequestCount,
    },
    { id: 'availability', label: 'Availability & Breaks', icon: Clock },
    { id: 'records', label: 'Medical Records', icon: FileText },
    { id: 'profile', label: 'My Profile', icon: UserCheck },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
  ];

  const activeNav = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  return (
    <div className="relative isolate flex min-h-screen bg-[#EDF6FC] text-[#04395E] transition-colors dark:bg-[#06131D] dark:text-slate-100">
      <img
        src={lifepulseOceanBackdrop}
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full object-cover object-[68%_20%] opacity-90 dark:opacity-35"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1] bg-gradient-to-r from-[#EBF5FB]/68 via-[#EBF5FB]/44 to-[#EBF5FB]/26 backdrop-blur-[0.5px] dark:from-slate-950/80 dark:via-slate-950/76 dark:to-slate-950/72"
      />
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#04395E]/55 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Doctor Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-72 max-w-[85vw] shrink-0 flex-col overflow-hidden bg-gradient-to-b from-[#04395E] via-[#075B8E] to-[#0D9488] text-white shadow-2xl transition-transform duration-300 ease-out lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:w-72 lg:translate-x-0 lg:shadow-none ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/15 px-4">
          <LifePulseLogo size="sm" inverted showTagline tagline="Doctor Workspace" />
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-sky-100 hover:bg-white/15 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="shrink-0 border-b border-white/15 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#7EF0DF]">
            <Stethoscope className="h-3.5 w-3.5" />
            Physician Workspace
          </div>
          <div className="mt-0.5 truncate text-sm font-bold text-white">
            {overview?.doctor.full_name || sessionUser?.fullName}
          </div>
          <div className="truncate text-xs text-sky-100/90">
            {overview?.doctor.specialty || 'Specialist'} ·{' '}
            {overview?.doctor.department_name || 'Clinical'}
          </div>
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
                      isActive ? 'bg-[#E8F4FC] text-[#04395E]' : 'bg-white/20 text-white'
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
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#CBE6F5] bg-white/95 backdrop-blur-xs px-5 dark:border-slate-800 dark:bg-slate-900/95 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-[#CBE6F5] p-2 text-[#04395E] hover:bg-[#D5ECF7] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="truncate">
              <div className="text-xs font-semibold text-[#0D9488] dark:text-sky-400">Doctor Portal</div>
              <h1 className="font-display text-base font-bold text-[#04395E] truncate dark:text-white">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => fetchOverview()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] px-3 py-2 text-xs font-medium text-[#04395E] hover:bg-[#D5ECF7] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-3 py-2 text-xs font-semibold text-[#04395E] transition-colors hover:bg-[#D5ECF7] dark:border-rose-700/50 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8">
          {loading || !overview ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <Loader2 className="mx-auto mb-2.5 h-5 w-5 animate-spin text-sky-600 dark:text-sky-400" />
              Loading your assigned patient queue, appointments, and schedule...
            </div>
          ) : (
            <div className="space-y-6">
              {/* RED HIGH PRIORITY Emergency Section pinned at top whenever emergency cases exist */}
              {activeEmergencies.length > 0 && (
                <div className="rounded-xl border border-red-300 bg-red-50 p-5 dark:border-red-900/60 dark:bg-red-950/35">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Siren className="h-5 w-5 text-red-700 shrink-0 dark:text-red-400" />
                      <div>
                        <h2 className="text-sm font-bold text-red-900 dark:text-red-300">
                          HIGH PRIORITY EMERGENCY CASES ({activeEmergencies.length})
                        </h2>
                        <p className="text-xs text-red-800 dark:text-red-200/80">
                          Clinical triage verification and immediate priority intervention required
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeEmergencies.map((emg) => (
                      <div
                        key={emg.emergency_id}
                        className="rounded-xl border border-red-200 bg-white p-4 text-xs dark:border-red-900/60 dark:bg-slate-900"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-red-700 dark:text-red-400">
                            HIGH PRIORITY · {emg.priority_level} · {emg.emergency_id}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{emg.status}</span>
                        </div>
                        <div className="mt-1.5 font-semibold text-slate-900 dark:text-white">
                          {emg.patient_name} ({emg.patient_id})
                        </div>
                        <p className="mt-1 text-slate-700 dark:text-slate-300">Symptoms: {emg.symptoms}</p>
                        {emg.medical_history && (
                          <p className="mt-0.5 text-slate-500 dark:text-slate-400">History: {emg.medical_history}</p>
                        )}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                          <span className="text-[11px] text-slate-600 dark:text-slate-400">
                            {emg.triage_verified ? 'Triage Verified' : 'Awaiting Triage Verification'} · Stage:{' '}
                            {emg.treatment_stage}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setTriageTarget(emg);
                              setTriageStatus(
                                emg.status === 'Pending Triage' ? 'In Treatment' : emg.status
                              );
                              setTreatmentStage(emg.treatment_stage || 'Immediate Stabilization');
                              setTriageNotes(emg.triage_notes || '');
                            }}
                            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                          >
                            Verify Triage &amp; Update
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Doctor Identity Visual Header Card */}
                  <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-[#CBE6F5] bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-12">
                    <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-white via-[#EBF5FB] to-[#D5ECF7] p-6 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800/80 lg:col-span-8">
                      <div className="flex items-center gap-4">
                        <img
                          src={overview.doctor.photo_url}
                          alt={overview.doctor.full_name}
                          referrerPolicy="no-referrer"
                          className="h-16 w-16 rounded-full object-cover object-top border-2 border-[#CBE6F5] shadow-xs dark:border-slate-700"
                        />
                        <div>
                          <p className="text-xs font-semibold text-[#0D9488] dark:text-sky-400">
                            {overview.doctor.department_name} · {overview.doctor.specialty}
                          </p>
                          <h2 className="mt-0.5 font-display text-2xl font-bold text-[#04395E] dark:text-white">
                            {overview.doctor.full_name}
                          </h2>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                            Status: <span className="font-semibold text-[#075B8E] dark:text-sky-400">{overview.doctor.status}</span> ·{' '}
                            {overview.doctor.experience_years} years experience · Consultation Fee ${overview.doctor.consultation_fee}
                          </p>
                          {(overview.doctor.qualifications || overview.doctor.address) && (
                            <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                              {overview.doctor.qualifications && (
                                <span className="font-medium text-[#04395E] dark:text-slate-200">{overview.doctor.qualifications}</span>
                              )}
                              {overview.doctor.address && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3 w-3 text-[#0D9488]" />
                                  {overview.doctor.address}
                                </span>
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('appointments')}
                          className="rounded-lg bg-gradient-to-r from-[#04395E] to-[#0D9488] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:brightness-110"
                        >
                          Manage Appointments
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('availability')}
                          className="rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-4 py-2 text-xs font-semibold text-[#04395E] transition-colors hover:bg-[#D5ECF7] dark:border-sky-700/50 dark:bg-sky-950/50 dark:text-sky-300"
                        >
                          Edit Schedule &amp; Breaks
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('profile')}
                          className="rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-4 py-2 text-xs font-semibold text-[#04395E] transition-colors hover:bg-[#D5ECF7] dark:border-slate-700 dark:bg-slate-800 dark:text-rose-200"
                        >
                          Edit Profile &amp; Photo
                        </button>
                      </div>
                    </div>
                    <div className="relative min-h-[150px] lg:col-span-4">
                      <img
                        src="/src/assets/images/hospital_care_team_1797067686202.jpg"
                        alt="Hospital physicians and care staff"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-[#D5ECF7]/35 via-transparent to-transparent dark:from-slate-900/50" />
                    </div>
                  </div>

                  {/* 6 KPI Cards */}
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
                    <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Registered Patients</span>
                        <div className="rounded-lg bg-sky-50 p-1.5 text-sky-600 dark:bg-sky-900/40 dark:text-sky-400">
                          <Users className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-white">
                        {overview.summary.total_registered_patients}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Assigned patients</div>
                    </div>
                    <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-sky-800/60 dark:bg-sky-950/30">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-sky-800 dark:text-sky-300">Today&apos;s Appointments</span>
                        <div className="rounded-lg bg-sky-100 p-1.5 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300">
                          <CalendarClock className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-semibold text-sky-700 tabular-nums dark:text-sky-300">
                        {overview.summary.today_appointments}
                      </div>
                      <div className="mt-1 text-xs text-sky-700 dark:text-sky-400">Scheduled today</div>
                    </div>
                    <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Upcoming</span>
                        <div className="rounded-lg bg-slate-100 p-1.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          <Clock className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-white">
                        {overview.summary.upcoming_appointments}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Pending &amp; confirmed</div>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-emerald-800/60 dark:bg-emerald-950/30">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">Completed</span>
                        <div className="rounded-lg bg-emerald-100 p-1.5 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                        {overview.summary.completed_appointments}
                      </div>
                      <div className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">Consultations completed</div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-amber-800/60 dark:bg-amber-950/30">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-amber-800 dark:text-amber-300">Pending Approval</span>
                        <div className="rounded-lg bg-amber-100 p-1.5 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
                          <Bell className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-semibold text-amber-700 tabular-nums dark:text-amber-300">
                        {overview.summary.pending_appointments}
                      </div>
                      <div className="mt-1 text-xs text-amber-700 dark:text-amber-400">Awaiting confirmation</div>
                    </div>
                    <div
                      className={`rounded-xl border p-4 shadow-xs transition-shadow hover:shadow-sm ${
                        overview.summary.emergency_cases > 0
                          ? 'border-red-300 bg-red-50 dark:border-red-800/70 dark:bg-red-950/30'
                          : 'border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-medium ${
                            overview.summary.emergency_cases > 0 ? 'text-red-800 dark:text-red-300' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          Emergency Cases
                        </span>
                        <div
                          className={`rounded-lg p-1.5 ${
                            overview.summary.emergency_cases > 0
                              ? 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          <Siren className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <div
                        className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                          overview.summary.emergency_cases > 0 ? 'text-red-700 dark:text-red-300' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {overview.summary.emergency_cases}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Active high-priority</div>
                    </div>
                  </div>

                  {/* Next Queue Preview */}
                  <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        Priority Consultation Schedule
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('appointments')}
                        className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                      >
                        Open Full Schedule →
                      </button>
                    </div>
                    <div className="mt-3 space-y-2">
                      {sortedAppointments.slice(0, 6).map((appt) => (
                        <div
                          key={appt.appointment_id}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 px-4 py-3 text-xs transition ${getAppointmentRowClass(
                            appt.status,
                            appt.queue_stage,
                            appt.appointment_type === 'Emergency'
                          )}`}
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                {appt.queue_number || appt.appointment_id}
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-slate-100">{appt.patient_name}</span>
                              {appt.family_member_name && (
                                <span className="rounded-md bg-teal-100 px-2 py-0.5 text-[11px] font-semibold text-teal-900">
                                  Family Member: {appt.family_member_name} ({appt.family_relationship || 'Family'})
                                </span>
                              )}
                              {appt.appointment_type === 'Emergency' && (
                                <span className="font-bold text-red-700 dark:text-red-400">HIGH PRIORITY</span>
                              )}
                            </div>
                            <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                              {appt.appointment_date} · {appt.time_slot} · Symptoms:{' '}
                              {appt.symptoms || appt.reason}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-bold ${getStatusBadgeClass(
                                appt.status,
                                appt.queue_stage
                              )}`}
                            >
                              {appt.queue_stage === 'In Consultation' && appt.status !== 'Completed'
                                ? 'In Consultation'
                                : appt.status}
                            </span>
                            {appt.status === 'Pending' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleConfirmAppointment(appt.appointment_id)}
                                className="rounded-lg bg-sky-600 px-2.5 py-1 font-semibold text-white hover:bg-sky-700"
                              >
                                Confirm
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'registrations' && (
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      My Patient Registrations (Authorized Clinical View)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Patients registered with appointments or emergencies under {overview.doctor.full_name}
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Patient Identification</th>
                          <th className="px-4 py-3 font-semibold">Patient Name</th>
                          <th className="px-4 py-3 font-semibold">Age / Gender</th>
                          <th className="px-4 py-3 font-semibold">Phone Number</th>
                          <th className="px-4 py-3 font-semibold">Latest Appointment</th>
                          <th className="px-4 py-3 font-semibold">Authorized Medical History</th>
                          <th className="px-4 py-3 font-semibold">Symptoms</th>
                          <th className="px-4 py-3 font-semibold">Priority</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {uniquePatients.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                              No patients registered for your clinic yet.
                            </td>
                          </tr>
                        ) : (
                          uniquePatients.map((p) => (
                            <tr key={p.patient_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                              <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-white">
                                {p.patient_id}
                              </td>
                              <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{p.patient_name}</td>
                              <td className="px-4 py-3 tabular-nums text-slate-700 dark:text-slate-300">
                                {p.age ?? '—'} / {p.gender ?? '—'}
                              </td>
                              <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400">
                                {p.patient_phone || '—'}
                              </td>
                              <td className="px-4 py-3 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                                {p.appointment_date} {p.time_slot}
                              </td>
                              <td className="px-4 py-3 text-slate-700 max-w-[200px] dark:text-slate-300">
                                {p.medical_history || 'None reported'}
                              </td>
                              <td className="px-4 py-3 text-slate-700 max-w-[200px] dark:text-slate-300">
                                {p.symptoms || p.reason}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`font-semibold ${
                                    p.priority_level === 'Critical'
                                      ? 'text-red-700 dark:text-red-400'
                                      : p.priority_level === 'Urgent'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {p.priority_level}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'appointments' && (
                <div className="space-y-4">
                  {/* Live Queue Dispatch Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#CBE6F5] bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <div className="text-xs font-bold text-[#04395E] dark:text-white">
                        Live Consultation Queue Dispatch
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Advance the next waiting patient token or mark check-in, in-consultation, and delay updates live for patients.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleAdvanceQueue}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#04395E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#075B8E] disabled:opacity-60"
                    >
                      <Activity className="h-3.5 w-3.5" />
                      Call Next Queue Token
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#CBE6F5] bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search by patient name, ID, or appointment ID..."
                      className="w-full sm:w-72 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0D9488] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="Pending">Pending</option>
                      <option value="Confirmed">Confirmed</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </div>

                  <div className="rounded-xl border border-[#CBE6F5] bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#CBE6F5] bg-[#EBF5FB] text-[#04395E] dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Appointment / Queue Token</th>
                            <th className="px-4 py-3 font-semibold">Patient &amp; Contact</th>
                            <th className="px-4 py-3 font-semibold">Date &amp; Time Slot</th>
                            <th className="px-4 py-3 font-semibold">Symptoms &amp; History</th>
                            <th className="px-4 py-3 font-semibold">Priority</th>
                            <th className="px-4 py-3 font-semibold">Status &amp; Stage</th>
                            <th className="px-4 py-3 font-semibold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                          {sortedAppointments.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                                No matching appointments found.
                              </td>
                            </tr>
                          ) : (
                            sortedAppointments.map((appt) => {
                              const isClosed =
                                appt.status === 'Completed' || appt.status === 'Cancelled';
                              return (
                                <tr
                                  key={appt.appointment_id}
                                  className={`transition-colors ${getAppointmentRowClass(
                                    appt.status,
                                    appt.queue_stage,
                                    appt.appointment_type === 'Emergency' && !isClosed
                                  )}`}
                                >
                                  <td className="px-4 py-3 font-mono tabular-nums">
                                    <div className="font-semibold text-slate-900 dark:text-white">
                                      {appt.appointment_id}
                                    </div>
                                    <div className="text-[11px] text-[#0D9488] dark:text-sky-400">
                                      Queue {appt.queue_number || '—'} · {appt.consultation_mode || 'Offline'}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                                      {appt.patient_name} ({appt.patient_id})
                                    </div>
                                    {appt.family_member_name && (
                                      <div className="mt-0.5 inline-flex rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900">
                                        For Family Member: {appt.family_member_name} ({appt.family_relationship || 'Family'})
                                      </div>
                                    )}
                                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                      {appt.age ?? '—'} years · {appt.gender ?? '—'} · {appt.patient_phone || '—'}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                                    <div>{appt.appointment_date}</div>
                                    <div>{appt.time_slot}</div>
                                  </td>
                                  <td className="px-4 py-3 max-w-[230px]">
                                    <div className="text-slate-800 dark:text-slate-200">{appt.symptoms || appt.reason}</div>
                                    {appt.medical_history && (
                                      <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                                        History: {appt.medical_history}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    {appt.appointment_type === 'Emergency' ? (
                                      <span className="font-bold text-red-700 dark:text-red-400">
                                        HIGH PRIORITY ({appt.priority_level})
                                      </span>
                                    ) : (
                                      <span className="text-slate-700 dark:text-slate-300">{appt.priority_level}</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-bold ${getStatusBadgeClass(
                                        appt.status,
                                        appt.queue_stage
                                      )}`}
                                    >
                                      {appt.status}
                                    </span>
                                    <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                                      Stage: {appt.queue_stage || 'Booked'}
                                      {Number(appt.delay_minutes || 0) > 0 && (
                                        <span className="ml-1 font-semibold text-[#991B1B] dark:text-rose-300">
                                          (+{appt.delay_minutes} minutes delay)
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                                      {!isClosed && (
                                        <>
                                          {appt.status === 'Pending' && (
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() => handleConfirmAppointment(appt.appointment_id)}
                                              className="rounded-md bg-sky-600 px-2.5 py-1 font-semibold text-white hover:bg-sky-700"
                                            >
                                              Confirm
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => handleQueueStageChange(appt.appointment_id, 'Checked In')}
                                            className="rounded-md border border-[#CBE6F5] bg-[#E8F4FC] px-2 py-1 font-medium text-[#04395E] hover:bg-[#D5ECF7] dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300"
                                          >
                                            Check In
                                          </button>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => handleQueueStageChange(appt.appointment_id, 'In Consultation')}
                                            className="rounded-md border border-teal-300 bg-teal-100 px-2 py-1 font-semibold text-teal-900 hover:bg-teal-200 dark:border-teal-700 dark:bg-teal-900/50 dark:text-teal-200"
                                          >
                                            In Consultation
                                          </button>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() =>
                                              handleQueueStageChange(
                                                appt.appointment_id,
                                                appt.queue_stage || 'Checked In',
                                                Number(appt.delay_minutes || 0) + 15,
                                                'Extended clinical consultation in progress'
                                              )
                                            }
                                            className="rounded-md border border-amber-300 bg-amber-100 px-2 py-1 font-medium text-amber-900 hover:bg-amber-200 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                                          >
                                            +15 Minutes Delay
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setRescheduleTarget(appt);
                                              setRescheduleDate(appt.appointment_date);
                                              setRescheduleSlot(appt.time_slot);
                                            }}
                                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                          >
                                            Reschedule
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setCompleteTarget(appt);
                                              setDiagnosis('');
                                              setPrescription('');
                                              setNotes('');
                                            }}
                                            className="rounded-md bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-800"
                                          >
                                            Complete
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setCancelTarget(appt)}
                                            className="rounded-md border border-red-200 bg-white px-2.5 py-1 font-medium text-red-700 hover:bg-red-50 dark:border-red-800/70 dark:text-red-400 dark:hover:bg-red-950/30"
                                          >
                                            Cancel
                                          </button>
                                        </>
                                      )}
                                      <button
                                        type="button"
                                        disabled={downloadingId === appt.appointment_id}
                                        onClick={() =>
                                          void handleDownloadPdf(
                                            appt.appointment_id,
                                            `/api/documents/appointment/${encodeURIComponent(appt.appointment_id)}/receipt.pdf`,
                                            `LifePulse-Receipt-${appt.appointment_id}.pdf`
                                          )
                                        }
                                        className="inline-flex items-center gap-1 rounded-md border border-[#CBE6F5] bg-white px-2 py-1 font-semibold text-[#075B8E] hover:bg-[#EBF5FB]"
                                        title="Download Appointment Receipt PDF"
                                      >
                                        <Download className="h-3 w-3" />
                                        Receipt PDF
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'availability' && (
                <form
                  onSubmit={handleSaveAvailability}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-6 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Working Hours, Break Times &amp; Slot Availability
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Patients cannot book appointments during breaks, non-working days, or blocked slots.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Duty Status</label>
                      <select
                        value={doctorStatus}
                        onChange={(e) => setDoctorStatus(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="Available">Available</option>
                        <option value="In Consultation">In Consultation</option>
                        <option value="Emergency Duty">Emergency Duty</option>
                        <option value="Off Shift">Off Shift</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Work Start</label>
                      <input
                        type="time"
                        value={workStart}
                        onChange={(e) => setWorkStart(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Work End</label>
                      <input
                        type="time"
                        value={workEnd}
                        onChange={(e) => setWorkEnd(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Break Start</label>
                      <input
                        type="time"
                        value={breakStart}
                        onChange={(e) => setBreakStart(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Break End</label>
                      <input
                        type="time"
                        value={breakEnd}
                        onChange={(e) => setBreakEnd(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Available Working Days</label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {WEEKDAYS.map((day) => {
                        const checked = availDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() =>
                              setAvailDays((prev) =>
                                prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
                              )
                            }
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                              checked
                                ? 'border-teal-600 bg-teal-600 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Configured Time Slots (Click to remove)
                      </label>
                      <button
                        type="button"
                        onClick={handleGenerate30MinSlots}
                        className="rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100 whitespace-nowrap dark:border-teal-700 dark:bg-teal-950/50 dark:text-teal-300"
                      >
                        Auto-Generate 30-Min Slots
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {customSlots.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setCustomSlots((prev) => prev.filter((s) => s !== slot))}
                          className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 font-mono text-xs font-medium text-sky-900 hover:bg-red-50 hover:text-red-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                        >
                          {slot} ×
                        </button>
                      ))}
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <input
                        type="time"
                        value={newSlotInput}
                        onChange={(e) => setNewSlotInput(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newSlotInput) return;
                          if (newSlotInput < workStart || newSlotInput >= workEnd) {
                            onNotify('error', `Slot must fall inside working hours (${workStart} - ${workEnd}).`);
                            return;
                          }
                          if (breakStart && breakEnd && newSlotInput >= breakStart && newSlotInput < breakEnd) {
                            onNotify('error', `Slot overlaps break window (${breakStart} - ${breakEnd}).`);
                            return;
                          }
                          if (!customSlots.includes(newSlotInput)) {
                            setCustomSlots((prev) => [...prev, newSlotInput].sort());
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Slot
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Block Specific Date + Time Slot (Unavailable Override)
                    </label>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        min={getLocalTodayDateString()}
                        value={blockDateInput}
                        onChange={(e) => setBlockDateInput(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <input
                        type="time"
                        value={blockTimeInput}
                        onChange={(e) => setBlockTimeInput(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const key = `${blockDateInput} ${blockTimeInput}`;
                          if (blockDateInput && blockTimeInput && !blockedSlots.includes(key)) {
                            setBlockedSlots((prev) => [...prev, key]);
                          }
                        }}
                        className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/50"
                      >
                        Block Slot
                      </button>
                    </div>
                    {blockedSlots.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {blockedSlots.map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setBlockedSlots((prev) => prev.filter((x) => x !== b))}
                            className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 font-mono text-xs text-red-800 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300"
                          >
                            {b} ×
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {busy ? 'Saving Schedule...' : 'Save Doctor Schedule & Availability'}
                  </button>
                </form>
              )}

              {activeTab === 'records' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <form
                    onSubmit={handleCreateRecord}
                    className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">Add Clinical Note</h2>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Patient</label>
                      <select
                        required
                        value={recordPatientId}
                        onChange={(e) => setRecordPatientId(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="">Select assigned patient...</option>
                        {uniquePatients.map((p) => (
                          <option key={p.patient_id} value={p.patient_id}>
                            {p.patient_name} ({p.patient_id})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Diagnosis</label>
                      <input
                        type="text"
                        required
                        value={recordDiagnosis}
                        onChange={(e) => setRecordDiagnosis(e.target.value)}
                        placeholder="Primary clinical diagnosis"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Symptoms</label>
                      <input
                        type="text"
                        value={recordSymptoms}
                        onChange={(e) => setRecordSymptoms(e.target.value)}
                        placeholder="Observed symptoms"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Prescription</label>
                      <input
                        type="text"
                        value={recordPrescription}
                        onChange={(e) => setRecordPrescription(e.target.value)}
                        placeholder="Medication & dosage"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Notes</label>
                      <textarea
                        rows={2}
                        value={recordNotes}
                        onChange={(e) => setRecordNotes(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
                    >
                      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {busy ? 'Saving Record...' : 'Save Medical Record'}
                    </button>
                  </form>

                  <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">Recorded Consultations</h3>
                    <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                      {overview.medicalRecords.length === 0 ? (
                        <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                          No consultation records saved yet.
                        </p>
                      ) : (
                        overview.medicalRecords.map((rec) => (
                          <div key={rec.record_id} className="py-3.5 text-xs">
                            <div className="flex justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {rec.patient_name} · {rec.diagnosis}
                              </span>
                              <span className="font-mono text-slate-400">
                                {rec.recorded_at.slice(0, 10)}
                              </span>
                            </div>
                            {rec.prescription && (
                              <p className="mt-1 text-sky-800 dark:text-sky-400">Prescription: {rec.prescription}</p>
                            )}
                            {rec.notes && <p className="mt-0.5 text-slate-500 dark:text-slate-400">{rec.notes}</p>}
                            <div className="mt-2">
                              <button
                                type="button"
                                disabled={downloadingId === rec.record_id}
                                onClick={() =>
                                  void handleDownloadPdf(
                                    rec.record_id,
                                    `/api/documents/record/${encodeURIComponent(rec.record_id)}/report.pdf`,
                                    `LifePulse-Medical-Report-${rec.record_id}.pdf`
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] bg-[#EBF5FB] px-3 py-1.5 text-[11px] font-semibold text-[#04395E] hover:bg-[#D5ECF7]"
                              >
                                <Download className="h-3.5 w-3.5 text-[#0D9488]" />
                                {downloadingId === rec.record_id ? 'Preparing PDF...' : 'Download Medical Report PDF'}
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'family_requests' && (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-[#CBE6F5] bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-bold text-[#04395E] dark:text-white">
                          Family Doctor Requests
                        </h2>
                        <p className="mt-0.5 text-xs text-[#4E6980] dark:text-slate-400">
                          Review incoming requests from patients asking you to serve as their Family Doctor. Once accepted, patients can book appointments for their family members directly with you.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void fetchFamilyRequests()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB] px-3 py-2 text-xs font-semibold text-[#04395E] hover:bg-[#D5ECF7]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Refresh Requests
                      </button>
                    </div>

                    {familyRequests.length === 0 ? (
                      <div className="mt-5 rounded-2xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/50 px-5 py-10 text-center text-sm text-[#4E6980]">
                        No family doctor requests received yet.
                      </div>
                    ) : (
                      <div className="mt-5 space-y-4">
                        {familyRequests.map((reqItem) => {
                          const rowColor =
                            reqItem.status === 'Accepted'
                              ? 'border-emerald-200 bg-emerald-50/75'
                              : reqItem.status === 'Declined'
                                ? 'border-rose-200 bg-rose-50/70'
                                : 'border-amber-200 bg-amber-50/80';
                          const badgeColor =
                            reqItem.status === 'Accepted'
                              ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                              : reqItem.status === 'Declined'
                                ? 'border-rose-300 bg-rose-100 text-rose-800'
                                : 'border-amber-300 bg-amber-100 text-amber-900';

                          return (
                            <article key={reqItem.request_id} className={`rounded-2xl border p-5 ${rowColor}`}>
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="text-base font-bold text-[#04395E]">
                                      {reqItem.patient_name}
                                    </h3>
                                    <span className={`rounded-lg border px-2.5 py-0.5 text-[11px] font-bold ${badgeColor}`}>
                                      {reqItem.status}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-xs text-[#4E6980]">
                                    {reqItem.patient_age ?? '—'} years · {reqItem.patient_gender ?? '—'} · Blood Group:{' '}
                                    {reqItem.patient_blood_group || 'Not specified'} · Phone: {reqItem.patient_phone || '—'}
                                  </p>
                                  {reqItem.patient_medical_history && (
                                    <p className="mt-1 text-xs text-[#183247]">
                                      Primary Patient Medical History: {reqItem.patient_medical_history}
                                    </p>
                                  )}
                                  {reqItem.patient_note && (
                                    <p className="mt-2 rounded-xl border border-white/80 bg-white/80 px-3 py-2 text-xs text-[#04395E]">
                                      <span className="font-semibold">Patient Note:</span> {reqItem.patient_note}
                                    </p>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={downloadingId === reqItem.patient_id}
                                  onClick={() =>
                                    void handleDownloadPdf(
                                      reqItem.patient_id,
                                      `/api/documents/patient/${encodeURIComponent(reqItem.patient_id)}/health-summary.pdf`,
                                      `LifePulse-Health-Summary-${reqItem.patient_id}.pdf`
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBE6F5] bg-white px-3 py-1.5 text-xs font-semibold text-[#075B8E] hover:bg-[#EBF5FB]"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  Family Health Summary PDF
                                </button>
                              </div>

                              <div className="mt-4">
                                <h4 className="text-xs font-bold uppercase tracking-wider text-[#04395E]">
                                  Family Members ({reqItem.family_members?.length || 0})
                                </h4>
                                {!reqItem.family_members || reqItem.family_members.length === 0 ? (
                                  <p className="mt-1 text-xs text-[#4E6980]">No family members added to this account yet.</p>
                                ) : (
                                  <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                                    {reqItem.family_members.map((member) => (
                                      <div
                                        key={member.member_id}
                                        className="rounded-xl border border-[#CBE6F5] bg-white/95 p-3 text-xs"
                                      >
                                        <p className="font-bold text-[#04395E]">
                                          {member.full_name} · {member.relationship}
                                        </p>
                                        <p className="mt-0.5 text-[#4E6980]">
                                          {member.age} years · {member.gender} · Blood Group: {member.blood_group || 'Not specified'}
                                        </p>
                                        {member.health_conditions && (
                                          <p className="mt-1 text-[#183247]">
                                            <span className="font-semibold">Conditions:</span> {member.health_conditions}
                                          </p>
                                        )}
                                        {member.allergies && (
                                          <p className="mt-0.5 text-rose-700">
                                            <span className="font-semibold">Allergies:</span> {member.allergies}
                                          </p>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {reqItem.status === 'Pending' ? (
                                <div className="mt-4 space-y-2.5 border-t border-amber-200/80 pt-4">
                                  <label className="block text-xs font-semibold text-[#04395E]">
                                    Your Response Message to the Patient
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={familyResponseDraft[reqItem.request_id] || ''}
                                    onChange={(e) =>
                                      setFamilyResponseDraft((prev) => ({
                                        ...prev,
                                        [reqItem.request_id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Example: Happy to care for your family. Please book appointments for any member when needed."
                                    className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-xs text-[#04395E] focus:border-[#075B8E] focus:outline-none"
                                  />
                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleRespondFamilyRequest(reqItem.request_id, 'Accepted')}
                                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Accept Family Doctor Request
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleRespondFamilyRequest(reqItem.request_id, 'Declined')}
                                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                      Decline Request
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p className="mt-3 rounded-xl border border-white/80 bg-white/85 px-3 py-2 text-xs text-[#04395E]">
                                  <span className="font-semibold">Recorded Response:</span>{' '}
                                  {reqItem.doctor_response || `Marked as ${reqItem.status}.`}
                                </p>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'profile' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleSaveProfile}
                    className="grid grid-cols-1 gap-6 lg:grid-cols-12"
                  >
                    {/* Photo & Identity Preview Card */}
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                          Physician Photo &amp; Locked Identity
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          <Lock className="h-3 w-3" />
                          Name Locked
                        </span>
                      </div>

                      <div className="mt-4 flex items-center gap-4">
                        <img
                          src={profilePhotoUrl || overview.doctor.photo_url}
                          alt={overview.doctor.full_name}
                          referrerPolicy="no-referrer"
                          className="h-24 w-24 shrink-0 rounded-2xl border-2 border-[#CBE6F5] object-cover object-top shadow-xs dark:border-slate-700"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-base font-bold text-slate-900 dark:text-white">
                            {overview.doctor.full_name}
                          </div>
                          <div className="truncate text-xs text-sky-700 dark:text-sky-400">
                            {overview.doctor.specialty}
                          </div>
                          <div className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {overview.doctor.department_name} · ID {overview.doctor.doctor_id}
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 space-y-3">
                        <div>
                          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                            <Lock className="h-3 w-3 text-slate-400" />
                            Registered Full Name (Coordinator-Locked)
                          </label>
                          <input
                            type="text"
                            value={overview.doctor.full_name}
                            disabled
                            readOnly
                            className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400"
                          />
                        </div>

                        <div>
                          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                            <Lock className="h-3 w-3 text-slate-400" />
                            Authorized Gmail Address (Coordinator-Locked)
                          </label>
                          <input
                            type="email"
                            value={overview.doctor.email}
                            disabled
                            readOnly
                            className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400"
                          />
                        </div>

                      <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Upload Profile Photo (PNG/JPG, max 1.4 MB)
                        </label>
                        <label className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#12B8A6] bg-[#F4FAFD] px-3 py-2.5 text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#E8F6FC] dark:border-teal-600 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700">
                          <Upload className="h-4 w-4 text-[#12B8A6]" />
                          Choose Photo from Device
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            onChange={handlePhotoFileUpload}
                            className="sr-only"
                          />
                        </label>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Or Choose a Hospital Clinical Portrait
                        </label>
                        <div className="mt-1.5 grid grid-cols-4 gap-2">
                          {CURATED_DOCTOR_PORTRAITS.map((portrait) => {
                            const selected = profilePhotoUrl === portrait.url;
                            return (
                              <button
                                key={portrait.url}
                                type="button"
                                onClick={() => setProfilePhotoUrl(portrait.url)}
                                title={portrait.label}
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
                                  className="h-12 w-full object-cover object-top"
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                          <Camera className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                          Or Direct Photo URL
                        </label>
                        <input
                          type="text"
                          value={profilePhotoUrl}
                          onChange={(e) => setProfilePhotoUrl(e.target.value)}
                          placeholder="https://... or /src/assets/images/..."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Editable Clinic Address & Professional Details */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Clinic Address, Credentials &amp; Consultation Settings
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Update your clinic address, phone, qualifications, spoken languages, consultation fee, and bio visible to patients. Your registered name stays verified and locked by Head-Coordinator.
                    </p>

                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Hospital Wing / Clinic Address
                        </label>
                        <input
                          type="text"
                          value={profileAddress}
                          onChange={(e) => setProfileAddress(e.target.value)}
                          placeholder="e.g., Wing C, Floor 3, Suite 302 — LifePulse Medical Center"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Contact Phone
                        </label>
                        <input
                          type="text"
                          required
                          value={profilePhone}
                          onChange={(e) => setProfilePhone(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Current Duty Status
                        </label>
                        <select
                          value={profileStatus}
                          onChange={(e) => setProfileStatus(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="Available">Available</option>
                          <option value="In Consultation">In Consultation</option>
                          <option value="Emergency Duty">Emergency Duty</option>
                          <option value="Off Shift">Off Shift</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Consultation Modes Offered
                        </label>
                        <select
                          value={profileModes}
                          onChange={(e) => setProfileModes(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="Online,Offline">Online &amp; In-Person (Offline)</option>
                          <option value="Offline">In-Person (Offline) Only</option>
                          <option value="Online">Telehealth (Online) Only</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Medical Qualifications / Degrees
                        </label>
                        <input
                          type="text"
                          value={profileQualifications}
                          onChange={(e) => setProfileQualifications(e.target.value)}
                          placeholder="e.g., MD, DM Cardiology, FACC"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Spoken Languages
                        </label>
                        <input
                          type="text"
                          value={profileLanguages}
                          onChange={(e) => setProfileLanguages(e.target.value)}
                          placeholder="e.g., English, Hindi, Kannada"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Years of Experience
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={65}
                          value={profileExp}
                          onChange={(e) => setProfileExp(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Consultation Fee ($)
                        </label>
                        <input
                          type="number"
                          min={10}
                          max={5000}
                          value={profileFee}
                          onChange={(e) => setProfileFee(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Clinical Bio &amp; Patient Care Summary
                        </label>
                        <textarea
                          rows={3}
                          value={profileBio}
                          onChange={(e) => setProfileBio(e.target.value)}
                          placeholder="Describe your clinical focus, procedures, and patient care approach..."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="mt-6 flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#04395E] to-[#0D9488] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-all hover:brightness-110 disabled:opacity-50"
                      >
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                        Save Doctor Profile Changes
                      </button>
                    </div>
                  </div>
                </form>

                  {/* Password Change via Gmail Link */}
                  <div className="rounded-2xl border border-[#CBE6F5] bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#183247] dark:text-white">
                          <KeyRound className="h-4 w-4 text-[#075B8E] dark:text-sky-400" />
                          Account Security &amp; Password Reset via Gmail Link
                        </h3>
                        <p className="mt-1 text-xs text-[#4E6980] dark:text-slate-400">
                          Generate a secure single-use password reset link addressed to{' '}
                          <span className="font-semibold text-[#183247] dark:text-slate-200">
                            {overview.doctor.email}
                          </span>{' '}
                          in Gmail.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={passwordLinkLoading}
                        onClick={handleRequestPasswordLink}
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:brightness-105 whitespace-nowrap shrink-0 disabled:opacity-60"
                      >
                        {passwordLinkLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Mail className="h-3.5 w-3.5" />
                        )}
                        {passwordLinkLoading ? 'Generating Link...' : 'Generate Gmail Password Link'}
                      </button>
                    </div>
                    {passwordLinkInfo && (
                      <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/70 p-4 space-y-2.5 text-xs dark:border-teal-800 dark:bg-teal-950/40">
                        <div className="font-semibold text-teal-900 dark:text-teal-200">
                          Gmail Verification Link Ready · Expires {passwordLinkInfo.expiresAt.slice(0, 16).replace('T', ' ')}
                        </div>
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

              {activeTab === 'notifications' && (
                <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">Doctor Notifications</h2>
                    <button
                      type="button"
                      onClick={() => roleHospitalApi.markNotificationsRead().then(fetchOverview)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Mark All Read
                    </button>
                  </div>
                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.notifications.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">No notifications yet.</p>
                    ) : (
                      overview.notifications.map((n) => (
                        <div key={n.notification_id} className="py-3.5 text-xs">
                          <div className="flex justify-between gap-2">
                            <span
                              className={`font-semibold ${
                                n.severity === 'Emergency'
                                  ? 'text-red-700 dark:text-red-400'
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
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Complete Consultation Modal */}
      {completeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCompleteSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Complete Appointment · {completeTarget.patient_name}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Diagnosis</label>
              <input
                type="text"
                required
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                placeholder="Clinical diagnosis"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Prescription</label>
              <input
                type="text"
                value={prescription}
                onChange={(e) => setPrescription(e.target.value)}
                placeholder="Medication & follow-up instructions"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Consultation Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompleteTarget(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-xs font-semibold text-white hover:from-sky-700 hover:to-teal-700 disabled:opacity-50"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Mark Completed
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleRescheduleSubmit}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Reschedule · {rescheduleTarget.patient_name}
              </h3>
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">New Date</label>
              <input
                type="date"
                required
                min={getLocalTodayDateString()}
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Available Open Time Slots
                </label>
                {reschedSlotsLoading && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-sky-600 dark:text-sky-400">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Checking live slots...
                  </span>
                )}
              </div>

              {!reschedDayAvailable ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                  <span>Physician is off duty or date is in the past ({rescheduleDate}).</span>
                  <button
                    type="button"
                    onClick={() => setRescheduleDate(getLocalTomorrowDateString())}
                    className="rounded-md bg-amber-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    Jump to Tomorrow
                  </button>
                </div>
              ) : reschedSlots.every((s) => !s.available) && reschedSlots.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                  <span>No open slots left on {rescheduleDate}.</span>
                  <button
                    type="button"
                    onClick={() => setRescheduleDate(getLocalTomorrowDateString())}
                    className="rounded-md bg-amber-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    Jump to Tomorrow →
                  </button>
                </div>
              ) : null}

              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {reschedSlots.map((slot) => {
                  const selected = rescheduleSlot === slot.time;
                  return (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => setRescheduleSlot(slot.time)}
                      className={`rounded-lg border px-2 py-2 text-center font-mono text-xs font-semibold tabular-nums transition-colors ${
                        !slot.available
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-600'
                          : selected
                            ? 'border-sky-600 bg-gradient-to-r from-sky-600 to-teal-600 text-white shadow-xs'
                            : 'border-teal-200 bg-teal-50/70 text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300'
                      }`}
                    >
                      <div>{slot.time}</div>
                      <div className="mt-0.5 font-sans text-[10px] font-normal">
                        {slot.available ? 'Open' : slot.reason || 'Booked'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={busy || !rescheduleSlot}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                Save New Slot
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCancelSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Cancel Appointment ({cancelTarget.appointment_id})
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Reason for Cancellation (Required)
              </label>
              <input
                type="text"
                required
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Keep
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Confirm Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Emergency Triage Verification Modal */}
      {triageTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleTriageSubmit}
            className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-xl space-y-4 dark:border-red-800/70 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
              <Siren className="h-5 w-5" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Verify Triage · {triageTarget.emergency_id}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Patient: <span className="font-semibold text-slate-900 dark:text-white">{triageTarget.patient_name}</span> ·{' '}
              {triageTarget.symptoms}
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Clinical Status</label>
              <select
                value={triageStatus}
                onChange={(e) =>
                  setTriageStatus(
                    e.target.value as 'Pending Triage' | 'In Treatment' | 'Stabilized' | 'Resolved'
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="In Treatment">In Treatment (Verify Triage)</option>
                <option value="Stabilized">Stabilized</option>
                <option value="Resolved">Resolved</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Treatment Stage</label>
              <input
                type="text"
                value={treatmentStage}
                onChange={(e) => setTreatmentStage(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Clinical Triage Notes</label>
              <textarea
                rows={2}
                value={triageNotes}
                onChange={(e) => setTriageNotes(e.target.value)}
                placeholder="Vitals, clinical assessment, and triage actions..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTriageTarget(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Save Triage Decision
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
