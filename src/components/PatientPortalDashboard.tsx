import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  HeartHandshake,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Pencil,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Siren,
  Sparkles,
  Star,
  Stethoscope,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useRoleAuth } from '../context/RoleAuthContext';
import { downloadAuthenticatedPdf, roleHospitalApi } from '../lib/roleApi';
import type {
  AppointmentPaymentItem,
  BankPaymentConfig,
  FamilyDoctorRequestItem,
  FamilyMemberItem,
  HealthAssessmentItem,
  PatientOverviewResponse,
  RoleAppointmentItem,
  RoleDoctorItem,
  SlotStatus,
} from '../types/roleHospital';
import { CriticalSymptomAiPanel } from './CriticalSymptomAiPanel';
import { LifePulseLogo } from './LifePulseLogo';
import { QrPaymentModal, type QrPaymentModalTarget } from './QrPaymentModal';
import { ThemeToggle } from './ThemeToggle';
const lifepulseOceanBackdrop = '/src/assets/images/doctors_discussing_backdrop_1798652037983.jpg';

type PatientTab =
  | 'overview'
  | 'doctors'
  | 'book'
  | 'appointments'
  | 'queue_tracker'
  | 'ai_assistant'
  | 'emergency'
  | 'records'
  | 'wellness'
  | 'notifications'
  | 'profile';

interface PatientPortalDashboardProps {
  onNotify: (kind: 'info' | 'error' | 'success', text: string) => void;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTomorrowDateString(): string {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const PatientPortalDashboard: React.FC<PatientPortalDashboardProps> = ({ onNotify }) => {
  const { sessionUser, consumeInitialOverview, logout } = useRoleAuth();

  const initialOverviewRef = useRef<PatientOverviewResponse | null>(undefined as never);
  if (initialOverviewRef.current === undefined) {
    initialOverviewRef.current = consumeInitialOverview<PatientOverviewResponse>('patient');
  }

  const [activeTab, setActiveTab] = useState<PatientTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [overview, setOverview] = useState<PatientOverviewResponse | null>(
    () => initialOverviewRef.current
  );
  const [loading, setLoading] = useState(() => !initialOverviewRef.current);
  const [busyAction, setBusyAction] = useState(false);

  // Doctor filter
  const [deptFilter, setDeptFilter] = useState('ALL');

  // Booking state
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [selectedDate, setSelectedDate] = useState(getTodayDateString());
  const [consultationMode, setConsultationMode] = useState<'Offline' | 'Online'>('Offline');
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [isDayAvailable, setIsDayAvailable] = useState(true);
  const [slotList, setSlotList] = useState<SlotStatus[]>([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [bookingConfirmation, setBookingConfirmation] = useState<{
    appointment_id: string;
    queue_number: string;
    estimated_wait_minutes: number;
    doctor_name: string;
    date: string;
    slot: string;
  } | null>(null);

  // Live Queue Tracker state
  const [liveQueueItems, setLiveQueueItems] = useState<
    Array<{
      appointment_id: string;
      queue_number: string;
      appointment_date: string;
      time_slot: string;
      status: string;
      queue_stage: string;
      consultation_mode: string;
      delay_minutes: number;
      delay_reason: string;
      doctor_name: string;
      department_name: string;
      current_token_serving: string | null;
      patients_ahead: number;
      estimated_wait_minutes: number;
    }>
  >([]);
  const [liveQueueLoading, setLiveQueueLoading] = useState(false);
  const [liveQueueRefreshed, setLiveQueueRefreshed] = useState('');

  // Verified Review Modal state
  const [reviewTargetAppt, setReviewTargetAppt] = useState<RoleAppointmentItem | null>(null);
  const [reviewOverall, setReviewOverall] = useState(5);
  const [reviewDoctorRating, setReviewDoctorRating] = useState(5);
  const [reviewWaitRating, setReviewWaitRating] = useState(4);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewAnonymous, setReviewAnonymous] = useState(false);
  const [reviewedApptIds, setReviewedApptIds] = useState<Set<string>>(() => new Set());

  // Wellness, Caregivers & Health Camps state
  const [assessments, setAssessments] = useState<HealthAssessmentItem[]>([]);
  const [hraSleep, setHraSleep] = useState(7);
  const [hraExercise, setHraExercise] = useState(120);
  const [hraHydration, setHraHydration] = useState(2);
  const [hraDiet, setHraDiet] = useState(4);
  const [hraStress, setHraStress] = useState(3);
  const [hraSmoking, setHraSmoking] = useState<'Never' | 'Former' | 'Current'>('Never');
  const [hraCheckup, setHraCheckup] = useState(true);

  // QR Code Payment state
  const [payments, setPayments] = useState<AppointmentPaymentItem[]>([]);
  const [bankConfig, setBankConfig] = useState<BankPaymentConfig | null>(null);
  const [paymentModalTarget, setPaymentModalTarget] = useState<QrPaymentModalTarget | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Family Details, Healthcare & Family Doctor Request state
  const [familyMembers, setFamilyMembers] = useState<FamilyMemberItem[]>([]);
  const [familyDoctorRequests, setFamilyDoctorRequests] = useState<FamilyDoctorRequestItem[]>([]);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [famName, setFamName] = useState('');
  const [famRelationship, setFamRelationship] = useState('Spouse');
  const [famAge, setFamAge] = useState(32);
  const [famGender, setFamGender] = useState('Female');
  const [famBloodGroup, setFamBloodGroup] = useState('O+');
  const [famPhone, setFamPhone] = useState('');
  const [famConditions, setFamConditions] = useState('');
  const [famAllergies, setFamAllergies] = useState('');

  const [reqDoctorId, setReqDoctorId] = useState('');
  const [reqDoctorNote, setReqDoctorNote] = useState('');

  const [famBookDoctorId, setFamBookDoctorId] = useState('');
  const [famBookMemberId, setFamBookMemberId] = useState('');
  const [famBookDate, setFamBookDate] = useState(getTodayDateString());
  const [famBookSlots, setFamBookSlots] = useState<SlotStatus[]>([]);
  const [famBookSlotsLoading, setFamBookSlotsLoading] = useState(false);
  const [famBookDayAvailable, setFamBookDayAvailable] = useState(true);
  const [famBookSlot, setFamBookSlot] = useState('');
  const [famBookMode, setFamBookMode] = useState<'Offline' | 'Online'>('Offline');
  const [famBookSymptoms, setFamBookSymptoms] = useState('');

  const [eventRegistrations, setEventRegistrations] = useState<Array<Record<string, unknown>>>([]);

  // Emergency Modal/Form state
  const [emergencyModalOpen, setEmergencyModalOpen] = useState(false);
  const [emergencyPriority, setEmergencyPriority] = useState<'Critical' | 'Urgent'>('Critical');
  const [emergencyDeptId, setEmergencyDeptId] = useState('');
  const [emergencyDoctorId, setEmergencyDoctorId] = useState('');
  const [emergencySymptoms, setEmergencySymptoms] = useState('');

  // Cancel confirmation state
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('Schedule changed by patient');

  // Appointments Upcoming vs History filter
  const [apptViewFilter, setApptViewFilter] = useState<'upcoming' | 'history' | 'all'>('upcoming');

  // Profile management state
  const [profileFullName, setProfileFullName] = useState('');
  const [profileAge, setProfileAge] = useState(30);
  const [profileGender, setProfileGender] = useState<'Male' | 'Female' | 'Other'>('Female');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileBloodGroup, setProfileBloodGroup] = useState('O+');
  const [profileMedicalHistory, setProfileMedicalHistory] = useState('');
  const [profileHydrated, setProfileHydrated] = useState(false);

  // Account security (Gmail password reset link)
  const [passwordLinkLoading, setPasswordLinkLoading] = useState(false);
  const [passwordLinkInfo, setPasswordLinkInfo] = useState<{
    email: string;
    resetUrl: string;
    gmailLink: string;
    expiresAt: string;
  } | null>(null);

  const pendingSlotRef = useRef<string | null>(null);
  const pendingConsumedRef = useRef(false);

  const hydrateFromOverview = useCallback(
    (data: PatientOverviewResponse) => {
      if (!profileHydrated && data.patient) {
        setProfileFullName(data.patient.full_name || '');
        setProfileAge(Number(data.patient.age) || 30);
        setProfileGender(
          data.patient.gender === 'Male' || data.patient.gender === 'Other'
            ? data.patient.gender
            : 'Female'
        );
        setProfilePhone(data.patient.phone || '');
        setProfileBloodGroup(data.patient.blood_group || 'O+');
        setProfileMedicalHistory(data.patient.medical_history || '');
        setProfileHydrated(true);
      }

      if (!pendingConsumedRef.current) {
        pendingConsumedRef.current = true;
        try {
          const rawDraft = sessionStorage.getItem('lifepulse_pending_booking');
          if (rawDraft) {
            sessionStorage.removeItem('lifepulse_pending_booking');
            const parsed = JSON.parse(rawDraft) as {
              doctorId?: string;
              date?: string;
              slot?: string;
              symptoms?: string;
              mode?: 'Online' | 'Offline';
            };
            if (parsed.doctorId && data.doctors.some((d) => d.doctor_id === parsed.doctorId)) {
              setSelectedDoctorId(parsed.doctorId);
              if (parsed.date) setSelectedDate(parsed.date);
              if (parsed.slot) pendingSlotRef.current = parsed.slot;
              if (parsed.symptoms) setSymptoms(parsed.symptoms);
              if (parsed.mode === 'Online' || parsed.mode === 'Offline') setConsultationMode(parsed.mode);
              setActiveTab('book');
              return;
            }
          }
        } catch {
          // ignore malformed sessionStorage draft
        }
      }

      if (!selectedDoctorId && data.doctors.length > 0) {
        setSelectedDoctorId(data.doctors[0].doctor_id);
      }
    },
    [profileHydrated, selectedDoctorId]
  );

  const fetchOverview = useCallback(async () => {
    try {
      const data = await roleHospitalApi.getPatientOverview();
      setOverview(data);
      hydrateFromOverview(data);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load patient dashboard.');
    } finally {
      setLoading(false);
    }
  }, [hydrateFromOverview, onNotify]);

  useEffect(() => {
    if (initialOverviewRef.current) {
      hydrateFromOverview(initialOverviewRef.current);
      initialOverviewRef.current = null;
    } else {
      fetchOverview();
    }
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      roleHospitalApi
        .getPatientOverview()
        .then(setOverview)
        .catch(() => {});
    }, 10000);
    return () => clearInterval(timer);
  }, [fetchOverview, hydrateFromOverview]);

