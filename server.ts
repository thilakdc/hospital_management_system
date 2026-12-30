import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { initializeAndRegisterHospitalRoutes } from './server/hospitalRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DB_PATH = path.resolve(__dirname, 'hospital_crowd.db');
const CSV_DATASET_PATH = path.resolve(__dirname, 'public', 'assets', 'aistudio', 'appointments_f622eab3.csv');
const ML_ARTIFACT_PATH = path.resolve(__dirname, 'hospital_python', 'trained_model.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
`);

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS AdminConfig (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  admin_name TEXT NOT NULL,
  passcode_hash TEXT NOT NULL,
  claimed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS CsvTrainingData (
  appointment_id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  doctor_id TEXT NOT NULL,
  appointment_date TEXT NOT NULL,
  appointment_time TEXT NOT NULL,
  reason_for_visit TEXT NOT NULL,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Patients (
  patient_id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  age INTEGER NOT NULL CHECK(age >= 0 AND age <= 130),
  gender TEXT NOT NULL,
  phone TEXT NOT NULL,
  blood_group TEXT NOT NULL,
  medical_history TEXT DEFAULT '',
  triage_level TEXT NOT NULL CHECK(triage_level IN ('Emergency', 'Urgent', 'Normal')),
  department_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Waiting',
  check_in_time TEXT NOT NULL,
  check_out_time TEXT
);

CREATE TABLE IF NOT EXISTS Departments (
  department_id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  floor INTEGER NOT NULL,
  max_capacity INTEGER NOT NULL CHECK(max_capacity > 0),
  avg_consult_minutes INTEGER NOT NULL DEFAULT 15,
  clinical_group TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Doctors (
  doctor_id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  department_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Available', 'In Consultation', 'Emergency Duty', 'Off Shift')),
  avg_consult_minutes INTEGER NOT NULL DEFAULT 15,
  phone TEXT NOT NULL,
  FOREIGN KEY (department_id) REFERENCES Departments(department_id)
);

CREATE TABLE IF NOT EXISTS Nurses (
  nurse_id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  department_id TEXT NOT NULL,
  shift TEXT NOT NULL CHECK(shift IN ('Morning', 'Evening', 'Night')),
  status TEXT NOT NULL CHECK(status IN ('On Duty', 'Assigned', 'Break', 'Off Shift')),
  assigned_ward TEXT NOT NULL,
  FOREIGN KEY (department_id) REFERENCES Departments(department_id)
);

CREATE TABLE IF NOT EXISTS Appointments (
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

CREATE TABLE IF NOT EXISTS QueueTokens (
  token_id TEXT PRIMARY KEY,
  token_number TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  department_id TEXT NOT NULL,
  doctor_id TEXT,
  priority_rank INTEGER NOT NULL CHECK(priority_rank IN (1, 2, 3)),
  priority_label TEXT NOT NULL CHECK(priority_label IN ('Emergency', 'Urgent', 'Normal')),
  status TEXT NOT NULL CHECK(status IN ('Waiting', 'Serving', 'Completed', 'Cancelled')),
  estimated_wait_minutes INTEGER NOT NULL DEFAULT 0,
  issued_at TEXT NOT NULL,
  called_at TEXT,
  completed_at TEXT,
  FOREIGN KEY (patient_id) REFERENCES Patients(patient_id),
  FOREIGN KEY (department_id) REFERENCES Departments(department_id)
);

CREATE TABLE IF NOT EXISTS EmergencyRecords (
  emergency_id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  severity_score INTEGER NOT NULL CHECK(severity_score BETWEEN 1 AND 5),
  emergency_code TEXT NOT NULL,
  chief_complaint TEXT NOT NULL,
  arrival_mode TEXT NOT NULL,
  assigned_doctor_id TEXT,
  assigned_bed_id TEXT,
  treatment_stage TEXT NOT NULL CHECK(treatment_stage IN ('Triage', 'Stabilizing', 'In Procedure', 'ICU Transfer', 'Cleared')),
  notified_staff TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
);

CREATE TABLE IF NOT EXISTS Beds (
  bed_id TEXT PRIMARY KEY,
  ward_type TEXT NOT NULL CHECK(ward_type IN ('ICU', 'Emergency Bay', 'General Ward', 'Pediatric Ward', 'Isolation')),
  department_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Available', 'Occupied', 'Maintenance')),
  patient_id TEXT,
  equipment TEXT NOT NULL DEFAULT 'Standard Monitor',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (department_id) REFERENCES Departments(department_id)
);

CREATE TABLE IF NOT EXISTS StaffSchedules (
  schedule_id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL,
  staff_role TEXT NOT NULL CHECK(staff_role IN ('Doctor', 'Nurse')),
  department_id TEXT NOT NULL,
  shift_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  is_available INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (department_id) REFERENCES Departments(department_id)
);

CREATE TABLE IF NOT EXISTS PatientVisits (
  visit_id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  department_id TEXT NOT NULL,
  doctor_id TEXT,
  triage_level TEXT NOT NULL,
  wait_minutes INTEGER NOT NULL DEFAULT 0,
  consult_minutes INTEGER NOT NULL DEFAULT 0,
  visit_date TEXT NOT NULL,
  outcome TEXT NOT NULL,
  FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
);

CREATE TABLE IF NOT EXISTS CrowdStatistics (
  stat_id INTEGER PRIMARY KEY AUTOINCREMENT,
  department_id TEXT NOT NULL,
  recorded_hour INTEGER NOT NULL CHECK(recorded_hour BETWEEN 0 AND 23),
  recorded_date TEXT NOT NULL,
  patient_count INTEGER NOT NULL,
  avg_wait_minutes REAL NOT NULL,
  crowd_level TEXT NOT NULL CHECK(crowd_level IN ('Low', 'Moderate', 'High')),
  FOREIGN KEY (department_id) REFERENCES Departments(department_id)
);
`;

db.exec(SCHEMA_SQL);

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isoNow(offsetMinutes = 0): string {
  const d = new Date(Date.now() + offsetMinutes * 60_000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${formatLocalDate(d)}T${hh}:${mm}:${ss}`;
}

function todayDate(offsetDays = 0): string {
  return formatLocalDate(new Date(Date.now() + offsetDays * 86_400_000));
}

function seedHospitalDatabase(): void {
  const deptCount = db.prepare('SELECT COUNT(*) AS count FROM Departments').get() as { count: number };
  if (deptCount.count > 0) return;

  const insertDept = db.prepare(
    'INSERT INTO Departments (department_id, name, floor, max_capacity, avg_consult_minutes, clinical_group) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const departments: Array<[string, string, number, number, number, string]> = [
    ['DEPT-EMG', 'Emergency Trauma', 1, 10, 12, 'acute'],
    ['DEPT-CRD', 'Cardiology', 2, 10, 18, 'cardiopulmonary'],
    ['DEPT-GEN', 'General Medicine', 1, 8, 14, 'primary'],
    ['DEPT-FTK', 'Outpatient Fast-Track', 1, 12, 9, 'primary'],
    ['DEPT-PED', 'Pediatrics', 3, 10, 14, 'pediatric'],
    ['DEPT-ORT', 'Orthopedics', 2, 10, 16, 'surgical'],
  ];
  for (const row of departments) insertDept.run(...row);

  const insertDoc = db.prepare(
    'INSERT INTO Doctors (doctor_id, full_name, specialty, department_id, status, avg_consult_minutes, phone) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const doctors: Array<[string, string, string, string, string, number, string]> = [
    ['DOC-609', 'Dr. Shashi Kiran', 'General Medicine & Infectious Diseases', 'DEPT-GEN', 'Available', 14, '+91-98450-10609'],
    ['DOC-610', 'Dr. Vineeth', 'Orthopedics, Spine & Sports Medicine', 'DEPT-ORT', 'Available', 15, '+91-98450-10610'],
  ];
  for (const row of doctors) insertDoc.run(...row);

  const insertNurse = db.prepare(
    'INSERT INTO Nurses (nurse_id, full_name, department_id, shift, status, assigned_ward) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const nurses: Array<[string, string, string, string, string, string]> = [
    ['NRS-01', 'Clara Bennett, RN', 'DEPT-EMG', 'Morning', 'Assigned', 'Emergency Bay'],
    ['NRS-02', 'David Chen, RN', 'DEPT-EMG', 'Morning', 'On Duty', 'ICU'],
    ['NRS-03', 'Sofia Morales, RN', 'DEPT-CRD', 'Morning', 'On Duty', 'General Ward'],
    ['NRS-04', 'Amina Yusuf, RN', 'DEPT-GEN', 'Evening', 'On Duty', 'General Ward'],
    ['NRS-05', 'Noah Lindqvist, RN', 'DEPT-PED', 'Morning', 'On Duty', 'Pediatric Ward'],
    ['NRS-06', 'Rachel Kim, RN', 'DEPT-FTK', 'Morning', 'On Duty', 'General Ward'],
  ];
  for (const row of nurses) insertNurse.run(...row);

  const insertPatient = db.prepare(
    'INSERT INTO Patients (patient_id, full_name, age, gender, phone, blood_group, medical_history, triage_level, department_id, status, check_in_time, check_out_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const seedPatients: Array<[string, string, number, string, string, string, string, string, string, string, string, string | null]> = [
    ['PAT-2026-1001', 'Arthur Pendelton', 64, 'Male', '555-0141', 'A+', 'Hypertension, Prior stent 2022', 'Emergency', 'DEPT-EMG', 'In Treatment', isoNow(-42), null],
    ['PAT-2026-1002', 'Elena Alvarez', 38, 'Female', '555-0142', 'O-', 'Asthma, Penicillin allergy', 'Emergency', 'DEPT-EMG', 'Waiting', isoNow(-8), null],
    ['PAT-2026-1003', 'Marcus Holloway', 52, 'Male', '555-0143', 'B+', 'Arrhythmia monitoring', 'Urgent', 'DEPT-CRD', 'In Treatment', isoNow(-35), null],
    ['PAT-2026-1004', 'Sora Takahashi', 45, 'Female', '555-0144', 'AB+', 'Mild chest tightness', 'Urgent', 'DEPT-CRD', 'Waiting', isoNow(-22), null],
    ['PAT-2026-1005', 'Daniel Brooks', 29, 'Male', '555-0145', 'O+', 'High fever 39.2C', 'Urgent', 'DEPT-GEN', 'In Treatment', isoNow(-30), null],
    ['PAT-2026-1006', 'Fatima Zahra', 34, 'Female', '555-0146', 'A-', 'Persistent cough', 'Normal', 'DEPT-GEN', 'Waiting', isoNow(-28), null],
    ['PAT-2026-1007', 'Oliver Grant', 41, 'Male', '555-0147', 'B-', 'Migraine episodes', 'Normal', 'DEPT-GEN', 'Waiting', isoNow(-24), null],
    ['PAT-2026-1008', 'Chloe Dubois', 26, 'Female', '555-0148', 'O+', 'Seasonal flu symptoms', 'Normal', 'DEPT-GEN', 'Waiting', isoNow(-19), null],
    ['PAT-2026-1009', 'Rajesh Sharma', 57, 'Male', '555-0149', 'A+', 'Type 2 Diabetes follow-up', 'Normal', 'DEPT-GEN', 'Waiting', isoNow(-15), null],
    ['PAT-2026-1010', 'Grace Osei', 31, 'Female', '555-0150', 'O+', 'Acute gastroenteritis', 'Urgent', 'DEPT-GEN', 'Waiting', isoNow(-11), null],
    ['PAT-2026-1011', 'Lucas Meyer', 48, 'Male', '555-0151', 'B+', 'Prescription renewal & BP check', 'Normal', 'DEPT-GEN', 'Waiting', isoNow(-5), null],
    ['PAT-2026-1012', 'Mia Chen', 7, 'Female', '555-0152', 'A+', 'Pediatric ear infection', 'Normal', 'DEPT-PED', 'Waiting', isoNow(-14), null],
    ['PAT-2026-1013', 'Noah Kowalski', 22, 'Male', '555-0153', 'O-', 'Ankle sprain from soccer', 'Normal', 'DEPT-ORT', 'Waiting', isoNow(-12), null],
    ['PAT-2026-1014', 'Hannah Abbott', 33, 'Female', '555-0154', 'AB-', 'Routine suture removal', 'Normal', 'DEPT-FTK', 'Waiting', isoNow(-7), null],
    ['PAT-2026-1015', 'Victor Sterling', 61, 'Male', '555-0155', 'A+', 'Annual lipid panel review', 'Normal', 'DEPT-CRD', 'Waiting', isoNow(-9), null],
    ['PAT-2026-1016', 'Nadia Petrov', 36, 'Female', '555-0156', 'B+', 'Cleared bronchitis follow-up', 'Normal', 'DEPT-FTK', 'Discharged', isoNow(-150), isoNow(-95)],
  ];
  for (const row of seedPatients) insertPatient.run(...row);

  const insertToken = db.prepare(
    'INSERT INTO QueueTokens (token_id, token_number, patient_id, department_id, doctor_id, priority_rank, priority_label, status, estimated_wait_minutes, issued_at, called_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const seedTokens: Array<[string, string, string, string, string | null, number, string, string, number, string, string | null, string | null]> = [
    ['TOK-101', 'EMG-101', 'PAT-2026-1001', 'DEPT-EMG', 'DOC-609', 1, 'Emergency', 'Serving', 0, isoNow(-42), isoNow(-40), null],
    ['TOK-102', 'EMG-102', 'PAT-2026-1002', 'DEPT-EMG', null, 1, 'Emergency', 'Waiting', 0, isoNow(-8), null, null],
    ['TOK-103', 'CRD-103', 'PAT-2026-1003', 'DEPT-CRD', 'DOC-609', 2, 'Urgent', 'Serving', 0, isoNow(-35), isoNow(-15), null],
    ['TOK-104', 'CRD-104', 'PAT-2026-1004', 'DEPT-CRD', null, 2, 'Urgent', 'Waiting', 9, isoNow(-22), null, null],
    ['TOK-105', 'CRD-105', 'PAT-2026-1015', 'DEPT-CRD', null, 3, 'Normal', 'Waiting', 18, isoNow(-9), null, null],
    ['TOK-106', 'GEN-106', 'PAT-2026-1005', 'DEPT-GEN', 'DOC-609', 2, 'Urgent', 'Serving', 0, isoNow(-30), isoNow(-12), null],
    ['TOK-107', 'GEN-107', 'PAT-2026-1010', 'DEPT-GEN', null, 2, 'Urgent', 'Waiting', 14, isoNow(-11), null, null],
    ['TOK-108', 'GEN-108', 'PAT-2026-1006', 'DEPT-GEN', null, 3, 'Normal', 'Waiting', 28, isoNow(-28), null, null],
    ['TOK-109', 'GEN-109', 'PAT-2026-1007', 'DEPT-GEN', null, 3, 'Normal', 'Waiting', 42, isoNow(-24), null, null],
    ['TOK-110', 'GEN-110', 'PAT-2026-1008', 'DEPT-GEN', null, 3, 'Normal', 'Waiting', 56, isoNow(-19), null, null],
    ['TOK-111', 'GEN-111', 'PAT-2026-1009', 'DEPT-GEN', null, 3, 'Normal', 'Waiting', 70, isoNow(-15), null, null],
    ['TOK-112', 'GEN-112', 'PAT-2026-1011', 'DEPT-GEN', null, 3, 'Normal', 'Waiting', 84, isoNow(-5), null, null],
    ['TOK-113', 'PED-113', 'PAT-2026-1012', 'DEPT-PED', null, 3, 'Normal', 'Waiting', 14, isoNow(-14), null, null],
    ['TOK-114', 'ORT-114', 'PAT-2026-1013', 'DEPT-ORT', 'DOC-610', 3, 'Normal', 'Waiting', 15, isoNow(-12), null, null],
    ['TOK-115', 'FTK-115', 'PAT-2026-1014', 'DEPT-FTK', null, 3, 'Normal', 'Waiting', 9, isoNow(-7), null, null],
    ['TOK-116', 'FTK-116', 'PAT-2026-1016', 'DEPT-FTK', 'DOC-609', 3, 'Normal', 'Completed', 8, isoNow(-150), isoNow(-140), isoNow(-95)],
  ];
  for (const row of seedTokens) insertToken.run(...row);

  const insertEmg = db.prepare(
    'INSERT INTO EmergencyRecords (emergency_id, patient_id, severity_score, emergency_code, chief_complaint, arrival_mode, assigned_doctor_id, assigned_bed_id, treatment_stage, notified_staff, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertEmg.run('EMG-REC-01', 'PAT-2026-1001', 5, 'CODE-CARDIAC', 'Acute substernal chest pain, SpO2 91%', 'EMS Ambulance', 'DOC-609', 'ICU-01', 'In Procedure', 'Dr. Shashi Kiran · Clara Bennett, RN', isoNow(-42), isoNow(-10));
  insertEmg.run('EMG-REC-02', 'PAT-2026-1002', 4, 'CODE-RESPIRATORY', 'Severe acute bronchospasm', 'Walk-In Emergency', 'DOC-610', 'BAY-01', 'Stabilizing', 'Dr. Vineeth · David Chen, RN', isoNow(-8), isoNow(-4));

  const insertBed = db.prepare(
    'INSERT INTO Beds (bed_id, ward_type, department_id, status, patient_id, equipment, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const seedBeds: Array<[string, string, string, string, string | null, string, string]> = [
    ['ICU-01', 'ICU', 'DEPT-EMG', 'Occupied', 'PAT-2026-1001', 'Ventilator + Telemetry', isoNow(-40)],
    ['ICU-02', 'ICU', 'DEPT-EMG', 'Available', null, 'Ventilator + Telemetry', isoNow(-60)],
    ['ICU-03', 'ICU', 'DEPT-CRD', 'Available', null, 'Cardiac Monitor + Defib', isoNow(-60)],
    ['ICU-04', 'ICU', 'DEPT-CRD', 'Occupied', 'PAT-2026-1003', 'Telemetry + Infusion Pump', isoNow(-25)],
    ['BAY-01', 'Emergency Bay', 'DEPT-EMG', 'Occupied', 'PAT-2026-1002', 'Trauma Resuscitation Kit', isoNow(-8)],
    ['BAY-02', 'Emergency Bay', 'DEPT-EMG', 'Available', null, 'Defibrillator + Wall O2', isoNow(-60)],
    ['GEN-101', 'General Ward', 'DEPT-GEN', 'Available', null, 'Standard Vitals Monitor', isoNow(-60)],
    ['GEN-102', 'General Ward', 'DEPT-GEN', 'Occupied', 'PAT-2026-1005', 'Infusion Pump + O2', isoNow(-20)],
    ['GEN-103', 'General Ward', 'DEPT-FTK', 'Available', null, 'Standard Monitor', isoNow(-60)],
    ['PED-201', 'Pediatric Ward', 'DEPT-PED', 'Available', null, 'Pediatric Telemetry', isoNow(-60)],
    ['PED-202', 'Pediatric Ward', 'DEPT-PED', 'Available', null, 'Pediatric Pulse Oximetry', isoNow(-60)],
    ['ISO-301', 'Isolation', 'DEPT-GEN', 'Maintenance', null, 'Negative Pressure HEPA', isoNow(-90)],
  ];
  for (const row of seedBeds) insertBed.run(...row);

  const insertAppt = db.prepare(
    'INSERT INTO Appointments (appointment_id, patient_id, doctor_id, department_id, appointment_date, time_slot, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const today = todayDate(0);
  const tomorrow = todayDate(1);
  insertAppt.run('APT-501', 'PAT-2026-1015', 'DOC-609', 'DEPT-GEN', today, '10:00', 'Annual general preventive panel review', 'Confirmed', isoNow(-60));
  insertAppt.run('APT-502', 'PAT-2026-1013', 'DOC-610', 'DEPT-ORT', today, '11:00', 'Ankle X-ray & stability check', 'Pending', isoNow(-40));
  insertAppt.run('APT-503', 'PAT-2026-1009', 'DOC-609', 'DEPT-GEN', tomorrow, '09:30', 'HbA1c medication review', 'Pending', isoNow(-30));

  const insertSched = db.prepare(
    'INSERT INTO StaffSchedules (schedule_id, staff_id, staff_role, department_id, shift_date, start_time, end_time, is_available) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertSched.run('SCH-01', 'DOC-609', 'Doctor', 'DEPT-GEN', today, '09:00', '17:00', 1);
  insertSched.run('SCH-02', 'DOC-610', 'Doctor', 'DEPT-ORT', today, '09:00', '17:00', 1);
  insertSched.run('SCH-07', 'NRS-01', 'Nurse', 'DEPT-EMG', today, '07:00', '15:00', 1);
  insertSched.run('SCH-08', 'NRS-04', 'Nurse', 'DEPT-GEN', today, '14:00', '22:00', 1);

  const insertVisit = db.prepare(
    'INSERT INTO PatientVisits (visit_id, patient_id, department_id, doctor_id, triage_level, wait_minutes, consult_minutes, visit_date, outcome) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertVisit.run('VIS-01', 'PAT-2026-1016', 'DEPT-GEN', 'DOC-609', 'Normal', 8, 11, today, 'Discharged');
  insertVisit.run('VIS-02', 'PAT-2026-1001', 'DEPT-EMG', 'DOC-609', 'Emergency', 2, 34, today, 'Admitted to ICU');
  insertVisit.run('VIS-03', 'PAT-2026-1013', 'DEPT-ORT', 'DOC-610', 'Urgent', 14, 22, todayDate(-1), 'Observation');

  const insertStat = db.prepare(
    'INSERT INTO CrowdStatistics (department_id, recorded_hour, recorded_date, patient_count, avg_wait_minutes, crowd_level) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const hourlyBaseline: Array<[number, number, number, 'Low' | 'Moderate' | 'High']> = [
    [7, 8, 9.0, 'Low'],
    [8, 14, 12.5, 'Low'],
    [9, 22, 18.0, 'Moderate'],
    [10, 31, 27.5, 'High'],
    [11, 35, 31.0, 'High'],
    [12, 27, 23.0, 'Moderate'],
    [13, 21, 17.5, 'Moderate'],
    [14, 24, 20.0, 'Moderate'],
    [15, 29, 25.5, 'High'],
    [16, 23, 19.0, 'Moderate'],
    [17, 16, 13.5, 'Low'],
    [18, 11, 10.0, 'Low'],
  ];
  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const dStr = todayDate(-dayOffset);
    for (const [hr, cnt, wait, lvl] of hourlyBaseline) {
      const adjusted = Math.max(4, cnt - (dayOffset % 3));
      insertStat.run('DEPT-GEN', hr, dStr, adjusted, wait, lvl);
    }
  }
}

seedHospitalDatabase();

interface TrainedModelJson {
  trained_at: string;
  dataset_file: string;
  engine: string;
  total_records: number;
  supervised_records: number;
  train_records: number;
  test_records: number;
  status_counts: Record<string, number>;
  reason_counts: Record<string, number>;
  metrics: Record<string, unknown>;
  weights: number[];
  feature_weights: Array<{ feature: string; weight: number }>;
  patient_risk_map: Record<string, number>;
  doctor_risk_map: Record<string, number>;
  global_disruption_prior: number;
  hourly_distribution: Array<{
    hour: string;
    hour_num: number;
    total_appointments: number;
    completed: number;
    noshow: number;
    cancelled: number;
    scheduled: number;
    emergency_count: number;
    crowd_band: 'Low' | 'Moderate' | 'High';
  }>;
  doctor_summary: Array<Record<string, unknown>>;
  reason_summary: Array<Record<string, unknown>>;
  scheduled_risk_watchlist: Array<Record<string, unknown>>;
}

function runPythonTrainer(): TrainedModelJson {
  execFileSync('python3', ['-m', 'hospital_system.ml_trainer'], {
    cwd: __dirname,
    env: { ...process.env, PYTHONPATH: path.resolve(__dirname, 'hospital_python') },
    stdio: 'pipe',
  });
  return JSON.parse(fs.readFileSync(ML_ARTIFACT_PATH, 'utf8')) as TrainedModelJson;
}

function loadOrTrainMlModel(): TrainedModelJson {
  if (fs.existsSync(ML_ARTIFACT_PATH)) {
    return JSON.parse(fs.readFileSync(ML_ARTIFACT_PATH, 'utf8')) as TrainedModelJson;
  }
  return runPythonTrainer();
}

function ingestCsvDatasetAndCalibrateStats(model: TrainedModelJson): void {
  if (!fs.existsSync(CSV_DATASET_PATH)) return;
  const csvCount = db.prepare('SELECT COUNT(*) AS c FROM CsvTrainingData').get() as { c: number };
  if (csvCount.c === 0) {
    const raw = fs.readFileSync(CSV_DATASET_PATH, 'utf8').trim();
    const lines = raw.split(/\r?\n/).slice(1);
    const insertCsv = db.prepare(
      'INSERT OR IGNORE INTO CsvTrainingData (appointment_id, patient_id, doctor_id, appointment_date, appointment_time, reason_for_visit, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const line of lines) {
      const cols = line.split(',').map((c) => c.trim());
      if (cols.length >= 7 && cols[0]) {
        insertCsv.run(cols[0], cols[1], cols[2], cols[3], cols[4], cols[5], cols[6]);
      }
    }
  }

  // Calibrate CrowdStatistics hourly profile directly from the CSV hourly volume
  if (model.hourly_distribution.length > 0) {
    const marker = db
      .prepare("SELECT COUNT(*) AS c FROM CrowdStatistics WHERE department_id = 'DEPT-GEN' AND recorded_date = '2023-CSV-CALIBRATED'")
      .get() as { c: number };
    if (marker.c === 0) {
      db.prepare('DELETE FROM CrowdStatistics').run();
      const insertStat = db.prepare(
        'INSERT INTO CrowdStatistics (department_id, recorded_hour, recorded_date, patient_count, avg_wait_minutes, crowd_level) VALUES (?, ?, ?, ?, ?, ?)'
      );
      for (const h of model.hourly_distribution) {
        const waitEst = Number((8 + h.total_appointments * 0.95).toFixed(1));
        insertStat.run('DEPT-GEN', h.hour_num, '2023-CSV-CALIBRATED', h.total_appointments, waitEst, h.crowd_band);
      }
    }
  }
}

let cachedMlModel: TrainedModelJson = loadOrTrainMlModel();
ingestCsvDatasetAndCalibrateStats(cachedMlModel);

function sigmoid(z: number): number {
  if (z >= 0) return 1 / (1 + Math.exp(-Math.min(z, 30)));
  const ez = Math.exp(Math.max(z, -30));
  return ez / (1 + ez);
}

function predictFromTrainedModel(
  model: TrainedModelJson,
  input: {
    doctor_id: string;
    appointment_date: string;
    appointment_time: string;
    reason_for_visit: string;
    patient_id?: string;
  }
) {
  const hour = Number(String(input.appointment_time || '12:00').split(':')[0]) || 12;
  const parsedDate = new Date(`${input.appointment_date}T12:00:00`);
  const dayOfWeek = Number.isNaN(parsedDate.getTime()) ? 2 : parsedDate.getDay(); // 0=Sun, 6=Sat
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6 ? 1.0 : 0.0;

  const hrNorm = (hour - 12.0) / 5.0;
  const isAfternoon = hour >= 13 ? 1.0 : 0.0;
  const isEarlyMorning = hour <= 9 ? 1.0 : 0.0;
  const patHist =
    (input.patient_id ? model.patient_risk_map[input.patient_id] : undefined) ?? model.global_disruption_prior;
  const docHist = model.doctor_risk_map[input.doctor_id] ?? model.global_disruption_prior;

  const reasons = ['Therapy', 'Consultation', 'Emergency', 'Checkup', 'Follow-up'];
  const reasonFlags = reasons.map((r) => (input.reason_for_visit === r ? 1.0 : 0.0));
  const x: number[] = [1.0, hrNorm, isAfternoon, isEarlyMorning, isWeekend, patHist, docHist, ...reasonFlags];

  const z = model.weights.reduce((acc, w, idx) => acc + w * (x[idx] ?? 0), 0);
  const prob = sigmoid(z);
  const disruptionRiskPct = Number((prob * 100).toFixed(1));
  const attendanceConfidencePct = Number(((1 - prob) * 100).toFixed(1));
  const riskBand: 'High' | 'Moderate' | 'Low' =
    prob >= 0.7 ? 'High' : prob >= 0.5 ? 'Moderate' : 'Low';

  const hourBucket = model.hourly_distribution.find((h) => h.hour_num === hour);
  const hourlyCrowdBand = hourBucket?.crowd_band || 'Moderate';
  const hourlyHistoricalVolume = hourBucket?.total_appointments || 15;

  let recommendation = 'Standard confirmation flow.';
  if (riskBand === 'High' && hourlyCrowdBand === 'High') {
    recommendation =
      'High disruption risk during peak hour: send SMS confirmation 24h ahead and allow controlled double-slot buffer.';
  } else if (riskBand === 'High') {
    recommendation =
      'Elevated no-show/cancellation risk: trigger automated reminder call and keep standby waitlist patient ready.';
  } else if (hourlyCrowdBand === 'High') {
    recommendation =
      'High attendance confidence during peak crowd hour: consider offering a 09:00 or 16:00 slot to reduce lobby crowding.';
  } else {
    recommendation = 'Optimal low-crowd slot with solid expected attendance.';
  }

  return {
    disruption_risk_pct: disruptionRiskPct,
    attendance_confidence_pct: attendanceConfidencePct,
    risk_band: riskBand,
    hourly_crowd_band: hourlyCrowdBand,
    hourly_historical_volume: hourlyHistoricalVolume,
    recommendation,
  };
}

const scryptAsync = promisify(crypto.scrypt);

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

async function hashPasscodeAsync(passcode: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(passcode, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

function verifyPasscodeHash(passcode: string, stored: string): boolean {
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const storedBuf = Buffer.from(hex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

async function verifyPasscodeHashAsync(passcode: string, stored: string): Promise<boolean> {
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const derived = (await scryptAsync(passcode, salt, 64)) as Buffer;
  const storedBuf = Buffer.from(hex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(adminName: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: adminName, exp: Date.now() + TOKEN_TTL_MS })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { sub: string; exp: number; role?: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!constantTimeStringEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      fullName?: string;
      role?: string;
      exp: number;
    };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (parsed.role && parsed.role !== 'admin') return null;
    return { sub: parsed.sub || parsed.fullName || 'Head-Coordinator', exp: parsed.exp, role: parsed.role };
  } catch {
    return null;
  }
}

const ADMIN_COOKIE_NAME = 'lifepulse_admin_sid';

function parseCookies(req: Request): Record<string, string> {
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

function isSecureCookieContext(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '');
  return Boolean(req.secure || proto.includes('https'));
}

function formatHttpOnlyCookie(
  req: Request,
  name: string,
  value: string,
  maxAgeSeconds: number
): string {
  const base = `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`;
  if (isSecureCookieContext(req)) {
    return `${base}; SameSite=None; Secure; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

function appendSetCookie(res: Response, cookieStr: string): void {
  const prev = res.getHeader('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookieStr]);
  }
}

function setAdminAuthCookie(req: Request, res: Response, token: string): void {
  appendSetCookie(res, formatHttpOnlyCookie(req, ADMIN_COOKIE_NAME, token, TOKEN_TTL_MS / 1000));
}

function clearAdminAuthCookie(req: Request, res: Response): void {
  appendSetCookie(res, formatHttpOnlyCookie(req, ADMIN_COOKIE_NAME, '', 0));
}

function createIpRateLimiter(options: { windowMs: number; maxRequests: number; message: string }) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ip = forwarded || req.ip || 'unknown';
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (hits.get(ip) || []).filter((ts) => ts > cutoff);
    if (recent.length >= options.maxRequests) {
      res.status(429).json({ error: options.message });
      return;
    }
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 2000) {
      for (const [k, arr] of hits.entries()) {
        if (!arr.some((ts) => ts > cutoff)) hits.delete(k);
      }
    }
    next();
  };
}

