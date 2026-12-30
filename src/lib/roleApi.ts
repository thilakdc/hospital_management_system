import { setAdminToken } from './api';
import type {
  AdminOverviewResponse,
  AiVoiceGender,
  AppointmentPaymentItem,
  BankPaymentConfig,
  CampusGuideEntry,
  CaregiverAuthorizationItem,
  ClinicalModelStatsResponse,
  ContactEnquiryItem,
  ConversationMemoryState,
  ConversationTurn,
  DoctorAvailabilityConfig,
  DoctorInvitationDetails,
  DoctorOverviewResponse,
  FamilyDoctorRequestItem,
  FamilyMemberItem,
  HealthArticleItem,
  HealthAssessmentItem,
  HospitalEventItem,
  HospitalFloorItem,
  HospitalGalleryItem,
  HospitalLocationNode,
  HospitalTransparencyItem,
  InsuranceProviderItem,
  JobVacancyItem,
  PatientAiAssistantResponse,
  PatientOverviewResponse,
  PreparationGuideItem,
  PublicCatalogResponse,
  PublicQueueBoardItem,
  RoleDoctorItem,
  RoleSessionUser,
  SlotStatus,
  SymptomProfileInput,
  TreatmentPricingItem,
  UserRole,
  VerifiedReviewItem,
  VoiceEmotionStyle,
} from '../types/roleHospital';

let inMemoryRoleToken: string | null = null;

export function setRoleToken(token: string | null, role?: UserRole): void {
  inMemoryRoleToken = token;
  if (role === 'admin') {
    setAdminToken(token);
  } else if (!token) {
    setAdminToken(null);
  }
}

export function getRoleToken(): string | null {
  return inMemoryRoleToken;
}

export class ApiRequestError extends Error {
  status?: number;
  isNonJson?: boolean;

  constructor(message: string, status?: number, isNonJson?: boolean) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.isNonJson = isNonJson;
  }
}

async function wakeServerIfNeeded(): Promise<void> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    await fetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));
  } catch {
    // ignore wake-up probe errors
  }
}

async function roleFetch<T>(url: string, options: RequestInit = {}, retryCount = 0): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  headers.set('Accept', 'application/json');
  if (inMemoryRoleToken) {
    headers.set('Authorization', `Bearer ${inMemoryRoleToken}`);
  }

  const maxRetries = 3;
  const isLongRequest = /\/api\/(ai|public\/ai-triage|patient\/ai-assistant)/.test(url);
  const timeoutMs = isLongRequest ? 35_000 : 15_000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : null;

  let res: Response;
  try {
    const creds: RequestCredentials = retryCount >= 2 ? 'same-origin' : 'include';
    res = await fetch(url, {
      ...options,
      headers,
      credentials: creds,
      cache: 'no-store',
      signal: controller?.signal ?? options.signal,
    });
  } catch {
    if (timer !== null) window.clearTimeout(timer);
    if (retryCount < maxRetries) {
      const backoffMs = Math.min(2000, 400 * Math.pow(2, retryCount));
      await new Promise((r) => setTimeout(r, backoffMs));
      if (retryCount === 0) {
        await wakeServerIfNeeded();
      }
      return roleFetch<T>(url, options, retryCount + 1);
    }
    throw new ApiRequestError(
      'Unable to reach the server on your current connection. Please check your internet connection and tap Sign In again.',
      0,
      true
    );
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      const looksLikeTransientProxy =
        res.status === 0 ||
        res.status === 302 ||
        res.status === 404 ||
        res.status === 502 ||
        res.status === 503 ||
        res.status === 504 ||
        /<html/i.test(text);
      if (looksLikeTransientProxy && retryCount < maxRetries) {
        const backoffMs = Math.min(2000, 450 * Math.pow(2, retryCount));
        await new Promise((r) => setTimeout(r, backoffMs));
        if (retryCount === 0) {
          await wakeServerIfNeeded();
        }
        return roleFetch<T>(url, options, retryCount + 1);
      }
      throw new ApiRequestError(
        'The server is temporarily restarting. Please wait a moment and try again.',
        res.status,
        true
      );
    }
  }
  if (!res.ok) {
    if ((res.status === 502 || res.status === 503 || res.status === 504) && retryCount < maxRetries) {
      const backoffMs = Math.min(2000, 450 * Math.pow(2, retryCount));
      await new Promise((r) => setTimeout(r, backoffMs));
      await wakeServerIfNeeded();
      return roleFetch<T>(url, options, retryCount + 1);
    }
    throw new ApiRequestError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      false
    );
  }
  return data as T;
}

