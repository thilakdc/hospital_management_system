# Smart Hospital Crowd Management System (Python OOP + SQLite3)

Modular Python OOP implementation of a real-time Hospital Crowd Management, Priority Queuing, Emergency Triage, Appointment, Bed, and Staff Resource platform.

## Folder Structure

```text
hospital_python/
├── app.py                          # Streamlit operational dashboard
├── requirements.txt                # Python package dependencies
├── README.md                       # Architecture, schema & run guide
├── hospital_system/
│   ├── __init__.py                 # Package exports
│   ├── exceptions.py               # Custom domain exceptions
│   ├── database.py                 # SQLite3 connection & 11-table schema
│   ├── models.py                   # Person, Patient, EmergencyPatient, Doctor, Nurse, Department, Appointment, Admin
│   ├── managers.py                 # QueueManager (heapq), CrowdMonitor, BedManager, NotificationManager, ReportGenerator, Hospital
│   └── predictor.py                # Peak-hour demand forecasting & staff allocation advisor
└── tests/
    └── test_hospital.py            # Automated unittest suite
```

## OOP Concepts Implemented

- **Abstraction**: `Person(ABC)` with abstract method `get_role_summary()`.
- **Inheritance**: `Patient(Person)`, `EmergencyPatient(Patient)`, `MedicalStaff(Person)`, `Doctor(MedicalStaff)`, `Nurse(MedicalStaff)`.
- **Polymorphism & Method Overriding**: `EmergencyPatient.calculate_priority()` and `get_role_summary()` override `Patient`.
- **Encapsulation**: Protected/private attributes (`_medical_history`, `__passcode_hash`, `_db_path`) exposed via `@property` accessors and controlled mutators.
- **Exception Handling**: `CapacityExceededError`, `DoubleBookingError`, `PatientNotFoundError`, `InvalidTriageError`, `ResourceUnavailableError`, `AuthenticationError`.

## SQLite3 Database Tables (11 Tables)

1. `Patients`
2. `Doctors`
3. `Nurses`
4. `Departments`
5. `Appointments`
6. `QueueTokens`
7. `EmergencyRecords`
8. `Beds`
9. `StaffSchedules`
10. `PatientVisits`
11. `CrowdStatistics`

## Installation & Run Instructions

```bash
cd hospital_python
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Run automated OOP & SQLite unit tests
python3 -m unittest discover -s tests -v

# Launch the Streamlit Crowd Management Dashboard
export HOSPITAL_ADMIN_PASSCODE="your-secure-passcode"
streamlit run app.py
```
