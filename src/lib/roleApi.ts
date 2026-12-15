import { setAdminToken } from './api';
import type {
  AdminOverviewResponse,
  AiVoiceGender,
  ClinicalModelStatsResponse,
  ConversationMemoryState,
  ConversationTurn,
  DoctorAvailabilityConfig,
  DoctorInvitationDetails,
  DoctorOverviewResponse,
  PatientAiAssistantResponse,
  PatientOverviewResponse,
  PublicCatalogResponse,
  RoleDoctorItem,
  RoleSessionUser,
  SlotStatus,
  SymptomProfileInput,
  UserRole,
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

async function roleFetch<T>(url: string, options: RequestInit = {}, retryCount = 0): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryRoleToken) {
    headers.set('Authorization', `Bearer ${inMemoryRoleToken}`);
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    if (retryCount < 1) {
      await new Promise((r) => setTimeout(r, 650));
      return roleFetch<T>(url, options, retryCount + 1);
    }
    throw new ApiRequestError('Server is currently unreachable. Please try again in a moment.', 0, true);
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      if ((res.status === 404 || res.status === 502 || res.status === 503) && retryCount < 1) {
        await new Promise((r) => setTimeout(r, 650));
        return roleFetch<T>(url, options, retryCount + 1);
      }
      throw new ApiRequestError(`Unexpected response from server (${res.status}).`, res.status, true);
    }
  }
  if (!res.ok) {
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

  me: () => roleFetch<{ user: RoleSessionUser }>('/api/role-auth/me'),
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
  }) =>
    roleFetch<{
      appointment_id: string;
      queue_number: string;
      estimated_wait_minutes: number;
      doctor_name: string;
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
};
