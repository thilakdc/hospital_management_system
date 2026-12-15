"""SQLite3 database manager creating and maintaining all 11 hospital tables."""

import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta
from typing import Iterator

SCHEMA_SQL = """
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
    reason TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('Scheduled', 'Checked In', 'Completed', 'Cancelled')),
    created_at TEXT NOT NULL,
    FOREIGN KEY (patient_id) REFERENCES Patients(patient_id),
    FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id),
    FOREIGN KEY (department_id) REFERENCES Departments(department_id),
    UNIQUE (doctor_id, appointment_date, time_slot, status)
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
"""


class DatabaseManager:
    """Encapsulates SQLite3 database lifecycle, schema setup, and parameterized execution."""

    def __init__(self, db_path: str = "hospital_crowd.db") -> None:
        self._db_path = db_path
        self.initialize_schema()

    @property
    def db_path(self) -> str:
        return self._db_path

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self._db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def initialize_schema(self) -> None:
        with self.connection() as conn:
            conn.executescript(SCHEMA_SQL)

    def seed_defaults(self) -> None:
        """Populates baseline departments, doctors, nurses, beds, and historical stats if empty."""
        with self.connection() as conn:
            existing = conn.execute("SELECT COUNT(*) FROM Departments").fetchone()[0]
            if existing > 0:
                return

            departments = [
                ("DEPT-EMG", "Emergency Trauma", 1, 14, 12, "acute"),
                ("DEPT-CRD", "Cardiology", 2, 16, 18, "cardiopulmonary"),
                ("DEPT-GEN", "General Medicine", 1, 20, 12, "primary"),
                ("DEPT-FTK", "Outpatient Fast-Track", 1, 18, 9, "primary"),
                ("DEPT-PED", "Pediatrics", 3, 15, 14, "pediatric"),
                ("DEPT-ORT", "Orthopedics", 2, 14, 16, "surgical"),
            ]
            conn.executemany(
                "INSERT INTO Departments VALUES (?, ?, ?, ?, ?, ?)", departments
            )

            doctors = [
                ("DOC-101", "Dr. Maya Nair", "Trauma & Emergency", "DEPT-EMG", "Emergency Duty", 12, "+1-555-0101"),
                ("DOC-102", "Dr. Julian Vance", "Critical Care", "DEPT-EMG", "Available", 14, "+1-555-0102"),
                ("DOC-201", "Dr. Elena Rostova", "Interventional Cardiology", "DEPT-CRD", "In Consultation", 18, "+1-555-0201"),
                ("DOC-202", "Dr. Samuel Okafor", "Clinical Cardiology", "DEPT-CRD", "Available", 16, "+1-555-0202"),
                ("DOC-301", "Dr. Priya Kulkarni", "Internal Medicine", "DEPT-GEN", "In Consultation", 12, "+1-555-0301"),
                ("DOC-302", "Dr. Liam Gallagher", "Family & Urgent Care", "DEPT-FTK", "Available", 9, "+1-555-0302"),
                ("DOC-401", "Dr. Hannah Park", "Pediatrics", "DEPT-PED", "Available", 14, "+1-555-0401"),
                ("DOC-501", "Dr. Marcus Thorne", "Orthopedic Surgery", "DEPT-ORT", "In Consultation", 16, "+1-555-0501"),
            ]
            conn.executemany("INSERT INTO Doctors VALUES (?, ?, ?, ?, ?, ?, ?)", doctors)

            nurses = [
                ("NRS-01", "Clara Bennett, RN", "DEPT-EMG", "Morning", "Assigned", "Emergency Bay"),
                ("NRS-02", "David Chen, RN", "DEPT-EMG", "Morning", "On Duty", "ICU"),
                ("NRS-03", "Sofia Morales, RN", "DEPT-CRD", "Morning", "On Duty", "General Ward"),
                ("NRS-04", "Amina Yusuf, RN", "DEPT-GEN", "Evening", "On Duty", "General Ward"),
                ("NRS-05", "Noah Lindqvist, RN", "DEPT-PED", "Morning", "On Duty", "Pediatric Ward"),
                ("NRS-06", "Rachel Kim, RN", "DEPT-FTK", "Morning", "On Duty", "General Ward"),
            ]
            conn.executemany("INSERT INTO Nurses VALUES (?, ?, ?, ?, ?, ?)", nurses)

            now_iso = datetime.now().isoformat(timespec="seconds")
            beds = [
                ("ICU-01", "ICU", "DEPT-EMG", "Occupied", None, "Ventilator + Telemetry", now_iso),
                ("ICU-02", "ICU", "DEPT-EMG", "Available", None, "Ventilator + Telemetry", now_iso),
                ("ICU-03", "ICU", "DEPT-CRD", "Available", None, "Cardiac Monitor", now_iso),
                ("BAY-01", "Emergency Bay", "DEPT-EMG", "Occupied", None, "Trauma Resuscitation", now_iso),
                ("BAY-02", "Emergency Bay", "DEPT-EMG", "Available", None, "Defibrillator + O2", now_iso),
                ("GEN-101", "General Ward", "DEPT-GEN", "Available", None, "Standard Monitor", now_iso),
                ("GEN-102", "General Ward", "DEPT-GEN", "Occupied", None, "Infusion Pump", now_iso),
                ("PED-201", "Pediatric Ward", "DEPT-PED", "Available", None, "Pediatric Telemetry", now_iso),
                ("ISO-301", "Isolation", "DEPT-GEN", "Maintenance", None, "Negative Pressure HEPA", now_iso),
            ]
            conn.executemany("INSERT INTO Beds VALUES (?, ?, ?, ?, ?, ?, ?)", beds)

            today = datetime.now().date().isoformat()
            schedules = [
                ("SCH-01", "DOC-101", "Doctor", "DEPT-EMG", today, "07:00", "15:00", 1),
                ("SCH-02", "DOC-201", "Doctor", "DEPT-CRD", today, "08:00", "16:00", 1),
                ("SCH-03", "DOC-301", "Doctor", "DEPT-GEN", today, "08:00", "16:00", 1),
                ("SCH-04", "DOC-302", "Doctor", "DEPT-FTK", today, "09:00", "17:00", 1),
                ("SCH-05", "NRS-01", "Nurse", "DEPT-EMG", today, "07:00", "15:00", 1),
            ]
            conn.executemany("INSERT INTO StaffSchedules VALUES (?, ?, ?, ?, ?, ?, ?, ?)", schedules)

            hourly_profile = [
                (8, 12, 11.0, "Low"),
                (9, 19, 16.5, "Moderate"),
                (10, 28, 24.0, "High"),
                (11, 31, 29.0, "High"),
                (12, 24, 21.0, "Moderate"),
                (13, 18, 15.0, "Moderate"),
                (14, 22, 19.5, "Moderate"),
                (15, 26, 23.0, "High"),
                (16, 20, 17.5, "Moderate"),
                (17, 15, 13.0, "Low"),
            ]
            for offset in range(3):
                day_str = (datetime.now() - timedelta(days=offset)).date().isoformat()
                for hour, count, wait, level in hourly_profile:
                    conn.execute(
                        "INSERT INTO CrowdStatistics (department_id, recorded_hour, recorded_date, patient_count, avg_wait_minutes, crowd_level) VALUES (?, ?, ?, ?, ?, ?)",
                        ("DEPT-GEN", hour, day_str, max(4, count - offset * 2), wait, level),
                    )
