"""Smart Hospital Crowd Management System OOP package exports."""

from .database import DatabaseManager
from .exceptions import (
    AuthenticationError,
    CapacityExceededError,
    DoubleBookingError,
    HospitalError,
    InvalidTriageError,
    PatientNotFoundError,
    ResourceUnavailableError,
)
from .managers import (
    BedManager,
    CrowdMonitor,
    Hospital,
    NotificationManager,
    QueueManager,
    ReportGenerator,
)
from .models import (
    Admin,
    Appointment,
    Department,
    Doctor,
    EmergencyPatient,
    MedicalStaff,
    Nurse,
    Patient,
    Person,
)
from .predictor import CrowdPredictor
from .ml_trainer import AppointmentCrowdModel, train_from_default_csv
from .clinical_trainer import MultiDatasetClinicalModel, train_clinical_models

__all__ = [
    "Admin",
    "Appointment",
    "AppointmentCrowdModel",
    "AuthenticationError",
    "BedManager",
    "CapacityExceededError",
    "CrowdMonitor",
    "CrowdPredictor",
    "DatabaseManager",
    "Department",
    "Doctor",
    "DoubleBookingError",
    "EmergencyPatient",
    "Hospital",
    "HospitalError",
    "InvalidTriageError",
    "MedicalStaff",
    "MultiDatasetClinicalModel",
    "NotificationManager",
    "Nurse",
    "Patient",
    "PatientNotFoundError",
    "Person",
    "QueueManager",
    "ReportGenerator",
    "ResourceUnavailableError",
    "train_clinical_models",
    "train_from_default_csv",
]