function getAuthState(req: Request): { mode: 'env' | 'claimed' | 'unclaimed'; authenticated: boolean; adminName?: string } {
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  const claimed = db.prepare('SELECT admin_name, passcode_hash FROM AdminConfig WHERE id = 1').get() as
    | { admin_name: string; passcode_hash: string }
    | undefined;

  const mode = envPasscode ? 'env' : claimed ? 'claimed' : 'unclaimed';
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookieToken = parseCookies(req)[ADMIN_COOKIE_NAME] || '';
  const token = bearerToken || cookieToken;
  const verified = token ? verifySessionToken(token) : null;

  return {
    mode,
    authenticated: Boolean(verified),
    adminName: verified?.sub || claimed?.admin_name,
  };
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const state = getAuthState(req);
  if (!state.authenticated) {
    res.status(401).json({ error: 'Admin sign-in required to perform operational changes.', authMode: state.mode });
    return;
  }
  next();
}

function recalculateDepartmentWaitTimes(departmentId: string): void {
  const dept = db.prepare('SELECT avg_consult_minutes FROM Departments WHERE department_id = ?').get(departmentId) as
    | { avg_consult_minutes: number }
    | undefined;
  const consultMin = dept?.avg_consult_minutes ?? 15;
  const docCountRow = db
    .prepare("SELECT COUNT(*) AS c FROM Doctors WHERE department_id = ? AND status IN ('Available', 'In Consultation')")
    .get(departmentId) as { c: number };
  const activeDocs = Math.max(1, docCountRow.c);

  const waitingTokens = db
    .prepare(
      "SELECT token_id, priority_rank FROM QueueTokens WHERE department_id = ? AND status = 'Waiting' ORDER BY priority_rank ASC, issued_at ASC"
    )
    .all(departmentId) as Array<{ token_id: string; priority_rank: number }>;

  const updateStmt = db.prepare('UPDATE QueueTokens SET estimated_wait_minutes = ? WHERE token_id = ?');
  waitingTokens.forEach((tok, idx) => {
    const est = tok.priority_rank === 1 ? 0 : Math.round(((idx + 1) * consultMin) / activeDocs);
    updateStmt.run(est, tok.token_id);
  });
}