export const roleHospitalApi = {
  getPublicCatalog: () => roleFetch<PublicCatalogResponse>('/api/public/catalog'),
  getPublicDoctorSlots: (doctorId: string, date: string) =>
    roleFetch<{ date: string; isDayAvailable: boolean; slots: SlotStatus[] }>(
      `/api/public/doctors/${encodeURIComponent(doctorId)}/slots?date=${encodeURIComponent(date)}`
    ),
  getClinicalModelStats: () =>
    roleFetch<ClinicalModelStatsResponse>('/api/public/clinical-model-stats'),
  askPublicAiTriage: (
    message: string,
    profile?: SymptomProfileInput,
    history?: ConversationTurn[],
    conversationState?: Partial<ConversationMemoryState>
  ) =>
    roleFetch<PatientAiAssistantResponse>('/api/public/ai-triage', {
      method: 'POST',
      body: JSON.stringify({ message, profile, history, conversationState }),
    }),
  speakAiText: (
    text: string,
    voiceGender: AiVoiceGender = 'female',
    emotion: VoiceEmotionStyle = 'normal'
  ) =>
    roleFetch<{
      audioBase64: string;
      mimeType: string;
      spokenText: string;
      provider: string;
      voiceGender: AiVoiceGender;
      emotion: VoiceEmotionStyle;
      voiceProfile?: { rate: number; pitchOffset: number; label: string };
    }>('/api/ai/speak', {
      method: 'POST',
      body: JSON.stringify({ text, voiceGender, emotion }),
    }),
  transcribeAiAudio: (audioBase64: string, mimeType = 'audio/webm') =>
    roleFetch<{ text: string }>('/api/ai/transcribe', {
      method: 'POST',
      body: JSON.stringify({ audioBase64, mimeType }),
    }),

  login: (payload: { email: string; password: string; role: UserRole }) =>
    roleFetch<{
      token: string;
      user: RoleSessionUser;
      overview?: PatientOverviewResponse | DoctorOverviewResponse | AdminOverviewResponse | null;
    }>('/api/role-auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  registerPatient: (payload: {
    role: 'patient';
    fullName: string;
    email: string;
    password: string;
    age: number;
    gender: string;
    phone: string;
    bloodGroup: string;
    medicalHistory: string;
  }) =>
    roleFetch<{
      token: string;
      user: RoleSessionUser;
      overview?: PatientOverviewResponse | null;
    }>('/api/role-auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () =>
    roleFetch<{
      user: RoleSessionUser;
      overview?: PatientOverviewResponse | DoctorOverviewResponse | AdminOverviewResponse | null;
    }>('/api/role-auth/me'),
  logout: () => roleFetch<{ ok: boolean }>('/api/role-auth/logout', { method: 'POST' }),
  getInvitation: (token: string) =>
    roleFetch<DoctorInvitationDetails>(
      `/api/role-auth/invitation?token=${encodeURIComponent(token)}`
    ),
  activateDoctorAccount: (payload: { token: string; email: string; password: string; role?: UserRole }) =>
    roleFetch<{
      ok: boolean;
      token: string;
      user: RoleSessionUser;
      overview?: PatientOverviewResponse | DoctorOverviewResponse | AdminOverviewResponse | null;
    }>('/api/role-auth/doctor-activate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  forgotPassword: (payload: { email: string; role: UserRole }) =>
    roleFetch<{ ok: boolean; message: string; expiresAt: string }>(
      '/api/role-auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  requestPasswordLink: () =>
    roleFetch<{
      ok: boolean;
      email: string;
      message: string;
      resetUrl: string;
      gmailLink: string;
      expiresAt: string;
    }>('/api/role-auth/request-password-link', {
      method: 'POST',
    }),

  // Patient endpoints
  getPatientOverview: () => roleFetch<PatientOverviewResponse>('/api/patient/overview'),
  updatePatientProfile: (payload: {
    full_name: string;
    age: number;
    gender: string;
    phone: string;
    blood_group: string;
    medical_history: string;
  }) =>
    roleFetch<{ ok: boolean; message: string }>('/api/patient/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  askAiAssistant: (
    message: string,
    profile?: SymptomProfileInput,
    history?: ConversationTurn[],
    conversationState?: Partial<ConversationMemoryState>
  ) =>
    roleFetch<PatientAiAssistantResponse>('/api/patient/ai-assistant', {
      method: 'POST',
      body: JSON.stringify({ message, profile, history, conversationState }),
    }),
  getDoctorSlots: (doctorId: string, date: string) =>
    roleFetch<{ date: string; isDayAvailable: boolean; slots: SlotStatus[] }>(
      `/api/doctors/${encodeURIComponent(doctorId)}/slots?date=${encodeURIComponent(date)}`
    ),
  bookPatientAppointment: (payload: {
    doctor_id: string;
    appointment_date: string;
    time_slot: string;
    symptoms: string;
    consultation_mode?: 'Online' | 'Offline';
  }) =>
    roleFetch<{
      appointment_id: string;
      queue_number: string;
      estimated_wait_minutes: number;
      doctor_name: string;
      consultation_fee?: number;
    }>('/api/patient/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelPatientAppointment: (appointmentId: string, reason?: string) =>
    roleFetch<{ ok: boolean }>(
      `/api/patient/appointments/${encodeURIComponent(appointmentId)}/cancel`,
      {
        method: 'PATCH',
        body: JSON.stringify({ reason }),
      }
    ),
  submitPatientEmergency: (payload: {
    symptoms: string;
    priority_level: 'Critical' | 'Urgent';
    department_id?: string;
    doctor_id?: string;
  }) =>
    roleFetch<{
      emergency_id: string;
      appointment_id: string;
      queue_number: string;
      doctor_name: string;
      priority_level: string;
      status: string;
    }>('/api/patient/emergency', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Doctor endpoints
  getDoctorOverview: () => roleFetch<DoctorOverviewResponse>('/api/doctor/overview'),
  updateDoctorAppointment: (
    appointmentId: string,
    payload: {
      status?: 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';
      appointment_date?: string;
      time_slot?: string;
      cancel_reason?: string;
      diagnosis?: string;
      prescription?: string;
      notes?: string;
    }
  ) =>
    roleFetch<{ ok: boolean }>(`/api/doctor/appointments/${encodeURIComponent(appointmentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  triageEmergency: (
    emergencyId: string,
    payload: {
      status: 'Pending Triage' | 'In Treatment' | 'Stabilized' | 'Resolved';
      treatment_stage?: string;
      triage_notes?: string;
    }
  ) =>
    roleFetch<{ ok: boolean }>(
      `/api/doctor/emergencies/${encodeURIComponent(emergencyId)}/triage`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),
  saveDoctorAvailability: (
    payload: DoctorAvailabilityConfig & { status?: string; doctor_id?: string }
  ) =>
    roleFetch<{ ok: boolean }>('/api/doctor/availability', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  addMedicalRecord: (payload: {
    patient_id: string;
    appointment_id?: string;
    diagnosis: string;
    symptoms: string;
    prescription: string;
    notes: string;
  }) =>
    roleFetch<{ record_id: string }>('/api/doctor/medical-records', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateDoctorProfile: (payload: {
    photo_url?: string;
    address?: string;
    phone?: string;
    qualifications?: string;
    languages?: string;
    bio?: string;
    experience_years?: number;
    consultation_fee?: number;
    status?: string;
    consultation_modes?: string;
  }) =>
    roleFetch<{ ok: boolean; doctor: RoleDoctorItem }>('/api/doctor/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Admin endpoints
  getAdminOverview: () => roleFetch<AdminOverviewResponse>('/api/admin/overview'),
  createAdminDoctor: (payload: {
    full_name: string;
    email: string;
    specialty: string;
    department_id: string;
    experience_years: number;
    consultation_fee: number;
    phone: string;
  }) =>
    roleFetch<{
      doctor_id: string;
      user_id: string;
      email: string;
      activation_status: 'Pending Activation';
      activation_token: string;
      expires_at: string;
    }>('/api/admin/doctors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resendDoctorInvite: (doctorId: string) =>
    roleFetch<{
      doctor_id: string;
      email: string;
      activation_token: string;
      expires_at: string;
    }>(`/api/admin/doctors/${encodeURIComponent(doctorId)}/invite`, {
      method: 'POST',
    }),
  editAdminDoctor: (
    doctorId: string,
    payload: {
      full_name?: string;
      specialty?: string;
      department_id?: string;
      experience_years?: number;
      consultation_fee?: number;
      status?: string;
      is_active?: boolean;
      phone?: string;
      address?: string;
      bio?: string;
      qualifications?: string;
      languages?: string;
      photo_url?: string;
    }
  ) =>
    roleFetch<{ ok: boolean }>(`/api/admin/doctors/${encodeURIComponent(doctorId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deactivateAdminDoctor: (doctorId: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/doctors/${encodeURIComponent(doctorId)}`, {
      method: 'DELETE',
    }),
  updateAdminPatient: (
    patientId: string,
    payload: { triage_level?: string; status?: string; login_active?: boolean }
  ) =>
    roleFetch<{ ok: boolean }>(`/api/admin/patients/${encodeURIComponent(patientId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  saveAdminReport: (report_type: string, summary: unknown) =>
    roleFetch<{ report_id: string }>('/api/admin/reports', {
      method: 'POST',
      body: JSON.stringify({ report_type, summary }),
    }),
  markNotificationsRead: () =>
    roleFetch<{ ok: boolean }>('/api/notifications/mark-read', { method: 'POST' }),

  // Smart Hospital Enhancement Endpoints
  getPublicDoctorProfile: (doctorId: string) =>
    roleFetch<{
      doctor: RoleDoctorItem & { work_start: string; work_end: string; break_start: string; break_end: string; floor: number };
      reviews: VerifiedReviewItem[];
    }>(`/api/public/doctors/${encodeURIComponent(doctorId)}/profile`),
  getNavigationMap: () =>
    roleFetch<{ notice: string; floors: HospitalFloorItem[]; locations: HospitalLocationNode[] }>('/api/public/navigation-map'),
  getNavigationRoute: (fromId: string, toId: string, accessible = false) =>
    roleFetch<{
      blockedByAccessibility: boolean;
      start: HospitalLocationNode;
      dest: HospitalLocationNode;
      steps: HospitalLocationNode[];
      instructions: string[];
    }>(
      `/api/public/navigation-route?from=${encodeURIComponent(fromId)}&to=${encodeURIComponent(toId)}&accessible=${accessible ? '1' : '0'}`
    ),
  getPublicQueueTracker: (token?: string, doctorId?: string) =>
    roleFetch<{
      refreshed_at: string;
      boards: PublicQueueBoardItem[];
      matched_token: {
        token_number: string;
        doctor_name: string;
        department_name: string;
        appointment_date: string;
        time_slot: string;
        queue_stage: string;
        current_token_serving: string | null;
        patients_ahead: number;
        delay_minutes: number;
        delay_reason: string;
        estimated_wait_minutes: number;
      } | null;
    }>(`/api/public/queue-tracker?token=${encodeURIComponent(token || '')}&doctorId=${encodeURIComponent(doctorId || '')}`),
  getPatientLiveQueue: () =>
    roleFetch<{
      refreshed_at: string;
      items: Array<{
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
      }>;
    }>('/api/patient/queue-live'),
  updateDoctorQueueStage: (
    appointmentId: string,
    payload: { queue_stage: string; delay_minutes?: number; delay_reason?: string }
  ) =>
    roleFetch<{ ok: boolean; queue_stage: string; status: string; delay_minutes: number }>(
      `/api/doctor/queue/${encodeURIComponent(appointmentId)}/stage`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),
  advanceDoctorQueue: (doctor_id?: string) =>
    roleFetch<{ ok: boolean; called_token: string | null }>('/api/queue-live/advance', {
      method: 'POST',
      body: JSON.stringify({ doctor_id }),
    }),
  getTreatmentPricing: () =>
    roleFetch<{ disclaimer: string; items: TreatmentPricingItem[] }>('/api/public/treatment-pricing'),
  calculateTreatmentEstimate: (payload: {
    pricing_ids: string[];
    consultation_mode: 'Online' | 'Offline';
    inpatient_days: number;
    contact_name?: string;
    contact_email?: string;
    contact_phone?: string;
    enquiry_notes?: string;
  }) =>
    roleFetch<{
      estimate_id: string;
      consultation_mode: string;
      inpatient_days: number;
      breakdown: Array<{
        pricing_id: string;
        category: string;
        title: string;
        quantity: number;
        unit_label: string;
        line_min: number;
        line_max: number;
        included_notes: string;
        excluded_notes: string;
      }>;
      total_min: number;
      total_max: number;
      disclaimer: string;
      enquiry_submitted: boolean;
    }>('/api/public/treatment-estimate', { method: 'POST', body: JSON.stringify(payload) }),
  getInsuranceProviders: () =>
    roleFetch<{ disclaimer: string; providers: InsuranceProviderItem[] }>('/api/public/insurance'),
  submitInsuranceEnquiry: (payload: {
    provider_id?: string;
    applicant_name: string;
    email: string;
    phone: string;
    policy_number_masked?: string;
    department_id?: string;
    message: string;
  }) =>
    roleFetch<{ enquiry_id: string; status: string; disclaimer: string }>('/api/public/insurance-enquiry', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPublicReviews: (doctorId?: string) =>
    roleFetch<{
      verification_policy: string;
      reviews: VerifiedReviewItem[];
      department_ratings: Array<{
        department_id: string;
        department_name: string;
        review_count: number;
        avg_overall_rating: number | null;
        avg_wait_rating: number | null;
      }>;
    }>(`/api/public/reviews${doctorId ? `?doctorId=${encodeURIComponent(doctorId)}` : ''}`),
  submitVerifiedReview: (payload: {
    appointment_id: string;
    overall_rating: number;
    doctor_rating: number;
    wait_rating: number;
    comment: string;
    is_anonymous: boolean;
  }) =>
    roleFetch<{ review_id: string; status: string }>('/api/patient/reviews', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reportReview: (reviewId: string, reason: string) =>
    roleFetch<{ ok: boolean }>(`/api/public/reviews/${encodeURIComponent(reviewId)}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  getPreparationGuides: () =>
    roleFetch<{ guideline_disclaimer: string; guides: PreparationGuideItem[] }>('/api/public/preparation-guides'),
  submitHealthAssessment: (payload: {
    sleep_hours: number;
    exercise_minutes_week: number;
    hydration_liters: number;
    balanced_diet_score: number;
    stress_score: number;
    smoking_status: 'Never' | 'Former' | 'Current';
    preventive_checkup_recent: boolean;
  }) =>
    roleFetch<{
      assessment_id: string;
      wellness_score: number;
      risk_band: string;
      recommendations: string[];
      guidance_summary: string;
      disclaimer: string;
    }>('/api/public/health-assessment', { method: 'POST', body: JSON.stringify(payload) }),
  getPatientAssessments: () =>
    roleFetch<{ items: HealthAssessmentItem[] }>('/api/patient/health-assessments'),
  savePatientAssessment: (payload: {
    sleep_hours: number;
    exercise_minutes_week: number;
    hydration_liters: number;
    balanced_diet_score: number;
    stress_score: number;
    smoking_status: 'Never' | 'Former' | 'Current';
    preventive_checkup_recent: boolean;
  }) =>
    roleFetch<{ assessment_id: string; wellness_score: number; risk_band: string; guidance_summary: string }>(
      '/api/patient/health-assessments',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  deletePatientAssessment: (assessmentId: string) =>
    roleFetch<{ ok: boolean }>(`/api/patient/health-assessments/${encodeURIComponent(assessmentId)}`, {
      method: 'DELETE',
    }),
  getTransparencyInfo: () =>
    roleFetch<{ items: HospitalTransparencyItem[] }>('/api/public/transparency'),
  getCaregivers: () =>
    roleFetch<{
      authorizations: CaregiverAuthorizationItem[];
      access_logs: Array<{
        log_id: string;
        caregiver_email: string;
        action: string;
        accessed_sections: string;
        created_at: string;
      }>;
    }>('/api/patient/caregivers'),
  grantCaregiverAccess: (payload: {
    caregiver_name: string;
    relationship: string;
    caregiver_email: string;
    caregiver_phone: string;
    permissions: string[];
    consent_confirmed: boolean;
  }) =>
    roleFetch<{ auth_id: string; access_code: string; permissions: string[]; expires_at: string }>(
      '/api/patient/caregivers',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  revokeCaregiverAccess: (authId: string) =>
    roleFetch<{ ok: boolean }>(`/api/patient/caregivers/${encodeURIComponent(authId)}/revoke`, {
      method: 'PATCH',
    }),
  verifyCaregiverView: (payload: { caregiver_email: string; access_code: string }) =>
    roleFetch<{
      caregiver_name: string;
      relationship: string;
      patient_name: string;
      granted_permissions: string[];
      appointments?: Array<Record<string, unknown>>;
      care_instructions?: Array<Record<string, unknown>>;
    }>('/api/caregiver/verify-view', { method: 'POST', body: JSON.stringify(payload) }),
  getHospitalEvents: (status?: 'Upcoming' | 'Completed') =>
    roleFetch<{ events: HospitalEventItem[] }>(
      `/api/public/events${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),
  registerForEvent: (
    eventId: string,
    payload: { participant_name: string; email: string; phone: string; reminder_enabled: boolean; patient_id?: string | null }
  ) =>
    roleFetch<{ registration_id: string; status: string }>(`/api/public/events/${encodeURIComponent(eventId)}/register`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelEventRegistration: (regId: string, email: string) =>
    roleFetch<{ ok: boolean }>(`/api/public/events/registrations/${encodeURIComponent(regId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  getPatientEventRegistrations: () =>
    roleFetch<{ registrations: Array<Record<string, unknown>> }>('/api/patient/event-registrations'),
  getGallery: () => roleFetch<{ items: HospitalGalleryItem[] }>('/api/public/gallery'),
  getArticles: () => roleFetch<{ articles: HealthArticleItem[] }>('/api/public/articles'),
  submitContactEnquiry: (payload: {
    enquiry_type: string;
    full_name: string;
    email: string;
    phone: string;
    department_id?: string;
    subject: string;
    message: string;
  }) =>
    roleFetch<{ enquiry_id: string; status: string }>('/api/public/enquiries', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCareers: () => roleFetch<{ vacancies: JobVacancyItem[] }>('/api/public/careers'),
  applyForJob: (
    vacancyId: string,
    payload: {
      applicant_name: string;
      email: string;
      phone: string;
      qualification_summary: string;
      experience_years: number;
      cover_note: string;
      resume_filename: string;
      resume_mime: string;
      resume_base64: string;
    }
  ) =>
    roleFetch<{ application_id: string; status: string }>(
      `/api/public/careers/${encodeURIComponent(vacancyId)}/apply`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  checkJobApplicationStatus: (application_id: string, email: string) =>
    roleFetch<{ application: Record<string, unknown> }>('/api/public/careers/status', {
      method: 'POST',
      body: JSON.stringify({ application_id, email }),
    }),

  // Site Settings (editable hospital name, emergency details, stats)
  getPublicSiteSettings: () =>
    roleFetch<{ settings: Record<string, string> }>('/api/public/site-settings'),
  adminSaveSiteSettings: (settings: Record<string, string>) =>
    roleFetch<{ ok: boolean; settings: Record<string, string> }>('/api/admin/site-settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    }),

  // Admin Enhancement Management Endpoints
  adminAddFloor: (payload: Record<string, unknown>) =>
    roleFetch<{ floor_number: number }>('/api/admin/floors', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateFloor: (floorNumber: number, payload: Record<string, unknown>) =>
    roleFetch<{ ok: boolean }>(`/api/admin/floors/${floorNumber}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  adminDeleteFloor: (floorNumber: number) =>
    roleFetch<{ ok: boolean }>(`/api/admin/floors/${floorNumber}`, { method: 'DELETE' }),
  adminAddLocation: (payload: Record<string, unknown>) =>
    roleFetch<{ location_id: string }>('/api/admin/navigation-locations', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateLocation: (id: string, payload: Record<string, unknown>) =>
    roleFetch<{ ok: boolean }>(`/api/admin/navigation-locations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteLocation: (id: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/navigation-locations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminAddPricing: (payload: Record<string, unknown>) =>
    roleFetch<{ pricing_id: string }>('/api/admin/treatment-pricing', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdatePricing: (id: string, payload: Record<string, unknown>) =>
    roleFetch<{ ok: boolean }>(`/api/admin/treatment-pricing/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeletePricing: (id: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/treatment-pricing/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminAddInsurance: (payload: Record<string, unknown>) =>
    roleFetch<{ provider_id: string }>('/api/admin/insurance', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateInsurance: (id: string, payload: Record<string, unknown>) =>
    roleFetch<{ ok: boolean }>(`/api/admin/insurance/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteInsurance: (id: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/insurance/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminGetInsuranceEnquiries: () =>
    roleFetch<{ enquiries: Array<Record<string, unknown>> }>('/api/admin/insurance-enquiries'),
  adminUpdateInsuranceEnquiry: (id: string, payload: { status: string; admin_notes?: string }) =>
    roleFetch<{ ok: boolean }>(`/api/admin/insurance-enquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminGetReviews: () => roleFetch<{ reviews: VerifiedReviewItem[] }>('/api/admin/reviews'),
  adminModerateReview: (id: string, payload: { status?: string; admin_reply?: string; issue_category?: string }) =>
    roleFetch<{ ok: boolean }>(`/api/admin/reviews/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminAddPrepGuide: (payload: Record<string, unknown>) =>
    roleFetch<{ guide_id: string }>('/api/admin/preparation-guides', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdatePrepGuide: (id: string, payload: Record<string, unknown>) =>
    roleFetch<{ ok: boolean }>(`/api/admin/preparation-guides/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeletePrepGuide: (id: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/preparation-guides/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminAddTransparency: (payload: Record<string, unknown>) =>
    roleFetch<{ item_id: string }>('/api/admin/transparency', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateTransparency: (id: string, payload: Record<string, unknown>) =>
    roleFetch<{ ok: boolean }>(`/api/admin/transparency/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteTransparency: (id: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/transparency/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminGetCaregivers: () =>
    roleFetch<{ authorizations: CaregiverAuthorizationItem[]; logs: Array<Record<string, unknown>> }>('/api/admin/caregivers'),
  adminAddEvent: (payload: Record<string, unknown>) =>
    roleFetch<{ event_id: string }>('/api/admin/events', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateEvent: (id: string, payload: Record<string, unknown>) =>
    roleFetch<{ ok: boolean }>(`/api/admin/events/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteEvent: (id: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminAddGallery: (payload: Record<string, unknown>) =>
    roleFetch<{ media_id: string }>('/api/admin/gallery', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateGallery: (id: string, payload: Record<string, unknown>) =>
    roleFetch<{ ok: boolean }>(`/api/admin/gallery/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteGallery: (id: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/gallery/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminAddArticle: (payload: Record<string, unknown>) =>
    roleFetch<{ article_id: string }>('/api/admin/articles', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateArticle: (id: string, payload: Record<string, unknown>) =>
    roleFetch<{ ok: boolean }>(`/api/admin/articles/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteArticle: (id: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/articles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminGetEnquiries: () => roleFetch<{ enquiries: ContactEnquiryItem[] }>('/api/admin/enquiries'),
  adminUpdateEnquiry: (id: string, payload: { status: string; admin_response: string }) =>
    roleFetch<{ ok: boolean }>(`/api/admin/enquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminGetCareersOverview: () =>
    roleFetch<{ vacancies: JobVacancyItem[]; applications: Array<Record<string, unknown>> }>('/api/admin/careers/overview'),
  adminAddVacancy: (payload: Record<string, unknown>) =>
    roleFetch<{ vacancy_id: string }>('/api/admin/careers/vacancies', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateVacancy: (id: string, payload: Record<string, unknown>) =>
    roleFetch<{ ok: boolean }>(`/api/admin/careers/vacancies/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteVacancy: (id: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/careers/vacancies/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminUpdateJobApplication: (id: string, payload: { status: string; reviewer_notes?: string }) =>
    roleFetch<{ ok: boolean }>(`/api/admin/careers/applications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminGetAuditLogs: () => roleFetch<{ logs: Array<Record<string, unknown>> }>('/api/admin/audit-logs'),

  // QR Code Payment Endpoints
  getPaymentConfig: () => roleFetch<BankPaymentConfig>('/api/public/payment-config'),
  getPatientPayments: () =>
    roleFetch<{ payments: AppointmentPaymentItem[]; bank_config: BankPaymentConfig }>('/api/patient/payments'),
  confirmQrPayment: (appointmentId: string, transaction_ref: string) =>
    roleFetch<{ ok: boolean; payment: AppointmentPaymentItem }>(
      `/api/patient/payments/${encodeURIComponent(appointmentId)}/confirm`,
      { method: 'POST', body: JSON.stringify({ transaction_ref }) }
    ),

  // Campus Guide Endpoints (Head-Coordinator & Public)
  getCampusGuide: () => roleFetch<{ entries: CampusGuideEntry[] }>('/api/public/campus-guide'),
  adminAddCampusGuide: (payload: {
    title: string;
    floor_wing: string;
    directions: string;
    visiting_hours?: string;
    accessibility_note?: string;
    display_order?: number;
  }) =>
    roleFetch<{ ok: boolean; entry: CampusGuideEntry }>('/api/admin/campus-guide', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateCampusGuide: (
    guideId: string,
    payload: Partial<{
      title: string;
      floor_wing: string;
      directions: string;
      visiting_hours: string;
      accessibility_note: string;
      display_order: number;
    }>
  ) =>
    roleFetch<{ ok: boolean; entry: CampusGuideEntry }>(
      `/api/admin/campus-guide/${encodeURIComponent(guideId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),
  adminDeleteCampusGuide: (guideId: string) =>
    roleFetch<{ ok: boolean }>(`/api/admin/campus-guide/${encodeURIComponent(guideId)}`, {
      method: 'DELETE',
    }),

  // Family Details, Healthcare & Family Doctor Requests
  getPatientFamily: () =>
    roleFetch<{ members: FamilyMemberItem[]; requests: FamilyDoctorRequestItem[] }>('/api/patient/family'),
  addFamilyMember: (payload: {
    full_name: string;
    relationship: string;
    age: number;
    gender: string;
    blood_group?: string;
    phone?: string;
    health_conditions?: string;
    allergies?: string;
  }) =>
    roleFetch<{ ok: boolean; member: FamilyMemberItem }>('/api/patient/family/members', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateFamilyMember: (
    memberId: string,
    payload: Partial<{
      full_name: string;
      relationship: string;
      age: number;
      gender: string;
      blood_group: string;
      phone: string;
      health_conditions: string;
      allergies: string;
    }>
  ) =>
    roleFetch<{ ok: boolean; member: FamilyMemberItem }>(
      `/api/patient/family/members/${encodeURIComponent(memberId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),
  deleteFamilyMember: (memberId: string) =>
    roleFetch<{ ok: boolean }>(`/api/patient/family/members/${encodeURIComponent(memberId)}`, {
      method: 'DELETE',
    }),
  sendFamilyDoctorRequest: (payload: { doctor_id: string; patient_note?: string }) =>
    roleFetch<{ ok: boolean; request: FamilyDoctorRequestItem }>('/api/patient/family/doctor-request', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getDoctorFamilyRequests: () =>
    roleFetch<{ requests: FamilyDoctorRequestItem[] }>('/api/doctor/family-requests'),
  respondFamilyDoctorRequest: (
    requestId: string,
    payload: { status: 'Accepted' | 'Declined'; doctor_response?: string }
  ) =>
    roleFetch<{ ok: boolean; request: FamilyDoctorRequestItem }>(
      `/api/doctor/family-requests/${encodeURIComponent(requestId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),
  bookFamilyAppointment: (payload: {
    member_id: string;
    doctor_id: string;
    appointment_date: string;
    time_slot: string;
    consultation_mode: 'Online' | 'Offline';
    symptoms: string;
  }) =>
    roleFetch<{
      appointment_id: string;
      queue_number: string;
      estimated_wait_minutes: number;
      doctor_name: string;
      consultation_fee: number;
      family_member_name: string;
      family_relationship: string;
    }>('/api/patient/family/book-appointment', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export async function downloadAuthenticatedPdf(url: string, filename: string): Promise<void> {
  const headers = new Headers();
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryRoleToken) {
    headers.set('Authorization', `Bearer ${inMemoryRoleToken}`);
  }
  const res = await fetch(url, { method: 'GET', headers, credentials: 'include' });
  if (!res.ok) {
    let errMsg = `Unable to download document (${res.status}).`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errMsg = json.error;
    } catch {
      // keep default error message
    }
    throw new ApiRequestError(errMsg, res.status);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}



