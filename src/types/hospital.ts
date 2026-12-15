export type TriageLevel = 'Emergency' | 'Urgent' | 'Normal';
export type CrowdLevel = 'Low' | 'Moderate' | 'High';
export type DoctorStatus = 'Available' | 'In Consultation' | 'Emergency Duty' | 'Off Shift';
export type BedStatus = 'Available' | 'Occupied' | 'Maintenance';
export type EmergencyStage = 'Triage' | 'Stabilizing' | 'In Procedure' | 'ICU Transfer' | 'Cleared';

export interface DepartmentLoad {
  department_id: string;
  name: string;
  floor: number;
  max_capacity: number;
  avg_consult_minutes: number;
  clinical_group: string;
  waiting_count: number;
  serving_count: number;
  active_count: number;
  available_doctors: number;
  active_doctors: number;
  utilization_pct: number;
  estimated_wait_minutes: number;
  crowd_level: CrowdLevel;
  suggested_diversion: {
    department_id: string;
    name: string;
    utilization_pct: number;
    estimated_wait_minutes: number;
  } | null;
}

export interface PatientRecord {
  patient_id: string;
  full_name: string;
  age: number;
  gender: string;
  phone: string;
  blood_group: string;
  medical_history: string;
  triage_level: TriageLevel;
  department_id: string;
  department_name?: string;
  status: string;
  check_in_time: string;
  check_out_time: string | null;
}

export interface QueueTokenRecord {
  token_id: string;
  token_number: string;
  patient_id: string;
  patient_name: string;
  age: number;
  department_id: string;
  department_name: string;
  doctor_id: string | null;
  doctor_name: string | null;
  priority_rank: number;
  priority_label: TriageLevel;
  status: 'Waiting' | 'Serving' | 'Completed' | 'Cancelled';
  estimated_wait_minutes: number;
  issued_at: string;
  called_at: string | null;
  completed_at: string | null;
}

export interface DoctorRecord {
  doctor_id: string;
  full_name: string;
  specialty: string;
  department_id: string;
  department_name?: string;
  status: DoctorStatus;
  avg_consult_minutes: number;
  phone: string;
  active_tokens?: number;
}

export interface NurseRecord {
  nurse_id: string;
  full_name: string;
  department_id: string;
  department_name?: string;
  shift: 'Morning' | 'Evening' | 'Night';
  status: 'On Duty' | 'Assigned' | 'Break' | 'Off Shift';
  assigned_ward: string;
}

export interface AppointmentRecord {
  appointment_id: string;
  patient_id: string;
  patient_name: string;
  doctor_id: string;
  doctor_name: string;
  department_id: string;
  department_name: string;
  appointment_date: string;
  time_slot: string;
  reason: string;
  status: 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';
  created_at: string;
}

export interface EmergencyRecord {
  emergency_id: string;
  patient_id: string;
  patient_name: string;
  age: number;
  blood_group: string;
  severity_score: number;
  emergency_code: string;
  chief_complaint: string;
  arrival_mode: string;
  assigned_doctor_id: string | null;
  assigned_doctor_name: string | null;
  assigned_bed_id: string | null;
  treatment_stage: EmergencyStage;
  notified_staff: string;
  created_at: string;
  updated_at: string;
}

export interface BedRecord {
  bed_id: string;
  ward_type: 'ICU' | 'Emergency Bay' | 'General Ward' | 'Pediatric Ward' | 'Isolation';
  department_id: string;
  department_name?: string;
  status: BedStatus;
  patient_id: string | null;
  patient_name?: string | null;
  equipment: string;
  updated_at: string;
}

export interface StaffScheduleRecord {
  schedule_id: string;
  staff_id: string;
  staff_name?: string;
  staff_role: 'Doctor' | 'Nurse';
  department_id: string;
  department_name?: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  is_available: number;
}

export interface HourlyForecastPoint {
  hour: string;
  historical_avg: number;
  predicted_arrivals: number;
  expected_wait_minutes: number;
  is_peak_hour: boolean;
}

export interface StaffRecommendation {
  department_id: string;
  department_name: string;
  estimated_wait_minutes: number;
  utilization_pct: number;
  action: string;
  reason: string;
  suggested_doctor: string | null;
}

export interface CrowdAlert {
  id: string;
  severity: 'Emergency' | 'High Crowd' | 'Moderate Crowd';
  department_name: string;
  message: string;
  timestamp: string;
}

export interface DashboardSnapshot {
  summary: {
    total_patients: number;
    waiting_patients: number;
    treating_patients: number;
    available_doctors: number;
    total_doctors: number;
    active_emergencies: number;
    avg_wait_minutes: number;
    occupied_beds: number;
    total_beds: number;
    icu_available: number;
    icu_total: number;
  };
  departments: DepartmentLoad[];
  patients: PatientRecord[];
  queue: QueueTokenRecord[];
  doctors: DoctorRecord[];
  nurses: NurseRecord[];
  appointments: AppointmentRecord[];
  emergencies: EmergencyRecord[];
  beds: BedRecord[];
  schedules: StaffScheduleRecord[];
  hourlyForecast: HourlyForecastPoint[];
  staffRecommendations: StaffRecommendation[];
  alerts: CrowdAlert[];
  tableCounts: Record<string, number>;
}

export interface AuthStatus {
  mode: 'env' | 'claimed' | 'unclaimed';
  authenticated: boolean;
  adminName?: string;
}

export interface PythonSourceFile {
  path: string;
  title: string;
  summary: string;
  content: string;
}

export interface TrainedModelArtifact {
  trained_at: string;
  dataset_file: string;
  engine: string;
  total_records: number;
  supervised_records: number;
  train_records: number;
  test_records: number;
  status_counts: Record<string, number>;
  reason_counts: Record<string, number>;
  metrics: {
    accuracy_pct: number;
    precision_pct: number;
    recall_pct: number;
    f1_score_pct: number;
    baseline_disruption_pct: number;
    confusion_matrix: { tp: number; tn: number; fp: number; fn: number };
  };
  feature_weights: Array<{ feature: string; weight: number }>;
  hourly_distribution: Array<{
    hour: string;
    hour_num: number;
    total_appointments: number;
    completed: number;
    noshow: number;
    cancelled: number;
    scheduled: number;
    emergency_count: number;
    crowd_band: CrowdLevel;
  }>;
  doctor_summary: Array<{
    doctor_id: string;
    total_appointments: number;
    completed: number;
    noshow: number;
    cancelled: number;
    scheduled: number;
    emergencies: number;
    disruption_rate_pct: number;
  }>;
  reason_summary: Array<{
    reason: string;
    total: number;
    completed: number;
    noshow: number;
    cancelled: number;
    scheduled: number;
    disruption_rate_pct: number;
  }>;
  scheduled_risk_watchlist: Array<{
    appointment_id: string;
    patient_id: string;
    doctor_id: string;
    appointment_date: string;
    appointment_time: string;
    reason_for_visit: string;
    disruption_risk_pct: number;
    risk_band: 'High' | 'Moderate' | 'Low';
  }>;
}

export interface MlPredictionResponse {
  disruption_risk_pct: number;
  attendance_confidence_pct: number;
  risk_band: 'High' | 'Moderate' | 'Low';
  hourly_crowd_band: CrowdLevel;
  hourly_historical_volume: number;
  recommendation: string;
}

