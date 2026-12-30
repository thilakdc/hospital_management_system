import type {
  AuthStatus,
  DashboardSnapshot,
  MlPredictionResponse,
  PythonSourceFile,
  TrainedModelArtifact,
} from '../types/hospital';

let inMemoryAdminToken: string | null = null;

export function setAdminToken(token: string | null): void {
  inMemoryAdminToken = token;
}

export function getAdminToken(): string | null {
  return inMemoryAdminToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}, retryCount = 0): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  headers.set('Accept', 'application/json');
  if (inMemoryAdminToken) {
    headers.set('Authorization', `Bearer ${inMemoryAdminToken}`);
  }

  const maxRetries = 3;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), 15_000)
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
      await new Promise((r) => setTimeout(r, Math.min(2000, 400 * Math.pow(2, retryCount))));
      return apiFetch<T>(url, options, retryCount + 1);
    }
    throw new Error('Unable to reach the server on your current connection. Please check your internet and try again.');
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      if ((res.status === 0 || res.status === 302 || res.status === 404 || res.status === 502 || res.status === 503 || res.status === 504 || /<html/i.test(text)) && retryCount < maxRetries) {
        await new Promise((r) => setTimeout(r, Math.min(2000, 450 * Math.pow(2, retryCount))));
        return apiFetch<T>(url, options, retryCount + 1);
      }
      throw new Error(`The server is temporarily restarting (${res.status}). Please try again in a moment.`);
    }
  }
  if (!res.ok) {
    const err = new Error(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const hospitalApi = {
  getAuthStatus: () => apiFetch<AuthStatus>('/api/auth/status'),
  bootstrapAdmin: (adminName: string, passcode: string) =>
    apiFetch<{ token: string; adminName: string }>('/api/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ adminName, passcode }),
    }),
  loginAdmin: (passcode: string) =>
    apiFetch<{ token: string; adminName: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),
  getDashboard: () => apiFetch<DashboardSnapshot>('/api/dashboard'),
  getPythonBlueprint: () => apiFetch<{ files: PythonSourceFile[] }>('/api/python-files'),
  getMlModel: () => apiFetch<TrainedModelArtifact>('/api/ml/model'),
  predictAppointmentRisk: (payload: {
    doctor_id: string;
    appointment_date: string;
    appointment_time: string;
    reason_for_visit: string;
    patient_id?: string;
  }) =>
    apiFetch<MlPredictionResponse>('/api/ml/predict', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  retrainMlModel: () =>
    apiFetch<TrainedModelArtifact>('/api/ml/retrain', {
      method: 'POST',
    }),
  registerPatient: (payload: {
    full_name: string;
    age: number;
    gender: string;
    phone: string;
    blood_group: string;
    medical_history: string;
    triage_level: 'Emergency' | 'Urgent' | 'Normal';
    department_id: string;
    emergency_code?: string;
    severity_score?: number;
    arrival_mode?: string;
  }) =>
    apiFetch<{ patient_id: string; token_number: string }>('/api/patients', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  checkoutPatient: (patient_id: string) =>
    apiFetch<{ ok: boolean }>(`/api/patients/${encodeURIComponent(patient_id)}/checkout`, {
      method: 'POST',
    }),
  callNextPatient: (department_id?: string) =>
    apiFetch<{ called: { token_number: string; patient_name: string } | null }>('/api/queue/call-next', {
      method: 'POST',
      body: JSON.stringify({ department_id: department_id || null }),
    }),
  completeToken: (token_id: string) =>
    apiFetch<{ ok: boolean }>(`/api/queue/${encodeURIComponent(token_id)}/complete`, {
      method: 'POST',
    }),
  escalateToken: (token_id: string) =>
    apiFetch<{ ok: boolean }>(`/api/queue/${encodeURIComponent(token_id)}/escalate`, {
      method: 'POST',
    }),
  bookAppointment: (payload: {
    patient_id: string;
    doctor_id: string;
    department_id: string;
    appointment_date: string;
    time_slot: string;
    reason: string;
  }) =>
    apiFetch<{ appointment_id: string }>('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAppointmentStatus: (
    appointment_id: string,
    payload: { status?: string; appointment_date?: string; time_slot?: string }
  ) =>
    apiFetch<{ ok: boolean }>(`/api/appointments/${encodeURIComponent(appointment_id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateEmergencyStage: (
    emergency_id: string,
    payload: { treatment_stage: string; assigned_doctor_id?: string | null; assigned_bed_id?: string | null }
  ) =>
    apiFetch<{ ok: boolean }>(`/api/emergencies/${encodeURIComponent(emergency_id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateDoctorStatus: (doctor_id: string, status: string) =>
    apiFetch<{ ok: boolean }>(`/api/doctors/${encodeURIComponent(doctor_id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  reassignNurse: (nurse_id: string, department_id: string, assigned_ward: string, status: string) =>
    apiFetch<{ ok: boolean }>(`/api/nurses/${encodeURIComponent(nurse_id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ department_id, assigned_ward, status }),
    }),
  updateBed: (bed_id: string, payload: { status: string; patient_id?: string | null }) =>
    apiFetch<{ ok: boolean }>(`/api/beds/${encodeURIComponent(bed_id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  reallocateStaffToDepartment: (doctor_id: string, department_id: string) =>
    apiFetch<{ ok: boolean }>(`/api/doctors/${encodeURIComponent(doctor_id)}/reallocate`, {
      method: 'POST',
      body: JSON.stringify({ department_id }),
    }),
};
