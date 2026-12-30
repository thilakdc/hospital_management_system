export type UserRole = 'patient' | 'doctor' | 'admin';
export type AiVoiceGender = 'female' | 'male';

export interface RoleSessionUser {
  userId: string;
  email: string;
  role: UserRole;
  fullName: string;
  patientId: string | null;
  doctorId: string | null;
}

export interface SlotStatus {
  time: string;
  available: boolean;
  reason?: string;
}

export interface RoleDoctorItem {
  doctor_id: string;
  full_name: string;
  email: string;
  photo_url: string;
  specialty: string;
  department_id: string;
  department_name: string;
  experience_years: number;
  consultation_fee: number;
  status: 'Available' | 'In Consultation' | 'Emergency Duty' | 'Off Shift';
  avg_consult_minutes: number;
  phone: string;
  address?: string;
  bio?: string;
  qualifications?: string;
  languages?: string;
  consultation_modes?: string;
  avg_rating?: number | null;
  review_count?: number;
  is_active: number;
  activation_status?: 'Active' | 'Pending Activation';
  available_date?: string;
  available_days?: string[];
  available_slots?: string[];
  all_slots?: SlotStatus[];
  total_appointments?: number;
  active_appointments?: number;
  completed_appointments?: number;
}

export interface DoctorInvitationDetails {
  email: string;
  fullName: string;
  purpose: 'activate' | 'reset_password';
  allowedRoles?: UserRole[];
  specialty: string | null;
  departmentName: string | null;
  expiresAt: string;
}

export interface RoleAppointmentItem {
  appointment_id: string;
  patient_id: string;
  patient_name?: string;
  age?: number;
  gender?: string;
  patient_phone?: string;
  blood_group?: string;
  medical_history?: string;
  doctor_id: string;
  doctor_name?: string;
  doctor_specialty?: string;
  department_id: string;
  department_name?: string;
  appointment_date: string;
  time_slot: string;
  appointment_type: 'Normal' | 'Emergency';
  priority_level: 'Critical' | 'Urgent' | 'Normal';
  symptoms: string;
  reason: string;
  status: 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';
  cancel_reason: string;
  queue_number: string;
  estimated_wait_minutes: number;
  consultation_mode?: 'Online' | 'Offline';
  queue_stage?: string;
  delay_minutes?: number;
  delay_reason?: string;
  family_member_id?: string;
  family_member_name?: string;
  family_relationship?: string;
  created_at: string;
}

export interface RoleEmergencyItem {
  emergency_id: string;
  patient_id: string;
  patient_name?: string;
  age?: number;
  patient_phone?: string;
  medical_history?: string;
  appointment_id: string | null;
  doctor_id: string | null;
  doctor_name?: string | null;
  department_id: string;
  department_name?: string;
  severity_score: number;
  priority_level: 'Critical' | 'Urgent';
  emergency_code: string;
  symptoms: string;
  triage_notes: string;
  triage_verified: number;
  treatment_stage: string;
  status: 'Pending Triage' | 'In Treatment' | 'Stabilized' | 'Resolved';
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  notification_id: string;
  target_role: UserRole;
  title: string;
  message: string;
  severity: 'Emergency' | 'Warning' | 'Info';
  is_read: number;
  created_at: string;
}

export interface MedicalRecordItem {
  record_id: string;
  patient_id: string;
  patient_name?: string;
  doctor_id: string;
  doctor_name?: string;
  appointment_id: string | null;
  diagnosis: string;
  symptoms: string;
  prescription: string;
  notes: string;
  recorded_at: string;
}

export interface DoctorAvailabilityConfig {
  available_days: string[];
  work_start: string;
  work_end: string;
  break_start: string;
  break_end: string;
  custom_slots: string[];
  blocked_slots: string[];
}