function buildDashboardSnapshot() {
  const depts = db.prepare('SELECT * FROM Departments ORDER BY floor ASC, name ASC').all() as Array<{
    department_id: string;
    name: string;
    floor: number;
    max_capacity: number;
    avg_consult_minutes: number;
    clinical_group: string;
  }>;

  const rawLoads = depts.map((dept) => {
    const counts = db
      .prepare(
        `SELECT
          SUM(CASE WHEN status = 'Waiting' THEN 1 ELSE 0 END) AS waiting_count,
          SUM(CASE WHEN status = 'Serving' THEN 1 ELSE 0 END) AS serving_count
        FROM QueueTokens WHERE department_id = ?`
      )
      .get(dept.department_id) as { waiting_count: number | null; serving_count: number | null };

    const docStats = db
      .prepare(
        `SELECT
          SUM(CASE WHEN status = 'Available' THEN 1 ELSE 0 END) AS avail_docs,
          SUM(CASE WHEN status IN ('Available', 'In Consultation', 'Emergency Duty') THEN 1 ELSE 0 END) AS active_docs
        FROM Doctors WHERE department_id = ?`
      )
      .get(dept.department_id) as { avail_docs: number | null; active_docs: number | null };

    const waiting_count = counts.waiting_count || 0;
    const serving_count = counts.serving_count || 0;
    const active_count = waiting_count + serving_count;
    const available_doctors = docStats.avail_docs || 0;
    const active_doctors = Math.max(1, docStats.active_docs || 0);
    const utilization_pct = Math.round((active_count / dept.max_capacity) * 100);
    const estimated_wait_minutes = Math.round((waiting_count * dept.avg_consult_minutes) / active_doctors);
    const crowd_level: 'Low' | 'Moderate' | 'High' =
      utilization_pct >= 80 ? 'High' : utilization_pct >= 50 ? 'Moderate' : 'Low';

    return {
      ...dept,
      waiting_count,
      serving_count,
      active_count,
      available_doctors,
      active_doctors,
      utilization_pct,
      estimated_wait_minutes,
      crowd_level,
    };
  });

  const departments = rawLoads.map((d) => {
    let suggested_diversion = null;
    if (d.crowd_level === 'High' || d.estimated_wait_minutes >= 30) {
      const sameGroup = rawLoads
        .filter((c) => c.department_id !== d.department_id && c.clinical_group === d.clinical_group && c.utilization_pct < d.utilization_pct)
        .sort((a, b) => a.utilization_pct - b.utilization_pct);
      const fallback = rawLoads
        .filter((c) => c.department_id !== d.department_id && c.crowd_level === 'Low' && c.clinical_group !== 'pediatric')
        .sort((a, b) => a.utilization_pct - b.utilization_pct);
      const pick = sameGroup[0] || fallback[0];
      if (pick) {
        suggested_diversion = {
          department_id: pick.department_id,
          name: pick.name,
          utilization_pct: pick.utilization_pct,
          estimated_wait_minutes: pick.estimated_wait_minutes,
        };
      }
    }
    return { ...d, suggested_diversion };
  });

  const patients = db
    .prepare(
      `SELECT p.*, d.name AS department_name
       FROM Patients p
       LEFT JOIN Departments d ON d.department_id = p.department_id
       ORDER BY p.check_in_time DESC`
    )
    .all();

  const queue = db
    .prepare(
      `SELECT q.*, p.full_name AS patient_name, p.age, d.name AS department_name, doc.full_name AS doctor_name
       FROM QueueTokens q
       JOIN Patients p ON p.patient_id = q.patient_id
       JOIN Departments d ON d.department_id = q.department_id
       LEFT JOIN Doctors doc ON doc.doctor_id = q.doctor_id
       WHERE q.status IN ('Waiting', 'Serving')
       ORDER BY q.priority_rank ASC, q.issued_at ASC`
    )
    .all();

  const doctors = db
    .prepare(
      `SELECT doc.*, d.name AS department_name,
        (SELECT COUNT(*) FROM QueueTokens q WHERE q.doctor_id = doc.doctor_id AND q.status = 'Serving') AS active_tokens
       FROM Doctors doc
       LEFT JOIN Departments d ON d.department_id = doc.department_id
       ORDER BY doc.department_id, doc.full_name`
    )
    .all();

  const nurses = db
    .prepare(
      `SELECT n.*, d.name AS department_name
       FROM Nurses n
       LEFT JOIN Departments d ON d.department_id = n.department_id
       ORDER BY n.nurse_id`
    )
    .all();

  const appointments = db
    .prepare(
      `SELECT a.*, p.full_name AS patient_name, doc.full_name AS doctor_name, d.name AS department_name
       FROM Appointments a
       JOIN Patients p ON p.patient_id = a.patient_id
       JOIN Doctors doc ON doc.doctor_id = a.doctor_id
       JOIN Departments d ON d.department_id = a.department_id
       ORDER BY a.appointment_date ASC, a.time_slot ASC`
    )
    .all();

  const emergencies = db
    .prepare(
      `SELECT e.*, p.full_name AS patient_name, p.age, p.blood_group, doc.full_name AS assigned_doctor_name
       FROM EmergencyRecords e
       JOIN Patients p ON p.patient_id = e.patient_id
       LEFT JOIN Doctors doc ON doc.doctor_id = e.assigned_doctor_id
       ORDER BY CASE WHEN e.treatment_stage = 'Cleared' THEN 1 ELSE 0 END, e.severity_score DESC, e.created_at DESC`
    )
    .all();

  const beds = db
    .prepare(
      `SELECT b.*, d.name AS department_name, p.full_name AS patient_name
       FROM Beds b
       LEFT JOIN Departments d ON d.department_id = b.department_id
       LEFT JOIN Patients p ON p.patient_id = b.patient_id
       ORDER BY b.ward_type, b.bed_id`
    )
    .all();

  const schedules = db
    .prepare(
      `SELECT s.*, d.name AS department_name,
        COALESCE(doc.full_name, n.full_name, s.staff_id) AS staff_name
       FROM StaffSchedules s
       LEFT JOIN Departments d ON d.department_id = s.department_id
       LEFT JOIN Doctors doc ON doc.doctor_id = s.staff_id
       LEFT JOIN Nurses n ON n.nurse_id = s.staff_id
       ORDER BY s.shift_date, s.start_time`
    )
    .all();

  const hourlyRows = db
    .prepare(
      `SELECT recorded_hour, AVG(patient_count) AS avg_count, AVG(avg_wait_minutes) AS avg_wait
       FROM CrowdStatistics
       GROUP BY recorded_hour
       ORDER BY recorded_hour ASC`
    )
    .all() as Array<{ recorded_hour: number; avg_count: number; avg_wait: number }>;

  const meanCount =
    hourlyRows.length > 0 ? hourlyRows.reduce((s, r) => s + r.avg_count, 0) / hourlyRows.length : 0;
  const stdCount =
    hourlyRows.length > 0
      ? Math.sqrt(hourlyRows.reduce((s, r) => s + (r.avg_count - meanCount) ** 2, 0) / hourlyRows.length)
      : 0;
  const peakThreshold = meanCount + 0.55 * stdCount;

  const hourlyForecast = hourlyRows.map((r) => ({
    hour: `${String(r.recorded_hour).padStart(2, '0')}:00`,
    historical_avg: Number(r.avg_count.toFixed(1)),
    predicted_arrivals: Number((r.avg_count * 1.07).toFixed(1)),
    expected_wait_minutes: Number(r.avg_wait.toFixed(1)),
    is_peak_hour: r.avg_count >= peakThreshold,
  }));

  const availableDoctorsPool = doctors.filter((doc) => (doc as { status: string }).status === 'Available') as Array<{
    doctor_id: string;
    full_name: string;
    department_id: string;
  }>;

  const staffRecommendations = departments
    .filter((d) => d.crowd_level === 'High' || d.estimated_wait_minutes >= 25)
    .map((d) => {
      const candidate = availableDoctorsPool.find((doc) => doc.department_id !== d.department_id);
      return {
        department_id: d.department_id,
        department_name: d.name,
        estimated_wait_minutes: d.estimated_wait_minutes,
        utilization_pct: d.utilization_pct,
        action: candidate ? `Reassign ${candidate.full_name} to ${d.name}` : 'Assign +1 Float Doctor & +1 Triage Nurse',
        reason: `Active load at ${d.active_count}/${d.max_capacity} (${d.utilization_pct}%) with ${d.estimated_wait_minutes} min projected wait.`,
        suggested_doctor: candidate ? candidate.doctor_id : null,
      };
    });

  const alerts: Array<{
    id: string;
    severity: 'Emergency' | 'High Crowd' | 'Moderate Crowd';
    department_name: string;
    message: string;
    timestamp: string;
  }> = [];

  for (const e of emergencies as Array<{ emergency_id: string; emergency_code: string; patient_name: string; treatment_stage: string; created_at: string }>) {
    if (e.treatment_stage !== 'Cleared') {
      alerts.push({
        id: e.emergency_id,
        severity: 'Emergency',
        department_name: 'Emergency Trauma',
        message: `${e.emergency_code} active for ${e.patient_name} · Stage: ${e.treatment_stage}`,
        timestamp: e.created_at,
      });
    }
  }
  for (const d of departments) {
    if (d.crowd_level === 'High') {
      alerts.push({
        id: `CROWD-${d.department_id}`,
        severity: 'High Crowd',
        department_name: d.name,
        message: d.suggested_diversion
          ? `Capacity at ${d.utilization_pct}% (${d.active_count}/${d.max_capacity}). Redirect non-urgent walk-ins to ${d.suggested_diversion.name}.`
          : `Capacity at ${d.utilization_pct}% (${d.active_count}/${d.max_capacity}). Additional clinical staff recommended.`,
        timestamp: isoNow(),
      });
    } else if (d.crowd_level === 'Moderate') {
      alerts.push({
        id: `MOD-${d.department_id}`,
        severity: 'Moderate Crowd',
        department_name: d.name,
        message: `Moderate load at ${d.utilization_pct}% · Estimated wait ${d.estimated_wait_minutes} min.`,
        timestamp: isoNow(),
      });
    }
  }

  const summaryRow = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM Patients) AS total_patients,
        (SELECT COUNT(*) FROM QueueTokens WHERE status = 'Waiting') AS waiting_patients,
        (SELECT COUNT(*) FROM QueueTokens WHERE status = 'Serving') AS treating_patients,
        (SELECT COUNT(*) FROM Doctors WHERE status = 'Available') AS available_doctors,
        (SELECT COUNT(*) FROM Doctors) AS total_doctors,
        (SELECT COUNT(*) FROM EmergencyRecords WHERE treatment_stage != 'Cleared') AS active_emergencies,
        (SELECT COALESCE(ROUND(AVG(estimated_wait_minutes), 1), 0) FROM QueueTokens WHERE status = 'Waiting') AS avg_wait_minutes,
        (SELECT COUNT(*) FROM Beds WHERE status = 'Occupied') AS occupied_beds,
        (SELECT COUNT(*) FROM Beds) AS total_beds,
        (SELECT COUNT(*) FROM Beds WHERE ward_type = 'ICU' AND status = 'Available') AS icu_available,
        (SELECT COUNT(*) FROM Beds WHERE ward_type = 'ICU') AS icu_total`
    )
    .get() as Record<string, number>;

  const tableNames = [
    'Patients',
    'Doctors',
    'Nurses',
    'Departments',
    'Appointments',
    'QueueTokens',
    'EmergencyRecords',
    'Beds',
    'StaffSchedules',
    'PatientVisits',
    'CrowdStatistics',
  ];
  const tableCounts: Record<string, number> = {};
  for (const tbl of tableNames) {
    const r = db.prepare(`SELECT COUNT(*) AS c FROM ${tbl}`).get() as { c: number };
    tableCounts[tbl] = r.c;
  }

  return {
    summary: summaryRow,
    departments,
    patients,
    queue,
    doctors,
    nurses,
    appointments,
    emergencies,
    beds,
    schedules,
    hourlyForecast,
    staffRecommendations,
    alerts,
    tableCounts,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  // Baseline HTTP security headers (iframe-compatible without X-Frame-Options: DENY)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    next();
  });

  // Mobile & cross-origin proxy-friendly CORS + OPTIONS preflight handler for /api
  app.use('/api', (req, res, next) => {
    const origin = String(req.headers.origin || '').trim();
    if (origin) {
      let allowOrigin = false;
      try {
        const originUrl = new URL(origin);
        const hostHeader = String(req.get('host') || '').split(',')[0].trim();
        const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
        const oHost = originUrl.host.toLowerCase();
        const oHostname = originUrl.hostname.toLowerCase();
        allowOrigin =
          oHost === hostHeader.toLowerCase() ||
          (Boolean(forwardedHost) && oHost === forwardedHost.toLowerCase()) ||
          oHostname.endsWith('.run.app') ||
          oHostname.endsWith('.aistudio.google.com') ||
          oHostname === 'localhost' ||
          oHostname === '127.0.0.1' ||
          /^192\.168\.\d+\.\d+$/.test(oHostname) ||
          /^10\.\d+\.\d+\.\d+$/.test(oHostname) ||
          /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(oHostname);
      } catch {
        allowOrigin = false;
      }
      if (allowOrigin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-Requested-With, Accept'
        );
        res.setHeader('Access-Control-Max-Age', '86400');
      }
    }
    if (req.method.toUpperCase() === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // CSRF check for cookie-authenticated mutations when Bearer header is absent
  app.use('/api', (req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
      next();
      return;
    }
    if (req.headers.authorization) {
      next();
      return;
    }
    const cookies = parseCookies(req);
    const hasSessionCookie = Boolean(cookies.lifepulse_role_sid || cookies[ADMIN_COOKIE_NAME]);
    if (!hasSessionCookie) {
      next();
      return;
    }
    if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
      next();
      return;
    }
    const originHeader = String(req.headers.origin || req.headers.referer || '');
    const hostHeader = String(req.get('host') || '').split(',')[0].trim().toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
    if (originHeader && (hostHeader || forwardedHost)) {
      try {
        const originHost = new URL(originHeader).host.toLowerCase();
        if (originHost === hostHeader || (Boolean(forwardedHost) && originHost === forwardedHost)) {
          next();
          return;
        }
      } catch {
        // reject below
      }
    }
    res.status(403).json({ error: 'Cross-site request blocked for security verification.' });
  });

  const authRateLimiter = createIpRateLimiter({
    windowMs: 60_000,
    maxRequests: 45,
    message: 'Too many authentication attempts. Please wait a minute and try again.',
  });
  const aiRateLimiter = createIpRateLimiter({
    windowMs: 60_000,
    maxRequests: 400,
    message: 'Assistant rate limit reached. Please pause briefly and try again.',
  });

  app.use(
    [
      '/api/role-auth/login',
      '/api/role-auth/register',
      '/api/role-auth/forgot-password',
      '/api/role-auth/doctor-activate',
      '/api/auth/login',
      '/api/auth/bootstrap',
    ],
    authRateLimiter
  );
  app.use(['/api/ai', '/api/public/ai-triage', '/api/patient/ai-assistant'], aiRateLimiter);

  const srcImagesStatic = express.static(path.resolve(__dirname, 'src', 'assets', 'images'), {
    maxAge: '1d',
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    },
  });
  app.use('/src/assets/images', (req, res, next) => {
    // Let Vite transform ES module asset queries (?import, ?url, ?raw, ?inline)
    // instead of serving raw binary bytes with image/jpeg MIME type.
    if (
      'import' in req.query ||
      'url' in req.query ||
      'raw' in req.query ||
      'inline' in req.query
    ) {
      res.setHeader('Cache-Control', 'no-store');
      next();
      return;
    }
    srcImagesStatic(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    try {
      const activeDoctorsRow = db
        .prepare('SELECT COUNT(*) AS c FROM Doctors WHERE is_active = 1')
        .get() as { c: number };
      res.json({
        ok: true,
        db: 'connected',
        active_doctors: activeDoctorsRow.c,
        model_loaded: Boolean(cachedMlModel?.total_records),
        timestamp: isoNow(),
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        db: 'error',
        error: err instanceof Error ? err.message : 'Database health check failed.',
      });
    }
  });

  initializeAndRegisterHospitalRoutes(app, db, {
    isoNow,
    todayDate,
    hashPassword: hashPasscode,
    hashPasswordAsync: hashPasscodeAsync,
    verifyPassword: verifyPasscodeHash,
    verifyPasswordAsync: verifyPasscodeHashAsync,
    recalculateDepartmentWaitTimes,
    buildDashboardSnapshot,
    sessionSecret: SESSION_SECRET,
    tokenTtlMs: TOKEN_TTL_MS,
  });

  app.get('/api/auth/status', (req, res) => {
    res.json(getAuthState(req));
  });

  app.post('/api/auth/bootstrap', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      res.status(409).json({ error: 'Admin passcode is managed via environment configuration.' });
      return;
    }
    const existing = db.prepare('SELECT id FROM AdminConfig WHERE id = 1').get();
    if (existing) {
      res.status(409).json({ error: 'Admin passcode has already been claimed. Please sign in.' });
      return;
    }
    const adminName = String(req.body?.adminName || 'Head-Coordinator').trim().slice(0, 80);
    const passcode = String(req.body?.passcode || '');
    if (passcode.length < 6) {
      res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
      return;
    }
    const hash = hashPasscode(passcode);
    db.prepare('INSERT INTO AdminConfig (id, admin_name, passcode_hash, claimed_at) VALUES (1, ?, ?, ?)').run(
      adminName || 'Head-Coordinator',
      hash,
      isoNow()
    );
    const token = signSessionToken(adminName || 'Head-Coordinator');
    setAdminAuthCookie(req, res, token);
    res.json({ token, adminName: adminName || 'Head-Coordinator' });
  });

  app.post('/api/auth/login', (req, res) => {
    const passcode = String(req.body?.passcode || '');
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      if (!constantTimeStringEqual(passcode, envPasscode)) {
        res.status(401).json({ error: 'Invalid Head-Coordinator passcode.' });
        return;
      }
      const token = signSessionToken('Head-Coordinator');
      setAdminAuthCookie(req, res, token);
      res.json({ token, adminName: 'Head-Coordinator' });
      return;
    }

    const claimed = db.prepare('SELECT admin_name, passcode_hash FROM AdminConfig WHERE id = 1').get() as
      | { admin_name: string; passcode_hash: string }
      | undefined;
    if (!claimed) {
      res.status(400).json({ error: 'Admin account not yet claimed. Create your admin passcode first.' });
      return;
    }
    if (!verifyPasscodeHash(passcode, claimed.passcode_hash)) {
      res.status(401).json({ error: 'Invalid administrator passcode.' });
      return;
    }
    const token = signSessionToken(claimed.admin_name);
    setAdminAuthCookie(req, res, token);
    res.json({ token, adminName: claimed.admin_name });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearAdminAuthCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/dashboard', (_req, res) => {
    res.json(buildDashboardSnapshot());
  });

  app.get('/api/ml/model', (_req, res) => {
    const { weights: _w, patient_risk_map: _pm, doctor_risk_map: _dm, ...publicArtifact } = cachedMlModel;
    res.json(publicArtifact);
  });

  app.post('/api/ml/predict', (req, res) => {
    const { doctor_id, appointment_date, appointment_time, reason_for_visit, patient_id } = req.body || {};
    if (!doctor_id || !appointment_date || !appointment_time || !reason_for_visit) {
      res.status(400).json({ error: 'doctor_id, appointment_date, appointment_time, and reason_for_visit are required.' });
      return;
    }
    res.json(
      predictFromTrainedModel(cachedMlModel, {
        doctor_id: String(doctor_id),
        appointment_date: String(appointment_date),
        appointment_time: String(appointment_time),
        reason_for_visit: String(reason_for_visit),
        patient_id: patient_id ? String(patient_id) : undefined,
      })
    );
  });

  app.post('/api/ml/retrain', requireAdmin, (_req, res) => {
    try {
      cachedMlModel = runPythonTrainer();
      ingestCsvDatasetAndCalibrateStats(cachedMlModel);
      const { weights: _w, patient_risk_map: _pm, doctor_risk_map: _dm, ...publicArtifact } = cachedMlModel;
      res.json(publicArtifact);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Model retraining failed.' });
    }
  });

  app.get('/api/python-files', (_req, res) => {
    const allowlist: Array<{ rel: string; title: string; summary: string }> = [
      { rel: 'README.md', title: 'Project Structure & Setup Guide', summary: 'Folder architecture, 11 SQLite tables, OOP mapping, and launch instructions.' },
      { rel: 'hospital_system/ml_trainer.py', title: 'CSV ML Trainer & Risk Predictor', summary: 'Trains L2 Logistic Regression & hourly demand model from appointments_f622eab3.csv.' },
      { rel: 'hospital_system/exceptions.py', title: 'Custom Exception Hierarchy', summary: 'Domain validation and conflict exceptions (CapacityExceededError, DoubleBookingError).' },
      { rel: 'hospital_system/database.py', title: 'SQLite3 Database Manager', summary: 'Context-managed SQLite connections, parameterized queries, and 11-table DDL.' },
      { rel: 'hospital_system/models.py', title: 'OOP Domain Entities', summary: 'Person(ABC), Patient, EmergencyPatient, Doctor, Nurse, Department, Appointment, Admin.' },
      { rel: 'hospital_system/managers.py', title: 'Queue, Crowd & Resource Managers', summary: 'Heapq priority queue, CrowdMonitor diversion engine, BedManager, NotificationManager.' },
      { rel: 'hospital_system/predictor.py', title: 'Intelligent Demand Predictor', summary: 'Peak-hour demand forecasting and automated staff reallocation recommendations.' },
      { rel: 'app.py', title: 'Streamlit Dashboard Entrypoint', summary: 'Interactive Python Streamlit UI with Plotly charts and Green/Yellow/Red crowd indicators.' },
      { rel: 'tests/test_hospital.py', title: 'Automated OOP Unit Tests', summary: 'Unittest suite verifying abstraction, polymorphism, priority queuing, and CSV ML training.' },
    ];
    const baseDir = path.resolve(__dirname, 'hospital_python');
    const files = allowlist
      .map((item) => {
        const resolved = path.resolve(baseDir, item.rel);
        if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
          return null;
        }
        return {
          path: `hospital_python/${item.rel}`,
          title: item.title,
          summary: item.summary,
          content: fs.readFileSync(resolved, 'utf8'),
        };
      })
      .filter(Boolean);
    res.json({ files });
  });

  app.post('/api/patients', requireAdmin, (req, res) => {
    const {
      full_name,
      age,
      gender,
      phone,
      blood_group,
      medical_history,
      triage_level,
      department_id,
      emergency_code,
      severity_score,
      arrival_mode,
    } = req.body || {};

    if (!full_name || typeof full_name !== 'string' || full_name.trim().length < 2) {
      res.status(400).json({ error: 'Valid patient full name is required.' });
      return;
    }
    const parsedAge = Number(age);
    if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 130) {
      res.status(400).json({ error: 'Patient age must be between 0 and 130.' });
      return;
    }
    if (!['Emergency', 'Urgent', 'Normal'].includes(triage_level)) {
      res.status(400).json({ error: 'Invalid triage level.' });
      return;
    }
    const dept = db.prepare('SELECT department_id, name FROM Departments WHERE department_id = ?').get(department_id) as
      | { department_id: string; name: string }
      | undefined;
    if (!dept) {
      res.status(400).json({ error: 'Selected department does not exist.' });
      return;
    }

    const patient_id = `PAT-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = isoNow();
    db.prepare(
      `INSERT INTO Patients (patient_id, full_name, age, gender, phone, blood_group, medical_history, triage_level, department_id, status, check_in_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Waiting', ?)`
    ).run(
      patient_id,
      full_name.trim(),
      Math.round(parsedAge),
      String(gender || 'Other'),
      String(phone || 'Not Provided'),
      String(blood_group || 'O+'),
      String(medical_history || ''),
      triage_level,
      department_id,
      now
    );

    const priority_rank = triage_level === 'Emergency' ? 1 : triage_level === 'Urgent' ? 2 : 3;
    const prefix = priority_rank === 1 ? 'EMG' : String(department_id).replace('DEPT-', '');
    const countRow = db.prepare('SELECT COUNT(*) AS c FROM QueueTokens').get() as { c: number };
    const token_number = `${prefix}-${101 + countRow.c}`;
    const token_id = `TOK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    db.prepare(
      `INSERT INTO QueueTokens (token_id, token_number, patient_id, department_id, priority_rank, priority_label, status, estimated_wait_minutes, issued_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Waiting', 0, ?)`
    ).run(token_id, token_number, patient_id, department_id, priority_rank, triage_level, now);

    recalculateDepartmentWaitTimes(department_id);

    if (triage_level === 'Emergency') {
      const emgDoc = db
        .prepare("SELECT doctor_id, full_name FROM Doctors WHERE status IN ('Available', 'Emergency Duty') ORDER BY CASE WHEN department_id = 'DEPT-EMG' THEN 0 ELSE 1 END LIMIT 1")
        .get() as { doctor_id: string; full_name: string } | undefined;
      const freeBed = db
        .prepare("SELECT bed_id FROM Beds WHERE ward_type IN ('Emergency Bay', 'ICU') AND status = 'Available' LIMIT 1")
        .get() as { bed_id: string } | undefined;

      if (freeBed) {
        db.prepare("UPDATE Beds SET status = 'Occupied', patient_id = ?, updated_at = ? WHERE bed_id = ?").run(
          patient_id,
          now,
          freeBed.bed_id
        );
      }

      db.prepare(
        `INSERT INTO EmergencyRecords
         (emergency_id, patient_id, severity_score, emergency_code, chief_complaint, arrival_mode, assigned_doctor_id, assigned_bed_id, treatment_stage, notified_staff, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Triage', ?, ?, ?)`
      ).run(
        `EMG-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
        patient_id,
        Math.min(5, Math.max(1, Number(severity_score) || 4)),
        String(emergency_code || 'CODE-ACUTE'),
        String(medical_history || 'Immediate emergency intake'),
        String(arrival_mode || 'Walk-In Emergency'),
        emgDoc?.doctor_id || null,
        freeBed?.bed_id || null,
        emgDoc ? `${emgDoc.full_name} · Trauma Nursing Team` : 'On-Call Trauma Team',
        now,
        now
      );
    }

    res.status(201).json({ patient_id, token_number });
  });

  app.post('/api/patients/:patientId/checkout', requireAdmin, (req, res) => {
    const patientId = req.params.patientId;
    const now = isoNow();
    const patient = db.prepare('SELECT department_id FROM Patients WHERE patient_id = ?').get(patientId) as
      | { department_id: string }
      | undefined;
    if (!patient) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }
    db.prepare("UPDATE Patients SET status = 'Discharged', check_out_time = ? WHERE patient_id = ?").run(now, patientId);
    db.prepare("UPDATE QueueTokens SET status = 'Completed', completed_at = ? WHERE patient_id = ? AND status IN ('Waiting', 'Serving')").run(now, patientId);
    db.prepare("UPDATE Beds SET status = 'Available', patient_id = NULL, updated_at = ? WHERE patient_id = ?").run(now, patientId);
    recalculateDepartmentWaitTimes(patient.department_id);
    res.json({ ok: true });
  });

  app.post('/api/queue/call-next', requireAdmin, (req, res) => {
    const department_id = req.body?.department_id ? String(req.body.department_id) : null;
    const nextTok = department_id
      ? (db
          .prepare(
            `SELECT q.*, p.full_name AS patient_name
             FROM QueueTokens q JOIN Patients p ON p.patient_id = q.patient_id
             WHERE q.status = 'Waiting' AND q.department_id = ?
             ORDER BY q.priority_rank ASC, q.issued_at ASC LIMIT 1`
          )
          .get(department_id) as { token_id: string; token_number: string; patient_id: string; department_id: string; patient_name: string } | undefined)
      : (db
          .prepare(
            `SELECT q.*, p.full_name AS patient_name
             FROM QueueTokens q JOIN Patients p ON p.patient_id = q.patient_id
             WHERE q.status = 'Waiting'
             ORDER BY q.priority_rank ASC, q.issued_at ASC LIMIT 1`
          )
          .get() as { token_id: string; token_number: string; patient_id: string; department_id: string; patient_name: string } | undefined);

    if (!nextTok) {
      res.json({ called: null });
      return;
    }

    const availDoc = db
      .prepare("SELECT doctor_id FROM Doctors WHERE department_id = ? AND status IN ('Available', 'Emergency Duty') LIMIT 1")
      .get(nextTok.department_id) as { doctor_id: string } | undefined;

    const now = isoNow();
    db.prepare("UPDATE QueueTokens SET status = 'Serving', called_at = ?, doctor_id = COALESCE(?, doctor_id) WHERE token_id = ?").run(
      now,
      availDoc?.doctor_id || null,
      nextTok.token_id
    );
    db.prepare("UPDATE Patients SET status = 'In Treatment' WHERE patient_id = ?").run(nextTok.patient_id);
    if (availDoc) {
      db.prepare("UPDATE Doctors SET status = 'In Consultation' WHERE doctor_id = ?").run(availDoc.doctor_id);
    }
    recalculateDepartmentWaitTimes(nextTok.department_id);
    res.json({ called: { token_number: nextTok.token_number, patient_name: nextTok.patient_name } });
  });

  app.post('/api/queue/:tokenId/complete', requireAdmin, (req, res) => {
    const token = db.prepare('SELECT * FROM QueueTokens WHERE token_id = ?').get(req.params.tokenId) as
      | { token_id: string; patient_id: string; department_id: string; doctor_id: string | null; priority_label: string; estimated_wait_minutes: number }
      | undefined;
    if (!token) {
      res.status(404).json({ error: 'Queue token not found.' });
      return;
    }
    const now = isoNow();
    db.prepare("UPDATE QueueTokens SET status = 'Completed', completed_at = ? WHERE token_id = ?").run(now, token.token_id);
    db.prepare("UPDATE Patients SET status = 'Discharged', check_out_time = ? WHERE patient_id = ?").run(now, token.patient_id);
    if (token.doctor_id) {
      db.prepare("UPDATE Doctors SET status = 'Available' WHERE doctor_id = ?").run(token.doctor_id);
    }
    db.prepare(
      `INSERT INTO PatientVisits (visit_id, patient_id, department_id, doctor_id, triage_level, wait_minutes, consult_minutes, visit_date, outcome)
       VALUES (?, ?, ?, ?, ?, ?, 15, ?, 'Completed')`
    ).run(
      `VIS-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      token.patient_id,
      token.department_id,
      token.doctor_id,
      token.priority_label,
      token.estimated_wait_minutes,
      todayDate(0)
    );
    recalculateDepartmentWaitTimes(token.department_id);
    res.json({ ok: true });
  });

  app.post('/api/queue/:tokenId/escalate', requireAdmin, (req, res) => {
    const token = db.prepare('SELECT * FROM QueueTokens WHERE token_id = ?').get(req.params.tokenId) as
      | { token_id: string; patient_id: string; department_id: string }
      | undefined;
    if (!token) {
      res.status(404).json({ error: 'Queue token not found.' });
      return;
    }
    const now = isoNow();
    db.prepare("UPDATE QueueTokens SET priority_rank = 1, priority_label = 'Emergency', estimated_wait_minutes = 0 WHERE token_id = ?").run(
      token.token_id
    );
    db.prepare("UPDATE Patients SET triage_level = 'Emergency' WHERE patient_id = ?").run(token.patient_id);
    const existsEmg = db.prepare("SELECT emergency_id FROM EmergencyRecords WHERE patient_id = ? AND treatment_stage != 'Cleared'").get(
      token.patient_id
    );
    if (!existsEmg) {
      db.prepare(
        `INSERT INTO EmergencyRecords
         (emergency_id, patient_id, severity_score, emergency_code, chief_complaint, arrival_mode, treatment_stage, notified_staff, created_at, updated_at)
         VALUES (?, ?, 4, 'CODE-ESCALATED', 'Escalated from active queue due to acute change', 'Internal Escalation', 'Triage', 'On-Call Emergency Team', ?, ?)`
      ).run(`EMG-${crypto.randomUUID().slice(0, 6).toUpperCase()}`, token.patient_id, now, now);
    }
    recalculateDepartmentWaitTimes(token.department_id);
    res.json({ ok: true });
  });

  app.post('/api/appointments', requireAdmin, (req, res) => {
    const { patient_id, doctor_id, department_id, appointment_date, time_slot, reason } = req.body || {};
    if (!patient_id || !doctor_id || !department_id || !appointment_date || !time_slot) {
      res.status(400).json({ error: 'Patient, doctor, department, date, and time slot are required.' });
      return;
    }
    const dateStr = String(appointment_date).trim();
    const slotStr = String(time_slot).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slotStr)) {
      res.status(400).json({ error: 'Valid date (YYYY-MM-DD) and time slot (HH:MM) are required.' });
      return;
    }
    const todayStr = todayDate(0);
    const nowHHMM = isoNow().slice(11, 16);
    if (dateStr < todayStr || (dateStr === todayStr && slotStr <= nowHHMM)) {
      res.status(409).json({ error: `Cannot book past date or elapsed time slot (${dateStr} ${slotStr}).` });
      return;
    }
    const conflict = db
      .prepare(
        "SELECT appointment_id FROM Appointments WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Pending', 'Confirmed')"
      )
      .get(doctor_id, dateStr, slotStr);
    if (conflict) {
      res.status(409).json({ error: `Double-booking prevented: selected doctor already booked at ${dateStr} ${slotStr}.` });
      return;
    }
    const patientConflict = db
      .prepare(
        "SELECT appointment_id FROM Appointments WHERE patient_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Pending', 'Confirmed')"
      )
      .get(patient_id, dateStr, slotStr);
    if (patientConflict) {
      res.status(409).json({ error: `Double-booking prevented: patient already has an appointment at ${dateStr} ${slotStr}.` });
      return;
    }
    const appointment_id = `APT-${Math.floor(100 + Math.random() * 900)}-${crypto.randomUUID().slice(0, 3).toUpperCase()}`;
    db.prepare(
      `INSERT INTO Appointments (appointment_id, patient_id, doctor_id, department_id, appointment_date, time_slot, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?)`
    ).run(appointment_id, patient_id, doctor_id, department_id, dateStr, slotStr, String(reason || 'Clinical Consultation'), isoNow());
    res.status(201).json({ appointment_id });
  });

  app.patch('/api/appointments/:appointmentId', requireAdmin, (req, res) => {
    const appt = db.prepare('SELECT * FROM Appointments WHERE appointment_id = ?').get(req.params.appointmentId) as
      | { appointment_id: string; doctor_id: string; patient_id: string; department_id: string }
      | undefined;
    if (!appt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const { status, appointment_date, time_slot } = req.body || {};
    if (appointment_date && time_slot) {
      const dateStr = String(appointment_date).trim();
      const slotStr = String(time_slot).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slotStr)) {
        res.status(400).json({ error: 'Valid date (YYYY-MM-DD) and time slot (HH:MM) are required.' });
        return;
      }
      const todayStr = todayDate(0);
      const nowHHMM = isoNow().slice(11, 16);
      if (dateStr < todayStr || (dateStr === todayStr && slotStr <= nowHHMM)) {
        res.status(409).json({ error: `Cannot reschedule to a past date or elapsed slot (${dateStr} ${slotStr}).` });
        return;
      }
      const conflict = db
        .prepare(
          "SELECT appointment_id FROM Appointments WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Pending', 'Confirmed') AND appointment_id != ?"
        )
        .get(appt.doctor_id, dateStr, slotStr, appt.appointment_id);
      if (conflict) {
        res.status(409).json({ error: `Cannot reschedule: ${dateStr} ${slotStr} is already occupied.` });
        return;
      }
      const patientConflict = db
        .prepare(
          "SELECT appointment_id FROM Appointments WHERE patient_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Pending', 'Confirmed') AND appointment_id != ?"
        )
        .get(appt.patient_id, dateStr, slotStr, appt.appointment_id);
      if (patientConflict) {
        res.status(409).json({ error: `Cannot reschedule: patient already has an appointment at ${dateStr} ${slotStr}.` });
        return;
      }
      db.prepare('UPDATE Appointments SET appointment_date = ?, time_slot = ? WHERE appointment_id = ?').run(
        dateStr,
        slotStr,
        appt.appointment_id
      );
    }
    if (status && ['Pending', 'Confirmed', 'Completed', 'Cancelled'].includes(status)) {
      db.prepare('UPDATE Appointments SET status = ? WHERE appointment_id = ?').run(status, appt.appointment_id);
      if (status === 'Confirmed') {
        const existingTok = db
          .prepare("SELECT token_id FROM QueueTokens WHERE patient_id = ? AND status IN ('Waiting', 'Serving')")
          .get(appt.patient_id);
        if (!existingTok) {
          const countRow = db.prepare('SELECT COUNT(*) AS c FROM QueueTokens').get() as { c: number };
          const prefix = appt.department_id.replace('DEPT-', '');
          db.prepare(
            `INSERT INTO QueueTokens (token_id, token_number, patient_id, department_id, doctor_id, priority_rank, priority_label, status, estimated_wait_minutes, issued_at)
             VALUES (?, ?, ?, ?, ?, 3, 'Normal', 'Waiting', 10, ?)`
          ).run(
            `TOK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
            `${prefix}-${101 + countRow.c}`,
            appt.patient_id,
            appt.department_id,
            appt.doctor_id,
            isoNow()
          );
          recalculateDepartmentWaitTimes(appt.department_id);
        }
      }
    }
    res.json({ ok: true });
  });

  app.patch('/api/emergencies/:emergencyId', requireAdmin, (req, res) => {
    const { treatment_stage, assigned_doctor_id, assigned_bed_id } = req.body || {};
    if (!['Triage', 'Stabilizing', 'In Procedure', 'ICU Transfer', 'Cleared'].includes(treatment_stage)) {
      res.status(400).json({ error: 'Invalid emergency treatment stage.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM EmergencyRecords WHERE emergency_id = ?').get(req.params.emergencyId) as
      | { patient_id: string; assigned_bed_id: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Emergency record not found.' });
      return;
    }
    const now = isoNow();
    db.prepare(
      `UPDATE EmergencyRecords
       SET treatment_stage = ?,
           assigned_doctor_id = COALESCE(?, assigned_doctor_id),
           assigned_bed_id = COALESCE(?, assigned_bed_id),
           updated_at = ?
       WHERE emergency_id = ?`
    ).run(treatment_stage, assigned_doctor_id ?? null, assigned_bed_id ?? null, now, req.params.emergencyId);

    if (treatment_stage === 'Cleared') {
      db.prepare("UPDATE Patients SET status = 'Discharged', check_out_time = ? WHERE patient_id = ?").run(now, existing.patient_id);
      db.prepare("UPDATE QueueTokens SET status = 'Completed', completed_at = ? WHERE patient_id = ? AND status IN ('Waiting', 'Serving')").run(
        now,
        existing.patient_id
      );
      if (existing.assigned_bed_id) {
        db.prepare("UPDATE Beds SET status = 'Available', patient_id = NULL, updated_at = ? WHERE bed_id = ?").run(
          now,
          existing.assigned_bed_id
        );
      }
    }
    res.json({ ok: true });
  });

  app.patch('/api/doctors/:doctorId', requireAdmin, (req, res) => {
    const { status } = req.body || {};
    if (!['Available', 'In Consultation', 'Emergency Duty', 'Off Shift'].includes(status)) {
      res.status(400).json({ error: 'Invalid doctor status.' });
      return;
    }
    const doc = db.prepare('SELECT department_id FROM Doctors WHERE doctor_id = ?').get(req.params.doctorId) as
      | { department_id: string }
      | undefined;
    if (!doc) {
      res.status(404).json({ error: 'Doctor not found.' });
      return;
    }
    db.prepare('UPDATE Doctors SET status = ? WHERE doctor_id = ?').run(status, req.params.doctorId);
    recalculateDepartmentWaitTimes(doc.department_id);
    res.json({ ok: true });
  });

  app.post('/api/doctors/:doctorId/reallocate', requireAdmin, (req, res) => {
    const { department_id } = req.body || {};
    const doc = db.prepare('SELECT department_id FROM Doctors WHERE doctor_id = ?').get(req.params.doctorId) as
      | { department_id: string }
      | undefined;
    const dept = db.prepare('SELECT department_id FROM Departments WHERE department_id = ?').get(department_id);
    if (!doc || !dept) {
      res.status(404).json({ error: 'Doctor or target department not found.' });
      return;
    }
    const prevDept = doc.department_id;
    db.prepare("UPDATE Doctors SET department_id = ?, status = 'Available' WHERE doctor_id = ?").run(
      department_id,
      req.params.doctorId
    );
    recalculateDepartmentWaitTimes(prevDept);
    recalculateDepartmentWaitTimes(department_id);
    res.json({ ok: true });
  });

  app.patch('/api/nurses/:nurseId', requireAdmin, (req, res) => {
    const { department_id, assigned_ward, status } = req.body || {};
    db.prepare('UPDATE Nurses SET department_id = ?, assigned_ward = ?, status = ? WHERE nurse_id = ?').run(
      String(department_id),
      String(assigned_ward),
      String(status),
      req.params.nurseId
    );
    res.json({ ok: true });
  });

  app.patch('/api/beds/:bedId', requireAdmin, (req, res) => {
    const { status, patient_id } = req.body || {};
    if (!['Available', 'Occupied', 'Maintenance'].includes(status)) {
      res.status(400).json({ error: 'Invalid bed status.' });
      return;
    }
    db.prepare('UPDATE Beds SET status = ?, patient_id = ?, updated_at = ? WHERE bed_id = ?').run(
      status,
      status === 'Occupied' ? patient_id || null : null,
      isoNow(),
      req.params.bedId
    );
    res.json({ ok: true });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Requested API endpoint was not found.' });
  });

  // Ensure API errors always return JSON instead of HTML error pages
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]', err);
    if (res.headersSent) return;
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unexpected server error. Please try again.',
    });
  });

  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`MedFlow Command listening on http://0.0.0.0:${PORT}`);
  });
  // Prevent premature connection drops on mobile cellular NAT and cloud proxies
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
}

process.on('unhandledRejection', (reason) => {
  console.error('[UnhandledRejection]', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[UncaughtException]', err);
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
