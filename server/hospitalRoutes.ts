import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  loadTrainedClinicalArtifact,
  runClinicalTriageAgent,
  synthesizeEnglishVoice,
  transcribeEnglishAudio,
  type ConversationMemoryState,
  type ConversationTurn,
  type SymptomProfileInput,
  type VoiceEmotionStyle,
} from './clinicalAiEngine.ts';
import { registerHospitalEnhancementRoutes } from './hospitalEnhancementRoutes.ts';

export type UserRole = 'patient' | 'doctor' | 'admin';

export interface RoleSessionUser {
  userId: string;
  email: string;
  role: UserRole;
  fullName: string;
  patientId: string | null;
  doctorId: string | null;
}

export interface AuthedRequest extends Request {
  roleUser?: RoleSessionUser;
}

export const PRIMARY_ADMIN_EMAIL = 'thilakdc.ad25@bmsce.ac.in';
// Salted scrypt hash for the administrator-provisioned multi-domain account (no plaintext stored)
const INITIAL_ADMIN_SCRYPT_HASH =
  '36d47d592f00718bd60d4c386024c122:be1f71ee1fa05a641ec83e24dc997f599a39a3008c6200c1f9404026a9fe3bede2f418094f4b23d127f514b54a59e7828c3c60839321083e7e61b909f5aad077';

const DOCTOR_PHOTOS: Record<string, string> = {
  'DOC-609': '/src/assets/images/doctor_male_cardio_1797006944966.jpg',
  'DOC-610': '/src/assets/images/doctor_male_ortho_1797006943218.jpg',
  'DOC-611': '/src/assets/images/doctor_male_pulm_1797150548896.jpg',
};

const PORTRAIT_GALLERY = [
  '/src/assets/images/doctor_male_cardio_1797006944966.jpg',
  '/src/assets/images/doctor_male_ortho_1797006943218.jpg',
  '/src/assets/images/doctor_male_pulm_1797150548896.jpg',
  '/src/assets/images/doctor_male_psych_1797150549043.jpg',
  '/src/assets/images/doctor_female_neuro_1797006942612.jpg',
  '/src/assets/images/doctor_female_peds_1797006943032.jpg',
  '/src/assets/images/doctor_female_endo_1797150548435.jpg',
  '/src/assets/images/doctor_female_ophth_1797150549620.jpg',
];

const DEFAULT_SLOTS = [
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
];

interface Helpers {
  isoNow: (offsetMinutes?: number) => string;
  todayDate: (offsetDays?: number) => string;
  hashPassword: (password: string) => string;
  hashPasswordAsync?: (password: string) => Promise<string>;
  verifyPassword: (password: string, storedHash: string) => boolean;
  verifyPasswordAsync?: (password: string, storedHash: string) => Promise<boolean>;
  recalculateDepartmentWaitTimes: (departmentId: string) => void;
  buildDashboardSnapshot: () => Record<string, unknown>;
  sessionSecret: string;
  tokenTtlMs: number;
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function signRoleToken(user: RoleSessionUser, secret: string, ttlMs: number): string {
  const payload = Buffer.from(
    JSON.stringify({ ...user, exp: Date.now() + ttlMs })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyRoleToken(token: string, secret: string): RoleSessionUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expected);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as RoleSessionUser & {
      exp?: number;
    };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (!['patient', 'doctor', 'admin'].includes(parsed.role)) return null;
    return {
      userId: parsed.userId,
      email: parsed.email,
      role: parsed.role,
      fullName: parsed.fullName,
      patientId: parsed.patientId ?? null,
      doctorId: parsed.doctorId ?? null,
    };
  } catch {
    return null;
  }
}

function weekdayShort(dateStr: string): string {
  const parsed = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'Mon';
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parsed.getDay()];
}

function inTimeRange(slot: string, start: string, end: string): boolean {
  return slot >= start && slot < end;
}

function nowTimeHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function isValidDateStr(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function isValidTimeStr(t: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
}

function isValidPhotoInput(photoUrl: string): boolean {
  return (
    photoUrl === '' ||
    photoUrl.startsWith('/src/assets/images/') ||
    photoUrl.startsWith('/assets/') ||
    /^https?:\/\/\S+$/i.test(photoUrl) ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(photoUrl)
  );
}

function buildResetUrlAndGmailLink(
  req: Request,
  rawToken: string,
  email: string,
  role: UserRole
): { resetUrl: string; gmailLink: string } {
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
  const baseUrl = (process.env.APP_URL || `${proto}://${host}`).replace(/\/+$/, '');
  const resetUrl = `${baseUrl}/?resetToken=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(email)}&role=${encodeURIComponent(role)}`;
  const roleLabel = role === 'admin' ? 'Head-Coordinator' : role === 'doctor' ? 'Doctor' : 'Patient';
  const subject = 'LifePulse Hospital — Password Change Verification Link';
  const bodyText = `Hello,\n\nClick the single-use verification link below (valid for 1 hour) to set a new password for your LifePulse ${roleLabel} account (${email}):\n\n${resetUrl}\n\nIf you did not request this password change, you can safely ignore this message.`;
  const gmailLink = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyText)}`;
  return { resetUrl, gmailLink };
}

export function initializeAndRegisterHospitalRoutes(
  app: Express,
  db: DatabaseSync,
  helpers: Helpers
): void {
  const {
    isoNow,
    todayDate,
    hashPassword,
    hashPasswordAsync,
    verifyPassword,
    verifyPasswordAsync,
    recalculateDepartmentWaitTimes,
    buildDashboardSnapshot,
    sessionSecret,
    tokenTtlMs,
  } = helpers;

  const hashPasswordNonBlocking = async (password: string) =>
    hashPasswordAsync ? hashPasswordAsync(password) : hashPassword(password);
  const verifyPasswordNonBlocking = async (password: string, storedHash: string) =>
    verifyPasswordAsync ? verifyPasswordAsync(password, storedHash) : verifyPassword(password, storedHash);

  // 1. Migrate & Create all 11 relational tables
  const apptTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='Appointments'")
    .get() as { sql?: string } | undefined;

  if (apptTable?.sql && !apptTable.sql.includes("'Pending'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE Appointments_migrated (
        appointment_id TEXT PRIMARY KEY,
        patient_id TEXT NOT NULL,
        doctor_id TEXT NOT NULL,
        department_id TEXT NOT NULL,
        appointment_date TEXT NOT NULL,
        time_slot TEXT NOT NULL,
        appointment_type TEXT NOT NULL DEFAULT 'Normal' CHECK(appointment_type IN ('Normal', 'Emergency')),
        priority_level TEXT NOT NULL DEFAULT 'Normal' CHECK(priority_level IN ('Critical', 'Urgent', 'Normal')),
        symptoms TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('Pending', 'Confirmed', 'Completed', 'Cancelled')),
        cancel_reason TEXT NOT NULL DEFAULT '',
        queue_number TEXT NOT NULL DEFAULT '',
        estimated_wait_minutes INTEGER NOT NULL DEFAULT 15,
        created_at TEXT NOT NULL,
        FOREIGN KEY (patient_id) REFERENCES Patients(patient_id),
        FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id),
        FOREIGN KEY (department_id) REFERENCES Departments(department_id)
      );
      INSERT INTO Appointments_migrated (appointment_id, patient_id, doctor_id, department_id, appointment_date, time_slot, reason, status, created_at)
      SELECT appointment_id, patient_id, doctor_id, department_id, appointment_date, time_slot, reason,
        CASE status WHEN 'Scheduled' THEN 'Pending' WHEN 'Checked In' THEN 'Confirmed' ELSE status END,
        created_at
      FROM Appointments;
      DROP TABLE Appointments;
      ALTER TABLE Appointments_migrated RENAME TO Appointments;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS Users (
      user_id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      allowed_roles TEXT NOT NULL,
      patient_id TEXT,
      doctor_id TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS DoctorAvailability (
      availability_id TEXT PRIMARY KEY,
      doctor_id TEXT NOT NULL UNIQUE,
      available_days TEXT NOT NULL,
      work_start TEXT NOT NULL,
      work_end TEXT NOT NULL,
      break_start TEXT NOT NULL,
      break_end TEXT NOT NULL,
      custom_slots TEXT NOT NULL,
      blocked_slots TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id)
    );

    CREATE TABLE IF NOT EXISTS EmergencyRequests (
      emergency_id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      appointment_id TEXT,
      doctor_id TEXT,
      department_id TEXT NOT NULL,
      severity_score INTEGER NOT NULL CHECK(severity_score BETWEEN 1 AND 5),
      priority_level TEXT NOT NULL CHECK(priority_level IN ('Critical', 'Urgent')),
      emergency_code TEXT NOT NULL,
      symptoms TEXT NOT NULL,
      triage_notes TEXT NOT NULL DEFAULT '',
      triage_verified INTEGER NOT NULL DEFAULT 0,
      treatment_stage TEXT NOT NULL DEFAULT 'Pending Triage',
      status TEXT NOT NULL CHECK(status IN ('Pending Triage', 'In Treatment', 'Stabilized', 'Resolved')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES Patients(patient_id),
      FOREIGN KEY (department_id) REFERENCES Departments(department_id)
    );

    CREATE TABLE IF NOT EXISTS Notifications (
      notification_id TEXT PRIMARY KEY,
      target_role TEXT NOT NULL CHECK(target_role IN ('patient', 'doctor', 'admin')),
      target_user_id TEXT,
      target_doctor_id TEXT,
      target_patient_id TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('Emergency', 'Warning', 'Info')),
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS MedicalRecords (
      record_id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      appointment_id TEXT,
      diagnosis TEXT NOT NULL,
      symptoms TEXT NOT NULL DEFAULT '',
      prescription TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      recorded_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES Patients(patient_id),
      FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id)
    );

    CREATE TABLE IF NOT EXISTS Reports (
      report_id TEXT PRIMARY KEY,
      report_type TEXT NOT NULL,
      generated_by TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS DoctorInvitations (
      invitation_id TEXT PRIMARY KEY,
      doctor_id TEXT,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      purpose TEXT NOT NULL CHECK(purpose IN ('activate', 'reset_password')),
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE VIEW IF NOT EXISTS QueueManagement AS
    SELECT * FROM QueueTokens;
  `);

  ensureColumn(db, 'Patients', 'user_id', 'TEXT');
  ensureColumn(db, 'Patients', 'email', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Patients', 'emergency_contact', "TEXT NOT NULL DEFAULT ''");

  ensureColumn(db, 'Doctors', 'user_id', 'TEXT');
  ensureColumn(db, 'Doctors', 'email', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Doctors', 'photo_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Doctors', 'experience_years', 'INTEGER NOT NULL DEFAULT 8');
  ensureColumn(db, 'Doctors', 'consultation_fee', 'INTEGER NOT NULL DEFAULT 95');
  ensureColumn(db, 'Doctors', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'Doctors', 'activation_status', "TEXT NOT NULL DEFAULT 'Active'");
  ensureColumn(db, 'Doctors', 'address', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Doctors', 'bio', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Doctors', 'qualifications', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Doctors', 'languages', "TEXT NOT NULL DEFAULT 'English'");
  ensureColumn(db, 'Doctors', 'consultation_modes', "TEXT NOT NULL DEFAULT 'Online,Offline'");

  ensureColumn(db, 'Appointments', 'appointment_type', "TEXT NOT NULL DEFAULT 'Normal'");
  ensureColumn(db, 'Appointments', 'priority_level', "TEXT NOT NULL DEFAULT 'Normal'");
  ensureColumn(db, 'Appointments', 'symptoms', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Appointments', 'cancel_reason', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Appointments', 'queue_number', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'Appointments', 'estimated_wait_minutes', 'INTEGER NOT NULL DEFAULT 15');

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_appointment_slot
    ON Appointments(doctor_id, appointment_date, time_slot)
    WHERE status IN ('Pending', 'Confirmed');
    CREATE INDEX IF NOT EXISTS idx_users_lower_email ON Users(lower(email));
    CREATE INDEX IF NOT EXISTS idx_appts_patient_date_slot ON Appointments(patient_id, appointment_date, time_slot, status);
    CREATE INDEX IF NOT EXISTS idx_appts_doctor_date_status ON Appointments(doctor_id, appointment_date, status);
    CREATE INDEX IF NOT EXISTS idx_notifications_role_created ON Notifications(target_role, created_at);
    CREATE INDEX IF NOT EXISTS idx_emg_patient_status ON EmergencyRequests(patient_id, status);
  `);

  // 2. Seed initial photos, fees, experience, and availability for active doctors (Dr. Shashi Kiran & Dr. Vineeth)
  const updateDocMeta = db.prepare(
    `UPDATE Doctors
     SET photo_url = CASE WHEN photo_url = '' THEN ? ELSE photo_url END,
         experience_years = CASE WHEN experience_years = 8 THEN ? ELSE experience_years END,
         consultation_fee = CASE WHEN consultation_fee = 95 THEN ? ELSE consultation_fee END,
         address = CASE WHEN address = '' THEN ? ELSE address END,
         qualifications = CASE WHEN qualifications = '' THEN ? ELSE qualifications END,
         languages = CASE WHEN languages = '' THEN ? ELSE languages END,
         bio = CASE WHEN bio = '' THEN ? ELSE bio END
     WHERE doctor_id = ?`
  );

  const doctorMetaMap: Record<
    string,
    { exp: number; fee: number; address: string; qual: string; langs: string; bio: string }
  > = {
    'DOC-609': {
      exp: 12,
      fee: 110,
      address: 'Wing A, Floor 1, Suite 104 — General Medicine & Fever Clinic',
      qual: 'MD Internal Medicine',
      langs: 'English, Kannada, Hindi, Telugu',
      bio: 'Senior internal medicine physician focused on viral fevers, dengue/typhoid evaluation, respiratory infections, and adult preventive care.',
    },
    'DOC-610': {
      exp: 10,
      fee: 135,
      address: 'Wing B, Floor 2, Suite 212 — Orthopedics & Joint Rehabilitation',
      qual: 'MS Orthopedics, DNB',
      langs: 'English, Kannada, Hindi',
      bio: 'Orthopedic and spine specialist treating sciatica, sports ligament injuries, joint arthritis, and fracture rehabilitation.',
    },
    'DOC-611': {
      exp: 14,
      fee: 120,
      address: 'Executive Clinical Wing, Suite 101 — Coordination & Internal Medicine',
      qual: 'MD Internal Medicine, MHA',
      langs: 'English, Kannada, Hindi',
      bio: 'Head-Coordinator and senior internal medicine specialist overseeing acute triage routing, preventive consultations, and coordinated specialist care.',
    },
  };

  // Seed 8 additional medical departments for triage routing & analytics
  const insertExtraDept = db.prepare(
    'INSERT OR IGNORE INTO Departments (department_id, name, floor, max_capacity, avg_consult_minutes, clinical_group) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const extraDepartments: Array<[string, string, number, number, number, string]> = [
    ['DEPT-NEU', 'Neurology', 3, 10, 18, 'neuro'],
    ['DEPT-END', 'Endocrinology', 2, 10, 15, 'metabolic'],
    ['DEPT-ONC', 'Oncology', 4, 8, 22, 'oncology'],
    ['DEPT-PUL', 'Pulmonology', 2, 10, 15, 'cardiopulmonary'],
    ['DEPT-PSY', 'Psychiatry & Behavioral Health', 3, 10, 20, 'behavioral'],
    ['DEPT-OPH', 'Ophthalmology', 2, 12, 14, 'vision'],
    ['DEPT-DER', 'Dermatology', 1, 12, 12, 'primary'],
    ['DEPT-GAS', 'Gastroenterology', 3, 10, 16, 'digestive'],
  ];
  for (const row of extraDepartments) {
    insertExtraDept.run(...row);
  }

  // Ensure Head-Coordinator primary account exists with full_name = 'Head-Coordinator' and dual admin + doctor + patient portal access
  const existingPrimaryUser = db
    .prepare('SELECT user_id FROM Users WHERE lower(email) = ?')
    .get(PRIMARY_ADMIN_EMAIL.toLowerCase()) as { user_id: string } | undefined;

  if (!existingPrimaryUser) {
    db.prepare(
      `INSERT OR IGNORE INTO Patients (patient_id, user_id, full_name, age, gender, email, phone, blood_group, medical_history, triage_level, department_id, status, check_in_time)
       VALUES ('PAT-2026-THILAK', 'USR-THILAK', 'Head-Coordinator', 24, 'Male', ?, '+91-98765-43210', 'O+', 'Annual preventive wellness & cardiovascular screening', 'Normal', 'DEPT-GEN', 'Waiting', ?)`
    ).run(PRIMARY_ADMIN_EMAIL, isoNow(-20));

    db.prepare(
      `INSERT INTO Users (user_id, email, password_hash, full_name, allowed_roles, patient_id, doctor_id, is_active, created_at)
       VALUES ('USR-THILAK', ?, ?, 'Head-Coordinator', ?, 'PAT-2026-THILAK', 'DOC-611', 1, ?)`
    ).run(
      PRIMARY_ADMIN_EMAIL,
      INITIAL_ADMIN_SCRYPT_HASH,
      JSON.stringify(['patient', 'doctor', 'admin']),
      isoNow(-60)
    );
  } else {
    db.prepare(
      `UPDATE Users
       SET full_name = 'Head-Coordinator',
           allowed_roles = ?,
           doctor_id = 'DOC-611'
       WHERE lower(email) = ?`
    ).run(JSON.stringify(['patient', 'doctor', 'admin']), PRIMARY_ADMIN_EMAIL.toLowerCase());
    db.prepare(
      "UPDATE Patients SET full_name = 'Head-Coordinator' WHERE patient_id = 'PAT-2026-THILAK'"
    ).run();
  }

  // Seed Dr. Shashi Kiran (DOC-609), Dr. Vineeth (DOC-610), and Head-Coordinator (DOC-611)
  const activeDoctorsSeed: Array<{
    doctorId: string;
    userId: string;
    fullName: string;
    email: string;
    specialty: string;
    deptId: string;
    exp: number;
    fee: number;
    avgMin: number;
    phone: string;
    status: string;
    address: string;
    qual: string;
    langs: string;
    bio: string;
  }> = [
    {
      doctorId: 'DOC-609',
      userId: 'USR-DOC-609',
      fullName: 'Dr. Shashi Kiran',
      email: 'shashikiran.gen.lifepulse@gmail.com',
      specialty: 'General Medicine & Infectious Diseases',
      deptId: 'DEPT-GEN',
      exp: 12,
      fee: 110,
      avgMin: 14,
      phone: '+91-98450-10609',
      status: 'Available',
      address: 'Wing A, Floor 1, Suite 104 — General Medicine & Fever Clinic',
      qual: 'MD Internal Medicine',
      langs: 'English, Kannada, Hindi, Telugu',
      bio: 'Senior internal medicine physician focused on viral fevers, dengue/typhoid evaluation, respiratory infections, and adult preventive care.',
    },
    {
      doctorId: 'DOC-610',
      userId: 'USR-DOC-610',
      fullName: 'Dr. Vineeth',
      email: 'vineeth.ortho.lifepulse@gmail.com',
      specialty: 'Orthopedics, Spine & Sports Medicine',
      deptId: 'DEPT-ORT',
      exp: 10,
      fee: 135,
      avgMin: 15,
      phone: '+91-98450-10610',
      status: 'Available',
      address: 'Wing B, Floor 2, Suite 212 — Orthopedics & Joint Rehabilitation',
      qual: 'MS Orthopedics, DNB',
      langs: 'English, Kannada, Hindi',
      bio: 'Orthopedic and spine specialist treating sciatica, sports ligament injuries, joint arthritis, and fracture rehabilitation.',
    },
    {
      doctorId: 'DOC-611',
      userId: 'USR-THILAK',
      fullName: 'Head-Coordinator',
      email: PRIMARY_ADMIN_EMAIL,
      specialty: 'Hospital Coordination & Internal Medicine',
      deptId: 'DEPT-GEN',
      exp: 14,
      fee: 120,
      avgMin: 15,
      phone: '+91-98765-43210',
      status: 'Available',
      address: 'Executive Clinical Wing, Suite 101 — Coordination & Internal Medicine',
      qual: 'MD Internal Medicine, MHA',
      langs: 'English, Kannada, Hindi',
      bio: 'Head-Coordinator and senior internal medicine specialist overseeing acute triage routing, preventive consultations, and coordinated specialist care.',
    },
  ];

  let docDefaultPassHash: string | null = null;
  for (const d of activeDoctorsSeed) {
    const existingDoc = db.prepare('SELECT doctor_id FROM Doctors WHERE doctor_id = ?').get(d.doctorId);
    if (!existingDoc) {
      db.prepare(
        `INSERT OR IGNORE INTO Doctors
         (doctor_id, user_id, full_name, email, photo_url, specialty, department_id, experience_years, consultation_fee, status, avg_consult_minutes, phone, address, bio, qualifications, languages, is_active, activation_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Active')`
      ).run(
        d.doctorId,
        d.userId,
        d.fullName,
        d.email,
        DOCTOR_PHOTOS[d.doctorId],
        d.specialty,
        d.deptId,
        d.exp,
        d.fee,
        d.status,
        d.avgMin,
        d.phone,
        d.address,
        d.bio,
        d.qual,
        d.langs
      );
    } else {
      db.prepare(
        `UPDATE Doctors
         SET user_id = COALESCE(user_id, ?),
             email = CASE WHEN email = '' THEN ? ELSE email END,
             is_active = 1,
             activation_status = CASE WHEN activation_status = '' THEN 'Active' ELSE activation_status END
         WHERE doctor_id = ?`
      ).run(d.userId, d.email, d.doctorId);
    }
    const existingDocUser = db.prepare('SELECT user_id FROM Users WHERE user_id = ? OR lower(email) = ?').get(d.userId, d.email.toLowerCase());
    if (!existingDocUser) {
      if (!docDefaultPassHash) {
        docDefaultPassHash = hashPassword('LifePulse@Doc2026');
      }
      db.prepare(
        `INSERT OR IGNORE INTO Users (user_id, email, password_hash, full_name, allowed_roles, patient_id, doctor_id, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, 1, ?)`
      ).run(d.userId, d.email, docDefaultPassHash, d.fullName, JSON.stringify(['doctor']), d.doctorId, isoNow(-45));
    }
  }

  for (const d of activeDoctorsSeed) {
    const meta = doctorMetaMap[d.doctorId];
    if (meta) {
      updateDocMeta.run(DOCTOR_PHOTOS[d.doctorId], meta.exp, meta.fee, meta.address, meta.qual, meta.langs, meta.bio, d.doctorId);
    }
  }

  // Purge all other doctors and their dependent rows so only Dr. Shashi Kiran (DOC-609), Dr. Vineeth (DOC-610), and Head-Coordinator (DOC-611) remain
  const staleDocsCount = (
    db.prepare("SELECT COUNT(*) AS c FROM Doctors WHERE doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").get() as { c: number }
  ).c;
  const staleDocUsersCount = (
    db
      .prepare("SELECT COUNT(*) AS c FROM Users WHERE doctor_id IS NOT NULL AND doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')")
      .get() as { c: number }
  ).c;

  if (staleDocsCount > 0 || staleDocUsersCount > 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("DELETE FROM DoctorInvitations WHERE doctor_id IS NOT NULL AND doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.prepare("DELETE FROM DoctorAvailability WHERE doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.prepare("DELETE FROM Notifications WHERE target_doctor_id IS NOT NULL AND target_doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.prepare("DELETE FROM MedicalRecords WHERE doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.prepare("DELETE FROM PatientVisits WHERE doctor_id IS NOT NULL AND doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.prepare("DELETE FROM StaffSchedules WHERE staff_role = 'Doctor' AND staff_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.prepare("DELETE FROM EmergencyRequests WHERE doctor_id IS NOT NULL AND doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.prepare("UPDATE EmergencyRecords SET assigned_doctor_id = 'DOC-609' WHERE assigned_doctor_id IS NOT NULL AND assigned_doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.prepare("UPDATE QueueTokens SET doctor_id = NULL WHERE doctor_id IS NOT NULL AND doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.prepare("DELETE FROM Appointments WHERE doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.prepare(
        "DELETE FROM DoctorInvitations WHERE user_id IN (SELECT user_id FROM Users WHERE doctor_id IS NOT NULL AND doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611') AND user_id != 'USR-THILAK')"
      ).run();
      db.prepare(
        "DELETE FROM Users WHERE doctor_id IS NOT NULL AND doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611') AND user_id != 'USR-THILAK'"
      ).run();
      db.prepare("DELETE FROM Doctors WHERE doctor_id NOT IN ('DOC-609', 'DOC-610', 'DOC-611')").run();
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // Ensure initial sample patients for Shashi Kiran & Vineeth exist cleanly
  const extraPatientsSeed: Array<[string, string, number, string, string, string, string, string, string, string, string, string]> = [
    ['PAT-2026-1025', 'Pranav Joshi', 33, 'Male', 'pranav.joshi@example.com', '+91-98100-21025', 'B+', 'Viral fever & body ache (3 days)', 'Normal', 'DEPT-GEN', 'Waiting', isoNow(-14)],
    ['PAT-2026-1026', 'Swathi Deshpande', 44, 'Female', 'swathi.deshpande@example.com', '+91-98100-21026', 'A+', 'Lower back stiffness & mild sciatica', 'Normal', 'DEPT-ORT', 'Waiting', isoNow(-11)],
  ];
  for (const p of extraPatientsSeed) {
    db.prepare(
      `INSERT OR IGNORE INTO Patients (patient_id, full_name, age, gender, email, phone, blood_group, medical_history, triage_level, department_id, status, check_in_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(...p);
  }

  const shashiApptExists = db.prepare("SELECT appointment_id FROM Appointments WHERE appointment_id = 'APT-609'").get();
  if (!shashiApptExists) {
    const tomorrow = todayDate(1);
    const newDocAppts: Array<[string, string, string, string, string, string, string, string, string, string, string, string, number]> = [
      ['APT-609', 'PAT-2026-1025', 'DOC-609', 'DEPT-GEN', tomorrow, '10:30', 'Normal', 'Normal', 'Persistent viral fever and fatigue', 'General medicine consultation', 'Pending', 'GEN-209', 14],
      ['APT-610', 'PAT-2026-1026', 'DOC-610', 'DEPT-ORT', tomorrow, '11:00', 'Normal', 'Normal', 'Lower back pain radiating to leg', 'Orthopedics & spine evaluation', 'Pending', 'ORT-210', 15],
    ];
    for (const a of newDocAppts) {
      db.prepare(
        `INSERT OR IGNORE INTO Appointments (appointment_id, patient_id, doctor_id, department_id, appointment_date, time_slot, appointment_type, priority_level, symptoms, reason, status, queue_number, estimated_wait_minutes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(...a, isoNow(-18));
      db.prepare(
        `INSERT OR IGNORE INTO QueueTokens (token_id, token_number, patient_id, department_id, doctor_id, priority_rank, priority_label, status, estimated_wait_minutes, issued_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(`TOK-${a[11]}`, a[11], a[1], a[3], a[2], 3, 'Normal', 'Waiting', a[12], isoNow(-16));
    }
  }

  // Ensure every active doctor has a DoctorAvailability row
  const updatedDoctors = db.prepare('SELECT doctor_id FROM Doctors').all() as Array<{ doctor_id: string }>;
  const insertAvail = db.prepare(
    `INSERT OR IGNORE INTO DoctorAvailability (availability_id, doctor_id, available_days, work_start, work_end, break_start, break_end, custom_slots, blocked_slots, updated_at)
     VALUES (?, ?, ?, '09:00', '17:00', '13:00', '14:00', ?, '[]', ?)`
  );
  for (const d of updatedDoctors) {
    insertAvail.run(
      `AVL-${d.doctor_id}`,
      d.doctor_id,
      JSON.stringify(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']),
      JSON.stringify(DEFAULT_SLOTS),
      isoNow()
    );
  }

  // Backfill EmergencyRequests from EmergencyRecords if empty
  const emgReqCount = db.prepare('SELECT COUNT(*) AS c FROM EmergencyRequests').get() as { c: number };
  if (emgReqCount.c === 0) {
    const existingEmg = db.prepare('SELECT * FROM EmergencyRecords').all() as Array<{
      emergency_id: string;
      patient_id: string;
      severity_score: number;
      emergency_code: string;
      chief_complaint: string;
      assigned_doctor_id: string | null;
      treatment_stage: string;
      created_at: string;
      updated_at: string;
    }>;
    const insertEmgReq = db.prepare(
      `INSERT OR IGNORE INTO EmergencyRequests (emergency_id, patient_id, appointment_id, doctor_id, department_id, severity_score, priority_level, emergency_code, symptoms, triage_notes, triage_verified, treatment_stage, status, created_at, updated_at)
       VALUES (?, ?, NULL, ?, 'DEPT-EMG', ?, ?, ?, ?, 'Triage nurse vital signs verified', 1, ?, ?, ?, ?)`
    );
    for (const e of existingEmg) {
      const assignedDoc =
        e.assigned_doctor_id === 'DOC-609' || e.assigned_doctor_id === 'DOC-610' || e.assigned_doctor_id === 'DOC-611'
          ? e.assigned_doctor_id
          : 'DOC-609';
      insertEmgReq.run(
        e.emergency_id,
        e.patient_id,
        assignedDoc,
        e.severity_score,
        e.severity_score >= 4 ? 'Critical' : 'Urgent',
        e.emergency_code,
        e.chief_complaint,
        e.treatment_stage,
        e.treatment_stage === 'Cleared' ? 'Resolved' : 'In Treatment',
        e.created_at,
        e.updated_at
      );
    }
  }

  // Backfill MedicalRecords & Notifications if empty
  const medRecCount = db.prepare('SELECT COUNT(*) AS c FROM MedicalRecords').get() as { c: number };
  if (medRecCount.c === 0) {
    db.prepare(
      `INSERT INTO MedicalRecords (record_id, patient_id, doctor_id, appointment_id, diagnosis, symptoms, prescription, notes, recorded_at)
       VALUES ('REC-1001', 'PAT-2026-1025', 'DOC-609', 'APT-609', 'Acute viral pyrexia', 'Viral fever & body ache (3 days)', 'Paracetamol 500mg SOS, Oral hydration', 'Monitor temperature twice daily.', ?)`
    ).run(isoNow(-15));
  }

  const notifCount = db.prepare('SELECT COUNT(*) AS c FROM Notifications').get() as { c: number };
  if (notifCount.c === 0) {
    db.prepare(
      `INSERT INTO Notifications (notification_id, target_role, target_doctor_id, title, message, severity, is_read, created_at)
       VALUES ('NTF-01', 'admin', NULL, 'Active Emergency Triage', 'CODE-CARDIAC active in Emergency Trauma. Priority Queue Rank 1.', 'Emergency', 0, ?)`
    ).run(isoNow(-12));
    db.prepare(
      `INSERT INTO Notifications (notification_id, target_role, target_doctor_id, title, message, severity, is_read, created_at)
       VALUES ('NTF-02', 'doctor', 'DOC-609', 'General Medicine Consultation Scheduled', 'Patient Pranav Joshi (GEN-209) booked at 10:30.', 'Info', 0, ?)`
    ).run(isoNow(-8));
  }

  // -------------------------------------------------------------------------
  // Auth Middleware
  // -------------------------------------------------------------------------
  const ROLE_COOKIE_NAME = 'lifepulse_role_sid';

  function parseRoleCookies(req: Request): Record<string, string> {
    const raw = req.headers.cookie || '';
    const out: Record<string, string> = {};
    if (!raw) return out;
    for (const part of raw.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (!key) continue;
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
    return out;
  }

  function formatRoleCookie(req: Request, value: string, maxAgeSeconds: number): string {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '');
    const isSecure = Boolean(req.secure || proto.includes('https'));
    const base = `${ROLE_COOKIE_NAME}=${encodeURIComponent(value)}; Path=/; HttpOnly; Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`;
    return isSecure ? `${base}; SameSite=None; Secure; Partitioned` : `${base}; SameSite=Lax`;
  }

  function appendRoleCookieHeader(res: Response, cookieStr: string): void {
    const prev = res.getHeader('Set-Cookie');
    if (!prev) {
      res.setHeader('Set-Cookie', cookieStr);
    } else if (Array.isArray(prev)) {
      res.setHeader('Set-Cookie', [...prev, cookieStr]);
    } else {
      res.setHeader('Set-Cookie', [String(prev), cookieStr]);
    }
  }

  function setRoleAuthCookie(req: Request, res: Response, token: string): void {
    appendRoleCookieHeader(res, formatRoleCookie(req, token, tokenTtlMs / 1000));
  }

  function clearRoleAuthCookie(req: Request, res: Response): void {
    appendRoleCookieHeader(res, formatRoleCookie(req, '', 0));
  }

  function extractRoleUser(req: Request): RoleSessionUser | null {
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const cookieToken = parseRoleCookies(req)[ROLE_COOKIE_NAME] || '';
    const token = bearerToken || cookieToken;
    if (!token) return null;
    return verifyRoleToken(token, sessionSecret);
  }

  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
    const user = extractRoleUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }
    req.roleUser = user;
    next();
  }

  function requireRole(...roles: UserRole[]) {
    return (req: AuthedRequest, res: Response, next: NextFunction): void => {
      const user = extractRoleUser(req);
      if (!user) {
        res.status(401).json({ error: 'Authentication required. Please log in.' });
        return;
      }
      if (!roles.includes(user.role)) {
        res.status(403).json({
          error: `Access forbidden: ${user.role} role cannot access this resource.`,
        });
        return;
      }
      req.roleUser = user;
      next();
    };
  }

  function createNotification(params: {
    targetRole: UserRole;
    targetDoctorId?: string | null;
    targetPatientId?: string | null;
    title: string;
    message: string;
    severity: 'Emergency' | 'Warning' | 'Info';
  }): void {
    db.prepare(
      `INSERT INTO Notifications (notification_id, target_role, target_doctor_id, target_patient_id, title, message, severity, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      params.targetRole,
      params.targetDoctorId ?? null,
      params.targetPatientId ?? null,
      params.title,
      params.message,
      params.severity,
      isoNow()
    );
  }

  function getDoctorSlotSchedule(doctorId: string, dateStr: string) {
    if (!isValidDateStr(dateStr) || dateStr < todayDate(0)) {
      return { isDayAvailable: false, slots: [] as Array<{ time: string; available: boolean; reason?: string }> };
    }

    const avail = db
      .prepare('SELECT * FROM DoctorAvailability WHERE doctor_id = ?')
      .get(doctorId) as
      | {
          available_days: string;
          work_start: string;
          work_end: string;
          break_start: string;
          break_end: string;
          custom_slots: string;
          blocked_slots: string;
        }
      | undefined;

    const doc = db
      .prepare('SELECT status, is_active FROM Doctors WHERE doctor_id = ?')
      .get(doctorId) as { status: string; is_active: number } | undefined;

    if (!avail || !doc || doc.is_active === 0 || doc.status === 'Off Shift') {
      return { isDayAvailable: false, slots: [] as Array<{ time: string; available: boolean; reason?: string }> };
    }

    const days = JSON.parse(avail.available_days || '[]') as string[];
    const dayName = weekdayShort(dateStr);
    if (!days.includes(dayName)) {
      return { isDayAvailable: false, slots: [] as Array<{ time: string; available: boolean; reason?: string }> };
    }

    const rawSlots = JSON.parse(avail.custom_slots || '[]') as string[];
    const blocked = new Set(JSON.parse(avail.blocked_slots || '[]') as string[]);
    const bookedRows = db
      .prepare(
        "SELECT time_slot FROM Appointments WHERE doctor_id = ? AND appointment_date = ? AND status IN ('Pending', 'Confirmed')"
      )
      .all(doctorId, dateStr) as Array<{ time_slot: string }>;
    const bookedSet = new Set(bookedRows.map((r) => r.time_slot));

    const isToday = dateStr === todayDate(0);
    const currentHHMM = nowTimeHHMM();

    const slots = [...new Set(rawSlots)].sort().map((t) => {
      if (!inTimeRange(t, avail.work_start, avail.work_end)) {
        return { time: t, available: false, reason: 'Outside hours' };
      }
      if (avail.break_start && avail.break_end && inTimeRange(t, avail.break_start, avail.break_end)) {
        return { time: t, available: false, reason: 'Doctor break' };
      }
      if (blocked.has(`${dateStr}|${t}`) || blocked.has(`${dateStr} ${t}`)) {
        return { time: t, available: false, reason: 'Blocked' };
      }
      if (bookedSet.has(t)) {
        return { time: t, available: false, reason: 'Booked' };
      }
      if (isToday && t <= currentHHMM) {
        return { time: t, available: false, reason: 'Time passed' };
      }
      return { time: t, available: true };
    });

    return { isDayAvailable: true, slots };
  }

  function hashInviteToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  function issueDoctorInvitation(params: {
    doctorId: string | null;
    userId: string;
    email: string;
    purpose: 'activate' | 'reset_password';
    ttlHours?: number;
  }): { rawToken: string; expiresAt: string } {
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = hashInviteToken(rawToken);
    const expiresAt = new Date(Date.now() + (params.ttlHours ?? 48) * 3600 * 1000).toISOString();
    const invitationId = `INV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    // Invalidate any prior unused tokens for the same user & purpose
    db.prepare(
      'UPDATE DoctorInvitations SET used_at = ? WHERE user_id = ? AND purpose = ? AND used_at IS NULL'
    ).run(isoNow(), params.userId, params.purpose);

    db.prepare(
      `INSERT INTO DoctorInvitations (invitation_id, doctor_id, user_id, email, token_hash, purpose, expires_at, used_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`
    ).run(invitationId, params.doctorId, params.userId, params.email, tokenHash, params.purpose, expiresAt, isoNow());

    return { rawToken, expiresAt };
  }

  // -------------------------------------------------------------------------
  // Reusable Overview Snapshot Builders (shared across GET & single-trip Auth)
  // -------------------------------------------------------------------------
  function buildPatientOverviewData(patientId: string): Record<string, unknown> | null {
    const patient = db
      .prepare('SELECT * FROM Patients WHERE patient_id = ?')
      .get(patientId) as Record<string, unknown> | undefined;
    if (!patient) return null;

    const appointments = db
      .prepare(
        `SELECT a.*, doc.full_name AS doctor_name, doc.specialty AS doctor_specialty, d.name AS department_name
         FROM Appointments a
         JOIN Doctors doc ON doc.doctor_id = a.doctor_id
         JOIN Departments d ON d.department_id = a.department_id
         WHERE a.patient_id = ?
         ORDER BY a.appointment_date DESC, a.time_slot DESC`
      )
      .all(patientId) as Array<{ status: string; appointment_type: string; priority_level: string }>;

    const emergencies = db
      .prepare(
        `SELECT e.*, doc.full_name AS doctor_name, d.name AS department_name
         FROM EmergencyRequests e
         LEFT JOIN Doctors doc ON doc.doctor_id = e.doctor_id
         LEFT JOIN Departments d ON d.department_id = e.department_id
         WHERE e.patient_id = ?
         ORDER BY e.created_at DESC`
      )
      .all(patientId) as Array<{ status: string; priority_level: string }>;

    const rawDoctors = db
      .prepare(
        `SELECT doc.*, d.name AS department_name
         FROM Doctors doc
         JOIN Departments d ON d.department_id = doc.department_id
         WHERE doc.is_active = 1
         ORDER BY doc.department_id, doc.full_name`
      )
      .all() as Array<Record<string, unknown>>;

    const today = todayDate(0);
    const doctors = rawDoctors.map((doc) => {
      const sched = getDoctorSlotSchedule(String(doc.doctor_id), today);
      const availRow = db
        .prepare('SELECT available_days, work_start, work_end FROM DoctorAvailability WHERE doctor_id = ?')
        .get(String(doc.doctor_id)) as { available_days: string; work_start: string; work_end: string } | undefined;
      return {
        ...doc,
        available_date: today,
        available_days: availRow ? (JSON.parse(availRow.available_days) as string[]) : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        available_slots: sched.slots.filter((s) => s.available).map((s) => s.time),
        all_slots: sched.slots,
      };
    });

    const medicalRecords = db
      .prepare(
        `SELECT m.*, doc.full_name AS doctor_name
         FROM MedicalRecords m
         JOIN Doctors doc ON doc.doctor_id = m.doctor_id
         WHERE m.patient_id = ?
         ORDER BY m.recorded_at DESC`
      )
      .all(patientId);

    const notifications = db
      .prepare(
        `SELECT * FROM Notifications
         WHERE target_role = 'patient' AND (target_patient_id IS NULL OR target_patient_id = ?)
         ORDER BY created_at DESC LIMIT 20`
      )
      .all(patientId);

    const activeEmergency = emergencies.find((e) => e.status !== 'Resolved') || null;
    const summary = {
      total_appointments: appointments.length,
      upcoming_appointments: appointments.filter((a) => a.status === 'Pending' || a.status === 'Confirmed').length,
      completed_appointments: appointments.filter((a) => a.status === 'Completed').length,
      emergency_status: activeEmergency
        ? `${activeEmergency.priority_level.toUpperCase()} PRIORITY (${activeEmergency.status})`
        : 'No Active Emergency',
    };

    return {
      patient,
      summary,
      doctors,
      appointments,
      emergencies,
      medicalRecords,
      notifications,
    };
  }

  function buildDoctorOverviewData(doctorId: string): Record<string, unknown> | null {
    const doctor = db
      .prepare(
        `SELECT doc.*, d.name AS department_name
         FROM Doctors doc
         JOIN Departments d ON d.department_id = doc.department_id
         WHERE doc.doctor_id = ?`
      )
      .get(doctorId) as Record<string, unknown> | undefined;
    if (!doctor) return null;

    const availability = db
      .prepare('SELECT * FROM DoctorAvailability WHERE doctor_id = ?')
      .get(doctorId) as
      | {
          available_days: string;
          work_start: string;
          work_end: string;
          break_start: string;
          break_end: string;
          custom_slots: string;
          blocked_slots: string;
        }
      | undefined;

    const appointments = db
      .prepare(
        `SELECT a.*, p.full_name AS patient_name, p.age, p.gender, p.phone AS patient_phone, p.blood_group, p.medical_history
         FROM Appointments a
         JOIN Patients p ON p.patient_id = a.patient_id
         WHERE a.doctor_id = ?
         ORDER BY
           CASE WHEN a.appointment_type = 'Emergency' OR a.priority_level = 'Critical' THEN 0 WHEN a.priority_level = 'Urgent' THEN 1 ELSE 2 END,
           a.appointment_date ASC,
           a.time_slot ASC`
      )
      .all(doctorId) as Array<{
        patient_id: string;
        appointment_date: string;
        status: string;
        appointment_type: string;
      }>;

    const emergencies = db
      .prepare(
        `SELECT e.*, p.full_name AS patient_name, p.age, p.phone AS patient_phone, p.medical_history, d.name AS department_name
         FROM EmergencyRequests e
         JOIN Patients p ON p.patient_id = e.patient_id
         JOIN Departments d ON d.department_id = e.department_id
         WHERE e.doctor_id = ? OR e.department_id = ?
         ORDER BY CASE WHEN e.status = 'Resolved' THEN 1 ELSE 0 END, e.severity_score DESC, e.created_at DESC`
      )
      .all(doctorId, String(doctor.department_id));

    const medicalRecords = db
      .prepare(
        `SELECT m.*, p.full_name AS patient_name
         FROM MedicalRecords m
         JOIN Patients p ON p.patient_id = m.patient_id
         WHERE m.doctor_id = ?
         ORDER BY m.recorded_at DESC`
      )
      .all(doctorId);

    const notifications = db
      .prepare(
        `SELECT * FROM Notifications
         WHERE target_role = 'doctor' AND (target_doctor_id IS NULL OR target_doctor_id = ?)
         ORDER BY created_at DESC LIMIT 25`
      )
      .all(doctorId);

    const today = todayDate(0);
    const uniquePatients = new Set(appointments.map((a) => a.patient_id));
    const summary = {
      total_registered_patients: uniquePatients.size,
      today_appointments: appointments.filter((a) => a.appointment_date === today).length,
      upcoming_appointments: appointments.filter((a) => a.status === 'Pending' || a.status === 'Confirmed').length,
      completed_appointments: appointments.filter((a) => a.status === 'Completed').length,
      pending_appointments: appointments.filter((a) => a.status === 'Pending').length,
      emergency_cases: (emergencies as Array<{ status: string }>).filter((e) => e.status !== 'Resolved').length,
    };

    return {
      doctor,
      availability: availability
        ? {
            available_days: JSON.parse(availability.available_days) as string[],
            work_start: availability.work_start,
            work_end: availability.work_end,
            break_start: availability.break_start,
            break_end: availability.break_end,
            custom_slots: JSON.parse(availability.custom_slots) as string[],
            blocked_slots: JSON.parse(availability.blocked_slots) as string[],
          }
        : null,
      summary,
      appointments,
      emergencies,
      medicalRecords,
      notifications,
    };
  }

  function buildAdminOverviewData(): Record<string, unknown> {
    const baseSnapshot = buildDashboardSnapshot() as Record<string, unknown> & {
      departments: Array<{ crowd_level: string; utilization_pct: number; active_count: number; max_capacity: number; name: string }>;
      summary: Record<string, number>;
    };
    const today = todayDate(0);

    const apptStats = db
      .prepare(
        `SELECT
          COUNT(*) AS total_appointments,
          SUM(CASE WHEN appointment_date = ? THEN 1 ELSE 0 END) AS today_appointments,
          SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending_appointments,
          SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END) AS confirmed_appointments,
          SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_appointments,
          SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled_appointments
         FROM Appointments`
      )
      .get(today) as Record<string, number | null>;

    const patients = db
      .prepare(
        `SELECT p.*, d.name AS department_name,
          COALESCE(u.is_active, 1) AS login_active,
          (SELECT COUNT(*) FROM Appointments a WHERE a.patient_id = p.patient_id) AS appointment_count
         FROM Patients p
         LEFT JOIN Departments d ON d.department_id = p.department_id
         LEFT JOIN Users u ON u.patient_id = p.patient_id
         ORDER BY p.check_in_time DESC`
      )
      .all();

    const doctors = db
      .prepare(
        `SELECT doc.*, d.name AS department_name,
          (SELECT COUNT(*) FROM Appointments a WHERE a.doctor_id = doc.doctor_id) AS total_appointments,
          (SELECT COUNT(*) FROM Appointments a WHERE a.doctor_id = doc.doctor_id AND a.status IN ('Pending', 'Confirmed')) AS active_appointments,
          (SELECT COUNT(*) FROM Appointments a WHERE a.doctor_id = doc.doctor_id AND a.status = 'Completed') AS completed_appointments
         FROM Doctors doc
         LEFT JOIN Departments d ON d.department_id = doc.department_id
         ORDER BY doc.is_active DESC, doc.department_id, doc.full_name`
      )
      .all();

    const appointments = db
      .prepare(
        `SELECT a.*, p.full_name AS patient_name, p.phone AS patient_phone, doc.full_name AS doctor_name, d.name AS department_name
         FROM Appointments a
         JOIN Patients p ON p.patient_id = a.patient_id
         JOIN Doctors doc ON doc.doctor_id = a.doctor_id
         JOIN Departments d ON d.department_id = a.department_id
         ORDER BY CASE WHEN a.appointment_type = 'Emergency' THEN 0 ELSE 1 END, a.appointment_date DESC, a.time_slot ASC`
      )
      .all();

    const emergencies = db
      .prepare(
        `SELECT e.*, p.full_name AS patient_name, p.phone AS patient_phone, doc.full_name AS doctor_name, d.name AS department_name
         FROM EmergencyRequests e
         JOIN Patients p ON p.patient_id = e.patient_id
         LEFT JOIN Doctors doc ON doc.doctor_id = e.doctor_id
         JOIN Departments d ON d.department_id = e.department_id
         ORDER BY CASE WHEN e.status = 'Resolved' THEN 1 ELSE 0 END, e.severity_score DESC, e.created_at DESC`
      )
      .all();

    const notifications = db
      .prepare("SELECT * FROM Notifications WHERE target_role = 'admin' ORDER BY created_at DESC LIMIT 30")
      .all();

    const dailyAppointments = db
      .prepare(
        `SELECT appointment_date AS period, COUNT(*) AS total,
          SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled,
          SUM(CASE WHEN appointment_type = 'Emergency' THEN 1 ELSE 0 END) AS emergencies
         FROM Appointments GROUP BY appointment_date ORDER BY appointment_date DESC LIMIT 14`
      )
      .all();

    const weeklyAppointments = db
      .prepare(
        `SELECT strftime('%Y-W%W', appointment_date) AS period, COUNT(*) AS total,
          SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled
         FROM Appointments GROUP BY period ORDER BY period DESC LIMIT 8`
      )
      .all();

    const monthlyAppointments = db
      .prepare(
        `SELECT strftime('%Y-%m', appointment_date) AS period, COUNT(*) AS total,
          SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled
         FROM Appointments GROUP BY period ORDER BY period DESC LIMIT 12`
      )
      .all();

    const doctorWorkload = db
      .prepare(
        `SELECT doc.doctor_id, doc.full_name, d.name AS department_name,
          COUNT(a.appointment_id) AS total_appointments,
          SUM(CASE WHEN a.status IN ('Pending', 'Confirmed') THEN 1 ELSE 0 END) AS active_load,
          SUM(CASE WHEN a.status = 'Completed' THEN 1 ELSE 0 END) AS completed
         FROM Doctors doc
         JOIN Departments d ON d.department_id = doc.department_id
         LEFT JOIN Appointments a ON a.doctor_id = doc.doctor_id
         GROUP BY doc.doctor_id
         ORDER BY total_appointments DESC`
      )
      .all();

    const patientRegistrations = db
      .prepare(
        `SELECT substr(check_in_time, 1, 10) AS date, COUNT(*) AS registrations
         FROM Patients GROUP BY date ORDER BY date DESC LIMIT 14`
      )
      .all();

    const savedReports = db
      .prepare('SELECT * FROM Reports ORDER BY created_at DESC LIMIT 12')
      .all();

    const totalOcc = baseSnapshot.departments.reduce((s, d) => s + d.active_count, 0);
    const totalCap = Math.max(1, baseSnapshot.departments.reduce((s, d) => s + d.max_capacity, 0));
    const hospitalOccupancyPct = Math.round((totalOcc / totalCap) * 100);
    const hospitalCrowdLevel =
      hospitalOccupancyPct >= 80 ? 'High' : hospitalOccupancyPct >= 50 ? 'Moderate' : 'Low';

    return {
      ...baseSnapshot,
      adminSummary: {
        total_patients: patients.length,
        total_doctors: (doctors as Array<{ is_active: number }>).filter((d) => d.is_active === 1).length,
        total_appointments: apptStats.total_appointments || 0,
        today_appointments: apptStats.today_appointments || 0,
        pending_appointments: apptStats.pending_appointments || 0,
        completed_appointments: apptStats.completed_appointments || 0,
        cancelled_appointments: apptStats.cancelled_appointments || 0,
        total_emergencies: emergencies.length,
        active_emergencies: (emergencies as Array<{ status: string }>).filter((e) => e.status !== 'Resolved').length,
        available_doctors: baseSnapshot.summary.available_doctors || 0,
        current_queue_count: (baseSnapshot.summary.waiting_patients || 0) + (baseSnapshot.summary.treating_patients || 0),
        hospital_occupancy_pct: hospitalOccupancyPct,
        hospital_crowd_level: hospitalCrowdLevel,
        avg_wait_minutes: baseSnapshot.summary.avg_wait_minutes || 0,
      },
      patients,
      doctors,
      appointments,
      emergencies,
      notifications,
      reports: {
        dailyAppointments,
        weeklyAppointments,
        monthlyAppointments,
        doctorWorkload,
        patientRegistrations,
        savedReports,
      },
    };
  }

  function buildRoleInitialOverview(sessionUser: RoleSessionUser): Record<string, unknown> | null {
    if (sessionUser.role === 'patient' && sessionUser.patientId) {
      return buildPatientOverviewData(sessionUser.patientId);
    }
    if (sessionUser.role === 'doctor' && sessionUser.doctorId) {
      return buildDoctorOverviewData(sessionUser.doctorId);
    }
    if (sessionUser.role === 'admin') {
      return buildAdminOverviewData();
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Role Authentication Endpoints (Non-blocking async scrypt + single-trip payload)
  // -------------------------------------------------------------------------
  app.post('/api/role-auth/login', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const role = String(req.body?.role || '') as UserRole;

    if (!email || !password || !['patient', 'doctor', 'admin'].includes(role)) {
      res.status(400).json({ error: 'Email, password, and valid role (patient, doctor, admin) are required.' });
      return;
    }

    // Strict Single-Coordinator Rule: ONLY thilakdc.ad25@bmsce.ac.in is permitted as Head-Coordinator
    if (role === 'admin' && email !== PRIMARY_ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({
        error: `Head-Coordinator access is strictly restricted to ${PRIMARY_ADMIN_EMAIL}. Other users cannot log in as Head-Coordinator.`,
      });
      return;
    }

    const userRow = db
      .prepare('SELECT * FROM Users WHERE lower(email) = ?')
      .get(email) as
      | {
          user_id: string;
          email: string;
          password_hash: string;
          full_name: string;
          allowed_roles: string;
          patient_id: string | null;
          doctor_id: string | null;
          is_active: number;
        }
      | undefined;

    if (!userRow) {
      if (role === 'doctor') {
        res.status(403).json({
          error: 'Your account has not been authorized by the Head-Coordinator. Please contact the Head-Coordinator.',
        });
        return;
      }
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (userRow.is_active !== 1) {
      res.status(403).json({ error: 'This account has been deactivated by the Head-Coordinator.' });
      return;
    }

    const allowedRoles = JSON.parse(userRow.allowed_roles || '[]') as UserRole[];
    if (!allowedRoles.includes(role)) {
      res.status(403).json({
        error:
          role === 'doctor'
            ? 'Your account has not been authorized by the Head-Coordinator. Please contact the Head-Coordinator.'
            : `Your account is not authorized for the ${role === 'admin' ? 'Head-Coordinator' : role} portal.`,
      });
      return;
    }

    if (role === 'doctor') {
      const doc = userRow.doctor_id
        ? (db
            .prepare('SELECT doctor_id, email, is_active, activation_status FROM Doctors WHERE doctor_id = ?')
            .get(userRow.doctor_id) as
            | { doctor_id: string; email: string; is_active: number; activation_status: string }
            | undefined)
        : undefined;

      if (!doc || doc.email.toLowerCase() !== email) {
        res.status(403).json({
          error: 'Your account has not been authorized by the Head-Coordinator. Please contact the Head-Coordinator.',
        });
        return;
      }
      if (doc.is_active !== 1) {
        res.status(403).json({
          error: 'Your doctor account has been deactivated by the Head-Coordinator. Please contact the Head-Coordinator.',
        });
        return;
      }
      if (doc.activation_status === 'Pending Activation' || !userRow.password_hash) {
        res.status(403).json({
          error:
            'Your account is awaiting activation. Please use the activation link or code provided by the Head-Coordinator to set your password.',
        });
        return;
      }
    }

    const envAdminOverride = (process.env.ADMIN_PASSCODE || '').trim();
    const passwordMatches =
      role === 'admin' && envAdminOverride && email === PRIMARY_ADMIN_EMAIL.toLowerCase()
        ? password === envAdminOverride || (await verifyPasswordNonBlocking(password, userRow.password_hash))
        : await verifyPasswordNonBlocking(password, userRow.password_hash);

    if (!passwordMatches) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const sessionUser: RoleSessionUser = {
      userId: userRow.user_id,
      email: userRow.email,
      role,
      fullName: userRow.full_name,
      patientId: userRow.patient_id,
      doctorId: userRow.doctor_id,
    };
    const token = signRoleToken(sessionUser, sessionSecret, tokenTtlMs);
    setRoleAuthCookie(req, res, token);
    const overview = buildRoleInitialOverview(sessionUser);
    res.json({ token, user: sessionUser, overview });
  });

  app.post('/api/role-auth/register', async (req, res) => {
    const role = String(req.body?.role || 'patient') as UserRole;
    if (role !== 'patient') {
      res.status(403).json({
        error:
          role === 'admin'
            ? `Head-Coordinator accounts cannot be self-registered. Only ${PRIMARY_ADMIN_EMAIL} is authorized.`
            : 'Doctor accounts can only be created by the Head-Coordinator.',
      });
      return;
    }

    const fullName = String(req.body?.fullName || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rawAge = req.body?.age;
    const age = rawAge === undefined || rawAge === '' ? 28 : Number(rawAge);
    const gender = String(req.body?.gender || 'Female');
    const phone = String(req.body?.phone || '').trim();
    const bloodGroup = String(req.body?.bloodGroup || 'O+').trim();
    const medicalHistory = String(req.body?.medicalHistory || '').trim();

    if (fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (!Number.isFinite(age) || age < 0 || age > 130) {
      res.status(400).json({ error: 'Age must be between 0 and 130.' });
      return;
    }
    if (phone.length < 3) {
      res.status(400).json({ error: 'Valid contact phone number is required.' });
      return;
    }

    const existing = db.prepare('SELECT user_id FROM Users WHERE lower(email) = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = `USR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const patientId = `PAT-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const passHash = await hashPasswordNonBlocking(password);
    const now = isoNow();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO Patients (patient_id, user_id, full_name, age, gender, email, phone, blood_group, medical_history, triage_level, department_id, status, check_in_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Normal', 'DEPT-GEN', 'Waiting', ?)`
      ).run(patientId, userId, fullName, Math.round(age), gender, email, phone, bloodGroup, medicalHistory, now);

      db.prepare(
        `INSERT INTO Users (user_id, email, password_hash, full_name, allowed_roles, patient_id, doctor_id, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 1, ?)`
      ).run(userId, email, passHash, fullName, JSON.stringify(['patient']), patientId, now);

      createNotification({
        targetRole: 'admin',
        title: 'New Patient Registered',
        message: `${fullName} (${patientId}) registered via Patient Portal.`,
        severity: 'Info',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
      return;
    }

    const sessionUser: RoleSessionUser = {
      userId,
      email,
      role: 'patient',
      fullName,
      patientId,
      doctorId: null,
    };
    const token = signRoleToken(sessionUser, sessionSecret, tokenTtlMs);
    setRoleAuthCookie(req, res, token);
    const overview = buildRoleInitialOverview(sessionUser);
    res.status(201).json({ token, user: sessionUser, overview });
  });

  app.get('/api/role-auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.roleUser!;
    const overview = buildRoleInitialOverview(user);
    res.json({ user, overview });
  });

  app.post('/api/role-auth/logout', (req, res) => {
    clearRoleAuthCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/role-auth/invitation', (req, res) => {
    const rawToken = String(req.query.token || '').trim();
    if (!rawToken) {
      res.status(400).json({ error: 'Activation token is required.' });
      return;
    }
    const tokenHash = hashInviteToken(rawToken);
    const inv = db
      .prepare(
        `SELECT i.invitation_id, i.doctor_id, i.email, i.purpose, i.expires_at, i.used_at,
                u.full_name, u.allowed_roles, doc.specialty, d.name AS department_name
         FROM DoctorInvitations i
         JOIN Users u ON u.user_id = i.user_id
         LEFT JOIN Doctors doc ON doc.doctor_id = i.doctor_id
         LEFT JOIN Departments d ON d.department_id = doc.department_id
         WHERE i.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          invitation_id: string;
          doctor_id: string | null;
          email: string;
          purpose: 'activate' | 'reset_password';
          expires_at: string;
          used_at: string | null;
          full_name: string;
          allowed_roles: string;
          specialty: string | null;
          department_name: string | null;
        }
      | undefined;

    if (!inv) {
      res.status(404).json({ error: 'Invalid activation or reset token.' });
      return;
    }
    if (inv.used_at) {
      res.status(410).json({ error: 'This activation or reset token has already been used.' });
      return;
    }
    if (new Date(inv.expires_at).getTime() < Date.now()) {
      res.status(410).json({ error: 'This activation or reset token has expired. Request a new link from your portal or Head-Coordinator.' });
      return;
    }

    res.json({
      email: inv.email,
      fullName: inv.full_name,
      purpose: inv.purpose,
      allowedRoles: JSON.parse(inv.allowed_roles || '[]') as UserRole[],
      specialty: inv.specialty,
      departmentName: inv.department_name,
      expiresAt: inv.expires_at,
    });
  });

  app.post('/api/role-auth/doctor-activate', async (req, res) => {
    const rawToken = String(req.body?.token || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!rawToken || !email || !password) {
      res.status(400).json({ error: 'Verification token, Gmail address, and new password are required.' });
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      res.status(400).json({ error: 'Password must be at least 8 characters and include letters and numbers.' });
      return;
    }

    const tokenHash = hashInviteToken(rawToken);
    const inv = db
      .prepare('SELECT * FROM DoctorInvitations WHERE token_hash = ?')
      .get(tokenHash) as
      | {
          invitation_id: string;
          doctor_id: string | null;
          user_id: string;
          email: string;
          purpose: 'activate' | 'reset_password';
          expires_at: string;
          used_at: string | null;
        }
      | undefined;

    if (!inv || inv.email.toLowerCase() !== email) {
      res.status(403).json({
        error: 'Verification token does not match this account email. Please contact the Head-Coordinator.',
      });
      return;
    }
    if (inv.used_at || new Date(inv.expires_at).getTime() < Date.now()) {
      res.status(410).json({ error: 'This verification link is expired or already used. Request a new link.' });
      return;
    }

    const userRow = db
      .prepare('SELECT * FROM Users WHERE user_id = ?')
      .get(inv.user_id) as
      | {
          user_id: string;
          email: string;
          full_name: string;
          allowed_roles: string;
          patient_id: string | null;
          doctor_id: string | null;
          is_active: number;
        }
      | undefined;

    if (!userRow || userRow.is_active !== 1) {
      res.status(403).json({ error: 'Account is disabled or missing. Contact the Head-Coordinator.' });
      return;
    }

    const passHash = await hashPasswordNonBlocking(password);
    const now = isoNow();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE Users SET password_hash = ? WHERE user_id = ?').run(passHash, userRow.user_id);
      if (inv.doctor_id) {
        db.prepare("UPDATE Doctors SET activation_status = 'Active', is_active = 1 WHERE doctor_id = ?").run(
          inv.doctor_id
        );
      }
      db.prepare('UPDATE DoctorInvitations SET used_at = ? WHERE invitation_id = ?').run(now, inv.invitation_id);

      createNotification({
        targetRole: 'admin',
        title: inv.purpose === 'activate' ? 'Account Activated' : 'Account Password Reset',
        message: `${userRow.full_name} (${userRow.email}) completed password setup via verification link.`,
        severity: 'Info',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Activation failed.' });
      return;
    }

    const allowedRoles = JSON.parse(userRow.allowed_roles || '[]') as UserRole[];
    const requestedRole = String(req.body?.role || '') as UserRole;
    const role: UserRole =
      requestedRole && allowedRoles.includes(requestedRole)
        ? requestedRole
        : userRow.doctor_id && allowedRoles.includes('doctor')
          ? 'doctor'
          : allowedRoles.includes('admin')
            ? 'admin'
            : 'patient';

    const sessionUser: RoleSessionUser = {
      userId: userRow.user_id,
      email: userRow.email,
      role,
      fullName: userRow.full_name,
      patientId: userRow.patient_id,
      doctorId: userRow.doctor_id,
    };
    const token = signRoleToken(sessionUser, sessionSecret, tokenTtlMs);
    setRoleAuthCookie(req, res, token);
    const overview = buildRoleInitialOverview(sessionUser);
    res.json({ ok: true, token, user: sessionUser, overview });
  });

  app.post('/api/role-auth/forgot-password', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = String(req.body?.role || 'doctor') as UserRole;

    if (!email || !['patient', 'doctor', 'admin'].includes(role)) {
      res.status(400).json({ error: 'Valid email and role are required.' });
      return;
    }

    const userRow = db
      .prepare('SELECT user_id, email, full_name, allowed_roles, doctor_id, is_active FROM Users WHERE lower(email) = ?')
      .get(email) as
      | {
          user_id: string;
          email: string;
          full_name: string;
          allowed_roles: string;
          doctor_id: string | null;
          is_active: number;
        }
      | undefined;

    if (role === 'doctor') {
      const allowedRoles = userRow ? (JSON.parse(userRow.allowed_roles || '[]') as UserRole[]) : [];
      const doc = userRow?.doctor_id
        ? (db.prepare('SELECT doctor_id, is_active FROM Doctors WHERE doctor_id = ?').get(userRow.doctor_id) as
            | { doctor_id: string; is_active: number }
            | undefined)
        : undefined;

      if (!userRow || !allowedRoles.includes('doctor') || !doc) {
        res.status(403).json({
          error: 'Your account has not been authorized by the Head-Coordinator. Please contact the Head-Coordinator.',
        });
        return;
      }
      if (userRow.is_active !== 1 || doc.is_active !== 1) {
        res.status(403).json({ error: 'This doctor account has been deactivated by the Head-Coordinator.' });
        return;
      }

      const invite = issueDoctorInvitation({
        doctorId: doc.doctor_id,
        userId: userRow.user_id,
        email: userRow.email,
        purpose: 'reset_password',
        ttlHours: 1,
      });

      res.json({
        ok: true,
        message: 'A password reset link has been sent to your authorized Gmail address. Open Gmail to continue.',
        expiresAt: invite.expiresAt,
      });
      return;
    }

    if (role === 'admin') {
      if (email !== PRIMARY_ADMIN_EMAIL.toLowerCase() || !userRow || userRow.is_active !== 1) {
        res.status(403).json({
          error: `Only the authorized Head-Coordinator email (${PRIMARY_ADMIN_EMAIL}) can recover Head-Coordinator access.`,
        });
        return;
      }
      const invite = issueDoctorInvitation({
        doctorId: null,
        userId: userRow.user_id,
        email: userRow.email,
        purpose: 'reset_password',
        ttlHours: 1,
      });
      res.json({
        ok: true,
        message: 'A password reset link has been sent to your registered Head-Coordinator Gmail inbox. Open Gmail to continue.',
        expiresAt: invite.expiresAt,
      });
      return;
    }

    // Patient forgot password
    if (!userRow || userRow.is_active !== 1) {
      res.status(404).json({ error: 'No active patient account found for this email.' });
      return;
    }
    const invite = issueDoctorInvitation({
      doctorId: null,
      userId: userRow.user_id,
      email: userRow.email,
      purpose: 'reset_password',
      ttlHours: 1,
    });
    res.json({
      ok: true,
      message: 'A password reset verification link has been sent to your Gmail inbox. Open Gmail to continue.',
      expiresAt: invite.expiresAt,
    });
  });

  app.post('/api/role-auth/request-password-link', requireAuth, (req: AuthedRequest, res) => {
    const authUser = req.roleUser!;
    const userRow = db
      .prepare('SELECT user_id, email, full_name, doctor_id, patient_id, is_active FROM Users WHERE user_id = ?')
      .get(authUser.userId) as
      | {
          user_id: string;
          email: string;
          full_name: string;
          doctor_id: string | null;
          patient_id: string | null;
          is_active: number;
        }
      | undefined;

    if (!userRow || userRow.is_active !== 1) {
      res.status(404).json({ error: 'Active account record not found.' });
      return;
    }

    const invite = issueDoctorInvitation({
      doctorId: authUser.role === 'doctor' ? userRow.doctor_id : null,
      userId: userRow.user_id,
      email: userRow.email,
      purpose: 'reset_password',
      ttlHours: 1,
    });

    const { resetUrl, gmailLink } = buildResetUrlAndGmailLink(req, invite.rawToken, userRow.email, authUser.role);

    createNotification({
      targetRole: authUser.role,
      targetDoctorId: authUser.role === 'doctor' ? userRow.doctor_id : null,
      targetPatientId: authUser.role === 'patient' ? userRow.patient_id : null,
      title: 'Gmail Password Change Link Generated',
      message: `A 1-hour password reset verification link was generated for ${userRow.email}.`,
      severity: 'Info',
    });

    res.json({
      ok: true,
      email: userRow.email,
      message: `Verification link generated for ${userRow.email}. Open Gmail to access your password change link.`,
      resetUrl,
      gmailLink,
      expiresAt: invite.expiresAt,
    });
  });

  // -------------------------------------------------------------------------
  // Public Read-Only Hospital Catalog & Live Slots (No PII exposed)
  // -------------------------------------------------------------------------
  app.get('/api/public/catalog', (_req, res) => {
    const today = todayDate(0);
    const rawDoctors = db
      .prepare(
        `SELECT doc.doctor_id, doc.full_name, doc.specialty, doc.department_id,
                d.name AS department_name, d.floor, doc.experience_years,
                doc.consultation_fee, doc.status, doc.avg_consult_minutes, doc.photo_url,
                doc.address, doc.bio, doc.qualifications, doc.languages, doc.consultation_modes
         FROM Doctors doc
         JOIN Departments d ON d.department_id = doc.department_id
         WHERE doc.is_active = 1
         ORDER BY doc.department_id, doc.full_name`
      )
      .all() as Array<Record<string, unknown>>;

    let openSlotsToday = 0;
    const doctors = rawDoctors.map((doc) => {
      const sched = getDoctorSlotSchedule(String(doc.doctor_id), today);
      const availRow = db
        .prepare('SELECT available_days FROM DoctorAvailability WHERE doctor_id = ?')
        .get(String(doc.doctor_id)) as { available_days: string } | undefined;
      const revAgg = db
        .prepare(
          "SELECT COUNT(*) AS c, ROUND(AVG(overall_rating), 1) AS avg_r FROM PatientReviews WHERE doctor_id = ? AND status = 'Approved'"
        )
        .get(String(doc.doctor_id)) as { c: number; avg_r: number | null } | undefined;
      const openSlots = sched.slots.filter((s) => s.available).map((s) => s.time);
      openSlotsToday += openSlots.length;
      return {
        ...doc,
        avg_rating: revAgg?.avg_r ?? null,
        review_count: revAgg?.c ?? 0,
        available_date: today,
        available_days: availRow
          ? (JSON.parse(availRow.available_days) as string[])
          : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        available_slots: openSlots,
      };
    });

    const deptRows = db
      .prepare('SELECT department_id, name, floor, max_capacity, avg_consult_minutes FROM Departments ORDER BY floor ASC')
      .all() as Array<{
      department_id: string;
      name: string;
      floor: number;
      max_capacity: number;
      avg_consult_minutes: number;
    }>;

    const departments = deptRows.map((dept) => {
      const activePat = db
        .prepare("SELECT COUNT(*) AS c FROM Patients WHERE department_id = ? AND status IN ('Waiting', 'In Consultation', 'Admitted')")
        .get(dept.department_id) as { c: number };
      const waitingQ = db
        .prepare("SELECT COUNT(*) AS c FROM QueueTokens WHERE department_id = ? AND status = 'Waiting'")
        .get(dept.department_id) as { c: number };
      const availDoc = db
        .prepare("SELECT COUNT(*) AS c FROM Doctors WHERE department_id = ? AND is_active = 1 AND status != 'Off Shift'")
        .get(dept.department_id) as { c: number };

      const util = Math.min(100, Math.round((activePat.c / Math.max(1, dept.max_capacity)) * 100));
      const crowd_level: 'Low' | 'Moderate' | 'High' =
        util >= 80 ? 'High' : util >= 50 ? 'Moderate' : 'Low';
      const docsAvailable = Math.max(1, availDoc.c);
      const estimated_wait_minutes = Math.round((waitingQ.c * dept.avg_consult_minutes) / docsAvailable);

      return {
        department_id: dept.department_id,
        name: dept.name,
        floor: dept.floor,
        available_doctors: availDoc.c,
        estimated_wait_minutes,
        crowd_level,
      };
    });

    res.json({
      doctors,
      departments,
      stats: {
        active_doctors: doctors.length,
        departments_count: departments.length,
        open_slots_today: openSlotsToday,
      },
    });
  });

  app.get('/api/public/doctors/:doctorId/slots', (req, res) => {
    const dateStr = String(req.query.date || todayDate(0));
    const schedule = getDoctorSlotSchedule(String(req.params.doctorId), dateStr);
    res.json({ date: dateStr, ...schedule });
  });

  app.get('/api/public/clinical-model-stats', (_req, res) => {
    const artifact = loadTrainedClinicalArtifact();
    if (!artifact) {
      res.status(404).json({ error: 'Trained clinical model artifact not found.' });
      return;
    }
    res.json({
      model_version: artifact.model_version,
      trained_at: artifact.trained_at,
      datasets_trained: artifact.datasets_trained,
      total_unique_records: artifact.total_unique_clinical_records,
      disease_records: artifact.disease_symptom_profiles.deduplicated_records,
      unique_diseases: artifact.disease_symptom_profiles.unique_diseases,
      mental_health_records: artifact.mental_health_triage.total_records,
      eye_cancer_records: artifact.eye_cancer_oncology.total_records,
      appointment_records: artifact.appointment_crowd.total_records,
      cancer_records: artifact.cancer_diagnostics?.total_records ?? 0,
      brain_stroke_records: artifact.brain_stroke_risk?.total_records ?? 0,
      diabetes_records: artifact.diabetes_clinical?.total_records ?? 0,
      heart_disease_records: artifact.heart_disease_indicators?.total_records ?? 0,
      quietest_hours: artifact.appointment_crowd.quietest_hours,
    });
  });

  app.post('/api/public/ai-triage', async (req, res) => {
    const query = String(req.body?.message || '').trim();
    const profile = (req.body?.profile || undefined) as SymptomProfileInput | undefined;
    const history = Array.isArray(req.body?.history)
      ? (req.body.history as ConversationTurn[]).slice(-12)
      : undefined;
    const conversationState = (req.body?.conversationState || undefined) as
      | Partial<ConversationMemoryState>
      | undefined;

    if (!query || query.length < 1) {
      res.status(400).json({ error: 'Please describe your symptoms or question.' });
      return;
    }
    try {
      const result = await runClinicalTriageAgent({
        db,
        query,
        profile,
        history,
        conversationState,
        todayDate,
        getDoctorSlotSchedule,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to run clinical triage assistant.',
      });
    }
  });

  app.post('/api/ai/speak', async (req, res) => {
    const text = String(req.body?.text || '').trim();
    const voiceGender = req.body?.voiceGender === 'male' ? 'male' : 'female';
    const emotion = (req.body?.emotion || 'normal') as VoiceEmotionStyle;
    if (!text || text.length < 1) {
      res.status(400).json({ error: 'Text to speak is required.' });
      return;
    }
    try {
      const audio = await synthesizeEnglishVoice(text, voiceGender, emotion);
      res.json({
        ...audio,
        provider: 'gemini-tts',
      });
    } catch (err) {
      const errObj = err as {
        status?: number;
        voiceProfile?: { rate: number; pitchOffset: number; label: string };
        emotion?: VoiceEmotionStyle;
      };
      const status = errObj?.status;
      // Gracefully delegate to browser Web Speech API with exact emotion tuning on quota/rate-limit/key errors
      if (status === 429 || status === 503 || status === 502 || /429|quota|RESOURCE_EXHAUSTED|not configured/i.test(String(err))) {
        res.status(200).json({
          audioBase64: '',
          mimeType: '',
          spokenText: text,
          useBrowserSpeech: true,
          provider: 'browser-speech-fallback',
          voiceGender,
          emotion: errObj.emotion ?? emotion,
          voiceProfile: errObj.voiceProfile,
        });
        return;
      }
      res.status(status || 502).json({
        error: err instanceof Error ? err.message : 'English voice synthesis failed.',
        useBrowserSpeech: true,
        voiceGender,
        emotion: errObj.emotion ?? emotion,
        voiceProfile: errObj.voiceProfile,
      });
    }
  });

  app.post('/api/ai/transcribe', async (req, res) => {
    const audioBase64 = String(req.body?.audioBase64 || '').trim();
    const mimeType = String(req.body?.mimeType || 'audio/webm').trim();
    if (!audioBase64) {
      res.status(400).json({ error: 'Recorded audio payload is required.' });
      return;
    }
    try {
      const result = await transcribeEnglishAudio(audioBase64, mimeType);
      res.json(result);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      res.status(status === 503 ? 503 : status === 400 ? 400 : 502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to transcribe audio right now. Please try typing your message.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // Shared Authenticated Slots Endpoint
  // -------------------------------------------------------------------------
  app.get('/api/doctors/:doctorId/slots', requireAuth, (req, res) => {
    const dateStr = String(req.query.date || todayDate(0));
    const schedule = getDoctorSlotSchedule(String(req.params.doctorId), dateStr);
    res.json({ date: dateStr, ...schedule });
  });

  // -------------------------------------------------------------------------
  // Patient Dashboard & Booking Endpoints
  // -------------------------------------------------------------------------
  app.get('/api/patient/overview', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId =
      req.roleUser!.role === 'admin' && req.query.patientId
        ? String(req.query.patientId)
        : req.roleUser!.patientId;

    if (!patientId) {
      res.status(404).json({ error: 'Patient profile not linked to this account.' });
      return;
    }

    const overview = buildPatientOverviewData(patientId);
    if (!overview) {
      res.status(404).json({ error: 'Patient record not found.' });
      return;
    }
    res.json(overview);
  });

  app.post('/api/patient/appointments', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }

    const consultationMode = req.body?.consultation_mode === 'Online' ? 'Online' : 'Offline';

    const doctorId = String(req.body?.doctor_id || '').trim();
    const appointmentDate = String(req.body?.appointment_date || '').trim();
    const timeSlot = String(req.body?.time_slot || '').trim();
    const symptoms = String(req.body?.symptoms || req.body?.reason || '').trim();

    if (!doctorId || !appointmentDate || !timeSlot || symptoms.length < 2) {
      res.status(400).json({ error: 'Doctor, date, time slot, and symptoms/reason are required.' });
      return;
    }
    if (!isValidDateStr(appointmentDate) || !isValidTimeStr(timeSlot)) {
      res.status(400).json({ error: 'Valid appointment date (YYYY-MM-DD) and time slot (HH:MM) are required.' });
      return;
    }
    if (appointmentDate < todayDate(0) || (appointmentDate === todayDate(0) && timeSlot <= nowTimeHHMM())) {
      res.status(409).json({
        error: `Slot ${appointmentDate} at ${timeSlot} has already passed. Please select an upcoming time slot.`,
      });
      return;
    }

    const doc = db
      .prepare('SELECT doctor_id, full_name, department_id, avg_consult_minutes, status, is_active FROM Doctors WHERE doctor_id = ?')
      .get(doctorId) as
      | { doctor_id: string; full_name: string; department_id: string; avg_consult_minutes: number; status: string; is_active: number }
      | undefined;

    if (!doc || doc.is_active !== 1 || doc.status === 'Off Shift') {
      res.status(400).json({ error: 'Selected doctor is currently unavailable.' });
      return;
    }

    const sched = getDoctorSlotSchedule(doctorId, appointmentDate);
    const slotObj = sched.slots.find((s) => s.time === timeSlot);
    if (!sched.isDayAvailable || !slotObj || !slotObj.available) {
      res.status(409).json({
        error: `Slot ${appointmentDate} at ${timeSlot} is not available${slotObj?.reason ? ` (${slotObj.reason})` : ''}.`,
      });
      return;
    }

    const appointmentId = `APT-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;
    const prefix = doc.department_id.replace('DEPT-', '');
    const countRow = db.prepare('SELECT COUNT(*) AS c FROM QueueTokens').get() as { c: number };
    const queueNumber = `${prefix}-${101 + countRow.c}`;
    const tokenId = `TOK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const activeWaiting = db
      .prepare("SELECT COUNT(*) AS c FROM QueueTokens WHERE department_id = ? AND status = 'Waiting'")
      .get(doc.department_id) as { c: number };
    const estimatedWait = Math.max(5, (activeWaiting.c + 1) * (doc.avg_consult_minutes || 15));
    const now = isoNow();

    db.exec('BEGIN IMMEDIATE');
    try {
      const doctorSlotTaken = db
        .prepare(
          "SELECT appointment_id FROM Appointments WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Pending', 'Confirmed')"
        )
        .get(doctorId, appointmentDate, timeSlot);
      if (doctorSlotTaken) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: `Double booking prevented: ${doc.full_name} already has an active booking at ${appointmentDate} ${timeSlot}.` });
        return;
      }

      const patientSlotTaken = db
        .prepare(
          "SELECT appointment_id FROM Appointments WHERE patient_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Pending', 'Confirmed')"
        )
        .get(patientId, appointmentDate, timeSlot);
      if (patientSlotTaken) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: `Double booking prevented: you already have an appointment booked on ${appointmentDate} at ${timeSlot}.` });
        return;
      }

      db.prepare(
        `INSERT INTO Appointments
         (appointment_id, patient_id, doctor_id, department_id, appointment_date, time_slot, appointment_type, priority_level, symptoms, reason, status, queue_number, estimated_wait_minutes, consultation_mode, queue_stage, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Normal', 'Normal', ?, ?, 'Pending', ?, ?, ?, 'Booked', ?)`
      ).run(
        appointmentId,
        patientId,
        doctorId,
        doc.department_id,
        appointmentDate,
        timeSlot,
        symptoms,
        symptoms,
        queueNumber,
        estimatedWait,
        consultationMode,
        now
      );

      db.prepare(
        `INSERT INTO QueueTokens (token_id, token_number, patient_id, department_id, doctor_id, priority_rank, priority_label, status, estimated_wait_minutes, issued_at)
         VALUES (?, ?, ?, ?, ?, 3, 'Normal', 'Waiting', ?, ?)`
      ).run(tokenId, queueNumber, patientId, doc.department_id, doctorId, estimatedWait, now);

      recalculateDepartmentWaitTimes(doc.department_id);

      createNotification({
        targetRole: 'doctor',
        targetDoctorId: doctorId,
        title: 'New Appointment Booked',
        message: `${req.roleUser!.fullName} booked ${appointmentDate} at ${timeSlot} (${queueNumber}).`,
        severity: 'Info',
      });
      createNotification({
        targetRole: 'patient',
        targetPatientId: patientId,
        title: 'Appointment Confirmed in Queue',
        message: `Booking ${appointmentId} with ${doc.full_name} on ${appointmentDate} ${timeSlot}. Queue ${queueNumber}.`,
        severity: 'Info',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      const msg = err instanceof Error ? err.message : 'Booking failed.';
      if (msg.includes('UNIQUE')) {
        res.status(409).json({ error: 'Double booking prevented: this time slot was just reserved.' });
        return;
      }
      res.status(500).json({ error: msg });
      return;
    }

    res.status(201).json({
      appointment_id: appointmentId,
      queue_number: queueNumber,
      estimated_wait_minutes: estimatedWait,
      doctor_name: doc.full_name,
    });
  });

  app.patch('/api/patient/appointments/:appointmentId/cancel', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const appt = db
      .prepare('SELECT * FROM Appointments WHERE appointment_id = ?')
      .get(req.params.appointmentId) as
      | { appointment_id: string; patient_id: string; doctor_id: string; department_id: string; status: string; queue_number: string }
      | undefined;

    if (!appt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (req.roleUser!.role === 'patient' && appt.patient_id !== req.roleUser!.patientId) {
      res.status(403).json({ error: 'You may only cancel your own appointments.' });
      return;
    }
    if (!['Pending', 'Confirmed'].includes(appt.status)) {
      res.status(400).json({ error: 'Only Pending or Confirmed appointments can be cancelled under hospital policy.' });
      return;
    }

    const cancelReason = String(req.body?.reason || 'Cancelled by patient').trim();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("UPDATE Appointments SET status = 'Cancelled', cancel_reason = ? WHERE appointment_id = ?").run(
        cancelReason,
        appt.appointment_id
      );
      if (appt.queue_number) {
        db.prepare("UPDATE QueueTokens SET status = 'Cancelled' WHERE token_number = ? AND patient_id = ?").run(
          appt.queue_number,
          appt.patient_id
        );
      }
      recalculateDepartmentWaitTimes(appt.department_id);
      createNotification({
        targetRole: 'doctor',
        targetDoctorId: appt.doctor_id,
        title: 'Appointment Cancelled',
        message: `Patient cancelled appointment ${appt.appointment_id} (${cancelReason}).`,
        severity: 'Info',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Cancellation failed.' });
      return;
    }

    res.json({ ok: true });
  });

  app.post('/api/patient/emergency', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(400).json({ error: 'Patient profile required.' });
      return;
    }

    const symptoms = String(req.body?.symptoms || '').trim();
    const priorityLevel = req.body?.priority_level === 'Urgent' ? 'Urgent' : 'Critical';
    const preferredDept = String(req.body?.department_id || 'DEPT-EMG');
    const requestedDocId = req.body?.doctor_id ? String(req.body.doctor_id) : '';

    if (symptoms.length < 3) {
      res.status(400).json({ error: 'Please describe your emergency symptoms for medical triage.' });
      return;
    }

    const doc =
      (requestedDocId
        ? (db.prepare('SELECT doctor_id, full_name, department_id FROM Doctors WHERE doctor_id = ? AND is_active = 1').get(requestedDocId) as
            | { doctor_id: string; full_name: string; department_id: string }
            | undefined)
        : undefined) ||
      (db
        .prepare(
          "SELECT doctor_id, full_name, department_id FROM Doctors WHERE is_active = 1 AND status != 'Off Shift' ORDER BY CASE WHEN department_id = ? THEN 0 WHEN department_id = 'DEPT-EMG' THEN 1 ELSE 2 END, CASE WHEN status = 'Available' THEN 0 ELSE 1 END LIMIT 1"
        )
        .get(preferredDept) as { doctor_id: string; full_name: string; department_id: string } | undefined);

    if (!doc) {
      res.status(503).json({ error: 'No active physician available. Please alert the emergency desk immediately.' });
      return;
    }

    const emergencyId = `EMG-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const appointmentId = `APT-EMG-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;
    const countRow = db.prepare('SELECT COUNT(*) AS c FROM QueueTokens').get() as { c: number };
    const queueNumber = `EMG-${101 + countRow.c}`;
    const tokenId = `TOK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = isoNow();
    const today = todayDate(0);
    const slotTime = new Date().toTimeString().slice(0, 5);
    const severityScore = priorityLevel === 'Critical' ? 5 : 4;
    const priorityRank = priorityLevel === 'Critical' ? 1 : 2;

    db.exec('BEGIN IMMEDIATE');
    try {
      // Unique timestamped emergency slot tag to avoid colliding with normal booked slot keys
      const uniqueSlot = `${slotTime}-E${countRow.c + 1}`;

      db.prepare(
        `INSERT INTO Appointments
         (appointment_id, patient_id, doctor_id, department_id, appointment_date, time_slot, appointment_type, priority_level, symptoms, reason, status, queue_number, estimated_wait_minutes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Emergency', ?, ?, ?, 'Pending', ?, 0, ?)`
      ).run(appointmentId, patientId, doc.doctor_id, doc.department_id, today, uniqueSlot, priorityLevel, symptoms, `EMERGENCY: ${symptoms}`, queueNumber, now);

      db.prepare(
        `INSERT INTO EmergencyRequests
         (emergency_id, patient_id, appointment_id, doctor_id, department_id, severity_score, priority_level, emergency_code, symptoms, triage_notes, triage_verified, treatment_stage, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'CODE-TRIAGE', ?, 'Awaiting clinical triage verification by authorized medical staff', 0, 'Pending Triage', 'Pending Triage', ?, ?)`
      ).run(emergencyId, patientId, appointmentId, doc.doctor_id, doc.department_id, severityScore, priorityLevel, symptoms, now, now);

      db.prepare(
        `INSERT OR IGNORE INTO EmergencyRecords
         (emergency_id, patient_id, severity_score, emergency_code, chief_complaint, arrival_mode, assigned_doctor_id, treatment_stage, notified_staff, created_at, updated_at)
         VALUES (?, ?, ?, 'CODE-TRIAGE', ?, 'Patient Portal Emergency', ?, 'Triage', ?, ?, ?)`
      ).run(emergencyId, patientId, severityScore, symptoms, doc.doctor_id, `${doc.full_name} · Emergency Triage`, now, now);

      db.prepare(
        `INSERT INTO QueueTokens (token_id, token_number, patient_id, department_id, doctor_id, priority_rank, priority_label, status, estimated_wait_minutes, issued_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Emergency', 'Waiting', 0, ?)`
      ).run(tokenId, queueNumber, patientId, doc.department_id, doc.doctor_id, priorityRank, now);

      db.prepare("UPDATE Patients SET triage_level = 'Emergency', department_id = ?, status = 'Waiting' WHERE patient_id = ?").run(
        doc.department_id,
        patientId
      );

      createNotification({
        targetRole: 'doctor',
        targetDoctorId: doc.doctor_id,
        title: `HIGH PRIORITY EMERGENCY (${emergencyId})`,
        message: `${req.roleUser!.fullName} submitted a ${priorityLevel} emergency request: ${symptoms}. Medical triage verification required.`,
        severity: 'Emergency',
      });
      createNotification({
        targetRole: 'admin',
        title: `HIGH PRIORITY EMERGENCY (${emergencyId})`,
        message: `${req.roleUser!.fullName} assigned to ${doc.full_name} pending clinical triage.`,
        severity: 'Emergency',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Emergency submission failed.' });
      return;
    }

    res.status(201).json({
      emergency_id: emergencyId,
      appointment_id: appointmentId,
      queue_number: queueNumber,
      doctor_name: doc.full_name,
      priority_level: priorityLevel,
      status: 'Pending Triage',
    });
  });

  app.patch('/api/patient/profile', requireRole('patient', 'admin'), (req: AuthedRequest, res) => {
    const patientId = req.roleUser!.patientId;
    if (!patientId) {
      res.status(404).json({ error: 'Patient profile not linked to this account.' });
      return;
    }

    const fullName = String(req.body?.full_name || '').trim();
    const age = Number(req.body?.age);
    const gender = String(req.body?.gender || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const bloodGroup = String(req.body?.blood_group || '').trim();
    const medicalHistory = String(req.body?.medical_history || '').trim();

    if (fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
      return;
    }
    if (!Number.isFinite(age) || age < 0 || age > 130) {
      res.status(400).json({ error: 'Valid age (0-130) is required.' });
      return;
    }
    if (!['Female', 'Male', 'Other'].includes(gender)) {
      res.status(400).json({ error: 'Gender must be Female, Male, or Other.' });
      return;
    }
    if (phone.length < 3 || phone.length > 30) {
      res.status(400).json({ error: 'Valid phone number is required.' });
      return;
    }
    const validBlood = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
    if (!validBlood.includes(bloodGroup)) {
      res.status(400).json({ error: 'Please select a valid blood group.' });
      return;
    }

    db.prepare(
      `UPDATE Patients
       SET full_name = ?, age = ?, gender = ?, phone = ?, blood_group = ?, medical_history = ?
       WHERE patient_id = ?`
    ).run(fullName, age, gender, phone, bloodGroup, medicalHistory, patientId);

    if (req.roleUser!.role === 'patient') {
      db.prepare('UPDATE Users SET full_name = ? WHERE user_id = ?').run(
        fullName,
        req.roleUser!.userId
      );
    }

    res.json({ ok: true, message: 'Patient profile updated successfully.' });
  });

  app.post('/api/patient/ai-assistant', requireRole('patient', 'admin'), async (req: AuthedRequest, res) => {
    const query = String(req.body?.message || '').trim();
    const profile = (req.body?.profile || undefined) as SymptomProfileInput | undefined;
    const history = Array.isArray(req.body?.history)
      ? (req.body.history as ConversationTurn[]).slice(-12)
      : undefined;
    const conversationState = (req.body?.conversationState || undefined) as
      | Partial<ConversationMemoryState>
      | undefined;

    if (!query || query.length < 1) {
      res.status(400).json({ error: 'Please enter a health question or describe your symptoms.' });
      return;
    }
    try {
      const result = await runClinicalTriageAgent({
        db,
        query,
        profile,
        history,
        conversationState,
        todayDate,
        getDoctorSlotSchedule,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to process clinical assistant query.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // Doctor Dashboard & Scoped Clinical Management Endpoints
  // -------------------------------------------------------------------------
  app.get('/api/doctor/overview', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const doctorId =
      req.roleUser!.role === 'admin' && req.query.doctorId
        ? String(req.query.doctorId)
        : req.roleUser!.doctorId;

    if (!doctorId) {
      res.status(404).json({ error: 'Doctor profile not linked to this account.' });
      return;
    }

    const overview = buildDoctorOverviewData(doctorId);
    if (!overview) {
      res.status(404).json({ error: 'Doctor record not found.' });
      return;
    }
    res.json(overview);
  });

  app.patch('/api/doctor/appointments/:appointmentId', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const appt = db
      .prepare('SELECT * FROM Appointments WHERE appointment_id = ?')
      .get(req.params.appointmentId) as
      | {
          appointment_id: string;
          patient_id: string;
          doctor_id: string;
          department_id: string;
          appointment_date: string;
          time_slot: string;
          status: string;
          queue_number: string;
          symptoms: string;
        }
      | undefined;

    if (!appt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (req.roleUser!.role === 'doctor' && appt.doctor_id !== req.roleUser!.doctorId) {
      res.status(403).json({ error: 'Doctors may only manage their own appointments.' });
      return;
    }

    const { status, appointment_date, time_slot, cancel_reason, diagnosis, prescription, notes } = req.body || {};

    db.exec('BEGIN IMMEDIATE');
    try {
      if (appointment_date && time_slot) {
        const targetDate = String(appointment_date).trim();
        const targetSlot = String(time_slot).trim();
        if (!isValidDateStr(targetDate) || !isValidTimeStr(targetSlot)) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'Valid date (YYYY-MM-DD) and time slot (HH:MM) are required.' });
          return;
        }
        if (targetDate < todayDate(0) || (targetDate === todayDate(0) && targetSlot <= nowTimeHHMM())) {
          db.exec('ROLLBACK');
          res.status(409).json({ error: `Cannot reschedule to past date or elapsed time slot (${targetDate} ${targetSlot}).` });
          return;
        }

        const isChangingSlot = targetDate !== appt.appointment_date || targetSlot !== appt.time_slot;
        const sched = getDoctorSlotSchedule(appt.doctor_id, targetDate);
        const slotObj = sched.slots.find((s) => s.time === targetSlot);
        if (!sched.isDayAvailable || !slotObj || (isChangingSlot && !slotObj.available)) {
          db.exec('ROLLBACK');
          res.status(409).json({
            error: `Slot ${targetDate} at ${targetSlot} is not available${slotObj?.reason ? ` (${slotObj.reason})` : ''}.`,
          });
          return;
        }

        const conflict = db
          .prepare(
            "SELECT appointment_id FROM Appointments WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Pending', 'Confirmed') AND appointment_id != ?"
          )
          .get(appt.doctor_id, targetDate, targetSlot, appt.appointment_id);
        if (conflict) {
          db.exec('ROLLBACK');
          res.status(409).json({ error: `Slot ${targetDate} ${targetSlot} is already booked.` });
          return;
        }
        const patientConflict = db
          .prepare(
            "SELECT appointment_id FROM Appointments WHERE patient_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Pending', 'Confirmed') AND appointment_id != ?"
          )
          .get(appt.patient_id, targetDate, targetSlot, appt.appointment_id);
        if (patientConflict) {
          db.exec('ROLLBACK');
          res.status(409).json({ error: `Patient already has another appointment at ${targetDate} ${targetSlot}.` });
          return;
        }
        db.prepare('UPDATE Appointments SET appointment_date = ?, time_slot = ? WHERE appointment_id = ?').run(
          targetDate,
          targetSlot,
          appt.appointment_id
        );
      }

      if (status && ['Pending', 'Confirmed', 'Completed', 'Cancelled'].includes(status)) {
        db.prepare('UPDATE Appointments SET status = ?, cancel_reason = ? WHERE appointment_id = ?').run(
          status,
          status === 'Cancelled' ? String(cancel_reason || 'Cancelled by physician') : '',
          appt.appointment_id
        );

        if (appt.queue_number) {
          const qStatus =
            status === 'Confirmed'
              ? 'Serving'
              : status === 'Completed'
                ? 'Completed'
                : status === 'Cancelled'
                  ? 'Cancelled'
                  : 'Waiting';
          db.prepare('UPDATE QueueTokens SET status = ?, completed_at = ? WHERE token_number = ? AND patient_id = ?').run(
            qStatus,
            qStatus === 'Completed' ? isoNow() : null,
            appt.queue_number,
            appt.patient_id
          );
        }

        if (status === 'Completed' && diagnosis) {
          db.prepare(
            `INSERT INTO MedicalRecords (record_id, patient_id, doctor_id, appointment_id, diagnosis, symptoms, prescription, notes, recorded_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            `REC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
            appt.patient_id,
            appt.doctor_id,
            appt.appointment_id,
            String(diagnosis),
            appt.symptoms,
            String(prescription || ''),
            String(notes || ''),
            isoNow()
          );
        }

        recalculateDepartmentWaitTimes(appt.department_id);
        createNotification({
          targetRole: 'patient',
          targetPatientId: appt.patient_id,
          title: `Appointment ${status}`,
          message: `Appointment ${appt.appointment_id} is now ${status}${cancel_reason ? ` (${cancel_reason})` : ''}.`,
          severity: 'Info',
        });
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Update failed.' });
      return;
    }

    res.json({ ok: true });
  });

  app.patch('/api/doctor/emergencies/:emergencyId/triage', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const emg = db
      .prepare('SELECT * FROM EmergencyRequests WHERE emergency_id = ?')
      .get(req.params.emergencyId) as
      | { emergency_id: string; patient_id: string; appointment_id: string | null; doctor_id: string | null; department_id: string }
      | undefined;

    if (!emg) {
      res.status(404).json({ error: 'Emergency request not found.' });
      return;
    }

    const status = String(req.body?.status || 'In Treatment');
    const treatmentStage = String(req.body?.treatment_stage || status);
    const triageNotes = String(req.body?.triage_notes || 'Clinical triage verified by medical staff.');
    const now = isoNow();

    if (!['Pending Triage', 'In Treatment', 'Stabilized', 'Resolved'].includes(status)) {
      res.status(400).json({ error: 'Invalid emergency status.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE EmergencyRequests
         SET status = ?, treatment_stage = ?, triage_notes = ?, triage_verified = 1, doctor_id = COALESCE(?, doctor_id), updated_at = ?
         WHERE emergency_id = ?`
      ).run(
        status,
        treatmentStage,
        triageNotes,
        req.roleUser!.doctorId ?? emg.doctor_id,
        now,
        emg.emergency_id
      );

      db.prepare(
        "UPDATE EmergencyRecords SET treatment_stage = ?, updated_at = ? WHERE emergency_id = ?"
      ).run(status === 'Resolved' ? 'Cleared' : 'In Procedure', now, emg.emergency_id);

      if (emg.appointment_id) {
        const apptStatus = status === 'Resolved' ? 'Completed' : 'Confirmed';
        db.prepare('UPDATE Appointments SET status = ? WHERE appointment_id = ?').run(apptStatus, emg.appointment_id);
      }
      if (status === 'Resolved') {
        db.prepare("UPDATE Patients SET status = 'Discharged', check_out_time = ? WHERE patient_id = ?").run(
          now,
          emg.patient_id
        );
        db.prepare("UPDATE QueueTokens SET status = 'Completed', completed_at = ? WHERE patient_id = ? AND status IN ('Waiting', 'Serving')").run(
          now,
          emg.patient_id
        );
      }

      createNotification({
        targetRole: 'patient',
        targetPatientId: emg.patient_id,
        title: `Emergency Triage Updated: ${status}`,
        message: `${triageNotes}`,
        severity: status === 'Resolved' ? 'Info' : 'Emergency',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Triage update failed.' });
      return;
    }

    res.json({ ok: true });
  });

  app.put('/api/doctor/availability', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const doctorId =
      req.roleUser!.role === 'admin' && req.body?.doctor_id
        ? String(req.body.doctor_id)
        : req.roleUser!.doctorId;

    if (!doctorId) {
      res.status(400).json({ error: 'Doctor ID required.' });
      return;
    }

    const { available_days, work_start, work_end, break_start, break_end, custom_slots, blocked_slots, status } =
      req.body || {};

    const workStart = String(work_start || '09:00').trim();
    const workEnd = String(work_end || '17:00').trim();
    const breakStart = String(break_start || '').trim();
    const breakEnd = String(break_end || '').trim();

    if (!isValidTimeStr(workStart) || !isValidTimeStr(workEnd) || workStart >= workEnd) {
      res.status(400).json({ error: 'Working hours must be valid HH:MM times with start before end.' });
      return;
    }
    if ((breakStart || breakEnd) && (!isValidTimeStr(breakStart) || !isValidTimeStr(breakEnd) || breakStart >= breakEnd || breakStart < workStart || breakEnd > workEnd)) {
      res.status(400).json({ error: 'Break window must be valid HH:MM times inside your working hours.' });
      return;
    }

    const validDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const cleanDays = Array.isArray(available_days)
      ? available_days.map((d) => String(d).trim()).filter((d) => validDays.includes(d))
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    if (cleanDays.length === 0) {
      res.status(400).json({ error: 'Select at least one available consultation day.' });
      return;
    }

    const cleanSlots = Array.isArray(custom_slots)
      ? [...new Set(custom_slots.map((s) => String(s).trim()).filter(isValidTimeStr))].sort()
      : DEFAULT_SLOTS;
    if (cleanSlots.length === 0) {
      res.status(400).json({ error: 'At least one valid HH:MM consultation slot is required.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      if (status && ['Available', 'In Consultation', 'Emergency Duty', 'Off Shift'].includes(status)) {
        db.prepare('UPDATE Doctors SET status = ? WHERE doctor_id = ?').run(status, doctorId);
      }
      db.prepare(
        `UPDATE DoctorAvailability
         SET available_days = ?, work_start = ?, work_end = ?, break_start = ?, break_end = ?, custom_slots = ?, blocked_slots = ?, updated_at = ?
         WHERE doctor_id = ?`
      ).run(
        JSON.stringify(cleanDays),
        workStart,
        workEnd,
        breakStart,
        breakEnd,
        JSON.stringify(cleanSlots),
        JSON.stringify(Array.isArray(blocked_slots) ? blocked_slots : []),
        isoNow(),
        doctorId
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save availability.' });
      return;
    }

    res.json({ ok: true });
  });

  app.post('/api/doctor/medical-records', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const doctorId = req.roleUser!.doctorId || String(req.body?.doctor_id || '');
    const patientId = String(req.body?.patient_id || '').trim();
    const diagnosis = String(req.body?.diagnosis || '').trim();
    const symptoms = String(req.body?.symptoms || '').trim();
    const prescription = String(req.body?.prescription || '').trim();
    const notes = String(req.body?.notes || '').trim();
    const appointmentId = req.body?.appointment_id ? String(req.body.appointment_id) : null;

    if (!doctorId || !patientId || diagnosis.length < 2) {
      res.status(400).json({ error: 'Patient, doctor, and diagnosis are required.' });
      return;
    }

    const recordId = `REC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      `INSERT INTO MedicalRecords (record_id, patient_id, doctor_id, appointment_id, diagnosis, symptoms, prescription, notes, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(recordId, patientId, doctorId, appointmentId, diagnosis, symptoms, prescription, notes, isoNow());

    res.status(201).json({ record_id: recordId });
  });

  // Doctor Self-Profile Update (strictly locks full_name and email so only Admin can change them)
  app.patch('/api/doctor/profile', requireRole('doctor', 'admin'), (req: AuthedRequest, res) => {
    const doctorId =
      req.roleUser!.role === 'admin' && req.body?.doctor_id
        ? String(req.body.doctor_id)
        : req.roleUser!.doctorId;

    if (!doctorId) {
      res.status(404).json({ error: 'Doctor profile not linked to this account.' });
      return;
    }

    const existing = db
      .prepare('SELECT doctor_id, department_id FROM Doctors WHERE doctor_id = ?')
      .get(doctorId) as { doctor_id: string; department_id: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Doctor record not found.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const updates: string[] = [];
    const values: Array<string | number> = [];

    if (body.photo_url !== undefined) {
      const photoUrl = String(body.photo_url).trim();
      if (!isValidPhotoInput(photoUrl) || photoUrl.length > 2_000_000) {
        res.status(400).json({ error: 'Please provide a valid image URL or uploaded photo under 1.5 MB.' });
        return;
      }
      if (photoUrl) {
        updates.push('photo_url = ?');
        values.push(photoUrl);
      }
    }

    if (body.address !== undefined) {
      const address = String(body.address).trim();
      if (address.length > 250) {
        res.status(400).json({ error: 'Clinic address must be 250 characters or fewer.' });
        return;
      }
      updates.push('address = ?');
      values.push(address);
    }

    if (body.phone !== undefined) {
      const phone = String(body.phone).trim();
      if (phone.length < 3 || phone.length > 30) {
        res.status(400).json({ error: 'Valid phone number (3-30 characters) is required.' });
        return;
      }
      updates.push('phone = ?');
      values.push(phone);
    }

    if (body.qualifications !== undefined) {
      const qual = String(body.qualifications).trim();
      if (qual.length > 200) {
        res.status(400).json({ error: 'Qualifications must be 200 characters or fewer.' });
        return;
      }
      updates.push('qualifications = ?');
      values.push(qual);
    }

    if (body.languages !== undefined) {
      const langs = String(body.languages).trim();
      if (langs.length > 160) {
        res.status(400).json({ error: 'Languages must be 160 characters or fewer.' });
        return;
      }
      updates.push('languages = ?');
      values.push(langs || 'English');
    }

    if (body.bio !== undefined) {
      const bio = String(body.bio).trim();
      if (bio.length > 600) {
        res.status(400).json({ error: 'Bio must be 600 characters or fewer.' });
        return;
      }
      updates.push('bio = ?');
      values.push(bio);
    }

    if (body.experience_years !== undefined) {
      const exp = Number(body.experience_years);
      if (!Number.isFinite(exp) || exp < 0 || exp > 65) {
        res.status(400).json({ error: 'Experience years must be between 0 and 65.' });
        return;
      }
      updates.push('experience_years = ?');
      values.push(Math.round(exp));
    }

    if (body.consultation_fee !== undefined) {
      const fee = Number(body.consultation_fee);
      if (!Number.isFinite(fee) || fee < 10 || fee > 5000) {
        res.status(400).json({ error: 'Consultation fee must be between $10 and $5,000.' });
        return;
      }
      updates.push('consultation_fee = ?');
      values.push(Math.round(fee));
    }

    if (body.status !== undefined) {
      const status = String(body.status);
      if (!['Available', 'In Consultation', 'Emergency Duty', 'Off Shift'].includes(status)) {
        res.status(400).json({ error: 'Invalid duty status value.' });
        return;
      }
      updates.push('status = ?');
      values.push(status);
    }

    if (body.consultation_modes !== undefined) {
      const modes = String(body.consultation_modes).trim();
      if (['Online', 'Offline', 'Online,Offline'].includes(modes)) {
        updates.push('consultation_modes = ?');
        values.push(modes);
      }
    }

    // Note: full_name and email are intentionally NEVER accepted or updated here
    if (updates.length > 0) {
      values.push(doctorId);
      db.prepare(`UPDATE Doctors SET ${updates.join(', ')} WHERE doctor_id = ?`).run(...values);
      recalculateDepartmentWaitTimes(existing.department_id);
    }

    const updatedDoctor = db
      .prepare(
        `SELECT doc.*, d.name AS department_name
         FROM Doctors doc
         JOIN Departments d ON d.department_id = doc.department_id
         WHERE doc.doctor_id = ?`
      )
      .get(doctorId);

    res.json({ ok: true, doctor: updatedDoctor });
  });

  // -------------------------------------------------------------------------
  // Admin Dashboard & Complete Hospital Management Endpoints
  // -------------------------------------------------------------------------
  app.get('/api/admin/overview', requireRole('admin'), (_req, res) => {
    res.json(buildAdminOverviewData());
  });

  app.post('/api/admin/doctors', requireRole('admin'), (req, res) => {
    const fullName = String(req.body?.full_name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const specialty = String(req.body?.specialty || '').trim();
    const departmentId = String(req.body?.department_id || '').trim();
    const experienceYears = Math.max(0, Math.min(60, Number(req.body?.experience_years) || 5));
    const consultationFee = Math.max(10, Math.min(2000, Number(req.body?.consultation_fee) || 100));
    const phone = String(req.body?.phone || '').trim();

    if (fullName.length < 2 || !email || !specialty || !departmentId || phone.length < 3) {
      res.status(400).json({ error: 'Full name, Gmail address, specialization, department, and phone number are required.' });
      return;
    }
    if (!/^[a-z0-9._%+-]+@gmail\.com$/i.test(email)) {
      res.status(400).json({ error: 'Doctors must be registered using a valid Gmail address (@gmail.com).' });
      return;
    }

    const existingEmail = db.prepare('SELECT user_id FROM Users WHERE lower(email) = ?').get(email);
    if (existingEmail) {
      res.status(409).json({ error: 'An account with this Gmail address already exists.' });
      return;
    }

    const doctorId = `DOC-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;
    const userId = `USR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = isoNow();
    const photoUrl = PORTRAIT_GALLERY[Math.floor(Math.random() * PORTRAIT_GALLERY.length)] || '/src/assets/images/doctor_male_cardio_1797006944966.jpg';

    let inviteResult: { rawToken: string; expiresAt: string };

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO Doctors (doctor_id, user_id, full_name, email, photo_url, specialty, department_id, experience_years, consultation_fee, status, avg_consult_minutes, phone, is_active, activation_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available', 15, ?, 1, 'Pending Activation')`
      ).run(doctorId, userId, fullName, email, photoUrl, specialty, departmentId, experienceYears, consultationFee, phone);

      db.prepare(
        `INSERT INTO Users (user_id, email, password_hash, full_name, allowed_roles, patient_id, doctor_id, is_active, created_at)
         VALUES (?, ?, '', ?, ?, NULL, ?, 1, ?)`
      ).run(userId, email, fullName, JSON.stringify(['doctor']), doctorId, now);

      db.prepare(
        `INSERT INTO DoctorAvailability (availability_id, doctor_id, available_days, work_start, work_end, break_start, break_end, custom_slots, blocked_slots, updated_at)
         VALUES (?, ?, ?, '09:00', '17:00', '13:00', '14:00', ?, '[]', ?)`
      ).run(
        `AVL-${doctorId}`,
        doctorId,
        JSON.stringify(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
        JSON.stringify(DEFAULT_SLOTS),
        now
      );

      inviteResult = issueDoctorInvitation({
        doctorId,
        userId,
        email,
        purpose: 'activate',
        ttlHours: 72,
      });

      createNotification({
        targetRole: 'admin',
        title: 'Doctor Activation Invitation Created',
        message: `Invited ${fullName} (${email}) for ${specialty}. Waiting for password activation.`,
        severity: 'Info',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to create doctor.' });
      return;
    }

    res.status(201).json({
      doctor_id: doctorId,
      user_id: userId,
      email,
      activation_status: 'Pending Activation',
      activation_token: inviteResult.rawToken,
      expires_at: inviteResult.expiresAt,
    });
  });

  app.post('/api/admin/doctors/:doctorId/invite', requireRole('admin'), (req, res) => {
    const doc = db
      .prepare('SELECT doctor_id, user_id, email, full_name, is_active FROM Doctors WHERE doctor_id = ?')
      .get(req.params.doctorId) as
      | { doctor_id: string; user_id: string | null; email: string; full_name: string; is_active: number }
      | undefined;
    if (!doc || !doc.user_id || !doc.email) {
      res.status(404).json({ error: 'Authorized doctor account with Gmail not found.' });
      return;
    }
    if (doc.is_active !== 1) {
      res.status(400).json({ error: 'Reactivate this doctor before issuing an invitation.' });
      return;
    }
    const invite = issueDoctorInvitation({
      doctorId: doc.doctor_id,
      userId: doc.user_id,
      email: doc.email,
      purpose: 'activate',
      ttlHours: 72,
    });
    res.json({
      doctor_id: doc.doctor_id,
      email: doc.email,
      activation_token: invite.rawToken,
      expires_at: invite.expiresAt,
    });
  });

  app.patch('/api/admin/doctors/:doctorId', requireRole('admin'), (req, res) => {
    const doc = db.prepare('SELECT * FROM Doctors WHERE doctor_id = ?').get(req.params.doctorId) as
      | { doctor_id: string; user_id: string | null; department_id: string }
      | undefined;
    if (!doc) {
      res.status(404).json({ error: 'Doctor not found.' });
      return;
    }

    const {
      full_name,
      specialty,
      department_id,
      experience_years,
      consultation_fee,
      status,
      is_active,
      phone,
      address,
      bio,
      qualifications,
      languages,
      photo_url,
    } = req.body || {};

    let validatedPhoto: string | null = null;
    if (photo_url !== undefined) {
      const trimmedPhoto = String(photo_url).trim();
      if (!isValidPhotoInput(trimmedPhoto) || trimmedPhoto.length > 2_000_000) {
        res.status(400).json({ error: 'Please provide a valid image URL or uploaded photo under 1.5 MB.' });
        return;
      }
      if (trimmedPhoto) validatedPhoto = trimmedPhoto;
    }

    db.prepare(
      `UPDATE Doctors
       SET full_name = COALESCE(?, full_name),
           specialty = COALESCE(?, specialty),
           department_id = COALESCE(?, department_id),
           experience_years = COALESCE(?, experience_years),
           consultation_fee = COALESCE(?, consultation_fee),
           status = COALESCE(?, status),
           is_active = COALESCE(?, is_active),
           phone = COALESCE(?, phone),
           address = COALESCE(?, address),
           bio = COALESCE(?, bio),
           qualifications = COALESCE(?, qualifications),
           languages = COALESCE(?, languages),
           photo_url = COALESCE(?, photo_url)
       WHERE doctor_id = ?`
    ).run(
      full_name ?? null,
      specialty ?? null,
      department_id ?? null,
      experience_years !== undefined ? Number(experience_years) : null,
      consultation_fee !== undefined ? Number(consultation_fee) : null,
      status ?? null,
      is_active !== undefined ? (is_active ? 1 : 0) : null,
      phone ?? null,
      address ?? null,
      bio ?? null,
      qualifications ?? null,
      languages ?? null,
      validatedPhoto,
      doc.doctor_id
    );

    if (doc.user_id && full_name) {
      db.prepare('UPDATE Users SET full_name = ? WHERE user_id = ?').run(String(full_name).trim(), doc.user_id);
    }
    if (doc.user_id && is_active !== undefined) {
      db.prepare('UPDATE Users SET is_active = ? WHERE user_id = ?').run(is_active ? 1 : 0, doc.user_id);
    }

    recalculateDepartmentWaitTimes(department_id || doc.department_id);
    res.json({ ok: true });
  });

  app.delete('/api/admin/doctors/:doctorId', requireRole('admin'), (req, res) => {
    const doc = db.prepare('SELECT doctor_id, user_id FROM Doctors WHERE doctor_id = ?').get(req.params.doctorId) as
      | { doctor_id: string; user_id: string | null }
      | undefined;
    if (!doc) {
      res.status(404).json({ error: 'Doctor not found.' });
      return;
    }

    // Soft-deactivate safely preserves referential history while blocking logins and bookings
    db.prepare("UPDATE Doctors SET is_active = 0, status = 'Off Shift' WHERE doctor_id = ?").run(doc.doctor_id);
    if (doc.user_id) {
      db.prepare('UPDATE Users SET is_active = 0 WHERE user_id = ?').run(doc.user_id);
    }
    res.json({ ok: true, deactivated: true });
  });

  app.patch('/api/admin/patients/:patientId', requireRole('admin'), (req, res) => {
    const { triage_level, status, login_active } = req.body || {};
    const pat = db.prepare('SELECT patient_id, user_id FROM Patients WHERE patient_id = ?').get(req.params.patientId) as
      | { patient_id: string; user_id: string | null }
      | undefined;
    if (!pat) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }
    if (triage_level && ['Emergency', 'Urgent', 'Normal'].includes(triage_level)) {
      db.prepare('UPDATE Patients SET triage_level = ? WHERE patient_id = ?').run(triage_level, pat.patient_id);
    }
    if (status) {
      db.prepare('UPDATE Patients SET status = ? WHERE patient_id = ?').run(String(status), pat.patient_id);
    }
    if (pat.user_id && login_active !== undefined) {
      db.prepare('UPDATE Users SET is_active = ? WHERE user_id = ?').run(login_active ? 1 : 0, pat.user_id);
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/reports', requireRole('admin'), (req: AuthedRequest, res) => {
    const reportType = String(req.body?.report_type || 'Hospital Snapshot Report').trim();
    const summaryJson = JSON.stringify(req.body?.summary || {});
    const reportId = `RPT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(
      'INSERT INTO Reports (report_id, report_type, generated_by, summary_json, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(reportId, reportType, req.roleUser!.email, summaryJson, isoNow());
    res.status(201).json({ report_id: reportId });
  });

  app.post('/api/notifications/mark-read', requireAuth, (req: AuthedRequest, res) => {
    const u = req.roleUser!;
    if (u.role === 'admin') {
      db.prepare("UPDATE Notifications SET is_read = 1 WHERE target_role = 'admin'").run();
    } else if (u.role === 'doctor' && u.doctorId) {
      db.prepare("UPDATE Notifications SET is_read = 1 WHERE target_role = 'doctor' AND target_doctor_id = ?").run(
        u.doctorId
      );
    } else if (u.role === 'patient' && u.patientId) {
      db.prepare("UPDATE Notifications SET is_read = 1 WHERE target_role = 'patient' AND target_patient_id = ?").run(
        u.patientId
      );
    }
    res.json({ ok: true });
  });

  // Register Smart Hospital Enhancement Modules (Navigation, Live Queue, Pricing, Insurance, Reviews, Prep, Assessments, Transparency, Caregivers, Events, Gallery, Articles, Enquiries, Careers, Audit)
  registerHospitalEnhancementRoutes(app, db, {
    isoNow,
    todayDate,
    recalculateDepartmentWaitTimes,
    requireAuth,
    requireRole,
    createNotification,
  });
}
