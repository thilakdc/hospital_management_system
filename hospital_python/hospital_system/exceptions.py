"""Custom exception hierarchy for the Smart Hospital Crowd Management System."""


class HospitalError(Exception):
    """Base exception for all hospital domain errors."""


class CapacityExceededError(HospitalError):
    """Raised when a department or ward exceeds its maximum patient capacity."""


class DoubleBookingError(HospitalError):
    """Raised when an appointment slot conflicts with an existing booking."""


class PatientNotFoundError(HospitalError):
    """Raised when a requested patient ID does not exist in the database."""


class InvalidTriageError(HospitalError):
    """Raised when an invalid priority or triage category is supplied."""


class ResourceUnavailableError(HospitalError):
    """Raised when no doctors, beds, or equipment are available for assignment."""


class AuthenticationError(HospitalError):
    """Raised when admin credentials fail validation."""
