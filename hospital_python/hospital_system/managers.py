"""Intelligent queue, crowd monitoring, bed allocation, notification, and reporting managers."""

import heapq
import queue
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from .database import DatabaseManager
from .exceptions import (
    CapacityExceededError,
    DoubleBookingError,
    PatientNotFoundError,
    ResourceUnavailableError,
)
from .models import Department, EmergencyPatient, Patient


class NotificationManager:
    """Dispatches and stores operational alerts for emergency teams and administrators."""

    def __init__(self) -> None:
        self._alerts: List[Dict[str, str]] = []

    def notify(self, severity: str, department_id: str, message: str) -> Dict[str, str]:
        alert = {
            "id": f"ALT-{uuid.uuid4().hex[:6].upper()}",
            "severity": severity,
            "department_id": department_id,
            "message": message,
            "timestamp": datetime.now().isoformat(timespec="seconds"),
        }
        self._alerts.insert(0, alert)
        self._alerts = self._alerts[:50]
        return alert

    def list_alerts(self) -> List[Dict[str, str]]:
        return list(self._alerts)


class QueueManager:
    """Manages priority-based patient queuing using heapq (min-heap) and FIFO fallback."""

    def __init__(self, db: DatabaseManager) -> None:
        self._db = db
        self._priority_heap: List[Tuple[int, str, str]] = []
        self._normal_fifo: "queue.Queue[str]" = queue.Queue()
        self._rebuild_in_memory_heap()

    def _rebuild_in_memory_heap(self) -> None:
        self._priority_heap.clear()
        with self._db.connection() as conn:
            rows = conn.execute(
                "SELECT token_id, priority_rank, issued_at FROM QueueTokens WHERE status = 'Waiting'"
            ).fetchall()
            for row in rows:
                heapq.heappush(
                    self._priority_heap, (row["priority_rank"], row["issued_at"], row["token_id"])
                )

    def estimate_wait_minutes(self, department_id: str, priority_rank: int) -> int:
        if priority_rank == 1:
            return 0
        with self._db.connection() as conn:
            dept = conn.execute(
                "SELECT avg_consult_minutes FROM Departments WHERE department_id = ?",
                (department_id,),
            ).fetchone()
            waiting_ahead = conn.execute(
                "SELECT COUNT(*) FROM QueueTokens WHERE department_id = ? AND status = 'Waiting' AND priority_rank <= ?",
                (department_id, priority_rank),
            ).fetchone()[0]
            active_docs = conn.execute(
                "SELECT COUNT(*) FROM Doctors WHERE department_id = ? AND status IN ('Available', 'In Consultation')",
                (department_id,),
            ).fetchone()[0]
        consult_min = dept["avg_consult_minutes"] if dept else 15
        doctors_divisor = max(1, active_docs)
        return int((waiting_ahead * consult_min) / doctors_divisor)

    def issue_token(self, patient: Patient, doctor_id: Optional[str] = None) -> Dict[str, Any]:
        priority_rank = patient.calculate_priority()
        est_wait = self.estimate_wait_minutes(patient.department_id, priority_rank)
        token_id = f"TOK-{uuid.uuid4().hex[:8].upper()}"
        prefix = "EMG" if priority_rank == 1 else patient.department_id.replace("DEPT-", "")
        with self._db.connection() as conn:
            seq = conn.execute("SELECT COUNT(*) FROM QueueTokens").fetchone()[0] + 101
            token_number = f"{prefix}-{seq}"
            issued_at = datetime.now().isoformat(timespec="seconds")
            conn.execute(
                """
                INSERT INTO QueueTokens
                (token_id, token_number, patient_id, department_id, doctor_id, priority_rank, priority_label, status, estimated_wait_minutes, issued_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'Waiting', ?, ?)
                """,
                (
                    token_id,
                    token_number,
                    patient.person_id,
                    patient.department_id,
                    doctor_id,
                    priority_rank,
                    patient.triage_level,
                    est_wait,
                    issued_at,
                ),
            )
        heapq.heappush(self._priority_heap, (priority_rank, issued_at, token_id))
        if priority_rank == 3:
            self._normal_fifo.put(token_id)
        return {
            "token_id": token_id,
            "token_number": token_number,
            "priority_rank": priority_rank,
            "estimated_wait_minutes": est_wait,
        }

    def call_next_patient(self, department_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        with self._db.connection() as conn:
            if department_id:
                row = conn.execute(
                    """
                    SELECT * FROM QueueTokens
                    WHERE status = 'Waiting' AND department_id = ?
                    ORDER BY priority_rank ASC, issued_at ASC LIMIT 1
                    """,
                    (department_id,),
                ).fetchone()
            else:
                row = conn.execute(
                    """
                    SELECT * FROM QueueTokens
                    WHERE status = 'Waiting'
                    ORDER BY priority_rank ASC, issued_at ASC LIMIT 1
                    """
                ).fetchone()
            if not row:
                return None

            called_at = datetime.now().isoformat(timespec="seconds")
            conn.execute(
                "UPDATE QueueTokens SET status = 'Serving', called_at = ? WHERE token_id = ?",
                (called_at, row["token_id"]),
            )
            conn.execute(
                "UPDATE Patients SET status = 'In Treatment' WHERE patient_id = ?",
                (row["patient_id"],),
            )
        self._rebuild_in_memory_heap()
        return dict(row)


class CrowdMonitor:
    """Monitors real-time department occupancy, detects overcrowding, and suggests diversions."""

    def __init__(self, db: DatabaseManager, notifier: NotificationManager) -> None:
        self._db = db
        self._notifier = notifier

    def get_department_loads(self) -> List[Dict[str, Any]]:
        results: List[Dict[str, Any]] = []
        with self._db.connection() as conn:
            depts = conn.execute("SELECT * FROM Departments").fetchall()
            for row in depts:
                dept = Department(
                    row["department_id"],
                    row["name"],
                    row["floor"],
                    row["max_capacity"],
                    row["avg_consult_minutes"],
                    row["clinical_group"],
                )
                active = conn.execute(
                    "SELECT COUNT(*) FROM QueueTokens WHERE department_id = ? AND status IN ('Waiting', 'Serving')",
                    (dept.department_id,),
                ).fetchone()[0]
                level = dept.evaluate_crowd_level(active)
                ratio_pct = round((active / dept.max_capacity) * 100, 1)
                if level == "High":
                    self._notifier.notify(
                        "High Crowd",
                        dept.department_id,
                        f"{dept.name} reached {active}/{dept.max_capacity} ({ratio_pct}%). Diversion advised.",
                    )
                results.append(
                    {
                        "department_id": dept.department_id,
                        "name": dept.name,
                        "floor": dept.floor,
                        "active_patients": active,
                        "max_capacity": dept.max_capacity,
                        "utilization_pct": ratio_pct,
                        "crowd_level": level,
                        "clinical_group": dept.clinical_group,
                    }
                )
        return results

    def suggest_less_crowded_department(self, department_id: str) -> Optional[Dict[str, Any]]:
        loads = self.get_department_loads()
        source = next((d for d in loads if d["department_id"] == department_id), None)
        if not source:
            return None
        candidates = [
            d
            for d in loads
            if d["department_id"] != department_id
            and d["clinical_group"] == source["clinical_group"]
            and d["utilization_pct"] < source["utilization_pct"]
        ]
        if not candidates:
            candidates = [
                d
                for d in loads
                if d["department_id"] != department_id and d["crowd_level"] == "Low"
            ]
        return min(candidates, key=lambda d: d["utilization_pct"], default=None)


class BedManager:
    """Tracks ICU, emergency bay, and general ward bed availability and assignments."""

    def __init__(self, db: DatabaseManager) -> None:
        self._db = db

    def assign_bed(self, patient_id: str, preferred_ward: str = "ICU") -> str:
        with self._db.connection() as conn:
            bed = conn.execute(
                "SELECT bed_id FROM Beds WHERE ward_type = ? AND status = 'Available' LIMIT 1",
                (preferred_ward,),
            ).fetchone()
            if not bed:
                raise ResourceUnavailableError(f"No available beds in {preferred_ward}.")
            now = datetime.now().isoformat(timespec="seconds")
            conn.execute(
                "UPDATE Beds SET status = 'Occupied', patient_id = ?, updated_at = ? WHERE bed_id = ?",
                (patient_id, now, bed["bed_id"]),
            )
            return str(bed["bed_id"])

    def release_bed(self, bed_id: str) -> None:
        with self._db.connection() as conn:
            now = datetime.now().isoformat(timespec="seconds")
            conn.execute(
                "UPDATE Beds SET status = 'Available', patient_id = NULL, updated_at = ? WHERE bed_id = ?",
                (now, bed_id),
            )


class ReportGenerator:
    """Generates summary metrics and crowd reports from persistent SQLite tables."""

    def __init__(self, db: DatabaseManager) -> None:
        self._db = db

    def get_admin_summary(self) -> Dict[str, Any]:
        with self._db.connection() as conn:
            total_patients = conn.execute("SELECT COUNT(*) FROM Patients").fetchone()[0]
            waiting = conn.execute("SELECT COUNT(*) FROM QueueTokens WHERE status = 'Waiting'").fetchone()[0]
            treating = conn.execute("SELECT COUNT(*) FROM QueueTokens WHERE status = 'Serving'").fetchone()[0]
            avail_docs = conn.execute("SELECT COUNT(*) FROM Doctors WHERE status = 'Available'").fetchone()[0]
            emergencies = conn.execute(
                "SELECT COUNT(*) FROM EmergencyRecords WHERE treatment_stage != 'Cleared'"
            ).fetchone()[0]
            avg_wait = conn.execute(
                "SELECT COALESCE(AVG(estimated_wait_minutes), 0) FROM QueueTokens WHERE status = 'Waiting'"
            ).fetchone()[0]
        return {
            "total_patients": total_patients,
            "waiting_patients": waiting,
            "treating_patients": treating,
            "available_doctors": avail_docs,
            "active_emergencies": emergencies,
            "avg_wait_minutes": round(float(avg_wait), 1),
        }


class Hospital:
    """High-level facade coordinating patients, emergencies, appointments, queues, and beds."""

    def __init__(self, db_path: str = "hospital_crowd.db") -> None:
        self.db = DatabaseManager(db_path)
        self.db.seed_defaults()
        self.notifications = NotificationManager()
        self.queue_manager = QueueManager(self.db)
        self.crowd_monitor = CrowdMonitor(self.db, self.notifications)
        self.bed_manager = BedManager(self.db)
        self.reports = ReportGenerator(self.db)

    def register_patient(self, patient: Patient, enforce_capacity: bool = False) -> Dict[str, Any]:
        with self.db.connection() as conn:
            dept = conn.execute(
                "SELECT max_capacity, name FROM Departments WHERE department_id = ?",
                (patient.department_id,),
            ).fetchone()
            if not dept:
                raise PatientNotFoundError(f"Department {patient.department_id} not found.")
            active_count = conn.execute(
                "SELECT COUNT(*) FROM QueueTokens WHERE department_id = ? AND status IN ('Waiting', 'Serving')",
                (patient.department_id,),
            ).fetchone()[0]
            if enforce_capacity and not isinstance(patient, EmergencyPatient) and active_count >= dept["max_capacity"]:
                raise CapacityExceededError(f"{dept['name']} is at full capacity ({dept['max_capacity']}).")

            conn.execute(
                """
                INSERT INTO Patients
                (patient_id, full_name, age, gender, phone, blood_group, medical_history, triage_level, department_id, status, check_in_time)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Waiting', ?)
                """,
                (
                    patient.person_id,
                    patient.full_name,
                    patient._age,
                    patient._gender,
                    patient.phone,
                    patient._blood_group,
                    patient.medical_history,
                    patient.triage_level,
                    patient.department_id,
                    patient._check_in_time,
                ),
            )

        token = self.queue_manager.issue_token(patient)

        if isinstance(patient, EmergencyPatient):
            self.notifications.notify(
                "Emergency",
                patient.department_id,
                patient.get_role_summary(),
            )
            with self.db.connection() as conn:
                now = datetime.now().isoformat(timespec="seconds")
                conn.execute(
                    """
                    INSERT INTO EmergencyRecords
                    (emergency_id, patient_id, severity_score, emergency_code, chief_complaint, arrival_mode, treatment_stage, notified_staff, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, 'Walk-In / EMS', 'Triage', 'Emergency Trauma Team', ?, ?)
                    """,
                    (
                        f"EMG-{uuid.uuid4().hex[:6].upper()}",
                        patient.person_id,
                        patient.severity_score,
                        patient.emergency_code,
                        patient._chief_complaint,
                        now,
                        now,
                    ),
                )
        return {"patient_id": patient.person_id, "token": token}

    def book_appointment(
        self,
        patient_id: str,
        doctor_id: str,
        department_id: str,
        appointment_date: str,
        time_slot: str,
        reason: str,
    ) -> str:
        with self.db.connection() as conn:
            conflict = conn.execute(
                """
                SELECT appointment_id FROM Appointments
                WHERE doctor_id = ? AND appointment_date = ? AND time_slot = ? AND status IN ('Scheduled', 'Checked In')
                """,
                (doctor_id, appointment_date, time_slot),
            ).fetchone()
            if conflict:
                raise DoubleBookingError(
                    f"Doctor {doctor_id} already has an appointment at {appointment_date} {time_slot}."
                )
            appt_id = f"APT-{uuid.uuid4().hex[:6].upper()}"
            conn.execute(
                """
                INSERT INTO Appointments
                (appointment_id, patient_id, doctor_id, department_id, appointment_date, time_slot, reason, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'Scheduled', ?)
                """,
                (
                    appt_id,
                    patient_id,
                    doctor_id,
                    department_id,
                    appointment_date,
                    time_slot,
                    reason,
                    datetime.now().isoformat(timespec="seconds"),
                ),
            )
            return appt_id