  const loadDoctorSlots = useCallback(async (doctorId: string, date: string) => {
    if (!doctorId || !date) return;
    setSlotsLoading(true);
    setSelectedSlot('');
    try {
      const res = await roleHospitalApi.getDoctorSlots(doctorId, date);
      setIsDayAvailable(res.isDayAvailable);
      setSlotList(res.slots);
      if (pendingSlotRef.current) {
        const match = res.slots.find((s) => s.time === pendingSlotRef.current && s.available);
        if (match) {
          setSelectedSlot(match.time);
        }
        pendingSlotRef.current = null;
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to fetch doctor time slots.');
    } finally {
      setSlotsLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    if (selectedDoctorId && selectedDate) {
      loadDoctorSlots(selectedDoctorId, selectedDate);
    }
  }, [selectedDoctorId, selectedDate, loadDoctorSlots]);

  const departments = useMemo(() => {
    if (!overview) return [];
    const seen = new Map<string, string>();
    for (const d of overview.doctors) {
      seen.set(d.department_id, d.department_name);
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [overview]);

  const filteredDoctors = useMemo(() => {
    if (!overview) return [];
    if (deptFilter === 'ALL') return overview.doctors;
    return overview.doctors.filter((d) => d.department_id === deptFilter);
  }, [overview, deptFilter]);

  const selectedDoctor: RoleDoctorItem | undefined = useMemo(
    () => overview?.doctors.find((d) => d.doctor_id === selectedDoctorId),
    [overview, selectedDoctorId]
  );

  const unreadNotifications = useMemo(
    () => (overview?.notifications ?? []).filter((n) => n.is_read === 0).length,
    [overview]
  );

  const activeEmergencies = useMemo(
    () => (overview?.emergencies ?? []).filter((e) => e.status !== 'Resolved'),
    [overview]
  );

  const loadLiveQueue = useCallback(async () => {
    setLiveQueueLoading(true);
    try {
      const res = await roleHospitalApi.getPatientLiveQueue();
      setLiveQueueItems(res.items);
      setLiveQueueRefreshed(res.refreshed_at);
    } catch {
      // ignore background error
    } finally {
      setLiveQueueLoading(false);
    }
  }, []);

  const loadWellnessAndCaregivers = useCallback(async () => {
    const [assRes, famRes, payRes, evtRes] = await Promise.allSettled([
      roleHospitalApi.getPatientAssessments(),
      roleHospitalApi.getPatientFamily(),
      roleHospitalApi.getPatientPayments(),
      roleHospitalApi.getPatientEventRegistrations(),
    ]);
    if (assRes.status === 'fulfilled') {
      setAssessments(assRes.value.items);
    }
    if (famRes.status === 'fulfilled') {
      setFamilyMembers(famRes.value.members || []);
      setFamilyDoctorRequests(famRes.value.requests || []);
    } else {
      onNotify(
        'error',
        famRes.reason instanceof Error
          ? famRes.reason.message
          : 'Unable to load family details right now.'
      );
    }
    if (payRes.status === 'fulfilled') {
      setPayments(payRes.value.payments || []);
      setBankConfig(payRes.value.bank_config || null);
    }
    if (evtRes.status === 'fulfilled') {
      setEventRegistrations(evtRes.value.registrations);
    }
  }, [onNotify]);

  const loadPayments = useCallback(async () => {
    try {
      const payRes = await roleHospitalApi.getPatientPayments();
      setPayments(payRes.payments || []);
      setBankConfig(payRes.bank_config || null);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  useEffect(() => {
    if (activeTab === 'queue_tracker') {
      void loadLiveQueue();
    } else if (activeTab === 'wellness') {
      void loadWellnessAndCaregivers();
    } else if (activeTab === 'appointments') {
      void loadPayments();
    }
  }, [activeTab, loadLiveQueue, loadWellnessAndCaregivers, loadPayments]);

  const acceptedFamilyDoctors = useMemo(
    () => familyDoctorRequests.filter((r) => r.status === 'Accepted'),
    [familyDoctorRequests]
  );

  useEffect(() => {
    if (acceptedFamilyDoctors.length > 0 && !acceptedFamilyDoctors.some((d) => d.doctor_id === famBookDoctorId)) {
      setFamBookDoctorId(acceptedFamilyDoctors[0].doctor_id);
    }
  }, [acceptedFamilyDoctors, famBookDoctorId]);

  useEffect(() => {
    if (familyMembers.length > 0 && !familyMembers.some((m) => m.member_id === famBookMemberId)) {
      setFamBookMemberId(familyMembers[0].member_id);
    }
  }, [familyMembers, famBookMemberId]);

  useEffect(() => {
    if (activeTab !== 'wellness' || !famBookDoctorId || !famBookDate) return;
    let active = true;
    setFamBookSlotsLoading(true);
    setFamBookSlot('');
    roleHospitalApi
      .getPublicDoctorSlots(famBookDoctorId, famBookDate)
      .then((res) => {
        if (!active) return;
        setFamBookDayAvailable(res.isDayAvailable);
        setFamBookSlots(res.slots || []);
      })
      .catch(() => {
        if (!active) return;
        setFamBookSlots([]);
      })
      .finally(() => {
        if (active) setFamBookSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, famBookDoctorId, famBookDate]);

  const paymentByAppointmentId = useMemo(() => {
    const map = new Map<string, AppointmentPaymentItem>();
    for (const p of payments) map.set(p.appointment_id, p);
    return map;
  }, [payments]);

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

  async function handleBookAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDoctorId || !selectedDate || !selectedSlot) {
      onNotify('error', 'Please select a doctor, date, and an available time slot.');
      return;
    }
    setBusyAction(true);
    try {
      const feeFromDoc = overview?.doctors.find((d) => d.doctor_id === selectedDoctorId)?.consultation_fee ?? 0;
      const bookedDate = selectedDate;
      const bookedSlot = selectedSlot;
      const res = await roleHospitalApi.bookPatientAppointment({
        doctor_id: selectedDoctorId,
        appointment_date: bookedDate,
        time_slot: bookedSlot,
        symptoms: symptoms.trim() || 'Routine clinical consultation',
        consultation_mode: consultationMode,
      });
      setBookingConfirmation({
        ...res,
        date: bookedDate,
        slot: bookedSlot,
      });
      setSymptoms('');
      setSelectedSlot('');
      onNotify('success', `Appointment confirmed (${res.appointment_id} · Queue ${res.queue_number}). Please complete QR Code payment.`);
      setPaymentModalTarget({
        appointment_id: res.appointment_id,
        doctor_name: res.doctor_name,
        appointment_date: bookedDate,
        time_slot: bookedSlot,
        queue_number: res.queue_number,
        amount: Number(res.consultation_fee ?? feeFromDoc),
        payment_status: 'Pending Payment',
      });
      await Promise.all([fetchOverview(), loadDoctorSlots(selectedDoctorId, bookedDate), loadPayments()]);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to book slot.');
      await loadDoctorSlots(selectedDoctorId, selectedDate);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewTargetAppt) return;
    if (reviewComment.trim().length < 5) {
      onNotify('error', 'Please enter at least 5 characters for your experience review.');
      return;
    }
    setBusyAction(true);
    try {
      await roleHospitalApi.submitVerifiedReview({
        appointment_id: reviewTargetAppt.appointment_id,
        overall_rating: reviewOverall,
        doctor_rating: reviewDoctorRating,
        wait_rating: reviewWaitRating,
        comment: reviewComment.trim(),
        is_anonymous: reviewAnonymous,
      });
      setReviewedApptIds((prev) => new Set(prev).add(reviewTargetAppt.appointment_id));
      onNotify('success', `Thank you! Verified review submitted for ${reviewTargetAppt.doctor_name}.`);
      setReviewTargetAppt(null);
      setReviewComment('');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSaveAssessment(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction(true);
    try {
      const res = await roleHospitalApi.savePatientAssessment({
        sleep_hours: hraSleep,
        exercise_minutes_week: hraExercise,
        hydration_liters: hraHydration,
        balanced_diet_score: hraDiet,
        stress_score: hraStress,
        smoking_status: hraSmoking,
        preventive_checkup_recent: hraCheckup,
      });
      onNotify('success', `Wellness assessment saved (${res.wellness_score}/100 · ${res.risk_band}).`);
      await loadWellnessAndCaregivers();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save wellness assessment.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteAssessment(id: string) {
    try {
      await roleHospitalApi.deletePatientAssessment(id);
      onNotify('info', 'Assessment entry deleted.');
      await loadWellnessAndCaregivers();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete entry.');
    }
  }

  function resetFamilyMemberForm() {
    setEditingMemberId(null);
    setFamName('');
    setFamRelationship('Spouse');
    setFamAge(32);
    setFamGender('Female');
    setFamBloodGroup('O+');
    setFamPhone('');
    setFamConditions('');
    setFamAllergies('');
  }

  async function handleSaveFamilyMember(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction(true);
    try {
      const payload = {
        full_name: famName.trim(),
        relationship: famRelationship.trim(),
        age: Number(famAge),
        gender: famGender,
        blood_group: famBloodGroup.trim(),
        phone: famPhone.trim(),
        health_conditions: famConditions.trim(),
        allergies: famAllergies.trim(),
      };
      if (editingMemberId) {
        const res = await roleHospitalApi.updateFamilyMember(editingMemberId, payload);
        if (res.member) {
          setFamilyMembers((prev) =>
            prev.map((m) => (m.member_id === res.member.member_id ? res.member : m))
          );
        }
        onNotify('success', `Updated family member profile for ${payload.full_name}.`);
      } else {
        const res = await roleHospitalApi.addFamilyMember(payload);
        if (res.member) {
          setFamilyMembers((prev) => [
            res.member,
            ...prev.filter((m) => m.member_id !== res.member.member_id),
          ]);
        }
        onNotify('success', `Added ${payload.full_name} to Family Details & Healthcare.`);
      }
      resetFamilyMemberForm();
      await loadWellnessAndCaregivers();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save family member details.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteFamilyMember(memberId: string, name: string) {
    setBusyAction(true);
    try {
      await roleHospitalApi.deleteFamilyMember(memberId);
      setFamilyMembers((prev) => prev.filter((m) => m.member_id !== memberId));
      onNotify('info', `Removed ${name} from family records.`);
      await loadWellnessAndCaregivers();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to remove family member.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSendFamilyDoctorRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!reqDoctorId) {
      onNotify('error', 'Please select a doctor to send your Family Doctor request.');
      return;
    }
    setBusyAction(true);
    try {
      await roleHospitalApi.sendFamilyDoctorRequest({
        doctor_id: reqDoctorId,
        patient_note: reqDoctorNote.trim(),
      });
      setReqDoctorNote('');
      onNotify('success', 'Family Doctor request sent. You will be notified when the doctor responds.');
      await loadWellnessAndCaregivers();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to send Family Doctor request.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleBookFamilyAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (!famBookMemberId || !famBookDoctorId || !famBookDate || !famBookSlot) {
      onNotify('error', 'Please choose a family member, accepted family doctor, date, and available time slot.');
      return;
    }
    setBusyAction(true);
    try {
      const res = await roleHospitalApi.bookFamilyAppointment({
        member_id: famBookMemberId,
        doctor_id: famBookDoctorId,
        appointment_date: famBookDate,
        time_slot: famBookSlot,
        consultation_mode: famBookMode,
        symptoms: famBookSymptoms.trim(),
      });
      setFamBookSymptoms('');
      setFamBookSlot('');
      onNotify(
        'success',
        `Appointment booked for ${res.family_member_name} (${res.appointment_id}). Please complete QR Code payment.`
      );
      setPaymentModalTarget({
        appointment_id: res.appointment_id,
        doctor_name: res.doctor_name,
        appointment_date: famBookDate,
        time_slot: famBookSlot,
        queue_number: res.queue_number,
        amount: Number(res.consultation_fee || 0),
        family_member_name: res.family_member_name,
        payment_status: 'Pending Payment',
      });
      await Promise.all([fetchOverview(), loadWellnessAndCaregivers()]);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to book family member appointment.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTargetId) return;
    setBusyAction(true);
    try {
      await roleHospitalApi.cancelPatientAppointment(cancelTargetId, cancelReason.trim());
      setCancelTargetId(null);
      onNotify('success', 'Appointment cancelled and time slot released.');
      await fetchOverview();
      if (selectedDoctorId && selectedDate) {
        await loadDoctorSlots(selectedDoctorId, selectedDate);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to cancel appointment.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleEmergencySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!emergencySymptoms.trim()) {
      onNotify('error', 'Please describe urgent symptoms for clinical triage.');
      return;
    }
    setBusyAction(true);
    try {
      const res = await roleHospitalApi.submitPatientEmergency({
        symptoms: emergencySymptoms.trim(),
        priority_level: emergencyPriority,
        department_id: emergencyDeptId || undefined,
        doctor_id: emergencyDoctorId || undefined,
      });
      setEmergencySymptoms('');
      setEmergencyModalOpen(false);
      setActiveTab('appointments');
      onNotify(
        'success',
        `Emergency request ${res.emergency_id} submitted (${res.status}). Assigned to ${res.doctor_name}.`
      );
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Emergency submission failed.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleMarkNotificationsRead() {
    try {
      await roleHospitalApi.markNotificationsRead();
      await fetchOverview();
    } catch {
      // ignore silently
    }
  }

  function handleAiSelectDoctorSlot(
    doctorId: string,
    date: string,
    slot: string,
    symptomsText: string
  ) {
    if (slot) {
      pendingSlotRef.current = slot;
    }
    setSelectedDoctorId(doctorId);
    if (date) setSelectedDate(date);
    if (symptomsText) setSymptoms(symptomsText);
    setActiveTab('book');
  }

  function handleAiTriggerEmergency(symptomsText: string, departmentId?: string) {
    if (symptomsText) setEmergencySymptoms(symptomsText);
    if (departmentId) setEmergencyDeptId(departmentId);
    setEmergencyPriority('Critical');
    setEmergencyModalOpen(true);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction(true);
    try {
      await roleHospitalApi.updatePatientProfile({
        full_name: profileFullName.trim(),
        age: Number(profileAge),
        gender: profileGender,
        phone: profilePhone.trim(),
        blood_group: profileBloodGroup,
        medical_history: profileMedicalHistory.trim(),
      });
      onNotify('success', 'Your patient profile and medical history have been updated.');
      setProfileHydrated(false);
      await fetchOverview();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update patient profile.');
    } finally {
      setBusyAction(false);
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

  const upcomingAppointments = useMemo(
    () =>
      (overview?.appointments ?? []).filter(
        (a) => a.status === 'Pending' || a.status === 'Confirmed'
      ),
    [overview]
  );

  const historyAppointments = useMemo(
    () =>
      (overview?.appointments ?? []).filter(
        (a) => a.status === 'Completed' || a.status === 'Cancelled'
      ),
    [overview]
  );

  const displayedAppointments = useMemo(() => {
    if (!overview) return [];
    if (apptViewFilter === 'upcoming') return upcomingAppointments;
    if (apptViewFilter === 'history') return historyAppointments;
    return overview.appointments;
  }, [overview, apptViewFilter, upcomingAppointments, historyAppointments]);

  const navItems: Array<{
    id: PatientTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'overview', label: 'Patient Overview', icon: LayoutDashboard },
    { id: 'doctors', label: 'Available Doctors', icon: Stethoscope },
    { id: 'book', label: 'Book Appointment', icon: CalendarPlus },
    {
      id: 'appointments',
      label: 'My Appointments',
      icon: CalendarCheck2,
      count: upcomingAppointments.length,
    },
    { id: 'queue_tracker', label: 'Live Queue Tracker', icon: ListOrdered },
    { id: 'ai_assistant', label: 'AI Health Assistant', icon: Sparkles },
    {
      id: 'emergency',
      label: 'Emergency Request',
      icon: Siren,
      count: activeEmergencies.length,
    },
    { id: 'records', label: 'Medical Records', icon: FileText },
    { id: 'wellness', label: 'Family Details & Healthcare', icon: HeartHandshake },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      count: unreadNotifications,
    },
    { id: 'profile', label: 'Profile Settings', icon: UserCog },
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

      {/* Patient Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-72 max-w-[85vw] shrink-0 flex-col overflow-hidden bg-gradient-to-b from-[#04395E] via-[#075B8E] to-[#0D9488] text-white shadow-2xl transition-transform duration-300 ease-out lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:w-72 lg:translate-x-0 lg:shadow-none ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/15 px-4">
          <LifePulseLogo size="sm" inverted showTagline tagline="Patient Portal" />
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
            <UserCheck className="h-3.5 w-3.5" />
            Patient Portal
          </div>
          <div className="mt-0.5 truncate text-sm font-bold text-white">
            {overview?.patient.full_name || sessionUser?.fullName}
          </div>
          <div className="truncate font-mono text-xs text-[#D5ECF7]/90">
            {overview?.patient.patient_id || sessionUser?.patientId}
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
                    ? 'bg-white text-[#04395E] font-bold shadow-sm'
                    : 'text-[#E8F4FC]/95 hover:bg-white/15 hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
                      item.id === 'emergency'
                        ? 'bg-red-600 text-white'
                        : isActive
                          ? 'bg-[#E8F4FC] text-[#04395E]'
                          : 'bg-white/20 text-white'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-white/15 p-4 space-y-2">
          <div className="rounded-lg border border-red-400/50 bg-red-600/25 px-3 py-2 text-xs text-red-50">
            <div className="flex items-center gap-1.5 font-bold text-white">
              <Phone className="h-3.5 w-3.5 text-red-200" />
              24/7 Emergency Desk
            </div>
            <div className="mt-0.5 font-mono text-red-100">112 · 108</div>
          </div>
          <button
            type="button"
            onClick={() => setEmergencyModalOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-red-700"
          >
            <Siren className="h-4 w-4" />
            EMERGENCY CARE
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
          >
            <LogOut className="h-4 w-4 text-[#7EF0DF]" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#D5ECF7] bg-white/95 backdrop-blur-xs px-5 lg:px-8 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-[#D5ECF7] p-2 text-[#04395E] hover:bg-[#E8F4FC] lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="truncate">
              <div className="text-xs font-semibold text-[#0D9488] dark:text-sky-400">Patient Health Portal</div>
              <h1 className="font-display text-base font-bold text-[#04395E] truncate dark:text-white">{activeNav.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('ai_assistant')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-3 py-2 text-xs font-semibold text-[#04395E] hover:bg-[#D5ECF7] whitespace-nowrap dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200"
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI Assistant
            </button>
            <button
              type="button"
              onClick={() => setEmergencyModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
            >
              <Siren className="h-3.5 w-3.5" />
              EMERGENCY
            </button>
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => fetchOverview()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D5ECF7] px-3 py-2 text-xs font-medium text-[#04395E] hover:bg-[#E8F4FC] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-3 py-2 text-xs font-semibold text-[#075B8E] transition-colors hover:bg-[#D5ECF7] dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8">
          {loading || !overview ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <Loader2 className="mx-auto mb-2.5 h-5 w-5 animate-spin text-sky-600" />
              Loading your patient profile, doctors, and appointment slots...
            </div>
          ) : (
            <div className="space-y-6">
              {/* Active Emergency Banner */}
              {activeEmergencies.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-300 bg-red-50 px-5 py-4 dark:border-red-800/70 dark:bg-red-950/40">
                  <div className="flex items-start gap-3">
                    <Siren className="mt-0.5 h-5 w-5 text-red-700 shrink-0 dark:text-red-400" />
                    <div>
                      <div className="text-sm font-bold text-red-900 dark:text-red-200">
                        HIGH PRIORITY · Emergency Request Active ({activeEmergencies[0].status})
                      </div>
                      <p className="mt-0.5 text-xs text-red-800 dark:text-red-300">
                        Case {activeEmergencies[0].emergency_id} ({activeEmergencies[0].priority_level}) ·{' '}
                        {activeEmergencies[0].department_name} · Assigned Physician:{' '}
                        {activeEmergencies[0].doctor_name || 'On-Call Trauma Team'} ·{' '}
                        {activeEmergencies[0].triage_verified
                          ? 'Clinical triage verified.'
                          : 'Pending clinical triage verification.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('emergency')}
                    className="rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
                  >
                    View Emergency Status
                  </button>
                </div>
              )}

              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Welcome Visual Hero Banner */}
                  <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-[#CBE6F5] bg-white shadow-xs lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-col justify-between bg-gradient-to-r from-white via-[#F4FAFD] to-[#E8F6FC] p-6 lg:col-span-8 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800/80">
                      <div>
                        <p className="text-xs font-semibold text-[#0A6B61] dark:text-teal-400">
                          Patient ID {overview.patient.patient_id} · Blood Group {overview.patient.blood_group}
                        </p>
                        <h2 className="mt-1 font-display text-2xl font-bold text-[#183247] dark:text-white">
                          Welcome back, {overview.patient.full_name}
                        </h2>
                        <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-[#4E6980] dark:text-slate-400">
                          Manage consultations, inspect real-time doctor slots, consult the AI Health Assistant, or request immediate clinical emergency triage.
                        </p>
                      </div>
                      <div className="mt-5 flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          onClick={() => setActiveTab('book')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-all hover:from-[#064B76] hover:to-[#0FA393]"
                        >
                          <CalendarPlus className="h-4 w-4" />
                          Book Appointment
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('ai_assistant')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#12B8A6]/40 bg-[#DDF7EF] px-4 py-2.5 text-xs font-semibold text-[#0A6B61] transition-colors hover:bg-[#CBEFE4]"
                        >
                          <Sparkles className="h-4 w-4" />
                          AI Health Assistant
                        </button>
                        <button
                          type="button"
                          onClick={() => setEmergencyModalOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-red-700"
                        >
                          <Siren className="h-4 w-4" />
                          Trigger Emergency
                        </button>
                      </div>
                    </div>
                    <div className="relative min-h-[160px] lg:col-span-4">
                      <img
                        src="/src/assets/images/hospital_triage_reception_1797067687382.jpg"
                        alt="Hospital reception and patient care desk"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-[#E8F6FC]/40 via-transparent to-transparent" />
                    </div>
                  </div>

                  {/* 4 KPI Cards */}
                  <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Appointments</span>
                        <div className="rounded-lg bg-sky-50 p-1.5 text-sky-600 dark:bg-sky-900/40 dark:text-sky-400">
                          <CalendarCheck2 className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-white">
                        {overview.summary.total_appointments}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">All clinical bookings</div>
                    </div>
                    <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-sky-800/60 dark:bg-sky-950/30">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-sky-800 dark:text-sky-300">Upcoming Appointments</span>
                        <div className="rounded-lg bg-sky-100 p-1.5 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300">
                          <Clock className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-semibold text-sky-700 tabular-nums dark:text-sky-300">
                        {overview.summary.upcoming_appointments}
                      </div>
                      <div className="mt-1 text-xs text-sky-700 dark:text-sky-400">Pending or confirmed</div>
                    </div>
                    <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-teal-800/60 dark:bg-teal-950/30">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-teal-800 dark:text-teal-300">Completed Appointments</span>
                        <div className="rounded-lg bg-teal-100 p-1.5 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-2xl font-semibold text-teal-700 tabular-nums dark:text-teal-300">
                        {overview.summary.completed_appointments}
                      </div>
                      <div className="mt-1 text-xs text-teal-700 dark:text-teal-400">Consultations finished</div>
                    </div>
                    <div
                      className={`rounded-xl border p-4 shadow-xs transition-shadow hover:shadow-sm ${
                        activeEmergencies.length > 0
                          ? 'border-red-300 bg-red-50 dark:border-red-800/70 dark:bg-red-950/30'
                          : 'border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-medium ${
                            activeEmergencies.length > 0 ? 'text-red-800 dark:text-red-300' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          Emergency Status
                        </span>
                        <div
                          className={`rounded-lg p-1.5 ${
                            activeEmergencies.length > 0
                              ? 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          <Siren className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <div
                        className={`mt-2 text-lg font-bold ${
                          activeEmergencies.length > 0 ? 'text-red-700 dark:text-red-300' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {overview.summary.emergency_status}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {activeEmergencies.length > 0
                          ? 'HIGH PRIORITY active triage'
                          : 'No active emergency'}
                      </div>
                    </div>
                  </div>

                  {/* Quick Doctor Preview & Upcoming Queue */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                          Available Hospital Physicians
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('doctors')}
                          className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                        >
                          Browse All ({overview.doctors.length}) →
                        </button>
                      </div>
                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {overview.doctors.slice(0, 4).map((doc) => (
                          <div
                            key={doc.doctor_id}
                            className="flex flex-col justify-between rounded-xl border border-slate-200 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
                          >
                            <div className="flex items-center gap-3">
                              <img
                                src={doc.photo_url}
                                alt={doc.full_name}
                                referrerPolicy="no-referrer"
                                className="h-12 w-12 rounded-full object-cover object-top border border-sky-100 shrink-0 dark:border-slate-700"
                              />
                              <div className="min-w-0">
                                <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                  {doc.full_name}
                                </div>
                                <div className="truncate text-xs text-sky-700 dark:text-sky-400">{doc.specialty}</div>
                                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  {doc.department_name} · {doc.experience_years} yrs exp
                                </div>
                              </div>
                            </div>
                            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
                              <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                                ${doc.consultation_fee}
                              </span>
                              <span
                                className={`font-medium ${
                                  doc.status === 'Available'
                                    ? 'text-sky-700 dark:text-sky-400'
                                    : doc.status === 'Off Shift'
                                      ? 'text-slate-500 dark:text-slate-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {doc.status}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDoctorId(doc.doctor_id);
                                  setActiveTab('book');
                                }}
                                className="font-semibold text-sky-700 hover:underline dark:text-sky-400"
                              >
                                Book Slot
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">Recent Appointments</h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('appointments')}
                          className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                        >
                          Manage All →
                        </button>
                      </div>
                      <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                        {overview.appointments.length === 0 ? (
                          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                            No appointments booked yet. Choose a physician to reserve your slot.
                          </p>
                        ) : (
                          overview.appointments.slice(0, 5).map((appt) => (
                            <div key={appt.appointment_id} className="py-3 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900 dark:text-white">{appt.doctor_name}</span>
                                <span
                                  className={`font-semibold ${
                                    appt.appointment_type === 'Emergency'
                                      ? 'text-red-700 dark:text-red-400'
                                      : appt.status === 'Confirmed'
                                        ? 'text-sky-700 dark:text-sky-400'
                                        : appt.status === 'Cancelled'
                                          ? 'text-slate-400'
                                          : 'text-sky-700 dark:text-sky-400'
                                  }`}
                                >
                                  {appt.appointment_type === 'Emergency'
                                    ? `HIGH PRIORITY · ${appt.status}`
                                    : appt.status}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center justify-between text-slate-500 tabular-nums dark:text-slate-400">
                                <span>
                                  {appt.appointment_date} · {appt.time_slot}
                                </span>
                                <span className="font-mono text-slate-700 dark:text-slate-300">
                                  Queue {appt.queue_number} ({appt.estimated_wait_minutes}m)
                                </span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'doctors' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Registered &amp; Available Doctors
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Inspect specialties, clinic addresses, experience, consultation fees, and live open slots before booking.
                      </p>
                    </div>
                    <select
                      value={deptFilter}
                      onChange={(e) => setDeptFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="ALL">All Departments ({overview.doctors.length})</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {filteredDoctors.map((doc) => (
                      <div
                        key={doc.doctor_id}
                        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div>
                          <div className="flex items-start gap-4">
                            <img
                              src={doc.photo_url}
                              alt={doc.full_name}
                              referrerPolicy="no-referrer"
                              className="h-16 w-16 rounded-full object-cover object-top border border-sky-100 shrink-0 dark:border-slate-700"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <h3 className="truncate text-base font-semibold text-slate-900 dark:text-white">
                                  {doc.full_name}
                                </h3>
                              </div>
                              <p className="text-xs font-medium text-sky-700 dark:text-sky-400">{doc.specialty}</p>
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {doc.department_name}
                                {doc.qualifications ? ` · ${doc.qualifications}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs tabular-nums dark:bg-slate-800/70">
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
                              <div className="text-slate-500 dark:text-slate-400">Status</div>
                              <div
                                className={`font-semibold ${
                                  doc.status === 'Available'
                                    ? 'text-sky-700 dark:text-sky-400'
                                    : doc.status === 'Off Shift'
                                      ? 'text-slate-500 dark:text-slate-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {doc.status}
                              </div>
                            </div>
                          </div>

                          {doc.address && (
                            <div className="mt-2.5 flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#12B8A6]" />
                              <span>{doc.address}</span>
                            </div>
                          )}

                          <div className="mt-3 text-xs">
                            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                              <span>Available Date: {doc.available_date || selectedDate}</span>
                              <span>{(doc.available_slots ?? []).length} open slots</span>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {(doc.available_slots ?? []).slice(0, 6).map((slot) => (
                                <button
                                  key={slot}
                                  type="button"
                                  onClick={() => {
                                    setSelectedDoctorId(doc.doctor_id);
                                    setSelectedDate(doc.available_date || getTodayDateString());
                                    setActiveTab('book');
                                  }}
                                  className="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 font-mono text-[11px] font-medium text-sky-800 hover:bg-sky-100 tabular-nums dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/60"
                                >
                                  {slot}
                                </button>
                              ))}
                              {(doc.available_slots ?? []).length === 0 && (
                                <span className="text-slate-400">No remaining slots today</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDoctorId(doc.doctor_id);
                            setActiveTab('book');
                          }}
                          className="mt-4 w-full rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:from-sky-700 hover:to-teal-700"
                        >
                          Select &amp; Book Appointment
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'book' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <form
                    onSubmit={handleBookAppointment}
                    className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Book Doctor Appointment Slot
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Booked, break, and off-duty time slots are automatically disabled to prevent double booking.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Select Physician
                        </label>
                        <select
                          value={selectedDoctorId}
                          onChange={(e) => setSelectedDoctorId(e.target.value)}
                          required
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {overview.doctors.map((doc) => (
                            <option key={doc.doctor_id} value={doc.doctor_id}>
                              {doc.full_name} — {doc.department_name} (${doc.consultation_fee})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Appointment Date
                        </label>
                        <input
                          type="date"
                          required
                          min={getTodayDateString()}
                          value={selectedDate}
                          onChange={(e) => setSelectedDate(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Available Appointment Time Slots
                        </label>
                        {slotsLoading && (
                          <span className="inline-flex items-center gap-1.5 text-xs text-sky-700 dark:text-sky-400">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Checking live slot availability...
                          </span>
                        )}
                      </div>

                      {!isDayAvailable ? (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                          <span>This physician is not scheduled for clinical duty on {selectedDate}. Please choose another date.</span>
                          <button
                            type="button"
                            onClick={() => setSelectedDate(getTomorrowDateString())}
                            className="rounded-md bg-amber-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
                          >
                            Check Tomorrow →
                          </button>
                        </div>
                      ) : (
                        <>
                          {slotList.length > 0 && slotList.every((s) => !s.available) && (
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                              <span>No open consultation slots remain on {selectedDate}.</span>
                              <button
                                type="button"
                                onClick={() => setSelectedDate(getTomorrowDateString())}
                                className="rounded-md bg-amber-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
                              >
                                View Tomorrow →
                              </button>
                            </div>
                          )}
                          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                            {slotList.map((slot) => {
                              const isSelected = selectedSlot === slot.time;
                              return (
                                <button
                                  key={slot.time}
                                  type="button"
                                  disabled={!slot.available}
                                  title={slot.available ? 'Available slot' : slot.reason || 'Unavailable'}
                                  onClick={() => setSelectedSlot(slot.time)}
                                  className={`rounded-lg border px-2.5 py-2 text-center font-mono text-xs font-semibold tabular-nums transition-colors ${
                                    !slot.available
                                      ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-600'
                                      : isSelected
                                        ? 'border-sky-600 bg-gradient-to-r from-sky-600 to-teal-600 text-white shadow-xs'
                                        : 'border-teal-200 bg-teal-50/70 text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300 dark:hover:bg-teal-900/50'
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
                        </>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Consultation Mode
                      </label>
                      <div className="mt-1.5 grid grid-cols-2 gap-2.5 sm:max-w-sm">
                        {(['Offline', 'Online'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setConsultationMode(m)}
                            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                              consultationMode === m
                                ? 'border-[#075B8E] bg-[#075B8E] text-white'
                                : 'border-[#D5ECF7] bg-[#EBF5FB] text-[#04395E] hover:bg-[#E8F4FC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {m === 'Offline' ? 'In-Clinic (Offline)' : 'Video Consult (Online)'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Symptoms / Visit Reason
                      </label>
                      <textarea
                        rows={3}
                        value={symptoms}
                        onChange={(e) => setSymptoms(e.target.value)}
                        placeholder="Describe symptoms or consultation purpose..."
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={busyAction || !selectedSlot}
                      className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#075B8E] to-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:brightness-105 disabled:opacity-50"
                    >
                      {busyAction ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CalendarCheck2 className="h-4 w-4" />
                      )}
                      {busyAction ? 'Confirming Slot...' : 'Confirm Appointment Booking'}
                    </button>
                  </form>

                  <div className="space-y-4 lg:col-span-4">
                    {selectedDoctor && (
                      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex items-center gap-3">
                          <img
                            src={selectedDoctor.photo_url}
                            alt={selectedDoctor.full_name}
                            referrerPolicy="no-referrer"
                            className="h-14 w-14 rounded-full object-cover object-top border border-sky-100 dark:border-slate-700"
                          />
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                              {selectedDoctor.full_name}
                            </h3>
                            <p className="text-xs text-sky-700 dark:text-sky-400">{selectedDoctor.specialty}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{selectedDoctor.department_name}</p>
                          </div>
                        </div>
                        <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs tabular-nums dark:border-slate-800">
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">Experience</span>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {selectedDoctor.experience_years} years
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">Consultation Fee</span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-white">
                              ${selectedDoctor.consultation_fee}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">Duty Status</span>
                            <span className="font-semibold text-sky-700 dark:text-sky-400">
                              {selectedDoctor.status}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500 dark:text-slate-400">Avg Consultation</span>
                            <span className="font-mono text-slate-800 dark:text-slate-200">
                              {selectedDoctor.avg_consult_minutes} min
                            </span>
                          </div>
                          {selectedDoctor.address && (
                            <div className="flex items-start gap-1.5 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#12B8A6]" />
                              <span>{selectedDoctor.address}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {bookingConfirmation && (
                      <div className="rounded-xl border border-sky-300 bg-sky-50 p-5 dark:border-sky-800/70 dark:bg-sky-950/40">
                        <div className="text-xs font-bold text-sky-900 dark:text-sky-300">
                          BOOKING CONFIRMED
                        </div>
                        <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                          {bookingConfirmation.doctor_name}
                        </p>
                        <div className="mt-3 space-y-1.5 text-xs text-sky-900 tabular-nums dark:text-sky-200">
                          <div className="flex justify-between">
                            <span>Appointment ID</span>
                            <span className="font-mono font-semibold">
                              {bookingConfirmation.appointment_id}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Queue Number</span>
                            <span className="font-mono font-semibold">
                              {bookingConfirmation.queue_number}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Date &amp; Slot</span>
                            <span className="font-mono">
                              {bookingConfirmation.date} · {bookingConfirmation.slot}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Estimated Wait</span>
                            <span className="font-mono font-semibold">
                              {bookingConfirmation.estimated_wait_minutes} min
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'appointments' && (
                <div className="rounded-xl border border-[#D5ECF7] bg-white overflow-hidden shadow-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8F6FC] px-5 py-4 dark:border-slate-800">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#183247] dark:text-white">
                        My Appointments &amp; Queue
                      </h2>
                      <p className="text-xs text-[#4E6980] dark:text-slate-400">
                        Switch between upcoming scheduled visits, completed history, and live queue wait times
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-lg border border-[#D5ECF7] bg-[#F4FAFD] p-1 text-xs dark:border-slate-700 dark:bg-slate-800">
                        {(
                          [
                            { id: 'upcoming', label: `Upcoming (${upcomingAppointments.length})` },
                            { id: 'history', label: `History (${historyAppointments.length})` },
                            { id: 'all', label: `All (${overview.appointments.length})` },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setApptViewFilter(opt.id)}
                            className={`rounded-md px-2.5 py-1 font-semibold transition-all ${
                              apptViewFilter === opt.id
                                ? 'bg-[#075B8E] text-white shadow-xs'
                                : 'text-[#4E6980] hover:text-[#183247] dark:text-slate-300 dark:hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('book')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:from-[#064B76] hover:to-[#0FA393]"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        New Booking
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#D5ECF7] bg-[#F4FAFD] text-[#4E6980] dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Appointment Identification</th>
                          <th className="px-4 py-3 font-semibold">Doctor &amp; Department</th>
                          <th className="px-4 py-3 font-semibold">Date &amp; Time</th>
                          <th className="px-4 py-3 font-semibold">Status &amp; Payment</th>
                          <th className="px-4 py-3 font-semibold">Queue Number</th>
                          <th className="px-4 py-3 font-semibold">Estimated Wait Time</th>
                          <th className="px-4 py-3 font-semibold text-right">Actions &amp; Documents</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8F6FC] dark:divide-slate-800">
                        {displayedAppointments.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-[#4E6980] dark:text-slate-400">
                              No appointments in this view.
                            </td>
                          </tr>
                        ) : (
                          displayedAppointments.map((appt) => {
                            const canCancel =
                              appt.status === 'Pending' || appt.status === 'Confirmed';
                            const pay = paymentByAppointmentId.get(appt.appointment_id);
                            const docFee = overview.doctors.find((d) => d.doctor_id === appt.doctor_id)?.consultation_fee ?? 0;
                            const rowBg =
                              appt.status === 'Completed'
                                ? 'bg-emerald-50/70 hover:bg-emerald-100/60 dark:bg-emerald-950/20'
                                : appt.status === 'Cancelled'
                                  ? 'bg-slate-100/75 hover:bg-slate-200/50 dark:bg-slate-800/40'
                                  : appt.status === 'Confirmed'
                                    ? 'bg-sky-50/60 hover:bg-sky-100/50 dark:bg-sky-950/20'
                                    : 'bg-amber-50/60 hover:bg-amber-100/50 dark:bg-amber-950/20';
                            return (
                              <tr key={appt.appointment_id} className={rowBg}>
                                <td className="px-4 py-3 font-mono font-semibold text-[#183247] tabular-nums dark:text-white">
                                  <div>{appt.appointment_id}</div>
                                  {appt.family_member_name && (
                                    <div className="mt-0.5 font-sans text-[11px] font-semibold text-[#0D9488]">
                                      For Family Member: {appt.family_member_name} ({appt.family_relationship || 'Family'})
                                    </div>
                                  )}
                                  {appt.appointment_type === 'Emergency' && (
                                    <div className="mt-0.5 font-sans text-[11px] font-bold text-red-700">
                                      HIGH PRIORITY · Emergency
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-[#183247] dark:text-slate-100">{appt.doctor_name}</div>
                                  <div className="text-[11px] text-[#4E6980] dark:text-slate-400">{appt.department_name}</div>
                                </td>
                                <td className="px-4 py-3 font-mono text-[#183247] tabular-nums dark:text-slate-200">
                                  {appt.appointment_date} · {appt.time_slot}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                                        appt.status === 'Confirmed'
                                          ? 'border-sky-300 bg-sky-100 text-sky-900'
                                          : appt.status === 'Completed'
                                            ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                                            : appt.status === 'Cancelled'
                                              ? 'border-rose-300 bg-rose-100 text-rose-800'
                                              : 'border-amber-300 bg-amber-100 text-amber-900'
                                      }`}
                                    >
                                      {appt.status}
                                    </span>
                                    <span
                                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                                        pay?.payment_status === 'Paid'
                                          ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
                                          : 'border-amber-300 bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      {pay?.payment_status === 'Paid' ? 'Paid (QR Code)' : 'Pending Payment'}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-4 py-3 font-mono font-semibold text-[#183247] tabular-nums dark:text-white">
                                  {appt.queue_number || '—'}
                                </td>
                                <td className="px-4 py-3 font-mono text-[#4E6980] tabular-nums dark:text-slate-400">
                                  {appt.status === 'Completed' || appt.status === 'Cancelled'
                                    ? '—'
                                    : `${appt.estimated_wait_minutes} minutes`}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <div className="inline-flex flex-wrap justify-end gap-1.5">
                                    {appt.status !== 'Cancelled' && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPaymentModalTarget({
                                            appointment_id: appt.appointment_id,
                                            doctor_name: appt.doctor_name || 'Assigned Doctor',
                                            appointment_date: appt.appointment_date,
                                            time_slot: appt.time_slot,
                                            queue_number: appt.queue_number,
                                            amount: Number(pay?.amount ?? docFee),
                                            family_member_name: appt.family_member_name,
                                            payment_status: pay?.payment_status === 'Paid' ? 'Paid' : 'Pending Payment',
                                            transaction_ref: pay?.transaction_ref,
                                          })
                                        }
                                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                                          pay?.payment_status === 'Paid'
                                            ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                            : 'bg-[#0D9488] text-white hover:bg-[#0B7F75]'
                                        }`}
                                      >
                                        <QrCode className="h-3.5 w-3.5" />
                                        {pay?.payment_status === 'Paid' ? 'Payment Details' : 'Pay via QR Code'}
                                      </button>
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
                                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBE6F5] bg-white px-2.5 py-1 text-xs font-semibold text-[#075B8E] hover:bg-[#EBF5FB]"
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                      Receipt PDF
                                    </button>
                                    {canCancel ? (
                                      <button
                                        type="button"
                                        onClick={() => setCancelTargetId(appt.appointment_id)}
                                        className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                                      >
                                        Cancel
                                      </button>
                                    ) : appt.status === 'Completed' && !reviewedApptIds.has(appt.appointment_id) ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReviewTargetAppt(appt);
                                          setReviewOverall(5);
                                          setReviewDoctorRating(5);
                                          setReviewWaitRating(4);
                                          setReviewComment('');
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg border border-[#CBE6F5] bg-[#E8F4FC] px-2.5 py-1 text-xs font-semibold text-[#04395E] hover:bg-[#D5ECF7]"
                                      >
                                        <Star className="h-3 w-3" />
                                        Write Review
                                      </button>
                                    ) : null}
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
              )}

              {activeTab === 'queue_tracker' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D5ECF7] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#04395E] dark:text-white">
                        Live Appointment &amp; Consultation Queue Tracker
                      </h2>
                      <p className="text-xs text-[#064B76] dark:text-slate-400">
                        Real-time consultation token progress, active waiting count, and physician delay notices.
                        {liveQueueRefreshed ? ` · Updated ${liveQueueRefreshed.slice(11, 19)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadLiveQueue()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#D5ECF7] bg-[#EBF5FB] px-3.5 py-2 text-xs font-semibold text-[#075B8E] hover:bg-[#E8F4FC] dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
                    >
                      {liveQueueLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      Refresh Live Queue
                    </button>
                  </div>

                  {liveQueueItems.length === 0 ? (
                    <div className="rounded-2xl border border-[#D5ECF7] bg-white p-8 text-center text-xs text-[#064B76] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                      You have no active queued appointments today. Book a slot to receive a live consultation token.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {liveQueueItems.map((item) => {
                        const stages = ['Booked', 'Checked In', 'In Consultation', 'Completed'];
                        const activeIdx = Math.max(
                          0,
                          stages.findIndex((s) => s.toLowerCase() === (item.queue_stage || 'Booked').toLowerCase())
                        );
                        return (
                          <div key={item.appointment_id} className="rounded-2xl border border-[#D5ECF7] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="text-xs font-semibold text-[#0D9488] dark:text-sky-400">
                                  {item.department_name} · {item.consultation_mode || 'Offline'}
                                </div>
                                <h3 className="font-display text-base font-bold text-[#04395E] dark:text-white">
                                  {item.doctor_name}
                                </h3>
                                <div className="mt-0.5 font-mono text-xs text-slate-500">
                                  {item.appointment_date} · {item.time_slot}
                                </div>
                              </div>
                              <div className="rounded-xl border border-[#CBE6F5] bg-[#E8F4FC] px-3 py-1.5 text-center dark:border-slate-700 dark:bg-red-950/40">
                                <div className="text-[10px] font-semibold text-[#064B76]">YOUR TOKEN</div>
                                <div className="font-mono text-base font-bold text-[#04395E] dark:text-sky-300">{item.queue_number}</div>
                              </div>
                            </div>

                            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#EBF5FB] p-3 text-xs tabular-nums dark:bg-slate-800/70">
                              <div>
                                <div className="text-slate-500">Now Serving</div>
                                <div className="font-mono font-bold text-[#04395E] dark:text-white">
                                  {item.current_token_serving || 'Opening'}
                                </div>
                              </div>
                              <div>
                                <div className="text-slate-500">Ahead</div>
                                <div className="font-mono font-bold text-[#04395E] dark:text-white">{item.patients_ahead}</div>
                              </div>
                              <div>
                                <div className="text-slate-500">Est. Wait</div>
                                <div className="font-mono font-bold text-[#075B8E] dark:text-sky-400">{item.estimated_wait_minutes} min</div>
                              </div>
                            </div>

                            {item.delay_minutes > 0 && (
                              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                                Schedule Delay Notice: +{item.delay_minutes} min ({item.delay_reason || 'Extended prior clinical consultation'})
                              </div>
                            )}

                            <div className="mt-4 flex items-center justify-between gap-1 text-[11px]">
                              {stages.map((st, idx) => (
                                <div
                                  key={st}
                                  className={`flex-1 rounded-lg px-2 py-1.5 text-center font-semibold ${
                                    idx <= activeIdx
                                      ? 'bg-[#075B8E] text-white'
                                      : 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                                  }`}
                                >
                                  {st}
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'ai_assistant' && (
                <CriticalSymptomAiPanel
                  mode="patient"
                  defaultAge={overview.patient.age}
                  onSelectDoctorSlot={handleAiSelectDoctorSlot}
                  onTriggerEmergency={handleAiTriggerEmergency}
                  onNotify={onNotify}
                />
              )}

              {activeTab === 'emergency' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="rounded-xl border border-red-200 bg-white p-6 lg:col-span-6 dark:border-red-900/60 dark:bg-slate-900">
                    <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
                      <Siren className="h-5 w-5" />
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Emergency Request &amp; Clinical Triage
                      </h2>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Requests enter immediate triage verification by authorized hospital physicians and are marked{' '}
                      <span className="font-bold text-red-700 dark:text-red-400">HIGH PRIORITY</span> across Doctor and Head-Coordinator dashboards.
                    </p>

                    <form onSubmit={handleEmergencySubmit} className="mt-5 space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Urgency Classification
                        </label>
                        <div className="mt-1.5 grid grid-cols-2 gap-2">
                          {(['Critical', 'Urgent'] as const).map((level) => (
                            <button
                              key={level}
                              type="button"
                              onClick={() => setEmergencyPriority(level)}
                              className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                                emergencyPriority === level
                                  ? 'border-red-600 bg-red-600 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {level} Emergency
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Preferred Department (Optional)
                          </label>
                          <select
                            value={emergencyDeptId}
                            onChange={(e) => setEmergencyDeptId(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            <option value="">Emergency Medicine (Auto)</option>
                            {departments.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Preferred Doctor (Optional)
                          </label>
                          <select
                            value={emergencyDoctorId}
                            onChange={(e) => setEmergencyDoctorId(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            <option value="">First Available Physician</option>
                            {overview.doctors.map((doc) => (
                              <option key={doc.doctor_id} value={doc.doctor_id}>
                                {doc.full_name} ({doc.department_name})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Emergency Symptoms
                        </label>
                        <textarea
                          rows={3}
                          required
                          value={emergencySymptoms}
                          onChange={(e) => setEmergencySymptoms(e.target.value)}
                          placeholder="Describe acute symptoms (e.g., severe chest tightness, trauma, breathing difficulty)..."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-red-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={busyAction}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-red-700 disabled:opacity-50"
                      >
                        {busyAction ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Siren className="h-4 w-4" />
                        )}
                        {busyAction ? 'Dispatching...' : 'Submit Urgent Emergency Request'}
                      </button>
                    </form>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      My Emergency Request History
                    </h3>
                    <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                      {overview.emergencies.length === 0 ? (
                        <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                          No emergency requests submitted.
                        </p>
                      ) : (
                        overview.emergencies.map((emg) => (
                          <div key={emg.emergency_id} className="py-3.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-red-700 dark:text-red-400">
                                HIGH PRIORITY · {emg.emergency_id} ({emg.priority_level})
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-white">{emg.status}</span>
                            </div>
                            <p className="mt-1 text-slate-700 dark:text-slate-300">{emg.symptoms}</p>
                            <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                              <span>Dept: {emg.department_name}</span>
                              <span>Doctor: {emg.doctor_name || 'On-Call'}</span>
                              <span>
                                Triage:{' '}
                                {emg.triage_verified ? 'Verified by Physician' : 'Pending Clinical Review'}
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'records' && (
                <div className="rounded-xl border border-[#CBE6F5] bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-[#04395E] dark:text-white">
                        Authorized Medical Records &amp; Downloadable Reports
                      </h2>
                      <p className="text-xs text-[#4E6980] dark:text-slate-400">
                        Clinical history: {overview.patient.medical_history || 'No chronic history recorded'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={downloadingId === overview.patient.patient_id}
                      onClick={() =>
                        void handleDownloadPdf(
                          overview.patient.patient_id,
                          `/api/documents/patient/${encodeURIComponent(overview.patient.patient_id)}/health-summary.pdf`,
                          `LifePulse-Health-Summary-${overview.patient.patient_id}.pdf`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#04395E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#075B8E] disabled:opacity-60"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Complete Health Summary PDF
                    </button>
                  </div>
                  <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.medicalRecords.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        Consultation diagnoses and prescriptions will appear here after completed visits.
                      </p>
                    ) : (
                      overview.medicalRecords.map((rec) => (
                        <div key={rec.record_id} className="py-4 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[#04395E] dark:text-white">{rec.diagnosis}</span>
                            <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                              {rec.recorded_at.slice(0, 10)} · {rec.doctor_name}
                            </span>
                          </div>
                          {rec.symptoms && (
                            <p className="mt-1 text-slate-600 dark:text-slate-300">Symptoms: {rec.symptoms}</p>
                          )}
                          {rec.prescription && (
                            <p className="mt-1 font-medium text-sky-800 dark:text-sky-400">
                              Prescription: {rec.prescription}
                            </p>
                          )}
                          {rec.notes && <p className="mt-1 text-slate-500 dark:text-slate-400">Notes: {rec.notes}</p>}
                          <div className="mt-2.5">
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
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBE6F5] bg-[#EBF5FB] px-3 py-1.5 text-xs font-semibold text-[#04395E] hover:bg-[#D5ECF7]"
                            >
                              <Download className="h-3.5 w-3.5 text-[#0D9488]" />
                              {downloadingId === rec.record_id ? 'Preparing PDF...' : 'Download Report PDF'}
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'wellness' && (
                <div className="space-y-6">
                  {/* Section 1: Family Details & Healthcare Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#04395E] dark:text-white">
                        Family Details &amp; Healthcare
                      </h2>
                      <p className="text-xs text-[#4E6980] dark:text-slate-400">
                        Manage your family members&apos; health profiles, request a dedicated Family Doctor, and book appointments for any family member once the doctor accepts your request.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={downloadingId === overview.patient.patient_id}
                      onClick={() =>
                        void handleDownloadPdf(
                          overview.patient.patient_id,
                          `/api/documents/patient/${encodeURIComponent(overview.patient.patient_id)}/health-summary.pdf`,
                          `LifePulse-Family-Health-Summary-${overview.patient.patient_id}.pdf`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#04395E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#075B8E] disabled:opacity-60"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Family Health Summary PDF
                    </button>
                  </div>

                  {/* Section 2: Add/Edit Family Member + Member Cards */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <form
                      onSubmit={handleSaveFamilyMember}
                      className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-white p-5 shadow-xs lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-2 text-[#04395E] dark:text-sky-300">
                        <div className="flex items-center gap-2">
                          <Users className="h-4 w-4 text-[#0D9488]" />
                          <h3 className="font-display text-base font-bold">
                            {editingMemberId ? 'Edit Family Member' : 'Add Family Member'}
                          </h3>
                        </div>
                        {editingMemberId && (
                          <button type="button" onClick={resetFamilyMemberForm} className="text-xs font-semibold text-[#075B8E]">
                            Cancel
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <input
                          type="text"
                          required
                          value={famName}
                          onChange={(e) => setFamName(e.target.value)}
                          placeholder="Full Name"
                          className="col-span-2 w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                        />
                        <input
                          type="text"
                          required
                          value={famRelationship}
                          onChange={(e) => setFamRelationship(e.target.value)}
                          placeholder="Relationship (Spouse, Child, Parent)"
                          className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                        />
                        <input
                          type="number"
                          required
                          min={0}
                          max={120}
                          value={famAge}
                          onChange={(e) => setFamAge(Number(e.target.value))}
                          placeholder="Age (years)"
                          className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                        />
                        <select
                          value={famGender}
                          onChange={(e) => setFamGender(e.target.value)}
                          className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                        >
                          <option value="Female">Female</option>
                          <option value="Male">Male</option>
                          <option value="Other">Other</option>
                        </select>
                        <input
                          type="text"
                          value={famBloodGroup}
                          onChange={(e) => setFamBloodGroup(e.target.value)}
                          placeholder="Blood Group (e.g. O+)"
                          className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                        />
                        <input
                          type="tel"
                          value={famPhone}
                          onChange={(e) => setFamPhone(e.target.value)}
                          placeholder="Phone Number (Optional)"
                          className="col-span-2 w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                        />
                        <textarea
                          rows={2}
                          value={famConditions}
                          onChange={(e) => setFamConditions(e.target.value)}
                          placeholder="Health conditions (e.g. Asthma, Diabetes, Hypertension)"
                          className="col-span-2 w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                        />
                        <input
                          type="text"
                          value={famAllergies}
                          onChange={(e) => setFamAllergies(e.target.value)}
                          placeholder="Known allergies (e.g. Penicillin, Peanuts)"
                          className="col-span-2 w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busyAction}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#075B8E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#04395E] disabled:opacity-60"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {editingMemberId ? 'Update Family Member Details' : 'Save Family Member'}
                      </button>
                    </form>

                    <div className="rounded-2xl border border-[#CBE6F5] bg-white p-5 shadow-xs lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
                      <h3 className="font-display text-base font-bold text-[#04395E] dark:text-white">
                        Saved Family Members ({familyMembers.length})
                      </h3>
                      <div className="mt-3 space-y-2.5 text-xs">
                        {familyMembers.length === 0 ? (
                          <p className="rounded-xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/50 py-8 text-center text-[#4E6980]">
                            No family members added yet. Add your spouse, children, or parents on the left to manage family healthcare.
                          </p>
                        ) : (
                          familyMembers.map((member) => (
                            <div
                              key={member.member_id}
                              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#CBE6F5] bg-[#EBF5FB]/60 p-4"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-[#04395E]">{member.full_name}</span>
                                  <span className="rounded-md bg-[#0D9488]/15 px-2 py-0.5 text-[11px] font-semibold text-[#0D9488]">
                                    {member.relationship}
                                  </span>
                                </div>
                                <p className="text-[#4E6980]">
                                  {member.age} years · {member.gender} · Blood Group: {member.blood_group || 'Not specified'}
                                  {member.phone ? ` · Phone: ${member.phone}` : ''}
                                </p>
                                {member.health_conditions && (
                                  <p className="text-[#183247]">
                                    <span className="font-semibold">Health Conditions:</span> {member.health_conditions}
                                  </p>
                                )}
                                {member.allergies && (
                                  <p className="text-rose-700">
                                    <span className="font-semibold">Allergies:</span> {member.allergies}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMemberId(member.member_id);
                                    setFamName(member.full_name);
                                    setFamRelationship(member.relationship);
                                    setFamAge(member.age);
                                    setFamGender(member.gender);
                                    setFamBloodGroup(member.blood_group || '');
                                    setFamPhone(member.phone || '');
                                    setFamConditions(member.health_conditions || '');
                                    setFamAllergies(member.allergies || '');
                                  }}
                                  className="rounded-lg border border-[#CBE6F5] bg-white p-1.5 text-[#075B8E] hover:bg-[#D5ECF7]"
                                  title="Edit family member"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => void handleDeleteFamilyMember(member.member_id, member.full_name)}
                                  className="rounded-lg border border-red-200 bg-white p-1.5 text-red-700 hover:bg-red-50"
                                  title="Remove family member"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Section 3: Request a Family Doctor & View Responses */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <form
                      onSubmit={handleSendFamilyDoctorRequest}
                      className="space-y-3 rounded-2xl border border-[#CBE6F5] bg-[#E8F4FC]/70 p-5 shadow-xs lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-center gap-2 text-[#04395E] dark:text-sky-300">
                        <ShieldCheck className="h-4 w-4 text-[#0D9488]" />
                        <h3 className="font-display text-base font-bold">Request a Family Doctor</h3>
                      </div>
                      <p className="text-xs text-[#4E6980] dark:text-slate-400">
                        Select a physician to send a formal request. When the doctor accepts, you can book appointments for your family members right below.
                      </p>
                      <select
                        required
                        value={reqDoctorId}
                        onChange={(e) => setReqDoctorId(e.target.value)}
                        className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-xs text-[#04395E]"
                      >
                        <option value="">Choose a hospital doctor...</option>
                        {overview.doctors.map((doc) => (
                          <option key={doc.doctor_id} value={doc.doctor_id}>
                            {doc.full_name} — {doc.specialty} ({doc.department_name})
                          </option>
                        ))}
                      </select>
                      <textarea
                        rows={3}
                        value={reqDoctorNote}
                        onChange={(e) => setReqDoctorNote(e.target.value)}
                        placeholder="Optional note about your family healthcare needs..."
                        className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-xs text-[#04395E]"
                      />
                      <button
                        type="submit"
                        disabled={busyAction}
                        className="w-full rounded-xl bg-[#0D9488] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0B7F75] disabled:opacity-60"
                      >
                        Send Family Doctor Request
                      </button>
                    </form>

                    <div className="rounded-2xl border border-[#CBE6F5] bg-white p-5 shadow-xs lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
                      <h3 className="font-display text-base font-bold text-[#04395E] dark:text-white">
                        Family Doctor Requests &amp; Responses ({familyDoctorRequests.length})
                      </h3>
                      <div className="mt-3 space-y-2.5 text-xs">
                        {familyDoctorRequests.length === 0 ? (
                          <p className="rounded-xl border border-dashed border-[#CBE6F5] bg-[#EBF5FB]/50 py-8 text-center text-[#4E6980]">
                            No Family Doctor requests submitted yet. Choose a doctor on the left to send a request.
                          </p>
                        ) : (
                          familyDoctorRequests.map((reqItem) => {
                            const cardStyle =
                              reqItem.status === 'Accepted'
                                ? 'border-emerald-200 bg-emerald-50/80'
                                : reqItem.status === 'Declined'
                                  ? 'border-rose-200 bg-rose-50/75'
                                  : 'border-amber-200 bg-amber-50/80';
                            const badgeStyle =
                              reqItem.status === 'Accepted'
                                ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                                : reqItem.status === 'Declined'
                                  ? 'border-rose-300 bg-rose-100 text-rose-800'
                                  : 'border-amber-300 bg-amber-100 text-amber-900';
                            return (
                              <div key={reqItem.request_id} className={`rounded-xl border p-4 ${cardStyle}`}>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <span className="text-sm font-bold text-[#04395E]">{reqItem.doctor_name}</span>
                                    <p className="text-[11px] text-[#4E6980]">
                                      {reqItem.doctor_specialty} · {reqItem.department_name}
                                    </p>
                                  </div>
                                  <span className={`rounded-lg border px-2.5 py-0.5 text-[11px] font-bold ${badgeStyle}`}>
                                    {reqItem.status}
                                  </span>
                                </div>
                                {reqItem.doctor_response && (
                                  <p className="mt-2 rounded-lg border border-white/80 bg-white/85 px-3 py-2 text-[#04395E]">
                                    <span className="font-semibold">Doctor&apos;s Response:</span> {reqItem.doctor_response}
                                  </p>
                                )}
                                {reqItem.status === 'Pending' && (
                                  <p className="mt-2 text-[11px] text-amber-800">
                                    Waiting for {reqItem.doctor_name} to review and respond to your request.
                                  </p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Section 4: Book Appointment for Family Member (enabled after doctor accepts) */}
                  {acceptedFamilyDoctors.length > 0 && (
                    <form
                      onSubmit={handleBookFamilyAppointment}
                      className="space-y-4 rounded-2xl border-2 border-emerald-200 bg-emerald-50/70 p-6 shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-0.5 text-[11px] font-bold text-emerald-900">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Family Doctor Accepted
                          </span>
                          <h3 className="mt-1 font-display text-lg font-bold text-[#04395E]">
                            Book Appointment for a Family Member
                          </h3>
                          <p className="text-xs text-[#4E6980]">
                            Schedule a consultation directly for any saved family member. After booking, the hospital bank account QR code payment window opens automatically.
                          </p>
                        </div>
                      </div>

                      {familyMembers.length === 0 ? (
                        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                          Please add at least one family member above before booking an appointment here.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-4 text-xs">
                          <div>
                            <label className="mb-1 block font-semibold text-[#04395E]">Family Member</label>
                            <select
                              required
                              value={famBookMemberId}
                              onChange={(e) => setFamBookMemberId(e.target.value)}
                              className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                            >
                              {familyMembers.map((m) => (
                                <option key={m.member_id} value={m.member_id}>
                                  {m.full_name} ({m.relationship}, {m.age} years)
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block font-semibold text-[#04395E]">Accepted Family Doctor</label>
                            <select
                              required
                              value={famBookDoctorId}
                              onChange={(e) => setFamBookDoctorId(e.target.value)}
                              className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                            >
                              {acceptedFamilyDoctors.map((d) => (
                                <option key={d.doctor_id} value={d.doctor_id}>
                                  {d.doctor_name} (${Number(d.consultation_fee || 0).toFixed(2)})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block font-semibold text-[#04395E]">Appointment Date</label>
                            <input
                              type="date"
                              required
                              min={getTodayDateString()}
                              value={famBookDate}
                              onChange={(e) => setFamBookDate(e.target.value)}
                              className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block font-semibold text-[#04395E]">Consultation Mode</label>
                            <select
                              value={famBookMode}
                              onChange={(e) => setFamBookMode(e.target.value === 'Online' ? 'Online' : 'Offline')}
                              className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2 text-[#04395E]"
                            >
                              <option value="Offline">In-Person (Offline)</option>
                              <option value="Online">Video Consultation (Online)</option>
                            </select>
                          </div>

                          <div className="md:col-span-4">
                            <label className="mb-1.5 block font-semibold text-[#04395E]">Select Available Time Slot</label>
                            {famBookSlotsLoading ? (
                              <p className="text-xs text-[#4E6980]">Loading live open time slots...</p>
                            ) : !famBookDayAvailable || famBookSlots.filter((s) => s.available).length === 0 ? (
                              <p className="text-xs text-amber-800">No open slots on this date. Please choose another date.</p>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                {famBookSlots
                                  .filter((s) => s.available)
                                  .map((slot) => (
                                    <button
                                      key={slot.time}
                                      type="button"
                                      onClick={() => setFamBookSlot(slot.time)}
                                      className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition ${
                                        famBookSlot === slot.time
                                          ? 'border-[#04395E] bg-[#04395E] text-white'
                                          : 'border-[#CBE6F5] bg-white text-[#04395E] hover:bg-[#EBF5FB]'
                                      }`}
                                    >
                                      {slot.time}
                                    </button>
                                  ))}
                              </div>
                            )}
                          </div>

                          <div className="md:col-span-3">
                            <label className="mb-1 block font-semibold text-[#04395E]">Symptoms / Reason for Visit</label>
                            <input
                              type="text"
                              required
                              minLength={2}
                              value={famBookSymptoms}
                              onChange={(e) => setFamBookSymptoms(e.target.value)}
                              placeholder="Describe the family member's symptoms or checkup reason..."
                              className="w-full rounded-xl border border-[#CBE6F5] bg-white px-3 py-2.5 text-[#04395E]"
                            />
                          </div>
                          <div className="flex items-end">
                            <button
                              type="submit"
                              disabled={busyAction || !famBookSlot}
                              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                            >
                              <CalendarPlus className="h-4 w-4" />
                              Book Family Appointment
                            </button>
                          </div>
                        </div>
                      )}
                    </form>
                  )}

                  {/* Section 5: Preventive Health Risk Survey */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <form
                      onSubmit={handleSaveAssessment}
                      className="rounded-2xl border border-[#D5ECF7] bg-white p-5 shadow-xs space-y-4 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div>
                        <h2 className="font-display text-base font-bold text-[#04395E] dark:text-white">
                          Preventive Health Risk Survey (Non-Diagnostic)
                        </h2>
                        <p className="mt-0.5 text-xs text-[#064B76] dark:text-slate-400">
                          Track lifestyle habits over time. For symptoms or emergency warning signs, contact a physician or call 112 / 108.
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="font-semibold text-[#04395E] dark:text-slate-200">Sleep (hours per night)</label>
                          <input type="number" min={2} max={14} value={hraSleep} onChange={(e) => setHraSleep(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
                        </div>
                        <div>
                          <label className="font-semibold text-[#04395E] dark:text-slate-200">Activity (minutes per week)</label>
                          <input type="number" min={0} max={1200} value={hraExercise} onChange={(e) => setHraExercise(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
                        </div>
                        <div>
                          <label className="font-semibold text-[#04395E] dark:text-slate-200">Hydration (liters per day)</label>
                          <input type="number" step="0.5" min={0.5} max={6} value={hraHydration} onChange={(e) => setHraHydration(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
                        </div>
                        <div>
                          <label className="font-semibold text-[#04395E] dark:text-slate-200">Smoking Status</label>
                          <select value={hraSmoking} onChange={(e) => setHraSmoking(e.target.value as 'Never' | 'Former' | 'Current')} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
                            <option value="Never">Never</option>
                            <option value="Former">Former</option>
                            <option value="Current">Current</option>
                          </select>
                        </div>
                        <div>
                          <label className="font-semibold text-[#04395E] dark:text-slate-200">Balanced Diet (1 to 5)</label>
                          <input type="number" min={1} max={5} value={hraDiet} onChange={(e) => setHraDiet(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
                        </div>
                        <div>
                          <label className="font-semibold text-[#04395E] dark:text-slate-200">Stress Level (1 to 5)</label>
                          <input type="number" min={1} max={5} value={hraStress} onChange={(e) => setHraStress(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <input type="checkbox" checked={hraCheckup} onChange={(e) => setHraCheckup(e.target.checked)} className="accent-[#075B8E]" />
                        Completed a routine preventive checkup in the past 12 months
                      </label>
                      <button type="submit" disabled={busyAction} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#075B8E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#04395E] disabled:opacity-50">
                        Save Wellness Score to My History
                      </button>
                    </form>

                    <div className="rounded-2xl border border-[#D5ECF7] bg-white p-5 shadow-xs lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
                      <h3 className="font-display text-base font-bold text-[#04395E] dark:text-white">
                        Saved Assessment History ({assessments.length})
                      </h3>
                      <div className="mt-3 max-h-72 space-y-2.5 overflow-y-auto">
                        {assessments.length === 0 ? (
                          <p className="py-6 text-center text-xs text-slate-500">No saved wellness assessments yet.</p>
                        ) : (
                          assessments.map((a) => (
                            <div key={a.assessment_id} className="rounded-xl border border-[#D5ECF7] bg-[#EBF5FB] p-3 text-xs dark:border-slate-800 dark:bg-slate-800/70">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[#075B8E] dark:text-sky-300">
                                  Score {a.wellness_score}/100 · {a.risk_band}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteAssessment(a.assessment_id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Delete
                                </button>
                              </div>
                              <p className="mt-1 text-slate-600 dark:text-slate-300">{a.guidance_summary}</p>
                              <div className="mt-1 font-mono text-[10px] text-slate-400">{a.created_at.slice(0, 10)}</div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Event Registrations */}
                  <div className="rounded-2xl border border-[#D5ECF7] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="font-display text-base font-bold text-[#04395E] dark:text-white">
                      My Registered Health Camps &amp; Workshops ({eventRegistrations.length})
                    </h3>
                    <div className="mt-3 space-y-2 text-xs">
                      {eventRegistrations.length === 0 ? (
                        <p className="py-4 text-center text-slate-500">No camp registrations found for your account.</p>
                      ) : (
                        eventRegistrations.map((reg) => (
                          <div key={String(reg.registration_id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                            <div>
                              <div className="font-semibold text-[#04395E] dark:text-white">{String(reg.event_title)}</div>
                              <div className="text-slate-500">
                                {String(reg.event_date)} · {String(reg.start_time)} · {String(reg.venue)} · Registration Identification {String(reg.registration_id)}
                              </div>
                            </div>
                            <span className="font-semibold text-[#0D9488]">{String(reg.status)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'notifications' && (
                <div className="rounded-xl border border-[#D5ECF7] bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-display text-base font-bold text-[#183247] dark:text-white">Notifications</h2>
                    <button
                      type="button"
                      onClick={handleMarkNotificationsRead}
                      className="rounded-lg border border-[#D5ECF7] px-3 py-1.5 text-xs font-medium text-[#183247] hover:bg-[#E8F6FC] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Mark All Read
                    </button>
                  </div>
                  <div className="mt-4 divide-y divide-[#E8F6FC] dark:divide-slate-800">
                    {overview.notifications.length === 0 ? (
                      <p className="py-8 text-center text-xs text-[#4E6980] dark:text-slate-400">No notifications yet.</p>
                    ) : (
                      overview.notifications.map((n) => (
                        <div key={n.notification_id} className="py-3.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`font-semibold ${
                                n.severity === 'Emergency'
                                  ? 'text-red-700 dark:text-red-400'
                                  : n.severity === 'Warning'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-[#075B8E] dark:text-sky-400'
                              }`}
                            >
                              {n.title}
                            </span>
                            <span className="font-mono text-slate-400 tabular-nums">
                              {n.created_at.slice(0, 16).replace('T', ' ')}
                            </span>
                          </div>
                          <p className="mt-1 text-[#4E6980] dark:text-slate-300">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'profile' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <form
                    onSubmit={handleSaveProfile}
                    className="rounded-2xl border border-[#D5ECF7] bg-white p-6 shadow-xs space-y-4 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <h2 className="font-display text-base font-bold text-[#183247] dark:text-white">
                        Patient Profile &amp; Clinical Details
                      </h2>
                      <p className="text-xs text-[#4E6980] dark:text-slate-400">
                        Keep your contact details, blood group, and allergies/medical history accurate for faster emergency triage and check-ins.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-[#183247] dark:text-slate-200">Full Name</label>
                        <input
                          type="text"
                          required
                          value={profileFullName}
                          onChange={(e) => setProfileFullName(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#CBE6F5] bg-white px-3 py-2 text-sm text-[#183247] focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#183247] dark:text-slate-200">Phone Number</label>
                        <input
                          type="tel"
                          value={profilePhone}
                          onChange={(e) => setProfilePhone(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#CBE6F5] bg-white px-3 py-2 text-sm text-[#183247] focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-[#183247] dark:text-slate-200">Age</label>
                        <input
                          type="number"
                          min={0}
                          max={120}
                          required
                          value={profileAge}
                          onChange={(e) => setProfileAge(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-[#CBE6F5] bg-white px-3 py-2 text-sm tabular-nums text-[#183247] focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#183247] dark:text-slate-200">Gender</label>
                        <select
                          value={profileGender}
                          onChange={(e) =>
                            setProfileGender(e.target.value as 'Male' | 'Female' | 'Other')
                          }
                          className="mt-1 w-full rounded-lg border border-[#CBE6F5] bg-white px-3 py-2 text-sm text-[#183247] focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="Female">Female</option>
                          <option value="Male">Male</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#183247] dark:text-slate-200">Blood Group</label>
                        <select
                          value={profileBloodGroup}
                          onChange={(e) => setProfileBloodGroup(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[#CBE6F5] bg-white px-3 py-2 text-sm text-[#183247] focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                            <option key={bg} value={bg}>
                              {bg}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#183247] dark:text-slate-200">
                        Medical History, Allergies &amp; Medications
                      </label>
                      <textarea
                        rows={3}
                        value={profileMedicalHistory}
                        onChange={(e) => setProfileMedicalHistory(e.target.value)}
                        placeholder="List chronic conditions, allergies, or current medications..."
                        className="mt-1 w-full rounded-lg border border-[#CBE6F5] bg-white px-3 py-2 text-sm text-[#183247] focus:border-[#075B8E] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={busyAction}
                      className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-all hover:from-[#064B76] hover:to-[#0FA393] disabled:opacity-50"
                    >
                      {busyAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {busyAction ? 'Saving Profile...' : 'Save Profile Changes'}
                    </button>
                  </form>

                  <div className="space-y-4 lg:col-span-4">
                    <div className="rounded-2xl border border-[#D5ECF7] bg-white p-5 shadow-xs text-xs dark:border-slate-800 dark:bg-slate-900">
                      <h3 className="font-display text-sm font-bold text-[#183247] dark:text-white">Account Summary</h3>
                      <div className="mt-3 space-y-2.5 border-t border-[#E8F6FC] pt-3 dark:border-slate-800">
                        <div className="flex justify-between">
                          <span className="text-[#4E6980] dark:text-slate-400">Patient ID</span>
                          <span className="font-mono font-semibold text-[#183247] dark:text-white">
                            {overview.patient.patient_id}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#4E6980] dark:text-slate-400">Email</span>
                          <span className="font-medium text-[#183247] dark:text-slate-200">{overview.patient.email}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#4E6980] dark:text-slate-400">Clinical Status</span>
                          <span className="font-semibold text-[#0A6B61] dark:text-teal-400">
                            {overview.patient.status || 'Active'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#D5ECF7] bg-white p-5 shadow-xs text-xs space-y-3 dark:border-slate-800 dark:bg-slate-900">
                      <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#183247] dark:text-white">
                        <KeyRound className="h-4 w-4 text-[#075B8E] dark:text-sky-400" />
                        Change Password via Gmail Link
                      </h3>
                      <p className="leading-relaxed text-[#4E6980] dark:text-slate-400">
                        Generate a single-use password reset link addressed to{' '}
                        <span className="font-semibold text-[#183247] dark:text-slate-200">
                          {overview.patient.email}
                        </span>{' '}
                        in Gmail.
                      </p>
                      <button
                        type="button"
                        disabled={passwordLinkLoading}
                        onClick={handleRequestPasswordLink}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B8E] to-[#12B8A6] px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:brightness-105 disabled:opacity-60"
                      >
                        {passwordLinkLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Mail className="h-3.5 w-3.5" />
                        )}
                        {passwordLinkLoading ? 'Generating Link...' : 'Generate Gmail Password Link'}
                      </button>
                      {passwordLinkInfo && (
                        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 space-y-2 dark:border-teal-800 dark:bg-teal-950/40">
                          <div className="font-semibold text-teal-900 dark:text-teal-200">
                            Verification Link Ready · Expires {passwordLinkInfo.expiresAt.slice(0, 16).replace('T', ' ')}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <a
                              href={passwordLinkInfo.gmailLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#075B8E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#064B76]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Open Link in Gmail
                            </a>
                            <a
                              href={passwordLinkInfo.resetUrl}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-300"
                            >
                              Open Reset Page
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Cancel Appointment Confirmation Modal */}
      {cancelTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">Cancel Appointment?</h3>
            </div>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              Cancelling <span className="font-mono font-semibold text-slate-900 dark:text-white">{cancelTargetId}</span> releases your reserved slot back to the hospital schedule.
            </p>
            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Cancellation Reason</label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTargetId(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Keep Appointment
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleConfirmCancel}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Emergency Request Modal */}
      {emergencyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-xl dark:border-red-900/70 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
                <Siren className="h-5 w-5" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Urgent Emergency Request</h3>
              </div>
              <button
                type="button"
                onClick={() => setEmergencyModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEmergencySubmit} className="mt-4 space-y-4">
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300">
                <Clock className="mr-1.5 inline h-3.5 w-3.5" />
                Emergency requests bypass standard slots and immediately alert the on-duty clinical triage team.
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(['Critical', 'Urgent'] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setEmergencyPriority(level)}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                      emergencyPriority === level
                        ? 'border-red-600 bg-red-600 text-white'
                        : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {level} Priority
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Symptoms &amp; Location</label>
                <textarea
                  rows={3}
                  required
                  value={emergencySymptoms}
                  onChange={(e) => setEmergencySymptoms(e.target.value)}
                  placeholder="Describe emergency symptoms..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-red-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEmergencyModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {busyAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {busyAction ? 'Sending Alert...' : 'Submit Emergency Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Verified Patient Review Modal */}
      {reviewTargetAppt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleReviewSubmit}
            className="w-full max-w-md rounded-2xl border border-[#D5ECF7] bg-white p-6 shadow-xl space-y-4 dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-base font-bold text-[#04395E] dark:text-white">
                  Submit Verified Experience Review
                </h3>
                <p className="text-[11px] text-slate-500">
                  {reviewTargetAppt.doctor_name} · Completed Visit {reviewTargetAppt.appointment_id}
                </p>
              </div>
              <button type="button" onClick={() => setReviewTargetAppt(null)} className="rounded-lg p-1 text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="font-semibold text-[#04395E] dark:text-slate-200">Overall (1-5)</label>
                <input type="number" min={1} max={5} value={reviewOverall} onChange={(e) => setReviewOverall(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800" />
              </div>
              <div>
                <label className="font-semibold text-[#04395E] dark:text-slate-200">Doctor Care</label>
                <input type="number" min={1} max={5} value={reviewDoctorRating} onChange={(e) => setReviewDoctorRating(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800" />
              </div>
              <div>
                <label className="font-semibold text-[#04395E] dark:text-slate-200">Wait Time</label>
                <input type="number" min={1} max={5} value={reviewWaitRating} onChange={(e) => setReviewWaitRating(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#04395E] dark:text-slate-200">Your Experience</label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share helpful feedback about your consultation and care experience..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={reviewAnonymous} onChange={(e) => setReviewAnonymous(e.target.checked)} className="accent-[#075B8E]" />
              Display my review anonymously (&ldquo;Verified Patient&rdquo;)
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewTargetAppt(null)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700">
                Close
              </button>
              <button type="submit" disabled={busyAction} className="rounded-lg bg-[#075B8E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#04395E] disabled:opacity-50">
                Publish Verified Review
              </button>
            </div>
          </form>
        </div>
      )}

      <QrPaymentModal
        target={paymentModalTarget}
        bankConfig={bankConfig}
        onClose={() => setPaymentModalTarget(null)}
        onPaymentConfirmed={() => {
          onNotify('success', 'Hospital bank QR Code payment recorded successfully.');
          void loadPayments();
          void fetchOverview();
        }}
      />
    </div>
  );
};