export interface PatientOverviewResponse {
  patient: {
    patient_id: string;
    full_name: string;
    age: number;
    gender: string;
    email: string;
    phone: string;
    blood_group: string;
    medical_history: string;
    triage_level: string;
    status: string;
  };
  summary: {
    total_appointments: number;
    upcoming_appointments: number;
    completed_appointments: number;
    emergency_status: string;
  };
  doctors: RoleDoctorItem[];
  appointments: RoleAppointmentItem[];
  emergencies: RoleEmergencyItem[];
  medicalRecords: MedicalRecordItem[];
  notifications: NotificationItem[];
}

export interface DoctorOverviewResponse {
  doctor: RoleDoctorItem;
  availability: DoctorAvailabilityConfig | null;
  summary: {
    total_registered_patients: number;
    today_appointments: number;
    upcoming_appointments: number;
    completed_appointments: number;
    pending_appointments: number;
    emergency_cases: number;
  };
  appointments: RoleAppointmentItem[];
  emergencies: RoleEmergencyItem[];
  medicalRecords: MedicalRecordItem[];
  notifications: NotificationItem[];
}

export interface AdminOverviewResponse {
  adminSummary: {
    total_patients: number;
    total_doctors: number;
    total_appointments: number;
    today_appointments: number;
    pending_appointments: number;
    completed_appointments: number;
    cancelled_appointments: number;
    total_emergencies: number;
    active_emergencies: number;
    available_doctors: number;
    current_queue_count: number;
    hospital_occupancy_pct: number;
    hospital_crowd_level: 'Low' | 'Moderate' | 'High';
    avg_wait_minutes: number;
  };
  departments: Array<{
    department_id: string;
    name: string;
    floor: number;
    max_capacity: number;
    active_count: number;
    waiting_count: number;
    serving_count: number;
    available_doctors: number;
    utilization_pct: number;
    estimated_wait_minutes: number;
    crowd_level: 'Low' | 'Moderate' | 'High';
    suggested_diversion: {
      department_id: string;
      name: string;
      utilization_pct: number;
      estimated_wait_minutes: number;
    } | null;
  }>;
  patients: Array<{
    patient_id: string;
    full_name: string;
    age: number;
    gender: string;
    email: string;
    phone: string;
    blood_group: string;
    medical_history: string;
    triage_level: string;
    department_name: string;
    status: string;
    check_in_time: string;
    login_active: number;
    appointment_count: number;
  }>;
  doctors: RoleDoctorItem[];
  appointments: RoleAppointmentItem[];
  emergencies: RoleEmergencyItem[];
  queue: Array<{
    token_id: string;
    token_number: string;
    patient_id: string;
    patient_name: string;
    department_name: string;
    doctor_name: string | null;
    priority_rank: number;
    priority_label: string;
    status: string;
    estimated_wait_minutes: number;
    issued_at: string;
  }>;
  notifications: NotificationItem[];
  hourlyForecast: Array<{
    hour: string;
    historical_avg: number;
    predicted_arrivals: number;
    expected_wait_minutes: number;
    is_peak_hour: boolean;
  }>;
  alerts: Array<{
    id: string;
    severity: 'Emergency' | 'High Crowd' | 'Moderate Crowd';
    department_name: string;
    message: string;
    timestamp: string;
  }>;
  reports: {
    dailyAppointments: Array<{ period: string; total: number; completed: number; cancelled: number; emergencies: number }>;
    weeklyAppointments: Array<{ period: string; total: number; completed: number; cancelled: number }>;
    monthlyAppointments: Array<{ period: string; total: number; completed: number; cancelled: number }>;
    doctorWorkload: Array<{ doctor_id: string; full_name: string; department_name: string; total_appointments: number; active_load: number; completed: number }>;
    patientRegistrations: Array<{ date: string; registrations: number }>;
    savedReports: Array<{ report_id: string; report_type: string; generated_by: string; summary_json: string; created_at: string }>;
  };
}

