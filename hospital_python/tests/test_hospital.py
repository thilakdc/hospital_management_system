"""Unit tests validating OOP principles, queue priority, double-booking guard, and SQLite persistence."""

import os
import tempfile
import unittest

from hospital_system import (
    AppointmentCrowdModel,
    CapacityExceededError,
    CrowdPredictor,
    DoubleBookingError,
    EmergencyPatient,
    Hospital,
    InvalidTriageError,
    Patient,
    Person,
)


class TestSmartHospitalSystem(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        self.tmp.close()
        self.hospital = Hospital(db_path=self.tmp.name)

    def tearDown(self) -> None:
        if os.path.exists(self.tmp.name):
            os.unlink(self.tmp.name)

    def test_abstraction_and_polymorphism(self) -> None:
        with self.assertRaises(TypeError):
            Person("P0", "Abstract", "000")  # type: ignore[abstract]

        normal = Patient("PAT-001", "Alice Rao", 30, "Female", "555-0190", "O+", "DEPT-GEN", "Normal")
        emg = EmergencyPatient(
            "PAT-002", "Robert Kim", 58, "Male", "555-0191", "A+", "DEPT-EMG", 5, "CODE-CARDIAC", "Chest pain"
        )
        self.assertEqual(normal.calculate_priority(), 3)
        self.assertEqual(emg.calculate_priority(), 1)
        self.assertIn("CRITICAL", emg.get_role_summary())

    def test_encapsulation_and_validation(self) -> None:
        with self.assertRaises(InvalidTriageError):
            Patient("PAT-BAD", "Invalid", 25, "Male", "555", "O+", "DEPT-GEN", "InvalidLevel")

        p = Patient("PAT-003", "Maya Lin", 41, "Female", "555-1234", "B+", "DEPT-GEN", "Urgent", "Asthma")
        p.append_medical_history("Allergic to penicillin")
        self.assertIn("Asthma", p.medical_history)
        self.assertIn("penicillin", p.medical_history)

    def test_emergency_priority_jumps_normal_queue(self) -> None:
        p_norm = Patient("PAT-100", "John Doe", 29, "Male", "555-1000", "O+", "DEPT-GEN", "Normal")
        p_emg = EmergencyPatient(
            "PAT-101", "Elena Cruz", 44, "Female", "555-1001", "AB-", "DEPT-GEN", 5, "CODE-STROKE", "Acute dizziness"
        )
        self.hospital.register_patient(p_norm)
        self.hospital.register_patient(p_emg)

        called = self.hospital.queue_manager.call_next_patient("DEPT-GEN")
        self.assertIsNotNone(called)
        self.assertEqual(called["patient_id"], "PAT-101")
        self.assertEqual(called["priority_label"], "Emergency")

    def test_double_booking_prevented(self) -> None:
        p1 = Patient("PAT-201", "Sam Patel", 33, "Male", "555-2001", "A+", "DEPT-CRD", "Normal")
        p2 = Patient("PAT-202", "Nora Diaz", 27, "Female", "555-2002", "B-", "DEPT-CRD", "Normal")
        self.hospital.register_patient(p1)
        self.hospital.register_patient(p2)

        appt_id = self.hospital.book_appointment("PAT-201", "DOC-202", "DEPT-CRD", "2026-12-15", "10:00", "Checkup")
        self.assertTrue(appt_id.startswith("APT-"))

        with self.assertRaises(DoubleBookingError):
            self.hospital.book_appointment("PAT-202", "DOC-202", "DEPT-CRD", "2026-12-15", "10:00", "Follow-up")

    def test_capacity_enforcement_and_predictor(self) -> None:
        with self.hospital.db.connection() as conn:
            conn.execute("UPDATE Departments SET max_capacity = 1 WHERE department_id = 'DEPT-ORT'")
        p1 = Patient("PAT-301", "Liam Shaw", 22, "Male", "555-3001", "O-", "DEPT-ORT", "Normal")
        p2 = Patient("PAT-302", "Ava Scott", 24, "Female", "555-3002", "A+", "DEPT-ORT", "Normal")
        self.hospital.register_patient(p1, enforce_capacity=True)
        with self.assertRaises(CapacityExceededError):
            self.hospital.register_patient(p2, enforce_capacity=True)

        predictor = CrowdPredictor(self.hospital.db)
        forecast = predictor.predict_hourly_demand()
        self.assertGreater(len(forecast), 0)

    def test_csv_model_training(self) -> None:
        csv_path = os.path.abspath(
            os.path.join(os.path.dirname(__file__), "..", "..", "public", "assets", "aistudio", "appointments_f622eab3.csv")
        )
        trainer = AppointmentCrowdModel(csv_path)
        artifact = trainer.train()
        self.assertEqual(artifact["total_records"], 200)
        self.assertGreater(len(artifact["weights"]), 5)
        self.assertGreater(len(artifact["hourly_distribution"]), 5)

    def test_multi_dataset_clinical_model_training(self) -> None:
        from hospital_system import MultiDatasetClinicalModel

        assets_dir = os.path.abspath(
            os.path.join(os.path.dirname(__file__), "..", "..", "public", "assets", "aistudio")
        )
        trainer = MultiDatasetClinicalModel(assets_dir)
        artifact = trainer.train_all()
        self.assertEqual(artifact["datasets_trained"], 8)
        self.assertEqual(artifact["disease_symptom_profiles"]["deduplicated_records"], 300)
        self.assertEqual(artifact["total_unique_clinical_records"], 366996)
        self.assertGreaterEqual(artifact["disease_symptom_profiles"]["unique_diseases"], 100)
        self.assertEqual(artifact["mental_health_triage"]["total_records"], 500)
        self.assertEqual(artifact["eye_cancer_oncology"]["total_records"], 5000)
        self.assertEqual(artifact["appointment_crowd"]["total_records"], 200)
        self.assertEqual(artifact["cancer_diagnostics"]["total_records"], 569)
        self.assertEqual(artifact["brain_stroke_risk"]["total_records"], 4981)
        self.assertEqual(artifact["diabetes_clinical"]["total_records"], 101766)
        self.assertEqual(artifact["heart_disease_indicators"]["total_records"], 253680)


if __name__ == "__main__":
    unittest.main()
