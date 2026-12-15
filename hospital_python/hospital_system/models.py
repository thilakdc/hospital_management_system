"""Domain OOP entities demonstrating Abstraction, Inheritance, Encapsulation, and Polymorphism."""

from abc import ABC, abstractmethod
from datetime import datetime
from typing import Dict, List, Optional
from .exceptions import InvalidTriageError


class Person(ABC):
    """Abstract base class representing any person within the hospital ecosystem."""

    def __init__(self, person_id: str, full_name: str, phone: str) -> None:
        self._person_id = person_id
        self._full_name = full_name.strip()
        self._phone = phone.strip()

    @property
    def person_id(self) -> str:
        return self._person_id

    @property
    def full_name(self) -> str:
        return self._full_name

    @property
    def phone(self) -> str:
        return self._phone

    @abstractmethod
    def get_role_summary(self) -> str:
        """Polymorphic summary string implemented by every concrete subclass."""


class Patient(Person):
    """Standard patient entity with encapsulated medical history and triage priority."""

    TRIAGE_PRIORITY_MAP: Dict[str, int] = {
        "Emergency": 1,
        "Urgent": 2,
        "Normal": 3,
    }

    def __init__(
        self,
        patient_id: str,
        full_name: str,
        age: int,
        gender: str,
        phone: str,
        blood_group: str,
        department_id: str,
        triage_level: str = "Normal",
        medical_history: str = "",
        check_in_time: Optional[str] = None,
    ) -> None:
        super().__init__(patient_id, full_name, phone)
        if age < 0 or age > 130:
            raise ValueError("Patient age must be between 0 and 130.")
        if triage_level not in self.TRIAGE_PRIORITY_MAP:
            raise InvalidTriageError(f"Unsupported triage level: {triage_level}")

        self._age = age
        self._gender = gender
        self._blood_group = blood_group
        self._department_id = department_id
        self._triage_level = triage_level
        self._medical_history = medical_history
        self._check_in_time = check_in_time or datetime.now().isoformat(timespec="seconds")
        self._check_out_time: Optional[str] = None

    @property
    def medical_history(self) -> str:
        return self._medical_history

    def append_medical_history(self, note: str) -> None:
        cleaned = note.strip()
        if cleaned:
            self._medical_history = (
                f"{self._medical_history}; {cleaned}" if self._medical_history else cleaned
            )

    @property
    def triage_level(self) -> str:
        return self._triage_level

    @property
    def department_id(self) -> str:
        return self._department_id

    def calculate_priority(self) -> int:
        """Returns numeric min-heap priority (lower number = higher urgency)."""
        return self.TRIAGE_PRIORITY_MAP[self._triage_level]

    def mark_checked_out(self) -> str:
        self._check_out_time = datetime.now().isoformat(timespec="seconds")
        return self._check_out_time

    def get_role_summary(self) -> str:
        return f"Patient {self._full_name} ({self._person_id}) · {self._triage_level}"


class EmergencyPatient(Patient):
    """Specialized Patient subclass overriding priority and summary for critical trauma care."""

    def __init__(
        self,
        patient_id: str,
        full_name: str,
        age: int,
        gender: str,
        phone: str,
        blood_group: str,
        department_id: str,
        severity_score: int,
        emergency_code: str,
        chief_complaint: str,
        medical_history: str = "",
    ) -> None:
        super().__init__(
            patient_id=patient_id,
            full_name=full_name,
            age=age,
            gender=gender,
            phone=phone,
            blood_group=blood_group,
            department_id=department_id,
            triage_level="Emergency",
            medical_history=medical_history,
        )
        if not 1 <= severity_score <= 5:
            raise InvalidTriageError("Emergency severity_score must be between 1 and 5.")
        self._severity_score = severity_score
        self._emergency_code = emergency_code
        self._chief_complaint = chief_complaint

    @property
    def severity_score(self) -> int:
        return self._severity_score

    @property
    def emergency_code(self) -> str:
        return self._emergency_code

    def calculate_priority(self) -> int:
        """Method overriding: Emergency patients always receive top queue priority (1)."""
        return 1

    def get_role_summary(self) -> str:
        """Method overriding: Includes critical severity and code context."""
        return (
            f"CRITICAL {self._emergency_code} (Severity {self._severity_score}/5): "
            f"{self._full_name} · {self._chief_complaint}"
        )


class MedicalStaff(Person):
    """Intermediate abstract class for hospital clinical staff."""

    def __init__(self, person_id: str, full_name: str, phone: str, department_id: str) -> None:
        super().__init__(person_id, full_name, phone)
        self._department_id = department_id

    @property
    def department_id(self) -> str:
        return self._department_id


class Doctor(MedicalStaff):
    """Represents a physician with consultation duration and availability tracking."""

    def __init__(
        self,
        doctor_id: str,
        full_name: str,
        specialty: str,
        department_id: str,
        status: str = "Available",
        avg_consult_minutes: int = 15,
        phone: str = "",
    ) -> None:
        super().__init__(doctor_id, full_name, phone, department_id)
        self._specialty = specialty
        self._status = status
        self._avg_consult_minutes = avg_consult_minutes

    @property
    def is_available(self) -> bool:
        return self._status == "Available"

    def set_status(self, status: str) -> None:
        self._status = status

    def get_role_summary(self) -> str:
        return f"{self._full_name} · {self._specialty} ({self._status})"


class Nurse(MedicalStaff):
    """Represents nursing staff assigned to wards and departments."""

    def __init__(
        self,
        nurse_id: str,
        full_name: str,
        department_id: str,
        shift: str,
        status: str,
        assigned_ward: str,
    ) -> None:
        super().__init__(nurse_id, full_name, "", department_id)
        self._shift = shift
        self._status = status
        self._assigned_ward = assigned_ward

    def get_role_summary(self) -> str:
        return f"{self._full_name} · {self._assigned_ward} ({self._shift} Shift)"


class Department:
    """Encapsulates department capacity and load-level evaluation."""

    def __init__(
        self,
        department_id: str,
        name: str,
        floor: int,
        max_capacity: int,
        avg_consult_minutes: int,
        clinical_group: str,
    ) -> None:
        self.department_id = department_id
        self.name = name
        self.floor = floor
        self.max_capacity = max_capacity
        self.avg_consult_minutes = avg_consult_minutes
        self.clinical_group = clinical_group

    def evaluate_crowd_level(self, active_patients: int) -> str:
        ratio = active_patients / self.max_capacity if self.max_capacity else 1.0
        if ratio >= 0.80:
            return "High"
        if ratio >= 0.50:
            return "Moderate"
        return "Low"


class Appointment:
    """Represents a scheduled time-slot booking between patient and doctor."""

    def __init__(
        self,
        appointment_id: str,
        patient_id: str,
        doctor_id: str,
        department_id: str,
        appointment_date: str,
        time_slot: str,
        reason: str,
        status: str = "Scheduled",
    ) -> None:
        self.appointment_id = appointment_id
        self.patient_id = patient_id
        self.doctor_id = doctor_id
        self.department_id = department_id
        self.appointment_date = appointment_date
        self.time_slot = time_slot
        self.reason = reason
        self.status = status


class Admin(Person):
    """Hospital administrator account with encapsulated credential verification."""

    def __init__(self, admin_id: str, full_name: str, phone: str, passcode_hash: str) -> None:
        super().__init__(admin_id, full_name, phone)
        self.__passcode_hash = passcode_hash

    def verify_passcode_hash(self, candidate_hash: str) -> bool:
        return self.__passcode_hash == candidate_hash

    def get_role_summary(self) -> str:
        return f"Hospital Administrator: {self._full_name}"