export interface PublicDoctorCard {
  doctor_id: string;
  full_name: string;
  specialty: string;
  department_id: string;
  department_name: string;
  floor: number;
  experience_years: number;
  consultation_fee: number;
  status: 'Available' | 'In Consultation' | 'Emergency Duty' | 'Off Shift';
  avg_consult_minutes: number;
  photo_url: string;
  address?: string;
  bio?: string;
  qualifications?: string;
  languages?: string;
  consultation_modes?: string;
  avg_rating?: number | null;
  review_count?: number;
  available_date: string;
  available_days: string[];
  available_slots: string[];
}

export interface PublicDepartmentSummary {
  department_id: string;
  name: string;
  floor: number;
  available_doctors: number;
  estimated_wait_minutes: number;
  crowd_level: 'Low' | 'Moderate' | 'High';
}

export interface PublicCatalogResponse {
  doctors: PublicDoctorCard[];
  departments: PublicDepartmentSummary[];
  stats: {
    active_doctors: number;
    departments_count: number;
    open_slots_today: number;
  };
}

export interface SymptomProfileInput {
  fever?: boolean;
  cough?: boolean;
  fatigue?: boolean;
  difficultyBreathing?: boolean;
  bloodPressure?: 'Low' | 'Normal' | 'High';
  cholesterol?: 'Low' | 'Normal' | 'High';
  age?: number;
  stressLevel?: number;
  moodScore?: number;
  visionConcern?: boolean;
  diabetesConcern?: boolean;
  smoker?: boolean;
  tumorConcern?: boolean;
}

export interface ClinicalModelStatsResponse {
  model_version: string;
  trained_at: string;
  datasets_trained: number;
  total_unique_records: number;
  disease_records: number;
  unique_diseases: number;
  mental_health_records: number;
  eye_cancer_records: number;
  appointment_records: number;
  cancer_records: number;
  brain_stroke_records: number;
  diabetes_records: number;
  heart_disease_records: number;
  quietest_hours: string[];
}

export interface AiMatchedDoctor {
  doctor_id: string;
  full_name: string;
  specialty: string;
  department_id: string;
  department_name: string;
  status: string;
  experience_years: number;
  consultation_fee: number;
  photo_url: string;
  estimated_wait_minutes: number;
  next_available_date: string;
  next_available_slots: string[];
}

export type ClinicalDatasetSource =
  | 'Disease & Symptom Profiles'
  | 'Mental Health Triage'
  | 'Ocular Oncology Clinical'
  | 'Cancer Tumor Morphology'
  | 'Brain Stroke Clinical'
  | 'Diabetes Clinical Encounters'
  | 'Heart Disease Indicators';

export type ConversationIntent =
  | 'Greeting'
  | 'General conversation'
  | 'Medical symptoms'
  | 'Medical diagnosis assistance'
  | 'Medicine-related question'
  | 'Disease information'
  | 'Health advice'
  | 'Mental and emotional support'
  | 'Medical emergency'
  | 'Follow-up question'
  | 'General knowledge'
  | 'Goodbye';

export type VoiceEmotionStyle =
  | 'happy'
  | 'sad'
  | 'angry'
  | 'scared'
  | 'pain'
  | 'normal'
  | 'serious';

export interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
  intent?: ConversationIntent;
}

export interface ConversationMemoryState {
  activeTopic?: string;
  activeIntent?: ConversationIntent;
  symptoms: string[];
  duration?: string;
  severity?: string;
  frequency?: string;
  location?: string;
  associatedSymptoms: string[];
  existingConditions?: string;
  currentMedications?: string;
  age?: number;
  questionsAsked: string[];
  onsetPattern?: string;
  progression?: string;
  deniedSymptoms?: string[];
  qaHistory?: Array<{ question: string; answer: string }>;
}

