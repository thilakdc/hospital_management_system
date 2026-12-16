import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthedRequest, UserRole } from './hospitalRoutes.ts';

interface EnhancementHelpers {
  isoNow: (offsetMinutes?: number) => string;
  todayDate: (offsetDays?: number) => string;
  recalculateDepartmentWaitTimes: (departmentId: string) => void;
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireRole: (...roles: UserRole[]) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
  createNotification: (params: {
    targetRole: UserRole;
    targetDoctorId?: string | null;
    targetPatientId?: string | null;
    title: string;
    message: string;
    severity: 'Emergency' | 'Warning' | 'Info';
  }) => void;
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function registerHospitalEnhancementRoutes(
  app: Express,
  db: DatabaseSync,
  helpers: EnhancementHelpers
): void {
  const {
    isoNow,
    todayDate,
    recalculateDepartmentWaitTimes,
    requireAuth,
    requireRole,
    createNotification,
  } = helpers;

  // -------------------------------------------------------------------------
  // 1. Safe Schema Additions & Feature Tables
  // -------------------------------------------------------------------------
  ensureColumn(db, 'Doctors', 'consultation_modes', "TEXT NOT NULL DEFAULT 'Online,Offline'");
  ensureColumn(db, 'Appointments', 'consultation_mode', "TEXT NOT NULL DEFAULT 'Offline'");
  ensureColumn(db, 'Appointments', 'queue_stage', "TEXT NOT NULL DEFAULT 'Booked'");
  ensureColumn(db, 'Appointments', 'checked_in_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Appointments', 'started_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Appointments', 'completed_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Appointments', 'delay_minutes', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'Appointments', 'delay_reason', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'QueueTokens', 'delay_minutes', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'QueueTokens', 'delay_reason', "TEXT NOT NULL DEFAULT ''");

  db.exec(`
    CREATE TABLE IF NOT EXISTS HospitalFloors (
      floor_number INTEGER PRIMARY KEY,
      floor_name TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      emergency_exit_note TEXT NOT NULL,
      accessibility_note TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HospitalLocations (
      location_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      floor_number INTEGER NOT NULL,
      wing TEXT NOT NULL,
      room_code TEXT NOT NULL,
      coord_x INTEGER NOT NULL,
      coord_y INTEGER NOT NULL,
      wheelchair_accessible INTEGER NOT NULL DEFAULT 1,
      is_emergency_exit INTEGER NOT NULL DEFAULT 0,
      directions_note TEXT NOT NULL,
      hours TEXT NOT NULL DEFAULT '24/7',
      contact_ext TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS TreatmentPricing (
      pricing_id TEXT PRIMARY KEY,
      category TEXT NOT NULL CHECK(category IN ('Consultation', 'Room Category', 'Diagnostics', 'Procedure', 'Additional Service')),
      specialty_department_id TEXT,
      title TEXT NOT NULL,
      consultation_mode TEXT NOT NULL DEFAULT 'Both',
      min_cost INTEGER NOT NULL,
      max_cost INTEGER NOT NULL,
      unit_label TEXT NOT NULL DEFAULT 'per visit',
      included_notes TEXT NOT NULL,
      excluded_notes TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS TreatmentEstimates (
      estimate_id TEXT PRIMARY KEY,
      patient_id TEXT,
      patient_name TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      department_id TEXT,
      consultation_mode TEXT NOT NULL DEFAULT 'Offline',
      selected_items_json TEXT NOT NULL,
      total_min INTEGER NOT NULL,
      total_max INTEGER NOT NULL,
      enquiry_notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Saved',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS InsuranceProviders (
      provider_id TEXT PRIMARY KEY,
      provider_name TEXT NOT NULL,
      plan_types TEXT NOT NULL,
      cashless_available INTEGER NOT NULL DEFAULT 1,
      covered_departments TEXT NOT NULL,
      required_documents TEXT NOT NULL,
      claim_steps TEXT NOT NULL,
      desk_phone TEXT NOT NULL,
      desk_email TEXT NOT NULL,
      processing_hours TEXT NOT NULL DEFAULT 'Mon-Sat 08:30 - 18:00',
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS InsuranceEnquiries (
      enquiry_id TEXT PRIMARY KEY,
      provider_id TEXT,
      applicant_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      policy_number_masked TEXT NOT NULL DEFAULT '',
      department_id TEXT,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending Desk Review',
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS PatientReviews (
      review_id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      patient_name_display TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      department_id TEXT NOT NULL,
      appointment_id TEXT NOT NULL UNIQUE,
      overall_rating INTEGER NOT NULL CHECK(overall_rating BETWEEN 1 AND 5),
      doctor_rating INTEGER NOT NULL CHECK(doctor_rating BETWEEN 1 AND 5),
      wait_rating INTEGER NOT NULL CHECK(wait_rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Approved' CHECK(status IN ('Pending', 'Approved', 'Hidden')),
      reported_count INTEGER NOT NULL DEFAULT 0,
      last_report_reason TEXT NOT NULL DEFAULT '',
      issue_category TEXT NOT NULL DEFAULT 'None',
      admin_reply TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES Patients(patient_id),
      FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id),
      FOREIGN KEY (appointment_id) REFERENCES Appointments(appointment_id)
    );

    CREATE TABLE IF NOT EXISTS PatientPreparationGuides (
      guide_id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      checklist_json TEXT NOT NULL,
      required_documents_json TEXT NOT NULL,
      faqs_json TEXT NOT NULL,
      department_contact TEXT NOT NULL,
      reviewed_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HealthRiskAssessments (
      assessment_id TEXT PRIMARY KEY,
      user_id TEXT,
      patient_id TEXT,
      sleep_hours REAL NOT NULL,
      exercise_minutes_week INTEGER NOT NULL,
      hydration_liters REAL NOT NULL,
      balanced_diet_score INTEGER NOT NULL,
      stress_score INTEGER NOT NULL,
      smoking_status TEXT NOT NULL,
      preventive_checkup_recent INTEGER NOT NULL DEFAULT 0,
      wellness_score INTEGER NOT NULL,
      risk_band TEXT NOT NULL,
      guidance_summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HospitalTransparencyItems (
      item_id TEXT PRIMARY KEY,
      section_key TEXT NOT NULL CHECK(section_key IN ('overview', 'accreditation', 'rights', 'safety', 'privacy', 'grievance')),
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      reference_code TEXT NOT NULL DEFAULT '',
      verified_by TEXT NOT NULL DEFAULT 'Head-Coordinator',
      sort_order INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS CaregiverAuthorizations (
      auth_id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      caregiver_name TEXT NOT NULL,
      relationship TEXT NOT NULL,
      caregiver_email TEXT NOT NULL,
      caregiver_phone TEXT NOT NULL,
      access_code TEXT NOT NULL,
      permissions_json TEXT NOT NULL,
      consent_confirmed INTEGER NOT NULL DEFAULT 1,
      is_revoked INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT,
      FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
    );

    CREATE TABLE IF NOT EXISTS CaregiverAccessLogs (
      log_id TEXT PRIMARY KEY,
      auth_id TEXT NOT NULL,
      patient_id TEXT NOT NULL,
      caregiver_email TEXT NOT NULL,
      action TEXT NOT NULL,
      accessed_sections TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HospitalEvents (
      event_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      venue TEXT NOT NULL,
      event_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Upcoming', 'Completed')),
      total_seats INTEGER NOT NULL,
      seats_remaining INTEGER NOT NULL,
      organizer TEXT NOT NULL DEFAULT 'LifePulse Community Health',
      is_free INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS EventRegistrations (
      registration_id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      patient_id TEXT,
      participant_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      reminder_enabled INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Confirmed' CHECK(status IN ('Confirmed', 'Cancelled')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (event_id) REFERENCES HospitalEvents(event_id)
    );

    CREATE TABLE IF NOT EXISTS HospitalGallery (
      media_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      image_url TEXT NOT NULL,
      caption TEXT NOT NULL,
      floor_label TEXT NOT NULL DEFAULT 'Campus',
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS HealthArticles (
      article_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      body TEXT NOT NULL,
      author_name TEXT NOT NULL,
      read_minutes INTEGER NOT NULL DEFAULT 4,
      video_guide_url TEXT NOT NULL DEFAULT '',
      published_date TEXT NOT NULL,
      is_featured INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ContactEnquiries (
      enquiry_id TEXT PRIMARY KEY,
      enquiry_type TEXT NOT NULL CHECK(enquiry_type IN ('General', 'Department', 'Appointment', 'Insurance', 'Feedback', 'Grievance')),
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      department_id TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open', 'In Review', 'Resolved')),
      admin_response TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS JobVacancies (
      vacancy_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      department_name TEXT NOT NULL,
      employment_type TEXT NOT NULL,
      experience_required TEXT NOT NULL,
      qualifications TEXT NOT NULL,
      summary TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'LifePulse Medical Campus',
      is_open INTEGER NOT NULL DEFAULT 1,
      posted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS JobApplications (
      application_id TEXT PRIMARY KEY,
      vacancy_id TEXT NOT NULL,
      applicant_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      qualification_summary TEXT NOT NULL,
      experience_years REAL NOT NULL DEFAULT 0,
      cover_note TEXT NOT NULL DEFAULT '',
      resume_filename TEXT NOT NULL,
      resume_mime TEXT NOT NULL,
      resume_size_bytes INTEGER NOT NULL,
      resume_data_base64 TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Submitted' CHECK(status IN ('Submitted', 'Shortlisted', 'Interview Scheduled', 'Selected', 'Closed')),
      reviewer_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (vacancy_id) REFERENCES JobVacancies(vacancy_id)
    );

    CREATE TABLE IF NOT EXISTS AuditLogs (
      audit_id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
  `);

  function recordAuditLog(params: {
    actorUserId?: string | null;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string;
    details?: Record<string, unknown>;
  }): void {
    db.prepare(
      `INSERT INTO AuditLogs (audit_id, actor_user_id, actor_role, action, entity_type, entity_id, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      params.actorUserId ?? null,
      params.actorRole,
      params.action,
      params.entityType,
      params.entityId,
      JSON.stringify(params.details ?? {}),
      isoNow()
    );
  }

  // -------------------------------------------------------------------------
  // 2. Seed Realistic Initial Data (Idempotent)
  // -------------------------------------------------------------------------
  const floorCount = (db.prepare('SELECT COUNT(*) AS c FROM HospitalFloors').get() as { c: number }).c;
  if (floorCount === 0) {
    const insertFloor = db.prepare(
      'INSERT INTO HospitalFloors (floor_number, floor_name, subtitle, emergency_exit_note, accessibility_note) VALUES (?, ?, ?, ?, ?)'
    );
    insertFloor.run(
      0,
      'Ground & Basement Parking',
      'Parking Arrival, Main Atrium Reception, Billing, Pharmacy & Emergency Bay',
      'North & South wide double automatic exits directly to ambulance driveway',
      'Step-free ramp at main canopy entrance, wheelchair bay at Reception'
    );
    insertFloor.run(
      1,
      'Floor 1 — Outpatient OPD, Lab & Imaging',
      'General Medicine, Fever Clinic, Laboratory Collection, Radiology & Waiting Lounge',
      'East and West stairwell exits marked with illuminated green signage',
      'Wide central elevator bank + Braille directories & accessible restrooms'
    );
    insertFloor.run(
      2,
      'Floor 2 — Specialist Clinics, ICU & Operation Theatres',
      'Orthopedics, Cardiology, ICU Critical Care, Operation Theatres & Recovery',
      'Pressurized fire-rated stairwell at Wing B and East corridor exit',
      'Bed-sized stretcher elevators connecting ICU, OT, and inpatient wards'
    );
    insertFloor.run(
      3,
      'Floor 3 — Inpatient Wards & Patient Cafeteria',
      'General & Private Patient Wards, Visitor Lounge, Cafeteria & Preventive Counseling',
      'Dual emergency exits near East & West nursing stations',
      'Full step-free corridors, handrailed walkways, and accessible family dining'
    );
  }

  const locCount = (db.prepare('SELECT COUNT(*) AS c FROM HospitalLocations').get() as { c: number }).c;
  if (locCount === 0) {
    const insLoc = db.prepare(
      `INSERT INTO HospitalLocations
       (location_id, name, category, floor_number, wing, room_code, coord_x, coord_y, wheelchair_accessible, is_emergency_exit, directions_note, hours, contact_ext)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const seedLocs: Array<[string, string, string, number, string, string, number, number, number, number, string, string, string]> = [
      ['LOC-PARK', 'Parking Area', 'Parking', 0, 'South Forecourt', 'P-01', 120, 460, 1, 0, 'Basement & surface covered parking; take step-free ramp directly to Main Atrium.', '24/7', 'Ext. 100'],
      ['LOC-RECEP', 'Reception', 'Reception', 0, 'Central Atrium', 'G-01', 420, 380, 1, 0, 'Enter Main Canopy; central helpdesk sits straight ahead beside Central Elevators.', '24/7', 'Ext. 101'],
      ['LOC-EMG', 'Emergency Department', 'Emergency', 0, 'North Trauma Bay', 'G-ER', 140, 140, 1, 0, 'Dedicated ambulance bay & walk-in trauma entrance on the north-west corner.', '24/7', '108 / Ext. 112'],
      ['LOC-PHARM', 'Pharmacy', 'Pharmacy', 0, 'East Concourse', 'G-04', 760, 380, 1, 0, 'East wing of Ground Floor right beside the Outpatient exit lane.', '24/7', 'Ext. 118'],
      ['LOC-BILL', 'Billing Section', 'Billing', 0, 'East Concourse', 'G-03', 760, 190, 1, 0, 'Counters 1–4 for cashless insurance pre-auth and outpatient billing.', '07:30 - 21:00', 'Ext. 122'],
      ['LOC-EXIT-0', 'Ground Emergency Exit (North)', 'Emergency Exit', 0, 'North Wing', 'EX-G1', 880, 90, 1, 1, 'Wide automated emergency exit opening to Assembly Point A.', '24/7', 'Safety'],
      ['LOC-ELEV-0', 'Central Elevator & Ramp Hub', 'Connector', 0, 'Central Core', 'EL-0', 500, 260, 1, 0, 'Step-free high-capacity elevators connecting Ground through Floor 3.', '24/7', ''],
      ['LOC-OPD', 'OPD Consultation Suites', 'OPD', 1, 'Wing A', '101-110', 220, 180, 1, 0, 'Exit Central Elevators onto Floor 1 and turn left toward Suites 101–110 (Dr. Shashi Kiran Suite 104, Head-Coordinator Suite 101).', '08:00 - 20:00', 'Ext. 201'],
      ['LOC-WAIT1', 'Waiting Areas (OPD Lounge)', 'Waiting Area', 1, 'Central Atrium', '100-W', 480, 360, 1, 0, 'Seating lounge with live digital queue screen immediately beside Reception.', '07:30 - 20:30', ''],
      ['LOC-LAB', 'Laboratory', 'Laboratory', 1, 'East Wing', '114', 770, 170, 1, 0, 'Turn right from Central Elevators on Floor 1 for phlebotomy and sample drop-off.', '07:00 - 21:00', 'Ext. 214'],
      ['LOC-RAD', 'Radiology & Diagnostics', 'Radiology', 1, 'East Wing', '120', 770, 370, 1, 0, 'X-Ray, Ultrasound, and CT scanning corridor past the Laboratory.', '07:30 - 21:00', 'Ext. 220'],
      ['LOC-REST1', 'Restrooms (Floor 1 Accessible)', 'Restroom', 1, 'Central Core', 'WC-1', 210, 410, 1, 0, 'Wheelchair-accessible and family restrooms opposite OPD Waiting Lounge.', '24/7', ''],
      ['LOC-EXIT-1', 'Floor 1 Emergency Exit (East)', 'Emergency Exit', 1, 'East Stairwell', 'EX-1E', 900, 100, 0, 1, 'Illuminated emergency evacuation stairwell down to East Courtyard.', '24/7', 'Safety'],
      ['LOC-ELEV-1', 'Central Elevator Hub', 'Connector', 1, 'Central Core', 'EL-1', 500, 260, 1, 0, 'Elevators to Ground, Floor 2, and Floor 3.', '24/7', ''],
      ['LOC-ORTHO', 'Specialist Wing B (Orthopedics)', 'OPD', 2, 'Wing B', '212', 200, 190, 1, 0, 'Turn left from Floor 2 Elevators for Orthopedics & Spine Suite 212 (Dr. Vineeth).', '09:00 - 18:00', 'Ext. 312'],
      ['LOC-ICU', 'ICU (Intensive Care Unit)', 'ICU', 2, 'North Restricted Zone', '202-ICU', 500, 110, 1, 0, 'Badge-controlled critical care unit with dedicated visitor waiting bay.', '24/7', 'Ext. 302'],
      ['LOC-OT', 'Operation Theatres', 'Operation Theatre', 2, 'East Sterile Zone', '220-OT', 790, 220, 1, 0, 'Sterile surgical complex; family waiting lounge outside main double doors.', '24/7', 'Ext. 320'],
      ['LOC-EXIT-2', 'Floor 2 Emergency Exit', 'Emergency Exit', 2, 'West Stairwell', 'EX-2W', 100, 440, 0, 1, 'Fire-rated evacuation corridor to West Terrace.', '24/7', 'Safety'],
      ['LOC-ELEV-2', 'Central Elevator Hub', 'Connector', 2, 'Central Core', 'EL-2', 500, 280, 1, 0, 'Elevators connecting all hospital levels.', '24/7', ''],
      ['LOC-WARD', 'Patient Wards (General & Suites)', 'Patient Wards', 3, 'Wing A & B', '301-330', 240, 200, 1, 0, 'Inpatient recovery rooms and nursing stations overlooking the atrium.', '24/7', 'Ext. 401'],
      ['LOC-CAFE', 'Cafeteria & Nutrition Lounge', 'Cafeteria', 3, 'South Terrace', '340', 760, 340, 1, 0, 'Fresh clinical-grade meals, herbal teas, and visitor dining.', '07:00 - 21:30', 'Ext. 440'],
      ['LOC-REST3', 'Restrooms (Floor 3)', 'Restroom', 3, 'Central Core', 'WC-3', 760, 150, 1, 0, 'Wheelchair-accessible restrooms beside the Cafeteria corridor.', '24/7', ''],
      ['LOC-EXIT-3', 'Floor 3 Emergency Exit', 'Emergency Exit', 3, 'East Stairwell', 'EX-3E', 900, 110, 0, 1, 'Direct stairwell to exterior courtyard assembly zone.', '24/7', 'Safety'],
      ['LOC-ELEV-3', 'Central Elevator Hub', 'Connector', 3, 'Central Core', 'EL-3', 500, 260, 1, 0, 'Step-free elevators to Floors 0–2.', '24/7', ''],
    ];
    for (const r of seedLocs) insLoc.run(...r);
  }

  const priceCount = (db.prepare('SELECT COUNT(*) AS c FROM TreatmentPricing').get() as { c: number }).c;
  if (priceCount === 0) {
    const insPrice = db.prepare(
      `INSERT INTO TreatmentPricing
       (pricing_id, category, specialty_department_id, title, consultation_mode, min_cost, max_cost, unit_label, included_notes, excluded_notes, is_active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );
    const seedPrices: Array<[string, string, string | null, string, string, number, number, string, string, string]> = [
      ['PRC-CON-GEN', 'Consultation', 'DEPT-GEN', 'General Medicine Specialist Consultation', 'Both', 110, 120, 'per visit', 'Comprehensive symptom evaluation & digital prescription', 'Follow-up laboratory tests or medications'],
      ['PRC-CON-ORT', 'Consultation', 'DEPT-ORT', 'Orthopedics & Spine Specialist Consultation', 'Both', 130, 150, 'per visit', 'Joint/spine physical assessment & rehabilitation plan', 'X-ray/MRI imaging or bracing aids'],
      ['PRC-RM-GEN', 'Room Category', null, 'General Ward Bed', 'Offline', 75, 110, 'per day', 'Standard nursing monitoring & meals', 'Specialist procedures & pharmacy consumables'],
      ['PRC-RM-SEMI', 'Room Category', null, 'Semi-Private Twin Suite', 'Offline', 130, 180, 'per day', 'Twin occupancy room, nursing care, visitor chair', 'Diagnostics & surgical implants'],
      ['PRC-RM-PVT', 'Room Category', null, 'Private Deluxe Care Suite', 'Offline', 220, 300, 'per day', 'Private room, companion sofa, dedicated nursing call', 'ICU transfer or external medications'],
      ['PRC-RM-ICU', 'Room Category', null, 'Intensive Care Unit (ICU) Bay', 'Offline', 420, 620, 'per day', 'Continuous telemetry & 1:1 critical care nursing', 'Ventilator consumables & blood products'],
      ['PRC-LAB-CBC', 'Diagnostics', 'DEPT-GEN', 'Complete Blood Count (CBC) & Fever Panel', 'Offline', 35, 65, 'per panel', 'Sample phlebotomy & digital lab report', 'Specialist repeat consultation'],
      ['PRC-LAB-MET', 'Diagnostics', 'DEPT-END', 'Comprehensive Metabolic, Lipid & HbA1c Panel', 'Offline', 55, 95, 'per panel', 'Fasting lipid, liver, kidney & glucose markers', 'Home sample pickup fee'],
      ['PRC-RAD-XRAY', 'Diagnostics', 'DEPT-ORT', 'Digital X-Ray (Chest or Joint)', 'Offline', 45, 75, 'per scan', 'Digital image capture & radiologist report', 'Contrast dye study'],
      ['PRC-RAD-MRI', 'Diagnostics', 'DEPT-NEU', 'MRI Spine or Brain Diagnostic Scan', 'Offline', 240, 380, 'per scan', 'High-resolution imaging & radiologist report', 'Sedation anesthesia if needed'],
      ['PRC-PROC-PHY', 'Procedure', 'DEPT-ORT', 'Guided Physiotherapy & Joint Rehab Session', 'Offline', 60, 95, 'per session', 'Therapist-guided mobility session & home plan', 'Take-home orthopedic braces'],
      ['PRC-SVC-ECG', 'Additional Service', 'DEPT-CRD', '12-Lead ECG & Cardiac Rhythm Check', 'Offline', 30, 50, 'per test', 'Resting 12-lead ECG tracing & clinician review', '24-hour Holter monitoring'],
    ];
    for (const p of seedPrices) insPrice.run(...p, isoNow());
  }

  const insCount = (db.prepare('SELECT COUNT(*) AS c FROM InsuranceProviders').get() as { c: number }).c;
  if (insCount === 0) {
    const insProv = db.prepare(
      `INSERT INTO InsuranceProviders
       (provider_id, provider_name, plan_types, cashless_available, covered_departments, required_documents, claim_steps, desk_phone, desk_email, processing_hours, is_active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );
    const seedProviders: Array<[string, string, string, number, string, string, string, string, string, string]> = [
      [
        'INS-STAR',
        'Star Health & Allied Insurance',
        'Family Floater, Senior Citizens Red Carpet, Comprehensive Health',
        1,
        'General Medicine, Orthopedics, Cardiology, Emergency, Surgery',
        'Health Policy E-Card, Government Photo ID, Consultation Prescription, Diagnostic Reports',
        '1. Visit Billing & TPA Desk (Ground Floor G-03) with Policy Card -> 2. Submit pre-authorization 24h ahead (or within 6h for emergency) -> 3. Insurer reviews & confirms approval -> 4. Final settlement on discharge.',
        '+91-80-4000-1201',
        'tpa.star@lifepulse.example',
        'Mon-Sat 08:00 - 19:00',
      ],
      [
        'INS-HDFC',
        'HDFC ERGO Health Insurance',
        'Optima Secure, my:Health Suraksha, Corporate Group Mediclaim',
        1,
        'All Inpatient Wards, ICU, Orthopedics, General Medicine, Radiology',
        'TPA Health Card, Aadhar/Passport ID, Doctor Advice Note, Prior Treatment History',
        '1. Present HDFC ERGO digital card at Insurance Desk -> 2. Desk uploads clinical estimation -> 3. Insurer sends initial pre-auth verification -> 4. Final bill cleared at discharge.',
        '+91-80-4000-1202',
        'tpa.hdfc@lifepulse.example',
        '24/7 Emergency TPA Desk',
      ],
      [
        'INS-ICICI',
        'ICICI Lombard Healthcare',
        'Complete Health Insurance, Elevate, Corporate Health Shield',
        1,
        'Emergency Trauma, General Medicine, Cardiology, Orthopedics, Lab & Imaging',
        'Insurer E-Card, Photo ID, Admission Note, Diagnostic Summary',
        '1. Verify network eligibility with Billing Section -> 2. Submit signed claim request form -> 3. Track authorization via SMS/caregiver desk -> 4. Reimburse or cashless settlement upon insurer approval.',
        '+91-80-4000-1203',
        'tpa.icici@lifepulse.example',
        'Mon-Sat 08:30 - 18:30',
      ],
      [
        'INS-NIVA',
        'Niva Bupa Health Insurance',
        'ReAssure 2.0, HeartBeat, Senior First',
        1,
        'General Medicine, Orthopedics, Pulmonology, ICU, Daycare Procedures',
        'Policy Copy, KYC Photo ID, Attending Physician Note',
        '1. Contact Insurance Desk before admission -> 2. Submit policy & ID -> 3. Insurer TPA validates waiting periods & coverage -> 4. Hospital processes bill after insurer confirmation.',
        '+91-80-4000-1204',
        'tpa.niva@lifepulse.example',
        'Mon-Sat 08:30 - 18:00',
      ],
      [
        'INS-CARE',
        'Care Health Insurance',
        'Care Supreme, Care Advantage, Senior Citizens',
        0,
        'Reimbursement-supported across OPD, Diagnostics, and Inpatient Admissions',
        'Itemized Paid Invoices, Discharge Summary, Signed Claim Form, Lab Reports',
        '1. Complete treatment and collect stamped itemized bills from Billing G-03 -> 2. Collect physician-signed discharge summary -> 3. Upload documents to Care Health reimbursement portal.',
        '+91-80-4000-1205',
        'tpa.care@lifepulse.example',
        'Mon-Fri 09:00 - 17:30',
      ],
    ];
    for (const p of seedProviders) insProv.run(...p, isoNow());
  }

  const prepCount = (db.prepare('SELECT COUNT(*) AS c FROM PatientPreparationGuides').get() as { c: number }).c;
  if (prepCount === 0) {
    const insPrep = db.prepare(
      `INSERT INTO PatientPreparationGuides
       (guide_id, category, title, summary, checklist_json, required_documents_json, faqs_json, department_contact, reviewed_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const seedGuides: Array<[string, string, string, string, string[], string[], Array<{ q: string; a: string }>, string, string]> = [
      [
        'PREP-FIRST',
        'First-time visitors',
        'First-Time Hospital Visit Guide',
        'Helpful orientation steps for arriving at LifePulse, checking in at Reception, and finding your department smoothly.',
        [
          'Arrive 15–20 minutes prior to your appointment slot for registration check-in.',
          'Keep your digital appointment confirmation or queue token handy.',
          'Note your current allergies, regular medications, and chief symptoms.',
          'Confirm parking or wheelchair assistance at Ground Floor Reception if needed.',
        ],
        ['Government-issued Photo ID', 'Prior medical summary or prescriptions (if any)', 'Insurance E-Card (if applicable)'],
        [
          { q: 'Where should I go first upon arrival?', a: 'Proceed to the Central Atrium Reception (Ground Floor G-01) or check your live queue tracker online.' },
          { q: 'Is wheelchair assistance available?', a: 'Yes, step-free ramps and wheelchairs are available free of charge at Reception.' },
        ],
        'Reception Helpdesk · Ext. 101 · Ground Floor G-01',
        'LifePulse Patient Care Team',
      ],
      [
        'PREP-OPD',
        'Outpatient consultations',
        'Outpatient Consultation Preparation',
        'Steps to make your specialist outpatient consultation clear, thorough, and unhurried.',
        [
          'Write down the onset date, triggers, and questions about your symptoms.',
          'Bring a clear list or photo of all current prescriptions, supplements, and dosages.',
          'Check whether your consultation is Online Video or Offline In-Person on your booking.',
          'Monitor your live token queue 30 minutes before your slot.',
        ],
        ['Photo ID', 'Recent lab reports or imaging films (last 6 months)', 'List of active medications'],
        [
          { q: 'What happens if I arrive late for my slot?', a: 'Notify Reception or the coordinator desk; the clinic will advise on the next open slot.' },
        ],
        'OPD Coordinator · Ext. 201 · Floor 1 Wing A',
        'Dr. Shashi Kiran (General Medicine)',
      ],
      [
        'PREP-BLOOD',
        'Blood tests',
        'Blood Tests & Laboratory Sample Guidelines',
        'General hospital laboratory preparation instructions. Always confirm whether your specific test requires fasting with your doctor.',
        [
          'Verify with your ordering physician or lab desk whether your panel requires 8–12 hours overnight fasting (water is typically permitted unless instructed otherwise).',
          'Wear a loose-sleeved shirt for comfortable phlebotomy access.',
          'Stay well hydrated with plain water before your draw unless your doctor advises fluid restriction.',
          'Report any history of fainting during blood draws to the technician before starting.',
        ],
        ['Signed Lab Requisition Order', 'Photo ID & Queue Token'],
        [
          { q: 'When are routine blood test reports available?', a: 'Most routine panels post digitally inside your Patient Portal within 4–8 hours.' },
        ],
        'Central Laboratory · Ext. 214 · Floor 1 Room 114',
        'Clinical Pathology Department',
      ],
      [
        'PREP-IMG',
        'Medical imaging',
        'Medical Imaging (X-Ray, Ultrasound, CT & MRI)',
        'Standard preparation awareness for safe diagnostic imaging scans.',
        [
          'Remove metallic jewelry, watches, belts, and hairpins before MRI/X-Ray scans.',
          'Inform the radiology technologist immediately if you may be pregnant or have metal implants, pacemakers, or contrast allergies.',
          'Follow any specific bladder or meal timing written on your physician radiology order.',
          'Bring prior scans so the radiologist can compare changes accurately.',
        ],
        ['Physician Imaging Order', 'Previous Scan Films/CDs', 'Kidney function (creatinine) report if contrast study ordered'],
        [
          { q: 'Can a family member wait nearby during my scan?', a: 'Yes, comfortable waiting seating is located right outside Room 120.' },
        ],
        'Radiology Desk · Ext. 220 · Floor 1 Room 120',
        'Diagnostic Radiology Team',
      ],
      [
        'PREP-SURG',
        'Surgery preparation',
        'Pre-Operative & Surgery Preparation',
        'Staff-reviewed administrative and general readiness checklist before a planned procedure. Your surgeon and anesthesiologist provide your personal medical instructions.',
        [
          'Follow ONLY your surgeon and anesthesiologist’s written instructions regarding fasting times and whether to take or pause regular morning medications.',
          'Arrange an adult companion to accompany you and assist during recovery/discharge.',
          'Leave valuables and jewelry at home; bathe with plain or recommended soap as advised.',
          'Complete pre-anesthesia clearance and insurance pre-authorization 24–48 hours prior.',
        ],
        ['Pre-Anesthesia Clearance Note', 'Signed Surgical Consent', 'Insurance Pre-Auth Approval & Photo ID'],
        [
          { q: 'Can I take my morning blood pressure or diabetes tablet?', a: 'Do NOT guess—confirm each medication directly with your surgeon or anesthesiologist prior to surgery day.' },
        ],
        'Surgical Scheduling Desk · Ext. 320 · Floor 2 Wing East',
        'Surgical & Anesthesia Board',
      ],
      [
        'PREP-ADM',
        'Hospital admission',
        'Planned Hospital Admission Guide',
        'What to bring and complete at the Admission & Billing desk for smooth inpatient check-in.',
        [
          'Bring physician admission order and confirm room category preference (General, Semi-Private, Private).',
          'Pack comfortable loose clothing, basic toiletries, spectacles, and regular non-prescription comfort items.',
          'Submit insurance E-Card or deposit details at Billing Section G-03.',
          'Designate your primary family caregiver contact at the nurses station.',
        ],
        ['Admission Order', 'Photo ID of Patient & Attendant', 'Insurance Policy / Deposit Receipt'],
        [
          { q: 'Are caregiver visiting hours restricted?', a: 'General wards allow designated attendants; ICU visiting follows strict infection-control windows.' },
        ],
        'Admissions & Billing · Ext. 122 · Ground Floor G-03',
        'Head-Coordinator Office',
      ],
      [
        'PREP-INPAT',
        'Inpatient stays',
        'Inpatient Stay & Ward Guidelines',
        'Visitor etiquette, meal timing, and safety routines during your inpatient stay.',
        [
          'Keep call-bell within reach and use bedside handrails when stepping out of bed.',
          'Inform ward nurses before taking any outside food or home supplements.',
          'Limit visitor numbers at bedside to support rest and infection control.',
          'Optionally grant scoped Caregiver Access inside your Patient Portal for updates.',
        ],
        ['Patient Identification Wristband (worn throughout stay)', 'Visitor Pass at Nurses Desk'],
        [
          { q: 'Are meals provided for patients?', a: 'Yes, therapeutic clinical diets tailored to your physician’s guidance are served from our Nutrition Kitchen.' },
        ],
        'Ward Nursing Station · Ext. 401 · Floor 3',
        'Inpatient Nursing Administration',
      ],
      [
        'PREP-DISCH',
        'Discharge procedures',
        'Hospital Discharge Checklist',
        'Clear steps from physician discharge approval through final billing and home care review.',
        [
          'Review your signed Discharge Summary, medication schedule, and red-flag symptoms with the ward doctor/nurse.',
          'Collect original imaging films, lab reports, and pharmacy take-home medicines.',
          'Complete final cashless insurance clearance or itemized billing at Ground Floor G-03.',
          'Confirm your scheduled follow-up appointment date before leaving campus.',
        ],
        ['Signed Discharge Summary', 'Prescription & Pharmacy Bill', 'Final Cleared Billing Receipt'],
        [
          { q: 'How long does insurance discharge clearance take?', a: 'Insurers typically take 2–4 hours after final bill upload to issue final cashless sign-off.' },
        ],
        'Discharge & Billing Desk · Ext. 122 · Ground Floor G-03',
        'Head-Coordinator Office',
      ],
      [
        'PREP-FOLLOW',
        'Follow-up appointments',
        'Follow-Up Visit Preparation',
        'Make every follow-up appointment count by tracking recovery milestones since your last visit.',
        [
          'Bring your previous prescription, discharge summary, and any new test results.',
          'Note symptom improvements, side effects, or blood pressure/glucose logs recorded at home.',
          'Share updated care instructions with authorized family caregivers if desired.',
        ],
        ['Previous Consultation Record / Discharge Summary', 'New Lab or Home Monitoring Logs'],
        [
          { q: 'Can I book an online follow-up?', a: 'Yes, doctors supporting Online mode can review reports remotely once booked.' },
        ],
        'OPD Scheduling Desk · Ext. 201',
        'LifePulse Outpatient Team',
      ],
    ];
    for (const g of seedGuides) {
      insPrep.run(g[0], g[1], g[2], g[3], JSON.stringify(g[4]), JSON.stringify(g[5]), JSON.stringify(g[6]), g[7], g[8], isoNow());
    }
  }

  const transCount = (db.prepare('SELECT COUNT(*) AS c FROM HospitalTransparencyItems').get() as { c: number }).c;
  if (transCount === 0) {
    const insTrans = db.prepare(
      `INSERT INTO HospitalTransparencyItems
       (item_id, section_key, title, subtitle, content, reference_code, verified_by, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const seedTrans: Array<[string, string, string, string, string, string, string, number]> = [
      ['TRN-OVR-1', 'overview', 'LifePulse Smart Multi-Specialty Hospital Overview', 'Patient-Centered Clinical Governance', 'LifePulse operates integrated outpatient consultations, 24/7 emergency triage, diagnostic imaging, laboratory testing, and transparent queue management coordinated under direct physician oversight.', 'LP-GOV-01', 'Head-Coordinator', 1],
      ['TRN-ACC-1', 'accreditation', 'Clinical Safety & Hygiene Registration', 'Hospital Operations Registry (Admin-Verified)', 'Facility sanitation, sterilization logs, biomedical waste compliance, and pharmacy cold-chain monitoring are maintained under internal hospital safety SOPs. (Only verified institutional records maintained by administration are listed here.)', 'LP-SAFE-2026', 'Head-Coordinator', 2],
      ['TRN-RIG-1', 'rights', 'Patient Rights & Responsibilities', 'Respect, Informed Consent & Cost Clarity', 'Patients have the right to respectful care, clear explanations of diagnosis and treatment options, indicative cost estimates prior to planned procedures, privacy of medical records, and caregiver consent control.', 'LP-PRR-03', 'Medical Ethics Committee', 3],
      ['TRN-SAF-1', 'safety', 'Infection Prevention & Clinical Safety Practices', 'Hand Hygiene, Sterilization & Double-Check Protocols', 'Every clinical suite enforces WHO 5-Moment hand hygiene, single-use sterile disposables, double-identifier patient verification before lab/medication administration, and dedicated isolation pathways.', 'LP-IPC-04', 'Infection Control Nurse Lead', 4],
      ['TRN-PRV-1', 'privacy', 'Medical Record Confidentiality & Access Control', 'Role-Based Access & Caregiver Scoping', 'Medical records, emergency triage notes, and diagnostic summaries are accessible strictly to authenticated patients, treating doctors, authorized administrators, and explicitly consented caregivers.', 'LP-PRIV-05', 'Security & Privacy Officer', 5],
      ['TRN-GRV-1', 'grievance', 'Grievance Redressal Workflow', 'Direct Escalation to Head-Coordinator', 'Patients or families may raise service, billing, or safety concerns via the Contact & Grievance portal or Reception G-01. Grievances receive an instant tracking ID and formal review within 24–48 hours by the Head-Coordinator.', 'LP-GRV-06', 'Head-Coordinator', 6],
    ];
    for (const t of seedTrans) insTrans.run(...t, isoNow());
  }

  const eventCount = (db.prepare('SELECT COUNT(*) AS c FROM HospitalEvents').get() as { c: number }).c;
  if (eventCount === 0) {
    const insEvt = db.prepare(
      `INSERT INTO HospitalEvents
       (event_id, title, category, description, venue, event_date, start_time, end_time, status, total_seats, seats_remaining, organizer, is_free, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const seedEvents: Array<[string, string, string, string, string, string, string, string, string, number, number, string, number]> = [
      ['EVT-BP-CAMP', 'Free Blood Pressure, Diabetes & Fever Screening Camp', 'Free Medical Camp', 'Walk-in vital signs check, fasting/random blood glucose screening, and general preventive consultation guidance with LifePulse clinicians.', 'Main Atrium & OPD Lounge (Floor 1)', todayDate(4), '09:00', '13:30', 'Upcoming', 80, 64, 'Dr. Shashi Kiran & Nursing Team', 1],
      ['EVT-BLOOD', 'LifePulse Community Blood Donation Drive', 'Blood Donation', 'Safe voluntary whole-blood donation conducted by certified blood bank specialists with refreshments and donor health screening.', 'Ground Floor East Concourse', todayDate(9), '09:30', '16:00', 'Upcoming', 60, 48, 'LifePulse Blood Bank Unit', 1],
      ['EVT-VAX', 'Adult & Senior Flu Vaccination Drive', 'Vaccination Drive', 'Seasonal influenza and pneumococcal immunization awareness and administration clinic for adults and senior citizens.', 'Floor 1 Room 108', todayDate(14), '10:00', '15:00', 'Upcoming', 50, 39, 'Preventive Medicine Unit', 1],
      ['EVT-SPINE', 'Joint Mobility, Posture & Ergonomics Workshop', 'Specialist Camp', 'Interactive session led by orthopedics team covering office ergonomics, sciatica prevention, and knee strengthening.', 'Floor 3 Seminar Lounge', todayDate(18), '11:00', '13:00', 'Upcoming', 45, 37, 'Dr. Vineeth (Orthopedics)', 1],
      ['EVT-PAST-1', 'World Heart & Hypertension Awareness Seminar', 'Health Awareness', 'Educational seminar on home BP monitoring, dietary sodium reduction, and early cardiac warning recognition.', 'Main Auditorium', todayDate(-12), '10:00', '12:30', 'Completed', 70, 0, 'Head-Coordinator & Clinical Faculty', 1],
    ];
    for (const e of seedEvents) insEvt.run(...e, isoNow());
  }

  const galleryCount = (db.prepare('SELECT COUNT(*) AS c FROM HospitalGallery').get() as { c: number }).c;
  if (galleryCount === 0) {
    const insGal = db.prepare(
      'INSERT INTO HospitalGallery (media_id, title, category, image_url, caption, floor_label, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const seedGallery: Array<[string, string, string, string, string, string, number]> = [
      ['GAL-01', 'Sunlit Central Reception Atrium', 'Reception & Atrium', '/src/assets/images/lifepulse_atrium_hero_1797424223786.jpg', 'Step-free main entrance canopy, check-in desks, and botanical calm atrium.', 'Ground Floor', 1],
      ['GAL-02', 'Outpatient Triage & Registration Desk', 'Reception & Atrium', '/src/assets/images/hospital_triage_reception_1797067687382.jpg', 'Dedicated outpatient check-in and digital token coordination desk.', 'Ground & Floor 1', 2],
      ['GAL-03', 'Diagnostic & Ambient Care Corridor', 'Diagnostics & Lab', '/src/assets/images/lifepulse_diagnostic_ambient_1797424223566.jpg', 'Streamlined laboratory phlebotomy and imaging wing with minimal walk distance.', 'Floor 1 East Wing', 3],
      ['GAL-04', 'Clinical Coordination & ICU Monitoring Suite', 'Critical Care & Command', '/src/assets/images/clinical_command_suite_1797067686325.jpg', 'Centralized clinical visibility hub supporting emergency prioritization and ward coordination.', 'Floor 2', 4],
      ['GAL-05', 'Multidisciplinary Clinical Care Team', 'Clinical Teams', '/src/assets/images/hospital_care_team_1797067686202.jpg', 'Specialists, residents, and nursing coordinators reviewing morning rounds.', 'Campus Wide', 5],
      ['GAL-06', 'Patient Recovery & Sanctuary Lounge', 'Wards & Comfort', '/src/assets/images/lifepulse_portal_sanctuary_1797424223756.jpg', 'Quiet sunlit waiting and family comfort zones built to reduce clinical anxiety.', 'Floor 3', 6],
    ];
    for (const g of seedGallery) insGal.run(...g, isoNow());
  }

  const articleCount = (db.prepare('SELECT COUNT(*) AS c FROM HealthArticles').get() as { c: number }).c;
  if (articleCount === 0) {
    const insArt = db.prepare(
      `INSERT INTO HealthArticles
       (article_id, title, category, summary, body, author_name, read_minutes, video_guide_url, published_date, is_featured)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const seedArticles: Array<[string, string, string, string, string, string, number, string, string, number]> = [
      [
        'ART-FEVER',
        'Recognizing Viral Fever vs. Dengue & Typhoid Warning Signs',
        'Seasonal Awareness',
        'How to track temperature curves safely at home and recognize red-flag symptoms requiring prompt lab evaluation.',
        'Most seasonal viral fevers ease within 3–4 days with adequate oral hydration and rest. Seek medical evaluation if high fever persists beyond 48 hours, or if you develop severe retro-orbital headache, joint aches, persistent vomiting, rash, or dizziness. Do not take aspirin or unprescribed painkillers during suspected dengue fever.',
        'Dr. Shashi Kiran',
        4,
        '',
        todayDate(-5),
        1,
      ],
      [
        'ART-BACK',
        'Protecting Your Lower Back & Spine During Desk Work',
        'Preventive Orthopedics',
        'Practical posture adjustments, micro-break stretches, and warning signs of sciatica.',
        'Sitting continuously loads lumbar discs. Keep feet flat, knees level with hips, and take a 2-minute standing mobility break every 40 minutes. Seek orthopedic evaluation if back pain radiates down one leg, causes numbness/tingling, or follows an injury.',
        'Dr. Vineeth',
        5,
        '',
        todayDate(-9),
        1,
      ],
      [
        'ART-HYDRATE',
        'Hydration, Sleep & Immunity: Building Daily Preventive Resilience',
        'Wellness & Lifestyle',
        'Evidence-based habits that lower metabolic stress and support cardiovascular and immune health.',
        'Consistent 7–8 hours of sleep, 150 minutes of weekly moderate movement, balanced fiber-rich meals, and steady water intake measurably lower blood pressure variability and seasonal infection severity.',
        'Head-Coordinator',
        3,
        '',
        todayDate(-14),
        0,
      ],
      [
        'ART-PREP',
        'How to Prepare Questions Before Your Specialist Appointment',
        'Patient Guides',
        'Make the most of your consultation time with an organized 3-point symptom and medication note.',
        'Bring a timeline of when symptoms started, what makes them better or worse, all current tablets/supplements, and your top two questions. This allows your physician to focus quickly on safe, accurate care.',
        'LifePulse Care Education Team',
        3,
        '',
        todayDate(-20),
        0,
      ],
    ];
    for (const a of seedArticles) insArt.run(...a);
  }

  const jobCount = (db.prepare('SELECT COUNT(*) AS c FROM JobVacancies').get() as { c: number }).c;
  if (jobCount === 0) {
    const insJob = db.prepare(
      `INSERT INTO JobVacancies
       (vacancy_id, title, department_name, employment_type, experience_required, qualifications, summary, location, is_open, posted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );
    insJob.run(
      'JOB-NUR-01',
      'Registered Staff Nurse — Emergency & Triage',
      'Emergency & Trauma',
      'Full-Time',
      '2–5 Years',
      'B.Sc Nursing / GNM with BLS & ACLS certification',
      'Frontline triage vitals assessment, patient stabilization, and digital queue coordination in our Emergency Trauma Wing.',
      'LifePulse Medical Campus · Ground Floor',
      isoNow(-1440)
    );
    insJob.run(
      'JOB-LAB-01',
      'Clinical Laboratory Technologist',
      'Central Laboratory',
      'Full-Time',
      '1–4 Years',
      'B.Sc MLT / DMLT',
      'Automated hematology, biochemistry analyzer operation, quality control, and timely diagnostic reporting.',
      'LifePulse Medical Campus · Floor 1',
      isoNow(-2880)
    );
    insJob.run(
      'JOB-PHY-01',
      'Orthopedic Physiotherapist',
      'Orthopedics & Rehab',
      'Full-Time',
      '2+ Years',
      'BPT / MPT (Musculoskeletal)',
      'Post-operative joint mobility therapy, spine rehabilitation, and outpatient sports injury recovery programs.',
      'LifePulse Medical Campus · Floor 2',
      isoNow(-4320)
    );
  }

  // -------------------------------------------------------------------------
  // 3. Helper: Shortest Multi-Floor Navigation Route Solver
  // -------------------------------------------------------------------------
  function computeNavigationRoute(fromId: string, toId: string, wheelchairOnly: boolean) {
    const locs = db.prepare('SELECT * FROM HospitalLocations').all() as Array<{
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
    }>;

    const byId = new Map(locs.map((l) => [l.location_id, l]));
    const start = byId.get(fromId);
    const dest = byId.get(toId);
    if (!start || !dest) return null;
    if (wheelchairOnly && (!start.wheelchair_accessible || !dest.wheelchair_accessible)) {
      return { blockedByAccessibility: true, start, dest, steps: [] as Array<Record<string, unknown>>, instructions: [] as string[] };
    }

    const steps: Array<Record<string, unknown>> = [];
    const instructions: string[] = [];

    if (start.location_id === dest.location_id) {
      steps.push(start);
      instructions.push(`You are currently at ${start.name} (${start.room_code}, Floor ${start.floor_number}).`);
      return { blockedByAccessibility: false, start, dest, steps, instructions };
    }

    if (start.floor_number === dest.floor_number) {
      steps.push(start, dest);
      instructions.push(`Start at ${start.name} (${start.room_code}, Floor ${start.floor_number} · ${start.wing}).`);
      instructions.push(`Follow the step-free ${wheelchairOnly ? 'wheelchair-accessible ' : ''}corridor signage on Floor ${start.floor_number} to ${dest.name} (${dest.room_code} · ${dest.wing}).`);
      instructions.push(dest.directions_note);
      return { blockedByAccessibility: false, start, dest, steps, instructions };
    }

    const startElev = locs.find((l) => l.floor_number === start.floor_number && l.category === 'Connector') || start;
    const destElev = locs.find((l) => l.floor_number === dest.floor_number && l.category === 'Connector') || dest;

    steps.push(start);
    if (startElev.location_id !== start.location_id) steps.push(startElev);
    if (destElev.location_id !== startElev.location_id) steps.push(destElev);
    if (dest.location_id !== destElev.location_id) steps.push(dest);

    const floorLabel = (f: number) => (f === 0 ? 'Ground Floor' : `Floor ${f}`);
    instructions.push(`Start at ${start.name} (${start.room_code}, ${floorLabel(start.floor_number)}).`);
    if (startElev.location_id !== start.location_id) {
      instructions.push(`Walk along the ${wheelchairOnly ? 'step-free accessible ' : ''}central corridor to ${startElev.name} (${startElev.room_code}).`);
    }
    instructions.push(
      `Take the Central Step-Free Elevator ${dest.floor_number > start.floor_number ? 'up' : 'down'} from ${floorLabel(start.floor_number)} to ${floorLabel(dest.floor_number)}.`
    );
    instructions.push(`Exit elevator onto ${floorLabel(dest.floor_number)} and proceed to ${dest.name} (${dest.room_code} · ${dest.wing}).`);
    instructions.push(dest.directions_note);

    return { blockedByAccessibility: false, start, dest, steps, instructions };
  }

  // -------------------------------------------------------------------------
  // 4. FEATURE 1 & 2: Navigation Map & Doctor Profile Reviews Summary
  // -------------------------------------------------------------------------
  app.get('/api/public/doctors/:doctorId/profile', (req, res) => {
    const doc = db
      .prepare(
        `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                d.name AS department_name, d.floor, doc.experience_years,
                doc.consultation_fee, doc.status, doc.avg_consult_minutes, doc.photo_url,
                doc.address, doc.bio, doc.qualifications, doc.languages, doc.consultation_modes
         FROM Doctors doc
         JOIN Departments d ON d.department_id = doc.department_id
         WHERE doc.doctor_id = ? AND doc.is_active = 1`
      )
      .get(req.params.doctorId) as Record<string, unknown> | undefined;

    if (!doc) {
      res.status(404).json({ error: 'Doctor profile not found.' });
      return;
    }

    const avail = db
      .prepare('SELECT available_days, work_start, work_end, break_start, break_end FROM DoctorAvailability WHERE doctor_id = ?')
      .get(req.params.doctorId) as
      | { available_days: string; work_start: string; work_end: string; break_start: string; break_end: string }
      | undefined;

    const reviews = db
      .prepare(
        `SELECT review_id, patient_name_display, overall_rating, doctor_rating, wait_rating,
                comment, is_anonymous, admin_reply, created_at
         FROM PatientReviews
         WHERE doctor_id = ? AND status = 'Approved'
         ORDER BY created_at DESC LIMIT 20`
      )
      .all(req.params.doctorId) as Array<{ overall_rating: number }>;

    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((sum, r) => sum + r.overall_rating, 0) / reviews.length).toFixed(1))
        : null;

    res.json({
      doctor: {
        ...doc,
        available_days: avail ? (JSON.parse(avail.available_days) as string[]) : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        work_start: avail?.work_start || '09:00',
        work_end: avail?.work_end || '17:00',
        break_start: avail?.break_start || '13:00',
        break_end: avail?.break_end || '14:00',
        avg_rating: avgRating,
        review_count: reviews.length,
      },
      reviews,
    });
  });

  app.get('/api/public/navigation-map', (_req, res) => {
    const floors = db.prepare('SELECT * FROM HospitalFloors ORDER BY floor_number ASC').all();
    const locations = db.prepare('SELECT * FROM HospitalLocations ORDER BY floor_number ASC, name ASC').all();
    res.json({
      notice: 'Interactive architectural floor layout guide for wayfinding and accessibility planning.',
      floors,
      locations,
    });
  });

  app.get('/api/public/navigation-route', (req, res) => {
    const fromId = String(req.query.from || 'LOC-RECEP').trim();
    const toId = String(req.query.to || 'LOC-OPD').trim();
    const wheelchairOnly = String(req.query.accessible || '0') === '1';
    const route = computeNavigationRoute(fromId, toId, wheelchairOnly);
    if (!route) {
      res.status(404).json({ error: 'Start or destination facility not found on map.' });
      return;
    }
    res.json(route);
  });

  app.post('/api/admin/navigation-locations', requireRole('admin'), (req: AuthedRequest, res) => {
    const {
      name,
      category,
      floor_number,
      wing,
      room_code,
      coord_x,
      coord_y,
      wheelchair_accessible,
      is_emergency_exit,
      directions_note,
      hours,
      contact_ext,
    } = req.body || {};

    if (!name || String(name).trim().length < 2 || !directions_note) {
      res.status(400).json({ error: 'Facility name and walking directions are required.' });
      return;
    }
    const floorNum = Number(floor_number);
    const x = Math.max(40, Math.min(960, Number(coord_x) || 500));
    const y = Math.max(40, Math.min(520, Number(coord_y) || 280));
    if (!Number.isFinite(floorNum) || floorNum < 0 || floorNum > 10) {
      res.status(400).json({ error: 'Valid floor number (0-10) required.' });
      return;
    }

    const locationId = `LOC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO HospitalLocations
       (location_id, name, category, floor_number, wing, room_code, coord_x, coord_y, wheelchair_accessible, is_emergency_exit, directions_note, hours, contact_ext)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      locationId,
      String(name).trim(),
      String(category || 'OPD').trim(),
      floorNum,
      String(wing || 'Main Wing').trim(),
      String(room_code || 'TBD').trim(),
      x,
      y,
      wheelchair_accessible !== false ? 1 : 0,
      is_emergency_exit ? 1 : 0,
      String(directions_note).trim(),
      String(hours || '08:00 - 20:00').trim(),
      String(contact_ext || '').trim()
    );
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'CREATE_MAP_LOCATION',
      entityType: 'HospitalLocations',
      entityId: locationId,
      details: { name: String(name).trim(), floorNum },
    });
    res.status(201).json({ location_id: locationId });
  });

  app.delete('/api/admin/navigation-locations/:locationId', requireRole('admin'), (req: AuthedRequest, res) => {
    const info = db.prepare('DELETE FROM HospitalLocations WHERE location_id = ?').run(req.params.locationId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Map facility not found.' });
      return;
    }
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'DELETE_MAP_LOCATION',
      entityType: 'HospitalLocations',
      entityId: String(req.params.locationId),
    });
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 5. FEATURE 3: Live Appointment & Queue Tracker
  // -------------------------------------------------------------------------
  app.get('/api/public/queue-tracker', (req, res) => {
    const tokenLookup = String(req.query.token || '').trim().toUpperCase();
    const doctorIdFilter = String(req.query.doctorId || '').trim();

    const doctors = db
      .prepare(
        `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                d.name AS department_name, doc.status, doc.avg_consult_minutes
         FROM Doctors doc
         JOIN Departments d ON d.department_id = doc.department_id
         WHERE doc.is_active = 1
         ORDER BY doc.doctor_id ASC`
      )
      .all() as Array<{
      doctor_id: string;
      full_name: string;
      specialty: string;
      department_id: string;
      department_name: string;
      status: string;
      avg_consult_minutes: number;
    }>;

    const liveBoards = doctors
      .filter((d) => !doctorIdFilter || d.doctor_id === doctorIdFilter)
      .map((doc) => {
        const servingTok = db
          .prepare(
            `SELECT token_number FROM QueueTokens
             WHERE (doctor_id = ? OR department_id = ?) AND status = 'Serving'
             ORDER BY called_at DESC LIMIT 1`
          )
          .get(doc.doctor_id, doc.department_id) as { token_number: string } | undefined;

        const waitingTokens = db
          .prepare(
            `SELECT token_number, priority_rank, delay_minutes, estimated_wait_minutes
             FROM QueueTokens
             WHERE (doctor_id = ? OR (doctor_id IS NULL AND department_id = ?)) AND status = 'Waiting'
             ORDER BY priority_rank ASC, issued_at ASC`
          )
          .all(doc.doctor_id, doc.department_id) as Array<{
          token_number: string;
          priority_rank: number;
          delay_minutes: number;
          estimated_wait_minutes: number;
        }>;

        const maxDelay = db
          .prepare(
            `SELECT COALESCE(MAX(delay_minutes), 0) AS m FROM Appointments
             WHERE doctor_id = ? AND status IN ('Pending', 'Confirmed')`
          )
          .get(doc.doctor_id) as { m: number };

        const avgMin = Math.max(5, doc.avg_consult_minutes || 15);
        const activeDelay = Math.max(0, maxDelay.m || 0);
        const estimatedNextWait = waitingTokens.length * avgMin + activeDelay;

        return {
          doctor_id: doc.doctor_id,
          doctor_name: doc.full_name,
          specialty: doc.specialty,
          department_id: doc.department_id,
          department_name: doc.department_name,
          doctor_status: doc.status,
          current_token_serving: servingTok?.token_number || null,
          waiting_count: waitingTokens.length,
          avg_consult_minutes: avgMin,
          active_delay_minutes: activeDelay,
          estimated_wait_minutes: estimatedNextWait,
        };
      });

    // Anonymized single token lookup — zero patient PII (no full name, phone, email, or history)
    let matchedToken: Record<string, unknown> | null = null;
    if (tokenLookup) {
      const appt = db
        .prepare(
          `SELECT a.queue_number, a.appointment_date, a.time_slot, a.status, a.queue_stage,
                  a.delay_minutes, a.delay_reason, a.doctor_id, a.department_id,
                  doc.full_name AS doctor_name, doc.avg_consult_minutes, d.name AS department_name
           FROM Appointments a
           JOIN Doctors doc ON doc.doctor_id = a.doctor_id
           JOIN Departments d ON d.department_id = a.department_id
           WHERE upper(a.queue_number) = ?
           ORDER BY a.created_at DESC LIMIT 1`
        )
        .get(tokenLookup) as
        | {
            queue_number: string;
            appointment_date: string;
            time_slot: string;
            status: string;
            queue_stage: string;
            delay_minutes: number;
            delay_reason: string;
            doctor_id: string;
            department_id: string;
            doctor_name: string;
            avg_consult_minutes: number;
            department_name: string;
          }
        | undefined;

      if (appt) {
        const qTok = db
          .prepare('SELECT token_id, status, priority_rank, issued_at FROM QueueTokens WHERE upper(token_number) = ? LIMIT 1')
          .get(tokenLookup) as
          | { token_id: string; status: string; priority_rank: number; issued_at: string }
          | undefined;

        let patientsAhead = 0;
        if (qTok && qTok.status === 'Waiting') {
          const ahead = db
            .prepare(
              `SELECT COUNT(*) AS c FROM QueueTokens
               WHERE department_id = ? AND status = 'Waiting'
                 AND (priority_rank < ? OR (priority_rank = ? AND issued_at < ?))`
            )
            .get(appt.department_id, qTok.priority_rank, qTok.priority_rank, qTok.issued_at) as { c: number };
          patientsAhead = ahead.c;
        }

        const servingRow = db
          .prepare("SELECT token_number FROM QueueTokens WHERE doctor_id = ? AND status = 'Serving' ORDER BY called_at DESC LIMIT 1")
          .get(appt.doctor_id) as { token_number: string } | undefined;

        const computedWait =
          appt.status === 'Completed' || appt.status === 'Cancelled'
            ? 0
            : patientsAhead * Math.max(5, appt.avg_consult_minutes || 15) + Math.max(0, appt.delay_minutes || 0);

        matchedToken = {
          token_number: appt.queue_number,
          doctor_name: appt.doctor_name,
          department_name: appt.department_name,
          appointment_date: appt.appointment_date,
          time_slot: appt.time_slot,
          queue_stage:
            appt.status === 'Completed'
              ? 'Completed'
              : appt.status === 'Cancelled'
                ? 'Cancelled'
                : appt.queue_stage || 'Booked',
          current_token_serving: servingRow?.token_number || null,
          patients_ahead: patientsAhead,
          delay_minutes: appt.delay_minutes || 0,
          delay_reason: appt.delay_reason || '',
          estimated_wait_minutes: computedWait,
        };
      }
    }

    res.json({
      refreshed_at: isoNow(),
      boards: liveBoards,
      matched_token: matchedToken,
    });
  });

  app.get('/api/patient/queue-live', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(404).json({ error: 'Patient profile required.' });
      return;
    }

    const appts = db
      .prepare(
        `SELECT a.appointment_id, a.queue_number, a.appointment_date, a.time_slot, a.status,
                a.queue_stage, a.consultation_mode, a.delay_minutes, a.delay_reason,
                a.doctor_id, a.department_id,
                doc.full_name AS doctor_name, doc.avg_consult_minutes, d.name AS department_name
         FROM Appointments a
         JOIN Doctors doc ON doc.doctor_id = a.doctor_id
         JOIN Departments d ON d.department_id = a.department_id
         WHERE a.patient_id = ?
         ORDER BY a.appointment_date DESC, a.time_slot ASC`
      )
      .all(patientId) as Array<Record<string, unknown>>;

    const items = appts.map((a) => {
      const qTok = a.queue_number
        ? (db
            .prepare('SELECT status, priority_rank, issued_at FROM QueueTokens WHERE token_number = ? LIMIT 1')
            .get(String(a.queue_number)) as { status: string; priority_rank: number; issued_at: string } | undefined)
        : undefined;

      let patientsAhead = 0;
      if (qTok && qTok.status === 'Waiting') {
        const ahead = db
          .prepare(
            `SELECT COUNT(*) AS c FROM QueueTokens
             WHERE department_id = ? AND status = 'Waiting'
               AND (priority_rank < ? OR (priority_rank = ? AND issued_at < ?))`
          )
          .get(String(a.department_id), qTok.priority_rank, qTok.priority_rank, qTok.issued_at) as { c: number };
        patientsAhead = ahead.c;
      }

      const serving = db
        .prepare("SELECT token_number FROM QueueTokens WHERE doctor_id = ? AND status = 'Serving' ORDER BY called_at DESC LIMIT 1")
        .get(String(a.doctor_id)) as { token_number: string } | undefined;

      const avgMin = Math.max(5, Number(a.avg_consult_minutes) || 15);
      const delayMin = Math.max(0, Number(a.delay_minutes) || 0);
      const isClosed = a.status === 'Completed' || a.status === 'Cancelled';
      const estWait = isClosed ? 0 : patientsAhead * avgMin + delayMin;

      return {
        ...a,
        queue_stage: isClosed ? a.status : String(a.queue_stage || 'Booked'),
        current_token_serving: serving?.token_number || null,
        patients_ahead: patientsAhead,
        estimated_wait_minutes: estWait,
      };
    });

    res.json({ refreshed_at: isoNow(), items });
  });

  app.patch('/api/doctor/queue/:appointmentId/stage', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const appt = db.prepare('SELECT * FROM Appointments WHERE appointment_id = ?').get(req.params.appointmentId) as
      | {
          appointment_id: string;
          patient_id: string;
          doctor_id: string;
          department_id: string;
          queue_number: string;
          status: string;
        }
      | undefined;

    if (!appt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (req.roleUser!.role === 'doctor' && appt.doctor_id !== req.roleUser!.doctorId) {
      res.status(403).json({ error: 'You may only update queue stages for your own appointments.' });
      return;
    }

    const rawStage = String(req.body?.queue_stage || '').trim();
    const stageLookup: Record<string, string> = {
      booked: 'Booked',
      'checked in': 'Checked In',
      waiting: 'Waiting',
      'in consultation': 'In Consultation',
      completed: 'Completed',
      cancelled: 'Cancelled',
      delayed: 'Delayed',
    };
    const stage = stageLookup[rawStage.toLowerCase()];
    if (!stage) {
      res.status(400).json({ error: 'Invalid queue stage.' });
      return;
    }

    const delayMinutes = Math.max(0, Math.min(240, Number(req.body?.delay_minutes ?? 0) || 0));
    const delayReason = String(req.body?.delay_reason || '').trim().slice(0, 180);
    const now = isoNow();

    let nextApptStatus = appt.status;
    let nextTokenStatus: string | null = null;
    if (stage === 'Checked In' || stage === 'Waiting' || stage === 'Delayed') {
      nextApptStatus = 'Confirmed';
      nextTokenStatus = 'Waiting';
    } else if (stage === 'In Consultation') {
      nextApptStatus = 'Confirmed';
      nextTokenStatus = 'Serving';
    } else if (stage === 'Completed') {
      nextApptStatus = 'Completed';
      nextTokenStatus = 'Completed';
    } else if (stage === 'Cancelled') {
      nextApptStatus = 'Cancelled';
      nextTokenStatus = 'Cancelled';
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE Appointments
         SET queue_stage = ?,
             status = ?,
             delay_minutes = ?,
             delay_reason = ?,
             checked_in_at = CASE WHEN ? = 'Checked In' AND checked_in_at = '' THEN ? ELSE checked_in_at END,
             started_at = CASE WHEN ? = 'In Consultation' AND started_at = '' THEN ? ELSE started_at END,
             completed_at = CASE WHEN ? = 'Completed' THEN ? ELSE completed_at END
         WHERE appointment_id = ?`
      ).run(stage, nextApptStatus, delayMinutes, delayReason, stage, now, stage, now, stage, now, appt.appointment_id);

      if (appt.queue_number && nextTokenStatus) {
        db.prepare(
          `UPDATE QueueTokens
           SET status = ?,
               delay_minutes = ?,
               delay_reason = ?,
               called_at = CASE WHEN ? = 'Serving' THEN ? ELSE called_at END,
               completed_at = CASE WHEN ? = 'Completed' THEN ? ELSE completed_at END
           WHERE token_number = ? AND patient_id = ?`
        ).run(nextTokenStatus, delayMinutes, delayReason, nextTokenStatus, now, nextTokenStatus, now, appt.queue_number, appt.patient_id);
      }

      if (stage === 'In Consultation') {
        db.prepare("UPDATE Doctors SET status = 'In Consultation' WHERE doctor_id = ?").run(appt.doctor_id);
        db.prepare("UPDATE Patients SET status = 'In Consultation' WHERE patient_id = ?").run(appt.patient_id);
      } else if (stage === 'Completed') {
        db.prepare("UPDATE Doctors SET status = 'Available' WHERE doctor_id = ?").run(appt.doctor_id);
        db.prepare("UPDATE Patients SET status = 'Discharged' WHERE patient_id = ?").run(appt.patient_id);
      }

      recalculateDepartmentWaitTimes(appt.department_id);

      createNotification({
        targetRole: 'patient',
        targetPatientId: appt.patient_id,
        title: `Queue Update: ${stage}`,
        message: `Token ${appt.queue_number || appt.appointment_id} is now ${stage}${delayMinutes > 0 ? ` (Delay +${delayMinutes} min${delayReason ? `: ${delayReason}` : ''})` : ''}.`,
        severity: delayMinutes > 0 ? 'Warning' : 'Info',
      });

      recordAuditLog({
        actorUserId: req.roleUser!.userId,
        actorRole: req.roleUser!.role,
        action: 'UPDATE_QUEUE_STAGE',
        entityType: 'Appointments',
        entityId: appt.appointment_id,
        details: { stage, delayMinutes, delayReason },
      });

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update queue stage.' });
      return;
    }

    res.json({ ok: true, queue_stage: stage, status: nextApptStatus, delay_minutes: delayMinutes });
  });

  app.post('/api/queue-live/advance', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const targetDoctorId =
      req.roleUser!.role === 'doctor' ? req.roleUser!.doctorId : String(req.body?.doctor_id || req.roleUser!.doctorId || '');
    if (!targetDoctorId) {
      res.status(400).json({ error: 'Doctor ID required to advance consultation queue.' });
      return;
    }

    const now = isoNow();
    let calledToken: string | null = null;
    db.exec('BEGIN IMMEDIATE');
    try {
      const currentServing = db
        .prepare("SELECT token_id, token_number, patient_id, department_id FROM QueueTokens WHERE doctor_id = ? AND status = 'Serving' LIMIT 1")
        .get(targetDoctorId) as { token_id: string; token_number: string; patient_id: string; department_id: string } | undefined;

      if (currentServing) {
        db.prepare("UPDATE QueueTokens SET status = 'Completed', completed_at = ? WHERE token_id = ?").run(now, currentServing.token_id);
        db.prepare(
          "UPDATE Appointments SET status = 'Completed', queue_stage = 'Completed', completed_at = ? WHERE queue_number = ? AND doctor_id = ?"
        ).run(now, currentServing.token_number, targetDoctorId);
      }

      const nextWaiting = db
        .prepare(
          `SELECT token_id, token_number, patient_id, department_id
           FROM QueueTokens
           WHERE (doctor_id = ? OR doctor_id IS NULL) AND status = 'Waiting'
           ORDER BY CASE WHEN doctor_id = ? THEN 0 ELSE 1 END, priority_rank ASC, issued_at ASC
           LIMIT 1`
        )
        .get(targetDoctorId, targetDoctorId) as
        | { token_id: string; token_number: string; patient_id: string; department_id: string }
        | undefined;

      if (nextWaiting) {
        calledToken = nextWaiting.token_number;
        db.prepare("UPDATE QueueTokens SET status = 'Serving', called_at = ?, doctor_id = ? WHERE token_id = ?").run(
          now,
          targetDoctorId,
          nextWaiting.token_id
        );
        db.prepare(
          "UPDATE Appointments SET status = 'Confirmed', queue_stage = 'In consultation', started_at = ? WHERE queue_number = ?"
        ).run(now, nextWaiting.token_number);
        db.prepare("UPDATE Doctors SET status = 'In Consultation' WHERE doctor_id = ?").run(targetDoctorId);
        recalculateDepartmentWaitTimes(nextWaiting.department_id);
        createNotification({
          targetRole: 'patient',
          targetPatientId: nextWaiting.patient_id,
          title: `Now Calling Token ${nextWaiting.token_number}`,
          message: 'Please proceed to your consultation room — your doctor is ready to see you.',
          severity: 'Info',
        });
      } else {
        db.prepare("UPDATE Doctors SET status = 'Available' WHERE doctor_id = ?").run(targetDoctorId);
        if (currentServing) recalculateDepartmentWaitTimes(currentServing.department_id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to advance queue.' });
      return;
    }

    res.json({ ok: true, called_token: calledToken });
  });

  // -------------------------------------------------------------------------
  // 6. FEATURE 4: Treatment Cost Estimator
  // -------------------------------------------------------------------------
  app.get('/api/public/treatment-pricing', (_req, res) => {
    const items = db
      .prepare('SELECT * FROM TreatmentPricing WHERE is_active = 1 ORDER BY category ASC, title ASC')
      .all();
    res.json({
      disclaimer: 'All amounts shown are indicative estimates configured by hospital administration and are NOT a guaranteed final bill.',
      items,
    });
  });

  app.post('/api/public/treatment-estimate', (req, res) => {
    const itemIds = Array.isArray(req.body?.pricing_ids) ? (req.body.pricing_ids as string[]) : [];
    const consultationMode = req.body?.consultation_mode === 'Online' ? 'Online' : 'Offline';
    const inpatientDays = Math.max(0, Math.min(30, Number(req.body?.inpatient_days ?? 1) || 1));
    const contactName = String(req.body?.contact_name || '').trim();
    const contactEmail = String(req.body?.contact_email || '').trim().toLowerCase();
    const contactPhone = String(req.body?.contact_phone || '').trim();
    const enquiryNotes = String(req.body?.enquiry_notes || '').trim();

    if (itemIds.length === 0) {
      res.status(400).json({ error: 'Select at least one consultation, test, room, or service to estimate.' });
      return;
    }

    const placeholders = itemIds.map(() => '?').join(',');
    const selectedRows = db
      .prepare(`SELECT * FROM TreatmentPricing WHERE is_active = 1 AND pricing_id IN (${placeholders})`)
      .all(...itemIds) as Array<{
      pricing_id: string;
      category: string;
      specialty_department_id: string | null;
      title: string;
      min_cost: number;
      max_cost: number;
      unit_label: string;
      included_notes: string;
      excluded_notes: string;
    }>;

    if (selectedRows.length === 0) {
      res.status(404).json({ error: 'Selected pricing items are unavailable.' });
      return;
    }

    let totalMin = 0;
    let totalMax = 0;
    const breakdown = selectedRows.map((row) => {
      const multiplier = row.category === 'Room Category' ? Math.max(1, inpatientDays) : 1;
      const modeDiscount = consultationMode === 'Online' && row.category === 'Consultation' ? 0.9 : 1;
      const lineMin = Math.round(row.min_cost * multiplier * modeDiscount);
      const lineMax = Math.round(row.max_cost * multiplier * modeDiscount);
      totalMin += lineMin;
      totalMax += lineMax;
      return {
        pricing_id: row.pricing_id,
        category: row.category,
        title: row.title,
        quantity: multiplier,
        unit_label: row.unit_label,
        line_min: lineMin,
        line_max: lineMax,
        included_notes: row.included_notes,
        excluded_notes: row.excluded_notes,
      };
    });

    const estimateId = `EST-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const hasEnquiry = Boolean(contactName && contactEmail);
    if (hasEnquiry && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address for billing follow-up.' });
      return;
    }

    db.prepare(
      `INSERT INTO TreatmentEstimates
       (estimate_id, patient_name, contact_email, contact_phone, consultation_mode, selected_items_json, total_min, total_max, enquiry_notes, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      estimateId,
      contactName,
      contactEmail,
      contactPhone,
      consultationMode,
      JSON.stringify(breakdown),
      totalMin,
      totalMax,
      enquiryNotes,
      hasEnquiry ? 'Enquiry Submitted' : 'Saved',
      isoNow()
    );

    if (hasEnquiry) {
      createNotification({
        targetRole: 'admin',
        title: `Cost Estimate Enquiry (${estimateId})`,
        message: `${contactName} (${contactEmail}) requested billing clarification ($${totalMin}–$${totalMax}).`,
        severity: 'Info',
      });
    }

    res.status(201).json({
      estimate_id: estimateId,
      consultation_mode: consultationMode,
      inpatient_days: inpatientDays,
      breakdown,
      total_min: totalMin,
      total_max: totalMax,
      disclaimer:
        'Indicative Estimate Only: Actual hospital billing depends on clinician evaluation, final room duration, diagnostics performed, and consumables used.',
      enquiry_submitted: hasEnquiry,
    });
  });

  app.post('/api/admin/treatment-pricing', requireRole('admin'), (req: AuthedRequest, res) => {
    const {
      category,
      specialty_department_id,
      title,
      consultation_mode,
      min_cost,
      max_cost,
      unit_label,
      included_notes,
      excluded_notes,
    } = req.body || {};

    if (!title || String(title).trim().length < 2) {
      res.status(400).json({ error: 'Service or procedure title is required.' });
      return;
    }
    const minC = Math.max(0, Number(min_cost) || 0);
    const maxC = Math.max(minC, Number(max_cost) || minC);
    const pricingId = `PRC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    db.prepare(
      `INSERT INTO TreatmentPricing
       (pricing_id, category, specialty_department_id, title, consultation_mode, min_cost, max_cost, unit_label, included_notes, excluded_notes, is_active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      pricingId,
      String(category || 'Procedure'),
      specialty_department_id || null,
      String(title).trim(),
      String(consultation_mode || 'Both'),
      minC,
      maxC,
      String(unit_label || 'per visit').trim(),
      String(included_notes || 'Standard clinical service included').trim(),
      String(excluded_notes || 'Additional diagnostics or pharmacy items').trim(),
      isoNow()
    );

    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'CREATE_PRICING_ITEM',
      entityType: 'TreatmentPricing',
      entityId: pricingId,
      details: { title, minC, maxC },
    });
    res.status(201).json({ pricing_id: pricingId });
  });

  app.patch('/api/admin/treatment-pricing/:pricingId', requireRole('admin'), (req: AuthedRequest, res) => {
    const existing = db.prepare('SELECT * FROM TreatmentPricing WHERE pricing_id = ?').get(req.params.pricingId);
    if (!existing) {
      res.status(404).json({ error: 'Pricing item not found.' });
      return;
    }
    const { title, min_cost, max_cost, included_notes, excluded_notes, is_active } = req.body || {};
    db.prepare(
      `UPDATE TreatmentPricing
       SET title = COALESCE(?, title),
           min_cost = COALESCE(?, min_cost),
           max_cost = COALESCE(?, max_cost),
           included_notes = COALESCE(?, included_notes),
           excluded_notes = COALESCE(?, excluded_notes),
           is_active = COALESCE(?, is_active),
           updated_at = ?
       WHERE pricing_id = ?`
    ).run(
      title ?? null,
      min_cost !== undefined ? Number(min_cost) : null,
      max_cost !== undefined ? Number(max_cost) : null,
      included_notes ?? null,
      excluded_notes ?? null,
      is_active !== undefined ? (is_active ? 1 : 0) : null,
      isoNow(),
      req.params.pricingId
    );
    res.json({ ok: true });
  });

  app.delete('/api/admin/treatment-pricing/:pricingId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM TreatmentPricing WHERE pricing_id = ?').run(req.params.pricingId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Pricing item not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 7. FEATURE 5: Insurance Eligibility & Information Portal
  // -------------------------------------------------------------------------
  app.get('/api/public/insurance', (_req, res) => {
    const providers = db
      .prepare('SELECT * FROM InsuranceProviders WHERE is_active = 1 ORDER BY cashless_available DESC, provider_name ASC')
      .all();
    res.json({
      disclaimer:
        'Listed coverage and cashless desks are informational guides. Final claim approval, co-pay, and room-rent limits depend on direct verification by your insurance provider.',
      providers,
    });
  });

  app.post('/api/public/insurance-enquiry', (req, res) => {
    const { provider_id, applicant_name, email, phone, policy_number_masked, department_id, message } = req.body || {};
    if (!applicant_name || String(applicant_name).trim().length < 2 || !email || !phone || !message) {
      res.status(400).json({ error: 'Name, email, phone number, and insurance question are required.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    const enquiryId = `INQ-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO InsuranceEnquiries
       (enquiry_id, provider_id, applicant_name, email, phone, policy_number_masked, department_id, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending Desk Review', ?)`
    ).run(
      enquiryId,
      provider_id || null,
      String(applicant_name).trim(),
      String(email).trim().toLowerCase(),
      String(phone).trim(),
      String(policy_number_masked || '').trim().slice(0, 24),
      department_id || null,
      String(message).trim(),
      isoNow()
    );

    createNotification({
      targetRole: 'admin',
      title: `Insurance Verification Enquiry (${enquiryId})`,
      message: `${String(applicant_name).trim()} submitted an insurance eligibility query.`,
      severity: 'Info',
    });

    res.status(201).json({
      enquiry_id: enquiryId,
      status: 'Pending Desk Review',
      disclaimer: 'Final cashless or reimbursement approval depends strictly on your insurer verification.',
    });
  });

  app.get('/api/admin/insurance-enquiries', requireRole('admin'), (_req, res) => {
    const enquiries = db
      .prepare(
        `SELECT e.*, p.provider_name
         FROM InsuranceEnquiries e
         LEFT JOIN InsuranceProviders p ON p.provider_id = e.provider_id
         ORDER BY e.created_at DESC`
      )
      .all();
    res.json({ enquiries });
  });

  app.post('/api/admin/insurance', requireRole('admin'), (req: AuthedRequest, res) => {
    const {
      provider_name,
      plan_types,
      cashless_available,
      covered_departments,
      required_documents,
      claim_steps,
      desk_phone,
      desk_email,
      processing_hours,
    } = req.body || {};

    if (!provider_name || !plan_types || !claim_steps || !desk_phone) {
      res.status(400).json({ error: 'Provider name, plans, claim steps, and desk phone are required.' });
      return;
    }
    const providerId = `INS-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO InsuranceProviders
       (provider_id, provider_name, plan_types, cashless_available, covered_departments, required_documents, claim_steps, desk_phone, desk_email, processing_hours, is_active, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      providerId,
      String(provider_name).trim(),
      String(plan_types).trim(),
      cashless_available !== false ? 1 : 0,
      String(covered_departments || 'General Medicine & Inpatient Care').trim(),
      String(required_documents || 'Policy E-Card, Photo ID, Clinical Note').trim(),
      String(claim_steps).trim(),
      String(desk_phone).trim(),
      String(desk_email || 'tpa@lifepulse.example').trim(),
      String(processing_hours || 'Mon-Sat 08:30 - 18:00').trim(),
      isoNow()
    );
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'CREATE_INSURANCE_PROVIDER',
      entityType: 'InsuranceProviders',
      entityId: providerId,
    });
    res.status(201).json({ provider_id: providerId });
  });

  app.delete('/api/admin/insurance/:providerId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM InsuranceProviders WHERE provider_id = ?').run(req.params.providerId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Insurance provider not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.patch('/api/admin/insurance-enquiries/:enquiryId', requireRole('admin'), (req, res) => {
    const { status, admin_notes } = req.body || {};
    db.prepare('UPDATE InsuranceEnquiries SET status = COALESCE(?, status), admin_notes = COALESCE(?, admin_notes) WHERE enquiry_id = ?').run(
      status ?? null,
      admin_notes ?? null,
      req.params.enquiryId
    );
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 8. FEATURE 6: Verified Patient Experience & Review System
  // -------------------------------------------------------------------------
  app.get('/api/public/reviews', (req, res) => {
    const doctorId = String(req.query.doctorId || '').trim();
    const departmentId = String(req.query.departmentId || '').trim();

    const whereClauses = ["r.status = 'Approved'"];
    const params: string[] = [];
    if (doctorId) {
      whereClauses.push('r.doctor_id = ?');
      params.push(doctorId);
    }
    if (departmentId) {
      whereClauses.push('r.department_id = ?');
      params.push(departmentId);
    }

    const reviews = db
      .prepare(
        `SELECT r.review_id, r.patient_name_display, r.doctor_id, doc.full_name AS doctor_name,
                r.department_id, d.name AS department_name, r.overall_rating, r.doctor_rating,
                r.wait_rating, r.comment, r.is_anonymous, r.admin_reply, r.created_at
         FROM PatientReviews r
         JOIN Doctors doc ON doc.doctor_id = r.doctor_id
         JOIN Departments d ON d.department_id = r.department_id
         WHERE ${whereClauses.join(' AND ')}
         ORDER BY r.created_at DESC LIMIT 50`
      )
      .all(...params);

    const departmentRatings = db
      .prepare(
        `SELECT d.department_id, d.name AS department_name,
                COUNT(r.review_id) AS review_count,
                ROUND(AVG(r.overall_rating), 1) AS avg_overall_rating,
                ROUND(AVG(r.wait_rating), 1) AS avg_wait_rating
         FROM Departments d
         LEFT JOIN PatientReviews r ON r.department_id = d.department_id AND r.status = 'Approved'
         GROUP BY d.department_id
         ORDER BY review_count DESC, d.name ASC`
      )
      .all();

    res.json({
      verification_policy: 'Only reviews backed by a completed LifePulse hospital appointment are published.',
      reviews,
      department_ratings: departmentRatings,
    });
  });

  app.post('/api/patient/reviews', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient account required to submit a verified review.' });
      return;
    }

    const appointmentId = String(req.body?.appointment_id || '').trim();
    const overallRating = Number(req.body?.overall_rating);
    const doctorRating = Number(req.body?.doctor_rating ?? overallRating);
    const waitRating = Number(req.body?.wait_rating ?? overallRating);
    const comment = String(req.body?.comment || '').trim();
    const isAnonymous = Boolean(req.body?.is_anonymous);

    if (!appointmentId || comment.length < 5) {
      res.status(400).json({ error: 'Completed appointment ID and feedback comment (min 5 characters) are required.' });
      return;
    }
    if (
      ![overallRating, doctorRating, waitRating].every((n) => Number.isInteger(n) && n >= 1 && n <= 5)
    ) {
      res.status(400).json({ error: 'All ratings must be between 1 and 5.' });
      return;
    }

    const appt = db
      .prepare(
        `SELECT appointment_id, patient_id, doctor_id, department_id, status
         FROM Appointments WHERE appointment_id = ?`
      )
      .get(appointmentId) as
      | { appointment_id: string; patient_id: string; doctor_id: string; department_id: string; status: string }
      | undefined;

    if (!appt || (req.roleUser!.role === 'patient' && appt.patient_id !== patientId)) {
      res.status(403).json({ error: 'Review blocked: appointment record does not belong to your account.' });
      return;
    }
    if (appt.status !== 'Completed') {
      res.status(403).json({
        error: 'Verified Review Policy: reviews can only be submitted after your appointment is marked Completed.',
      });
      return;
    }

    const duplicate = db.prepare('SELECT review_id FROM PatientReviews WHERE appointment_id = ?').get(appointmentId);
    if (duplicate) {
      res.status(409).json({ error: 'A verified review has already been recorded for this appointment.' });
      return;
    }

    const pat = db.prepare('SELECT full_name FROM Patients WHERE patient_id = ?').get(appt.patient_id) as
      | { full_name: string }
      | undefined;
    const rawName = pat?.full_name || req.roleUser!.fullName || 'Verified Patient';
    const parts = rawName.split(/\s+/);
    const displayName = isAnonymous
      ? 'Verified Patient'
      : parts.length > 1
        ? `${parts[0]} ${parts[parts.length - 1][0]}.`
        : parts[0];

    const reviewId = `REV-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO PatientReviews
       (review_id, patient_id, patient_name_display, doctor_id, department_id, appointment_id, overall_rating, doctor_rating, wait_rating, comment, is_anonymous, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Approved', ?)`
    ).run(
      reviewId,
      appt.patient_id,
      displayName,
      appt.doctor_id,
      appt.department_id,
      appt.appointment_id,
      overallRating,
      doctorRating,
      waitRating,
      comment,
      isAnonymous ? 1 : 0,
      isoNow()
    );

    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'SUBMIT_VERIFIED_REVIEW',
      entityType: 'PatientReviews',
      entityId: reviewId,
      details: { doctor_id: appt.doctor_id, overallRating },
    });

    res.status(201).json({ review_id: reviewId, status: 'Approved' });
  });

  app.post('/api/public/reviews/:reviewId/report', (req, res) => {
    const reason = String(req.body?.reason || 'Inappropriate content').trim().slice(0, 160);
    const info = db
      .prepare('UPDATE PatientReviews SET reported_count = reported_count + 1, last_report_reason = ? WHERE review_id = ?')
      .run(reason, req.params.reviewId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }
    createNotification({
      targetRole: 'admin',
      title: 'Patient Review Reported for Moderation',
      message: `Review ${req.params.reviewId} flagged: ${reason}`,
      severity: 'Warning',
    });
    res.json({ ok: true });
  });

  app.get('/api/admin/reviews', requireRole('admin'), (_req, res) => {
    const reviews = db
      .prepare(
        `SELECT r.*, doc.full_name AS doctor_name, d.name AS department_name
         FROM PatientReviews r
         JOIN Doctors doc ON doc.doctor_id = r.doctor_id
         JOIN Departments d ON d.department_id = r.department_id
         ORDER BY r.reported_count DESC, r.created_at DESC`
      )
      .all();
    res.json({ reviews });
  });

  app.patch('/api/admin/reviews/:reviewId', requireRole('admin'), (req: AuthedRequest, res) => {
    const { status, admin_reply, issue_category } = req.body || {};
    if (status && !['Pending', 'Approved', 'Hidden'].includes(status)) {
      res.status(400).json({ error: 'Invalid review status.' });
      return;
    }
    db.prepare(
      `UPDATE PatientReviews
       SET status = COALESCE(?, status),
           admin_reply = COALESCE(?, admin_reply),
           issue_category = COALESCE(?, issue_category)
       WHERE review_id = ?`
    ).run(status ?? null, admin_reply ?? null, issue_category ?? null, req.params.reviewId);
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'MODERATE_REVIEW',
      entityType: 'PatientReviews',
      entityId: String(req.params.reviewId),
      details: { status, issue_category },
    });
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 9. FEATURE 7: Before You Visit (Patient Preparation Portal)
  // -------------------------------------------------------------------------
  app.get('/api/public/preparation-guides', (_req, res) => {
    const guides = db.prepare('SELECT * FROM PatientPreparationGuides ORDER BY category ASC').all() as Array<
      Record<string, unknown>
    >;
    res.json({
      guideline_disclaimer:
        'General hospital-reviewed preparation checklist. Never change prescribed medications or fasting rules without consulting your treating doctor.',
      guides: guides.map((g) => ({
        ...g,
        checklist: JSON.parse(String(g.checklist_json || '[]')),
        required_documents: JSON.parse(String(g.required_documents_json || '[]')),
        faqs: JSON.parse(String(g.faqs_json || '[]')),
      })),
    });
  });

  app.post('/api/admin/preparation-guides', requireRole('admin'), (req: AuthedRequest, res) => {
    const { category, title, summary, checklist, required_documents, faqs, department_contact } = req.body || {};
    if (!category || !title || !summary) {
      res.status(400).json({ error: 'Category, title, and summary are required.' });
      return;
    }
    const guideId = `PREP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO PatientPreparationGuides
       (guide_id, category, title, summary, checklist_json, required_documents_json, faqs_json, department_contact, reviewed_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      guideId,
      String(category).trim(),
      String(title).trim(),
      String(summary).trim(),
      JSON.stringify(Array.isArray(checklist) ? checklist : []),
      JSON.stringify(Array.isArray(required_documents) ? required_documents : []),
      JSON.stringify(Array.isArray(faqs) ? faqs : []),
      String(department_contact || 'Reception Ext. 101').trim(),
      req.roleUser!.fullName,
      isoNow()
    );
    res.status(201).json({ guide_id: guideId });
  });

  app.delete('/api/admin/preparation-guides/:guideId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM PatientPreparationGuides WHERE guide_id = ?').run(req.params.guideId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Preparation guide not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 10. FEATURE 8: Health Risk Assessment Portal (Wellness & Preventive)
  // -------------------------------------------------------------------------
  app.post('/api/public/health-assessment', (req, res) => {
    // Optionally attach user if cookie/bearer session present
    const sleepHours = Math.max(2, Math.min(14, Number(req.body?.sleep_hours ?? 7)));
    const exerciseMin = Math.max(0, Math.min(1200, Number(req.body?.exercise_minutes_week ?? 90)));
    const hydrationLiters = Math.max(0.5, Math.min(6, Number(req.body?.hydration_liters ?? 2)));
    const dietScore = Math.max(1, Math.min(5, Number(req.body?.balanced_diet_score ?? 3)));
    const stressScore = Math.max(1, Math.min(5, Number(req.body?.stress_score ?? 3)));
    const smokingStatus = ['Never', 'Former', 'Current'].includes(String(req.body?.smoking_status))
      ? String(req.body.smoking_status)
      : 'Never';
    const preventiveCheckup = Boolean(req.body?.preventive_checkup_recent);

    let score = 0;
    score += sleepHours >= 7 && sleepHours <= 9 ? 22 : sleepHours >= 6 ? 15 : 8;
    score += exerciseMin >= 150 ? 25 : exerciseMin >= 75 ? 18 : 9;
    score += hydrationLiters >= 2 ? 15 : hydrationLiters >= 1.2 ? 10 : 5;
    score += dietScore * 4; // max 20
    score += (6 - stressScore) * 3; // max 15
    score += smokingStatus === 'Never' ? 8 : smokingStatus === 'Former' ? 5 : 0;
    if (preventiveCheckup) score += 5;
    score = Math.max(10, Math.min(100, Math.round((score / 110) * 100)));

    const riskBand =
      score >= 78 ? 'Strong Preventive Habits' : score >= 52 ? 'Moderate Habit Opportunity' : 'Needs Preventive Check-In';

    const tips: string[] = [];
    if (sleepHours < 7) tips.push('Aim for 7–8 hours of regular sleep schedule.');
    if (exerciseMin < 150) tips.push('Build gradually toward 150 minutes/week of moderate walking or activity.');
    if (hydrationLiters < 2) tips.push('Increase plain water hydration across the day.');
    if (stressScore >= 4) tips.push('Incorporate daily recovery breaks or stress counseling support.');
    if (smokingStatus === 'Current') tips.push('Ask a primary physician about structured tobacco cessation support.');
    if (!preventiveCheckup) tips.push('Consider scheduling an annual preventive wellness checkup.');
    if (tips.length === 0) tips.push('Maintain your current healthy preventive routine and annual checkups.');

    const guidanceSummary = `${riskBand} (${score}/100). ${tips.join(' ')}`;

    const userId = typeof req.body?.user_id === 'string' ? req.body.user_id : null;
    const patientId = typeof req.body?.patient_id === 'string' ? req.body.patient_id : null;
    const saveRequested = Boolean(req.body?.save_history && (userId || patientId));

    const assessmentId = `HRA-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    if (saveRequested) {
      db.prepare(
        `INSERT INTO HealthRiskAssessments
         (assessment_id, user_id, patient_id, sleep_hours, exercise_minutes_week, hydration_liters, balanced_diet_score, stress_score, smoking_status, preventive_checkup_recent, wellness_score, risk_band, guidance_summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        assessmentId,
        userId,
        patientId,
        sleepHours,
        exerciseMin,
        hydrationLiters,
        dietScore,
        stressScore,
        smokingStatus,
        preventiveCheckup ? 1 : 0,
        score,
        riskBand,
        guidanceSummary,
        isoNow()
      );
    }

    res.status(201).json({
      assessment_id: assessmentId,
      saved: saveRequested,
      wellness_score: score,
      risk_band: riskBand,
      recommendations: tips,
      guidance_summary: guidanceSummary,
      disclaimer:
        'Educational Wellness Screening Only: This questionnaire does NOT diagnose any medical condition. For new symptoms or emergency warning signs, consult a physician or call 112 / 108 immediately.',
    });
  });

  app.get('/api/patient/health-assessments', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }
    const items = db
      .prepare('SELECT * FROM HealthRiskAssessments WHERE patient_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(patientId);
    res.json({ items });
  });

  app.post('/api/patient/health-assessments', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }
    const sleepHours = Math.max(2, Math.min(14, Number(req.body?.sleep_hours ?? 7)));
    const exerciseMin = Math.max(0, Math.min(1200, Number(req.body?.exercise_minutes_week ?? 90)));
    const hydrationLiters = Math.max(0.5, Math.min(6, Number(req.body?.hydration_liters ?? 2)));
    const dietScore = Math.max(1, Math.min(5, Number(req.body?.balanced_diet_score ?? 3)));
    const stressScore = Math.max(1, Math.min(5, Number(req.body?.stress_score ?? 3)));
    const smokingStatus = ['Never', 'Former', 'Current'].includes(String(req.body?.smoking_status))
      ? String(req.body.smoking_status)
      : 'Never';
    const preventiveCheckup = Boolean(req.body?.preventive_checkup_recent);

    let score = 0;
    score += sleepHours >= 7 && sleepHours <= 9 ? 22 : sleepHours >= 6 ? 15 : 8;
    score += exerciseMin >= 150 ? 25 : exerciseMin >= 75 ? 18 : 9;
    score += hydrationLiters >= 2 ? 15 : hydrationLiters >= 1.2 ? 10 : 5;
    score += dietScore * 4;
    score += (6 - stressScore) * 3;
    score += smokingStatus === 'Never' ? 8 : smokingStatus === 'Former' ? 5 : 0;
    if (preventiveCheckup) score += 5;
    score = Math.max(10, Math.min(100, Math.round((score / 110) * 100)));

    const riskBand =
      score >= 78 ? 'Strong Preventive Habits' : score >= 52 ? 'Moderate Habit Opportunity' : 'Needs Preventive Check-In';
    const guidanceSummary = `${riskBand} (${score}/100). Non-diagnostic wellness profile saved to your history.`;
    const assessmentId = `HRA-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    db.prepare(
      `INSERT INTO HealthRiskAssessments
       (assessment_id, user_id, patient_id, sleep_hours, exercise_minutes_week, hydration_liters, balanced_diet_score, stress_score, smoking_status, preventive_checkup_recent, wellness_score, risk_band, guidance_summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      assessmentId,
      req.roleUser!.userId,
      patientId,
      sleepHours,
      exerciseMin,
      hydrationLiters,
      dietScore,
      stressScore,
      smokingStatus,
      preventiveCheckup ? 1 : 0,
      score,
      riskBand,
      guidanceSummary,
      isoNow()
    );

    res.status(201).json({ assessment_id: assessmentId, wellness_score: score, risk_band: riskBand, guidance_summary: guidanceSummary });
  });

  app.delete('/api/patient/health-assessments/:assessmentId', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const existing = db
      .prepare('SELECT patient_id FROM HealthRiskAssessments WHERE assessment_id = ?')
      .get(req.params.assessmentId) as { patient_id: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Assessment entry not found.' });
      return;
    }
    if (req.roleUser!.role === 'patient' && existing.patient_id !== req.roleUser!.patientId) {
      res.status(403).json({ error: 'You may only delete your own assessment records.' });
      return;
    }
    db.prepare('DELETE FROM HealthRiskAssessments WHERE assessment_id = ?').run(req.params.assessmentId);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 11. FEATURE 9: Hospital Transparency & Quality
  // -------------------------------------------------------------------------
  app.get('/api/public/transparency', (_req, res) => {
    const items = db
      .prepare('SELECT * FROM HospitalTransparencyItems ORDER BY sort_order ASC, updated_at DESC')
      .all();
    res.json({ items });
  });

  app.post('/api/admin/transparency', requireRole('admin'), (req: AuthedRequest, res) => {
    const { section_key, title, subtitle, content, reference_code } = req.body || {};
    if (!['overview', 'accreditation', 'rights', 'safety', 'privacy', 'grievance'].includes(String(section_key))) {
      res.status(400).json({ error: 'Invalid transparency section key.' });
      return;
    }
    if (!title || !content) {
      res.status(400).json({ error: 'Title and verified policy text are required.' });
      return;
    }
    const itemId = `TRN-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO HospitalTransparencyItems
       (item_id, section_key, title, subtitle, content, reference_code, verified_by, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 10, ?)`
    ).run(
      itemId,
      String(section_key),
      String(title).trim(),
      String(subtitle || '').trim(),
      String(content).trim(),
      String(reference_code || 'LP-DOC').trim(),
      req.roleUser!.fullName,
      isoNow()
    );
    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'ADD_TRANSPARENCY_ITEM',
      entityType: 'HospitalTransparencyItems',
      entityId: itemId,
    });
    res.status(201).json({ item_id: itemId });
  });

  app.delete('/api/admin/transparency/:itemId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM HospitalTransparencyItems WHERE item_id = ?').run(req.params.itemId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Transparency entry not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 12. FEATURE 10: Caregiver & Family Portal (Consent-Scoped & Audited)
  // -------------------------------------------------------------------------
  const ALLOWED_CAREGIVER_PERMS = [
    'appointment_updates',
    'selected_documents',
    'discharge_instructions',
    'follow_up_schedules',
    'care_instructions',
  ];

  app.get('/api/patient/caregivers', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }
    const authorizations = db
      .prepare('SELECT * FROM CaregiverAuthorizations WHERE patient_id = ? ORDER BY created_at DESC')
      .all(patientId) as Array<Record<string, unknown>>;
    const logs = db
      .prepare('SELECT * FROM CaregiverAccessLogs WHERE patient_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(patientId);

    res.json({
      authorizations: authorizations.map((a) => ({
        ...a,
        permissions: JSON.parse(String(a.permissions_json || '[]')),
      })),
      access_logs: logs,
    });
  });

  app.post('/api/patient/caregivers', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }

    const caregiverName = String(req.body?.caregiver_name || '').trim();
    const relationship = String(req.body?.relationship || '').trim();
    const caregiverEmail = String(req.body?.caregiver_email || '').trim().toLowerCase();
    const caregiverPhone = String(req.body?.caregiver_phone || '').trim();
    const consentConfirmed = Boolean(req.body?.consent_confirmed);
    const rawPerms = Array.isArray(req.body?.permissions) ? (req.body.permissions as string[]) : [];
    const permissions = rawPerms.filter((p) => ALLOWED_CAREGIVER_PERMS.includes(p));

    if (!consentConfirmed) {
      res.status(400).json({ error: 'Explicit patient consent confirmation is required before sharing updates.' });
      return;
    }
    if (!caregiverName || !relationship || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(caregiverEmail) || caregiverPhone.length < 3) {
      res.status(400).json({ error: 'Caregiver name, relationship, valid email, and phone number are required.' });
      return;
    }
    if (permissions.length === 0) {
      res.status(400).json({ error: 'Select at least one specific permission scope for the caregiver.' });
      return;
    }

    const authId = `CG-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const accessCode = `LP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const expiresAt = new Date(Date.now() + 90 * 86_400_000).toISOString();

    db.prepare(
      `INSERT INTO CaregiverAuthorizations
       (auth_id, patient_id, caregiver_name, relationship, caregiver_email, caregiver_phone, access_code, permissions_json, consent_confirmed, is_revoked, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`
    ).run(
      authId,
      patientId,
      caregiverName,
      relationship,
      caregiverEmail,
      caregiverPhone,
      accessCode,
      JSON.stringify(permissions),
      expiresAt,
      isoNow()
    );

    db.prepare(
      `INSERT INTO CaregiverAccessLogs (log_id, auth_id, patient_id, caregiver_email, action, accessed_sections, created_at)
       VALUES (?, ?, ?, ?, 'CONSENT_GRANTED', ?, ?)`
    ).run(`CGL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`, authId, patientId, caregiverEmail, permissions.join(', '), isoNow());

    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'GRANT_CAREGIVER_CONSENT',
      entityType: 'CaregiverAuthorizations',
      entityId: authId,
      details: { permissions },
    });

    res.status(201).json({ auth_id: authId, access_code: accessCode, permissions, expires_at: expiresAt });
  });

  app.patch('/api/patient/caregivers/:authId/revoke', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const authRow = db
      .prepare('SELECT * FROM CaregiverAuthorizations WHERE auth_id = ?')
      .get(req.params.authId) as { auth_id: string; patient_id: string; caregiver_email: string } | undefined;

    if (!authRow) {
      res.status(404).json({ error: 'Caregiver authorization not found.' });
      return;
    }
    if (req.roleUser!.role === 'patient' && authRow.patient_id !== req.roleUser!.patientId) {
      res.status(403).json({ error: 'You may only revoke authorizations for your own patient record.' });
      return;
    }

    const now = isoNow();
    db.prepare('UPDATE CaregiverAuthorizations SET is_revoked = 1, revoked_at = ? WHERE auth_id = ?').run(now, authRow.auth_id);
    db.prepare(
      `INSERT INTO CaregiverAccessLogs (log_id, auth_id, patient_id, caregiver_email, action, accessed_sections, created_at)
       VALUES (?, ?, ?, ?, 'ACCESS_REVOKED', 'all', ?)`
    ).run(`CGL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`, authRow.auth_id, authRow.patient_id, authRow.caregiver_email, now);

    recordAuditLog({
      actorUserId: req.roleUser!.userId,
      actorRole: req.roleUser!.role,
      action: 'REVOKE_CAREGIVER_CONSENT',
      entityType: 'CaregiverAuthorizations',
      entityId: authRow.auth_id,
    });
    res.json({ ok: true });
  });

  app.post('/api/caregiver/verify-view', (req, res) => {
    const caregiverEmail = String(req.body?.caregiver_email || '').trim().toLowerCase();
    const accessCode = String(req.body?.access_code || '').trim().toUpperCase();
    if (!caregiverEmail || !accessCode) {
      res.status(400).json({ error: 'Caregiver email and patient-issued access code are required.' });
      return;
    }

    const authRow = db
      .prepare(
        `SELECT c.*, p.full_name AS patient_name
         FROM CaregiverAuthorizations c
         JOIN Patients p ON p.patient_id = c.patient_id
         WHERE lower(c.caregiver_email) = ? AND upper(c.access_code) = ?`
      )
      .get(caregiverEmail, accessCode) as
      | {
          auth_id: string;
          patient_id: string;
          patient_name: string;
          caregiver_name: string;
          relationship: string;
          permissions_json: string;
          consent_confirmed: number;
          is_revoked: number;
          expires_at: string;
        }
      | undefined;

    if (!authRow || authRow.consent_confirmed !== 1) {
      res.status(403).json({ error: 'Invalid caregiver email or verification code.' });
      return;
    }
    if (authRow.is_revoked === 1 || new Date(authRow.expires_at).getTime() < Date.now()) {
      res.status(403).json({ error: 'Caregiver authorization has been revoked or expired by the patient.' });
      return;
    }

    const perms = JSON.parse(authRow.permissions_json || '[]') as string[];
    const shared: Record<string, unknown> = {
      caregiver_name: authRow.caregiver_name,
      relationship: authRow.relationship,
      patient_name: authRow.patient_name,
      granted_permissions: perms,
    };

    if (perms.includes('appointment_updates') || perms.includes('follow_up_schedules')) {
      shared.appointments = db
        .prepare(
          `SELECT a.appointment_id, a.appointment_date, a.time_slot, a.status, a.queue_stage,
                  a.queue_number, a.consultation_mode, doc.full_name AS doctor_name, d.name AS department_name
           FROM Appointments a
           JOIN Doctors doc ON doc.doctor_id = a.doctor_id
           JOIN Departments d ON d.department_id = a.department_id
           WHERE a.patient_id = ?
           ORDER BY a.appointment_date DESC LIMIT 10`
        )
        .all(authRow.patient_id);
    }

    if (perms.includes('care_instructions') || perms.includes('discharge_instructions') || perms.includes('selected_documents')) {
      shared.care_instructions = db
        .prepare(
          `SELECT m.record_id, m.recorded_at, doc.full_name AS doctor_name,
                  CASE WHEN ? = 1 THEN m.prescription ELSE '' END AS prescription,
                  m.notes
           FROM MedicalRecords m
           JOIN Doctors doc ON doc.doctor_id = m.doctor_id
           WHERE m.patient_id = ?
           ORDER BY m.recorded_at DESC LIMIT 6`
        )
        .all(perms.includes('selected_documents') ? 1 : 0, authRow.patient_id);
    }

    db.prepare(
      `INSERT INTO CaregiverAccessLogs (log_id, auth_id, patient_id, caregiver_email, action, accessed_sections, created_at)
       VALUES (?, ?, ?, ?, 'CAREGIVER_PORTAL_VIEW', ?, ?)`
    ).run(`CGL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`, authRow.auth_id, authRow.patient_id, caregiverEmail, perms.join(', '), isoNow());

    res.json(shared);
  });

  app.get('/api/admin/caregivers', requireRole('admin'), (_req, res) => {
    const authorizations = db
      .prepare(
        `SELECT c.auth_id, c.patient_id, p.full_name AS patient_name, c.caregiver_name,
                c.relationship, c.caregiver_email, c.permissions_json, c.is_revoked,
                c.expires_at, c.created_at, c.revoked_at
         FROM CaregiverAuthorizations c
         JOIN Patients p ON p.patient_id = c.patient_id
         ORDER BY c.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    const logs = db.prepare('SELECT * FROM CaregiverAccessLogs ORDER BY created_at DESC LIMIT 50').all();
    res.json({
      authorizations: authorizations.map((a) => ({ ...a, permissions: JSON.parse(String(a.permissions_json || '[]')) })),
      logs,
    });
  });

  // -------------------------------------------------------------------------
  // 13. FEATURE 11: Hospital Events & Health Camps
  // -------------------------------------------------------------------------
  app.get('/api/public/events', (req, res) => {
    const statusFilter = String(req.query.status || '').trim();
    const events = statusFilter && ['Upcoming', 'Completed'].includes(statusFilter)
      ? db.prepare('SELECT * FROM HospitalEvents WHERE status = ? ORDER BY event_date ASC').all(statusFilter)
      : db.prepare('SELECT * FROM HospitalEvents ORDER BY CASE WHEN status = \'Upcoming\' THEN 0 ELSE 1 END, event_date ASC').all();
    res.json({ events });
  });

  app.post('/api/public/events/:eventId/register', (req, res) => {
    const participantName = String(req.body?.participant_name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const reminderEnabled = req.body?.reminder_enabled !== false ? 1 : 0;
    const patientId = typeof req.body?.patient_id === 'string' ? req.body.patient_id : null;

    if (participantName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || phone.length < 3) {
      res.status(400).json({ error: 'Valid name, email, and phone number are required to register.' });
      return;
    }

    const regId = `REG-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.exec('BEGIN IMMEDIATE');
    try {
      const evt = db.prepare('SELECT * FROM HospitalEvents WHERE event_id = ?').get(req.params.eventId) as
        | { event_id: string; title: string; status: string; seats_remaining: number; event_date: string }
        | undefined;
      if (!evt) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Event not found.' });
        return;
      }
      if (evt.status !== 'Upcoming') {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Registration is closed for completed events.' });
        return;
      }
      if (evt.seats_remaining <= 0) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'No seats remaining for this event.' });
        return;
      }

      const duplicate = db
        .prepare("SELECT registration_id FROM EventRegistrations WHERE event_id = ? AND lower(email) = ? AND status = 'Confirmed'")
        .get(evt.event_id, email);
      if (duplicate) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'This email is already registered for the selected event.' });
        return;
      }

      db.prepare('UPDATE HospitalEvents SET seats_remaining = seats_remaining - 1 WHERE event_id = ? AND seats_remaining > 0').run(
        evt.event_id
      );
      db.prepare(
        `INSERT INTO EventRegistrations
         (registration_id, event_id, patient_id, participant_name, email, phone, reminder_enabled, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Confirmed', ?)`
      ).run(regId, evt.event_id, patientId, participantName, email, phone, reminderEnabled, isoNow());

      createNotification({
        targetRole: 'admin',
        title: `Event Registration (${evt.title})`,
        message: `${participantName} registered (${regId}).`,
        severity: 'Info',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
      return;
    }

    res.status(201).json({ registration_id: regId, status: 'Confirmed' });
  });

  app.post('/api/public/events/registrations/:regId/cancel', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Registered email address is required to cancel.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      const reg = db
        .prepare('SELECT * FROM EventRegistrations WHERE registration_id = ?')
        .get(req.params.regId) as
        | { registration_id: string; event_id: string; email: string; status: string }
        | undefined;
      if (!reg || reg.email.toLowerCase() !== email) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Matching event registration not found.' });
        return;
      }
      if (reg.status === 'Cancelled') {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Registration is already cancelled.' });
        return;
      }

      db.prepare("UPDATE EventRegistrations SET status = 'Cancelled' WHERE registration_id = ?").run(reg.registration_id);
      db.prepare('UPDATE HospitalEvents SET seats_remaining = MIN(total_seats, seats_remaining + 1) WHERE event_id = ?').run(
        reg.event_id
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to cancel registration.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/patient/event-registrations', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const email = req.roleUser!.email.toLowerCase();
    const patientId = req.roleUser!.patientId;
    const rows = db
      .prepare(
        `SELECT r.*, e.title AS event_title, e.event_date, e.start_time, e.venue, e.status AS event_status
         FROM EventRegistrations r
         JOIN HospitalEvents e ON e.event_id = r.event_id
         WHERE lower(r.email) = ? OR (? IS NOT NULL AND r.patient_id = ?)
         ORDER BY r.created_at DESC`
      )
      .all(email, patientId, patientId);
    res.json({ registrations: rows });
  });

  app.post('/api/admin/events', requireRole('admin'), (req: AuthedRequest, res) => {
    const { title, category, description, venue, event_date, start_time, end_time, status, total_seats, organizer, is_free } = req.body || {};
    if (!title || !venue || !event_date || !start_time) {
      res.status(400).json({ error: 'Title, venue, date, and start time are required.' });
      return;
    }
    const seats = Math.max(1, Math.min(2000, Number(total_seats) || 50));
    const eventId = `EVT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO HospitalEvents
       (event_id, title, category, description, venue, event_date, start_time, end_time, status, total_seats, seats_remaining, organizer, is_free, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      eventId,
      String(title).trim(),
      String(category || 'Health Awareness').trim(),
      String(description || '').trim(),
      String(venue).trim(),
      String(event_date).trim(),
      String(start_time).trim(),
      String(end_time || '13:00').trim(),
      status === 'Completed' ? 'Completed' : 'Upcoming',
      seats,
      seats,
      String(organizer || req.roleUser!.fullName).trim(),
      is_free !== false ? 1 : 0,
      isoNow()
    );
    res.status(201).json({ event_id: eventId });
  });

  app.delete('/api/admin/events/:eventId', requireRole('admin'), (req, res) => {
    db.prepare('DELETE FROM EventRegistrations WHERE event_id = ?').run(req.params.eventId);
    const info = db.prepare('DELETE FROM HospitalEvents WHERE event_id = ?').run(req.params.eventId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 14. Additional Modules: Gallery, Health Knowledge Center, Enquiries, Careers
  // -------------------------------------------------------------------------
  app.get('/api/public/gallery', (_req, res) => {
    const items = db.prepare('SELECT * FROM HospitalGallery ORDER BY sort_order ASC, created_at DESC').all();
    res.json({ items });
  });

  app.post('/api/admin/gallery', requireRole('admin'), (req, res) => {
    const { title, category, image_url, caption, floor_label } = req.body || {};
    if (!title || !image_url || !caption) {
      res.status(400).json({ error: 'Title, verified image path, and caption are required.' });
      return;
    }
    const mediaId = `GAL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      'INSERT INTO HospitalGallery (media_id, title, category, image_url, caption, floor_label, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, 10, ?)'
    ).run(mediaId, String(title).trim(), String(category || 'Campus').trim(), String(image_url).trim(), String(caption).trim(), String(floor_label || 'Campus').trim(), isoNow());
    res.status(201).json({ media_id: mediaId });
  });

  app.delete('/api/admin/gallery/:mediaId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM HospitalGallery WHERE media_id = ?').run(req.params.mediaId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Gallery item not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/public/articles', (_req, res) => {
    const articles = db.prepare('SELECT * FROM HealthArticles ORDER BY is_featured DESC, published_date DESC').all();
    res.json({ articles });
  });

  app.post('/api/admin/articles', requireRole('admin'), (req: AuthedRequest, res) => {
    const { title, category, summary, body, author_name, read_minutes, video_guide_url } = req.body || {};
    if (!title || !summary || !body) {
      res.status(400).json({ error: 'Title, summary, and article body are required.' });
      return;
    }
    const articleId = `ART-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO HealthArticles
       (article_id, title, category, summary, body, author_name, read_minutes, video_guide_url, published_date, is_featured)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    ).run(
      articleId,
      String(title).trim(),
      String(category || 'Health Guides').trim(),
      String(summary).trim(),
      String(body).trim(),
      String(author_name || req.roleUser!.fullName).trim(),
      Math.max(1, Math.min(30, Number(read_minutes) || 4)),
      String(video_guide_url || '').trim(),
      todayDate(0)
    );
    res.status(201).json({ article_id: articleId });
  });

  app.delete('/api/admin/articles/:articleId', requireRole('admin'), (req, res) => {
    const info = db.prepare('DELETE FROM HealthArticles WHERE article_id = ?').run(req.params.articleId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/public/enquiries', (req, res) => {
    const { enquiry_type, full_name, email, phone, department_id, subject, message } = req.body || {};
    const validTypes = ['General', 'Department', 'Appointment', 'Insurance', 'Feedback', 'Grievance'];
    const type = validTypes.includes(String(enquiry_type)) ? String(enquiry_type) : 'General';
    if (!full_name || String(full_name).trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim()) || !phone || !subject || !message) {
      res.status(400).json({ error: 'Full name, valid email, phone, subject, and message are required.' });
      return;
    }
    const enquiryId = `ENQ-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const now = isoNow();
    db.prepare(
      `INSERT INTO ContactEnquiries
       (enquiry_id, enquiry_type, full_name, email, phone, department_id, subject, message, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?)`
    ).run(
      enquiryId,
      type,
      String(full_name).trim(),
      String(email).trim().toLowerCase(),
      String(phone).trim(),
      department_id || null,
      String(subject).trim(),
      String(message).trim(),
      now,
      now
    );

    createNotification({
      targetRole: 'admin',
      title: `New ${type} Enquiry (${enquiryId})`,
      message: `${String(full_name).trim()}: ${String(subject).trim()}`,
      severity: type === 'Grievance' ? 'Warning' : 'Info',
    });

    res.status(201).json({ enquiry_id: enquiryId, status: 'Open' });
  });

  app.get('/api/admin/enquiries', requireRole('admin'), (_req, res) => {
    const enquiries = db
      .prepare(
        `SELECT e.*, d.name AS department_name
         FROM ContactEnquiries e
         LEFT JOIN Departments d ON d.department_id = e.department_id
         ORDER BY e.created_at DESC`
      )
      .all();
    res.json({ enquiries });
  });

  app.patch('/api/admin/enquiries/:enquiryId', requireRole('admin'), (req, res) => {
    const { status, admin_response } = req.body || {};
    if (status && !['Open', 'In Review', 'Resolved'].includes(String(status))) {
      res.status(400).json({ error: 'Invalid enquiry status.' });
      return;
    }
    db.prepare(
      `UPDATE ContactEnquiries
       SET status = COALESCE(?, status),
           admin_response = COALESCE(?, admin_response),
           updated_at = ?
       WHERE enquiry_id = ?`
    ).run(status ?? null, admin_response ?? null, isoNow(), req.params.enquiryId);
    res.json({ ok: true });
  });

  app.get('/api/public/careers', (_req, res) => {
    const vacancies = db.prepare('SELECT * FROM JobVacancies WHERE is_open = 1 ORDER BY posted_at DESC').all();
    res.json({ vacancies });
  });

  app.post('/api/public/careers/:vacancyId/apply', (req, res) => {
    const vacancy = db.prepare('SELECT vacancy_id, title, is_open FROM JobVacancies WHERE vacancy_id = ?').get(req.params.vacancyId) as
      | { vacancy_id: string; title: string; is_open: number }
      | undefined;
    if (!vacancy || vacancy.is_open !== 1) {
      res.status(404).json({ error: 'Vacancy not found or closed.' });
      return;
    }

    const { applicant_name, email, phone, qualification_summary, experience_years, cover_note, resume_filename, resume_mime, resume_base64 } = req.body || {};
    if (!applicant_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim()) || !phone || !qualification_summary) {
      res.status(400).json({ error: 'Applicant name, valid email, phone, and qualifications are required.' });
      return;
    }

    const cleanFile = String(resume_filename || '').trim();
    const cleanB64 = String(resume_base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    const cleanMime = String(resume_mime || 'application/pdf').trim().toLowerCase();
    const allowedExt = /\.(pdf|doc|docx)$/i.test(cleanFile);
    if (!cleanFile || !allowedExt || !cleanB64) {
      res.status(400).json({ error: 'Please attach a resume file (.pdf, .doc, or .docx).' });
      return;
    }
    const byteSize = Math.floor((cleanB64.length * 3) / 4);
    if (byteSize > 2_000_000) {
      res.status(400).json({ error: 'Resume file size must be under 2 MB.' });
      return;
    }

    const applicationId = `APP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const now = isoNow();
    db.prepare(
      `INSERT INTO JobApplications
       (application_id, vacancy_id, applicant_name, email, phone, qualification_summary, experience_years, cover_note, resume_filename, resume_mime, resume_size_bytes, resume_data_base64, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?)`
    ).run(
      applicationId,
      vacancy.vacancy_id,
      String(applicant_name).trim(),
      String(email).trim().toLowerCase(),
      String(phone).trim(),
      String(qualification_summary).trim(),
      Math.max(0, Number(experience_years) || 0),
      String(cover_note || '').trim(),
      cleanFile,
      cleanMime,
      byteSize,
      cleanB64,
      now,
      now
    );

    createNotification({
      targetRole: 'admin',
      title: `New Job Application (${vacancy.title})`,
      message: `${String(applicant_name).trim()} applied for ${vacancy.title} (${applicationId}).`,
      severity: 'Info',
    });

    res.status(201).json({ application_id: applicationId, status: 'Submitted' });
  });

  app.post('/api/public/careers/status', (req, res) => {
    const applicationId = String(req.body?.application_id || '').trim().toUpperCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!applicationId || !email) {
      res.status(400).json({ error: 'Application reference ID and email are required.' });
      return;
    }
    const row = db
      .prepare(
        `SELECT a.application_id, a.applicant_name, a.status, a.reviewer_notes, a.created_at, a.updated_at, v.title AS job_title, v.department_name
         FROM JobApplications a
         JOIN JobVacancies v ON v.vacancy_id = a.vacancy_id
         WHERE upper(a.application_id) = ? AND lower(a.email) = ?`
      )
      .get(applicationId, email);
    if (!row) {
      res.status(404).json({ error: 'No matching application found.' });
      return;
    }
    res.json({ application: row });
  });

  app.get('/api/admin/careers/overview', requireRole('admin'), (_req, res) => {
    const vacancies = db.prepare('SELECT * FROM JobVacancies ORDER BY posted_at DESC').all();
    const applications = db
      .prepare(
        `SELECT a.application_id, a.vacancy_id, v.title AS job_title, a.applicant_name, a.email, a.phone,
                a.qualification_summary, a.experience_years, a.cover_note, a.resume_filename,
                a.resume_size_bytes, a.status, a.reviewer_notes, a.created_at, a.updated_at
         FROM JobApplications a
         JOIN JobVacancies v ON v.vacancy_id = a.vacancy_id
         ORDER BY a.created_at DESC`
      )
      .all();
    res.json({ vacancies, applications });
  });

  app.post('/api/admin/careers/vacancies', requireRole('admin'), (req, res) => {
    const { title, department_name, employment_type, experience_required, qualifications, summary } = req.body || {};
    if (!title || !department_name || !qualifications || !summary) {
      res.status(400).json({ error: 'Job title, department, qualifications, and summary are required.' });
      return;
    }
    const vacancyId = `JOB-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO JobVacancies
       (vacancy_id, title, department_name, employment_type, experience_required, qualifications, summary, location, is_open, posted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'LifePulse Medical Campus', 1, ?)`
    ).run(
      vacancyId,
      String(title).trim(),
      String(department_name).trim(),
      String(employment_type || 'Full-Time').trim(),
      String(experience_required || '1+ Years').trim(),
      String(qualifications).trim(),
      String(summary).trim(),
      isoNow()
    );
    res.status(201).json({ vacancy_id: vacancyId });
  });

  app.patch('/api/admin/careers/applications/:applicationId', requireRole('admin'), (req, res) => {
    const { status, reviewer_notes } = req.body || {};
    if (status && !['Submitted', 'Shortlisted', 'Interview Scheduled', 'Selected', 'Closed'].includes(String(status))) {
      res.status(400).json({ error: 'Invalid application status.' });
      return;
    }
    db.prepare(
      `UPDATE JobApplications
       SET status = COALESCE(?, status),
           reviewer_notes = COALESCE(?, reviewer_notes),
           updated_at = ?
       WHERE application_id = ?`
    ).run(status ?? null, reviewer_notes ?? null, isoNow(), req.params.applicationId);
    res.json({ ok: true });
  });

  app.delete('/api/admin/careers/vacancies/:vacancyId', requireRole('admin'), (req, res) => {
    db.prepare('DELETE FROM JobApplications WHERE vacancy_id = ?').run(req.params.vacancyId);
    const info = db.prepare('DELETE FROM JobVacancies WHERE vacancy_id = ?').run(req.params.vacancyId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Vacancy not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/audit-logs', requireRole('admin'), (_req, res) => {
    const logs = db.prepare('SELECT * FROM AuditLogs ORDER BY created_at DESC LIMIT 80').all();
    res.json({ logs });
  });
}