export interface PatientAiAssistantResponse {
  reply: string;
  detected_intent: ConversationIntent;
  voice_emotion: VoiceEmotionStyle;
  show_clinical_details: boolean;
  requires_follow_up?: boolean;
  updated_memory: ConversationMemoryState;
  urgency_hint: 'Routine' | 'Prompt' | 'Urgent Emergency';
  risk_score_pct: number;
  critical_red_flags: string[];
  matched_conditions: Array<{
    name: string;
    source_dataset: ClinicalDatasetSource;
    confidence_pct: number;
    urgency_hint: 'Routine' | 'Prompt' | 'Urgent Emergency';
    summary: string;
  }>;
  trained_dataset_insights: string[];
  recommended_department: {
    department_id: string;
    name: string;
    estimated_wait_minutes: number;
  } | null;
  recommended_doctors: AiMatchedDoctor[];
  model_summary: {
    total_unique_records: number;
    datasets_trained: number;
    trained_at: string;
    quietest_hours: string[];
  };
  powered_by: 'gemini' | 'trained-clinical-model';
  disclaimer: string;
}

// ---------------------------------------------------------------------------
// Smart Hospital Enhancement Types (Features 1-12 & Sections A-E)
// ---------------------------------------------------------------------------
export interface HospitalFloorItem {
  floor_number: number;
  floor_name: string;
  subtitle: string;
  emergency_exit_note: string;
  accessibility_note: string;
}

export interface HospitalLocationNode {
  location_id: string;
  name: string;
  category: string;
  floor_number: number;
  wing: string;
  room_code: string;
  coord_x: number;
  coord_y: number;
  wheelchair_accessible: number;
  is_emergency_exit: number;
  directions_note: string;
  hours: string;
  contact_ext: string;
}

export interface PublicQueueBoardItem {
  doctor_id: string;
  doctor_name: string;
  specialty: string;
  department_id: string;
  department_name: string;
  doctor_status: string;
  current_token_serving: string | null;
  waiting_count: number;
  avg_consult_minutes: number;
  active_delay_minutes: number;
  estimated_wait_minutes: number;
}

export interface TreatmentPricingItem {
  pricing_id: string;
  category: 'Consultation' | 'Room Category' | 'Diagnostics' | 'Procedure' | 'Additional Service';
  specialty_department_id: string | null;
  title: string;
  consultation_mode: string;
  min_cost: number;
  max_cost: number;
  unit_label: string;
  included_notes: string;
  excluded_notes: string;
  is_active: number;
}

export interface InsuranceProviderItem {
  provider_id: string;
  provider_name: string;
  plan_types: string;
  cashless_available: number;
  covered_departments: string;
  required_documents: string;
  claim_steps: string;
  desk_phone: string;
  desk_email: string;
  processing_hours: string;
}

export interface VerifiedReviewItem {
  review_id: string;
  patient_id?: string;
  patient_name_display: string;
  doctor_id: string;
  doctor_name?: string;
  department_id: string;
  department_name?: string;
  appointment_id?: string;
  overall_rating: number;
  doctor_rating: number;
  wait_rating: number;
  comment: string;
  is_anonymous: number;
  status?: 'Pending' | 'Approved' | 'Hidden';
  reported_count?: number;
  last_report_reason?: string;
  issue_category?: string;
  admin_reply: string;
  created_at: string;
}

export interface PreparationGuideItem {
  guide_id: string;
  category: string;
  title: string;
  summary: string;
  checklist: string[];
  required_documents: string[];
  faqs: Array<{ q: string; a: string }>;
  department_contact: string;
  reviewed_by: string;
  updated_at: string;
}

export interface HealthAssessmentItem {
  assessment_id: string;
  sleep_hours: number;
  exercise_minutes_week: number;
  hydration_liters: number;
  balanced_diet_score: number;
  stress_score: number;
  smoking_status: string;
  preventive_checkup_recent: number;
  wellness_score: number;
  risk_band: string;
  guidance_summary: string;
  created_at: string;
}

export interface HospitalTransparencyItem {
  item_id: string;
  section_key: 'overview' | 'accreditation' | 'rights' | 'safety' | 'privacy' | 'grievance';
  title: string;
  subtitle: string;
  content: string;
  reference_code: string;
  verified_by: string;
  sort_order: number;
  updated_at: string;
}

export interface CaregiverAuthorizationItem {
  auth_id: string;
  patient_id: string;
  patient_name?: string;
  caregiver_name: string;
  relationship: string;
  caregiver_email: string;
  caregiver_phone?: string;
  access_code?: string;
  permissions: string[];
  consent_confirmed: number;
  is_revoked: number;
  expires_at: string;
  created_at: string;
  revoked_at: string | null;
}

export interface HospitalEventItem {
  event_id: string;
  title: string;
  category: string;
  description: string;
  venue: string;
  event_date: string;
  start_time: string;
  end_time: string;
  status: 'Upcoming' | 'Completed';
  total_seats: number;
  seats_remaining: number;
  organizer: string;
  is_free: number;
}

export interface HospitalGalleryItem {
  media_id: string;
  title: string;
  category: string;
  image_url: string;
  caption: string;
  floor_label: string;
}

export interface HealthArticleItem {
  article_id: string;
  title: string;
  category: string;
  summary: string;
  body: string;
  author_name: string;
  read_minutes: number;
  video_guide_url: string;
  published_date: string;
  is_featured: number;
}

export interface ContactEnquiryItem {
  enquiry_id: string;
  enquiry_type: string;
  full_name: string;
  email: string;
  phone: string;
  department_id: string | null;
  department_name?: string | null;
  subject: string;
  message: string;
  status: 'Open' | 'In Review' | 'Resolved';
  admin_response: string;
  created_at: string;
}

export interface JobVacancyItem {
  vacancy_id: string;
  title: string;
  department_name: string;
  employment_type: string;
  experience_required: string;
  qualifications: string;
  summary: string;
  location: string;
  is_open: number;
  posted_at: string;
}

export interface BankPaymentConfig {
  hospital_name: string;
  bank_account_name: string;
  bank_name: string;
  bank_account_number: string;
  bank_ifsc_code: string;
  bank_upi_id: string;
  bank_qr_image_url: string;
}

export interface AppointmentPaymentItem {
  appointment_id: string;
  patient_id: string;
  doctor_id: string;
  doctor_name?: string;
  doctor_specialty?: string;
  appointment_date?: string;
  time_slot?: string;
  queue_number?: string;
  appointment_status?: string;
  amount: number;
  payment_method: string;
  payment_status: 'Pending Payment' | 'Paid';
  transaction_ref: string;
  paid_for_member: string;
  family_member_name?: string;
  family_relationship?: string;
  paid_at: string | null;
  created_at: string;
}

export interface CampusGuideEntry {
  guide_id: string;
  title: string;
  floor_wing: string;
  directions: string;
  visiting_hours: string;
  accessibility_note: string;
  display_order: number;
  updated_at: string;
}

export interface FamilyMemberItem {
  member_id: string;
  patient_id: string;
  full_name: string;
  relationship: string;
  age: number;
  gender: string;
  blood_group: string;
  phone: string;
  health_conditions: string;
  allergies: string;
  created_at: string;
}

export interface FamilyDoctorRequestItem {
  request_id: string;
  patient_id: string;
  doctor_id: string;
  status: 'Pending' | 'Accepted' | 'Declined';
  patient_note: string;
  doctor_response: string;
  created_at: string;
  responded_at: string | null;
  doctor_name?: string;
  doctor_specialty?: string;
  consultation_fee?: number;
  doctor_photo_url?: string;
  doctor_phone?: string;
  department_name?: string;
  patient_name?: string;
  patient_age?: number;
  patient_gender?: string;
  patient_phone?: string;
  patient_email?: string;
  patient_blood_group?: string;
  patient_medical_history?: string;
  family_members?: FamilyMemberItem[];
}


