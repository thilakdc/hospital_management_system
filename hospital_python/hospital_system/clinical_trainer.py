"""Multi-dataset OOP clinical training pipeline ingesting symptom, mental health, eye oncology, and appointment CSV datasets."""

from abc import ABC, abstractmethod
import csv
from collections import Counter, defaultdict
from datetime import datetime
import hashlib
import json
import math
import os
from typing import Any, Dict, List, Optional, Sequence, Tuple

try:
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import accuracy_score
    HAS_SKLEARN = True
except ImportError:
    HAS_SKLEARN = False


CRITICAL_DISEASE_KEYWORDS = (
    "myocardial infarction",
    "stroke",
    "sepsis",
    "pneumothorax",
    "ebola",
    "rabies",
    "tetanus",
    "cholera",
    "appendicitis",
    "pneumonia",
    "brain tumor",
    "pancreatic cancer",
    "lung cancer",
    "liver cancer",
    "esophageal cancer",
    "cholecystitis",
    "tuberculosis",
    "meningitis",
)

CARDIO_KEYWORDS = (
    "myocardial",
    "heart",
    "coronary",
    "hypertension",
    "hypertensive",
    "atherosclerosis",
    "marfan",
)

ORTHO_KEYWORDS = (
    "arthritis",
    "osteoporosis",
    "osteomyelitis",
    "scoliosis",
    "spina bifida",
    "muscular dystrophy",
    "fibromyalgia",
    "gout",
)

PEDIATRIC_KEYWORDS = (
    "autism",
    "cerebral palsy",
    "chickenpox",
    "down syndrome",
    "measles",
    "mumps",
    "polio",
    "prader-willi",
    "rubella",
    "turner syndrome",
    "williams syndrome",
    "tourette",
)

MENTAL_DISEASE_KEYWORDS = (
    "anxiety",
    "bipolar",
    "depression",
    "eating disorders",
    "obsessive-compulsive",
    "schizophrenia",
)

FAST_TRACK_KEYWORDS = (
    "acne",
    "allergic rhinitis",
    "common cold",
    "conjunctivitis",
    "eczema",
    "otitis media",
    "psoriasis",
    "sinusitis",
    "tonsillitis",
    "urinary tract infection",
)


def _sigmoid(z: float) -> float:
    if z >= 0:
        return 1.0 / (1.0 + math.exp(-min(z, 30.0)))
    ez = math.exp(max(z, -30.0))
    return ez / (1.0 + ez)


def _train_binary_logistic(
    X: List[List[float]],
    y: List[int],
    lr: float = 0.25,
    epochs: int = 500,
    l2: float = 0.02,
) -> Tuple[List[float], str, float]:
    if not X or len(set(y)) < 2:
        return [0.0] * (len(X[0]) if X else 1), "Empirical Baseline", 0.5

    if HAS_SKLEARN:
        clf = LogisticRegression(C=1.5, max_iter=500)
        clf.fit(X, y)
        weights = [float(clf.intercept_[0])] + [float(w) for w in clf.coef_[0]]
        preds = [int(p) for p in clf.predict(X)]
        acc = float(accuracy_score(y, preds))
        return weights, "scikit-learn LogisticRegression", round(acc * 100.0, 1)

    n_feat = len(X[0])
    weights = [0.0] * (n_feat + 1)
    n = max(1, len(X))
    for _ in range(epochs):
        grads = [0.0] * (n_feat + 1)
        for xi, yi in zip(X, y):
            z = weights[0] + sum(w * v for w, v in zip(weights[1:], xi))
            err = _sigmoid(z) - yi
            grads[0] += err
            for j in range(n_feat):
                grads[j + 1] += err * xi[j]
        weights[0] -= lr * (grads[0] / n)
        for j in range(n_feat):
            weights[j + 1] -= lr * ((grads[j + 1] / n) + l2 * weights[j + 1])

    correct = 0
    for xi, yi in zip(X, y):
        z = weights[0] + sum(w * v for w, v in zip(weights[1:], xi))
        pred = 1 if _sigmoid(z) >= 0.5 else 0
        if pred == yi:
            correct += 1
    return [round(w, 5) for w in weights], "Python L2 LogisticRegression", round((correct / n) * 100.0, 1)


def _train_binary_logistic_minibatch(
    X: List[List[float]],
    y: List[int],
    lr: float = 0.28,
    epochs: int = 8,
    batch_size: int = 512,
    l2: float = 0.005,
) -> Tuple[List[float], str, float]:
    """Fast deterministic mini-batch L2 logistic regression for large clinical datasets (100k+ rows)."""
    if not X or len(set(y)) < 2:
        return [0.0] * (len(X[0]) + 1 if X else 1), "Empirical Baseline", 0.5

    if HAS_SKLEARN:
        clf = LogisticRegression(C=1.5, max_iter=300)
        clf.fit(X, y)
        weights = [float(clf.intercept_[0])] + [float(w) for w in clf.coef_[0]]
        preds = [int(p) for p in clf.predict(X)]
        acc = float(accuracy_score(y, preds))
        return weights, "scikit-learn LogisticRegression", round(acc * 100.0, 1)

    n = len(X)
    n_feat = len(X[0])
    weights = [0.0] * (n_feat + 1)
    exp = math.exp

    for _ in range(epochs):
        for start in range(0, n, batch_size):
            end = min(n, start + batch_size)
            bs = end - start
            grads = [0.0] * (n_feat + 1)
            for idx in range(start, end):
                xi = X[idx]
                z = weights[0]
                for j in range(n_feat):
                    z += weights[j + 1] * xi[j]
                if z >= 0:
                    pred = 1.0 / (1.0 + exp(-min(z, 30.0)))
                else:
                    ez = exp(max(z, -30.0))
                    pred = ez / (1.0 + ez)
                err = pred - y[idx]
                grads[0] += err
                for j in range(n_feat):
                    grads[j + 1] += err * xi[j]
            weights[0] -= lr * (grads[0] / bs)
            for j in range(n_feat):
                weights[j + 1] -= lr * ((grads[j + 1] / bs) + l2 * weights[j + 1])

    correct = 0
    for idx in range(n):
        xi = X[idx]
        z = weights[0]
        for j in range(n_feat):
            z += weights[j + 1] * xi[j]
        if (z >= 0.0 and y[idx] == 1) or (z < 0.0 and y[idx] == 0):
            correct += 1

    return [round(w, 5) for w in weights], "Python MiniBatch L2 LogisticRegression", round((correct / n) * 100.0, 1)


def _infer_department_for_disease(disease: str, difficulty_breathing_rate: float) -> str:
    d = disease.lower()
    if any(k in d for k in CARDIO_KEYWORDS):
        return "DEPT-CRD"
    if any(k in d for k in CRITICAL_DISEASE_KEYWORDS) or difficulty_breathing_rate >= 0.75:
        return "DEPT-EMG"
    if any(k in d for k in PEDIATRIC_KEYWORDS):
        return "DEPT-PED"
    if any(k in d for k in ORTHO_KEYWORDS):
        return "DEPT-ORT"
    if any(k in d for k in FAST_TRACK_KEYWORDS):
        return "DEPT-FTK"
    return "DEPT-GEN"


def _infer_urgency_for_disease(disease: str, positive_rate: float, difficulty_breathing_rate: float) -> str:
    d = disease.lower()
    if any(k in d for k in CRITICAL_DISEASE_KEYWORDS):
        return "Urgent Emergency"
    if difficulty_breathing_rate >= 0.65 and positive_rate >= 0.55:
        return "Urgent Emergency"
    if any(k in d for k in FAST_TRACK_KEYWORDS) and positive_rate < 0.6:
        return "Routine"
    if positive_rate >= 0.55 or difficulty_breathing_rate >= 0.35 or any(k in d for k in CARDIO_KEYWORDS):
        return "Prompt"
    return "Routine"


class BaseDatasetIngestor(ABC):
    """Abstract base class defining the dataset ingestion and training contract."""

    def __init__(self, file_paths: Sequence[str], dataset_key: str) -> None:
        self._file_paths = [p for p in file_paths if os.path.exists(p)]
        self._dataset_key = dataset_key

    @property
    def dataset_key(self) -> str:
        return self._dataset_key

    @abstractmethod
    def load_and_summarize(self) -> Dict[str, Any]:
        """Reads CSV records, trains dataset-specific structures, and returns JSON-serializable summary."""


class DiseaseSymptomDatasetIngestor(BaseDatasetIngestor):
    """Ingests & deduplicates general Disease Symptom + Patient Profile CSV datasets."""

    def load_and_summarize(self) -> Dict[str, Any]:
        seen_hashes = set()
        raw_files: List[Dict[str, Any]] = []
        rows: List[Dict[str, Any]] = []

        for path in self._file_paths:
            file_count = 0
            with open(path, mode="r", encoding="utf-8") as fh:
                reader = csv.DictReader(fh)
                for row in reader:
                    disease = (row.get("Disease") or "").strip()
                    if not disease:
                        continue
                    file_count += 1
                    canonical = "|".join(
                        [
                            disease,
                            (row.get("Fever") or "").strip(),
                            (row.get("Cough") or "").strip(),
                            (row.get("Fatigue") or "").strip(),
                            (row.get("Difficulty Breathing") or "").strip(),
                            (row.get("Age") or "").strip(),
                            (row.get("Gender") or "").strip(),
                            (row.get("Blood Pressure") or "").strip(),
                            (row.get("Cholesterol Level") or "").strip(),
                            (row.get("Outcome Variable") or "").strip(),
                        ]
                    )
                    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
                    if digest in seen_hashes:
                        continue
                    seen_hashes.add(digest)
                    age_val = int(float((row.get("Age") or "35").strip() or 35))
                    rows.append(
                        {
                            "disease": disease,
                            "fever": (row.get("Fever") or "No").strip().lower() == "yes",
                            "cough": (row.get("Cough") or "No").strip().lower() == "yes",
                            "fatigue": (row.get("Fatigue") or "No").strip().lower() == "yes",
                            "difficulty_breathing": (row.get("Difficulty Breathing") or "No").strip().lower() == "yes",
                            "age": age_val,
                            "gender": (row.get("Gender") or "Other").strip(),
                            "blood_pressure": (row.get("Blood Pressure") or "Normal").strip(),
                            "cholesterol": (row.get("Cholesterol Level") or "Normal").strip(),
                            "positive": (row.get("Outcome Variable") or "Negative").strip().lower() == "positive",
                        }
                    )
            raw_files.append({"file": os.path.basename(path), "rows": file_count})

        # Train binary logistic risk classifier for Outcome Variable (Positive vs Negative)
        X: List[List[float]] = []
        y: List[int] = []
        for r in rows:
            X.append(
                [
                    1.0 if r["fever"] else 0.0,
                    1.0 if r["cough"] else 0.0,
                    1.0 if r["fatigue"] else 0.0,
                    1.0 if r["difficulty_breathing"] else 0.0,
                    (r["age"] - 42.0) / 18.0,
                    1.0 if r["blood_pressure"] == "High" else 0.0,
                    1.0 if r["blood_pressure"] == "Low" else 0.0,
                    1.0 if r["cholesterol"] == "High" else 0.0,
                ]
            )
            y.append(1 if r["positive"] else 0)

        risk_weights, risk_engine, risk_acc = _train_binary_logistic(X, y)

        # Build calibrated Naive Bayes conditional likelihoods per disease
        grouped: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in rows:
            grouped[r["disease"]].append(r)

        diseases_summary: List[Dict[str, Any]] = []
        for disease_name in sorted(grouped.keys()):
            d_rows = grouped[disease_name]
            n = len(d_rows)
            pos_n = sum(1 for r in d_rows if r["positive"])
            fever_n = sum(1 for r in d_rows if r["fever"])
            cough_n = sum(1 for r in d_rows if r["cough"])
            fatigue_n = sum(1 for r in d_rows if r["fatigue"])
            breath_n = sum(1 for r in d_rows if r["difficulty_breathing"])
            bp_high_n = sum(1 for r in d_rows if r["blood_pressure"] == "High")
            bp_low_n = sum(1 for r in d_rows if r["blood_pressure"] == "Low")
            chol_high_n = sum(1 for r in d_rows if r["cholesterol"] == "High")
            avg_age = round(sum(r["age"] for r in d_rows) / max(1, n), 1)

            pos_rate = pos_n / max(1, n)
            breath_rate = breath_n / max(1, n)
            dept_id = _infer_department_for_disease(disease_name, breath_rate)
            urgency = _infer_urgency_for_disease(disease_name, pos_rate, breath_rate)

            diseases_summary.append(
                {
                    "disease": disease_name,
                    "sample_count": n,
                    "positive_rate": round(pos_rate, 3),
                    "avg_age": avg_age,
                    "department_id": dept_id,
                    "urgency_hint": urgency,
                    "symptom_probs": {
                        # Laplace-smoothed P(symptom=Yes | disease)
                        "fever": round((fever_n + 0.5) / (n + 1.0), 3),
                        "cough": round((cough_n + 0.5) / (n + 1.0), 3),
                        "fatigue": round((fatigue_n + 0.5) / (n + 1.0), 3),
                        "difficulty_breathing": round((breath_n + 0.5) / (n + 1.0), 3),
                        "bp_high": round((bp_high_n + 0.5) / (n + 1.0), 3),
                        "bp_low": round((bp_low_n + 0.5) / (n + 1.0), 3),
                        "cholesterol_high": round((chol_high_n + 0.5) / (n + 1.0), 3),
                    },
                }
            )

        return {
            "source_files": raw_files,
            "deduplicated_records": len(rows),
            "unique_diseases": len(diseases_summary),
            "outcome_positive_count": sum(y),
            "risk_classifier": {
                "engine": risk_engine,
                "training_accuracy_pct": risk_acc,
                "features": [
                    "Bias",
                    "Fever",
                    "Cough",
                    "Fatigue",
                    "Difficulty Breathing",
                    "Age (Standardized)",
                    "Blood Pressure High",
                    "Blood Pressure Low",
                    "Cholesterol High",
                ],
                "weights": risk_weights,
            },
            "diseases": diseases_summary,
        }


class MentalHealthDatasetIngestor(BaseDatasetIngestor):
    """Ingests Mental Health Diagnosis & Treatment CSV for crisis & stress triage."""

    def load_and_summarize(self) -> Dict[str, Any]:
        rows: List[Dict[str, Any]] = []
        for path in self._file_paths:
            with open(path, mode="r", encoding="utf-8") as fh:
                reader = csv.DictReader(fh)
                for row in reader:
                    diag = (row.get("Diagnosis") or "").strip()
                    if not diag:
                        continue
                    rows.append(
                        {
                            "age": int(float((row.get("Age") or "35").strip() or 35)),
                            "diagnosis": diag,
                            "severity": float((row.get("Symptom Severity (1-10)") or "5").strip() or 5),
                            "mood": float((row.get("Mood Score (1-10)") or "5").strip() or 5),
                            "sleep": float((row.get("Sleep Quality (1-10)") or "5").strip() or 5),
                            "stress": float((row.get("Stress Level (1-10)") or "5").strip() or 5),
                            "medication": (row.get("Medication") or "").strip(),
                            "therapy": (row.get("Therapy Type") or "").strip(),
                            "outcome": (row.get("Outcome") or "").strip(),
                            "emotional_state": (row.get("AI-Detected Emotional State") or "").strip(),
                            "adherence": float((row.get("Adherence to Treatment (%)") or "75").strip() or 75),
                        }
                    )

        # Train severe symptom triage classifier (severity >= 8 or stress >= 8)
        X: List[List[float]] = []
        y: List[int] = []
        for r in rows:
            X.append(
                [
                    (r["severity"] - 5.5) / 2.5,
                    (r["stress"] - 5.5) / 2.5,
                    (5.5 - r["mood"]) / 2.5,
                    (5.5 - r["sleep"]) / 2.5,
                ]
            )
            y.append(1 if (r["severity"] >= 8 or r["stress"] >= 8) else 0)

        crisis_weights, crisis_engine, crisis_acc = _train_binary_logistic(X, y)

        grouped: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in rows:
            grouped[r["diagnosis"]].append(r)

        diagnoses: List[Dict[str, Any]] = []
        for diag_name in sorted(grouped.keys()):
            d_rows = grouped[diag_name]
            n = len(d_rows)
            therapies = Counter(r["therapy"] for r in d_rows if r["therapy"])
            meds = Counter(r["medication"] for r in d_rows if r["medication"])
            emotions = Counter(r["emotional_state"] for r in d_rows if r["emotional_state"])
            improved_n = sum(1 for r in d_rows if r["outcome"].lower() == "improved")
            high_sev_n = sum(1 for r in d_rows if r["severity"] >= 8 or r["stress"] >= 8)
            diagnoses.append(
                {
                    "diagnosis": diag_name,
                    "sample_count": n,
                    "avg_symptom_severity": round(sum(r["severity"] for r in d_rows) / n, 2),
                    "avg_stress_level": round(sum(r["stress"] for r in d_rows) / n, 2),
                    "avg_mood_score": round(sum(r["mood"] for r in d_rows) / n, 2),
                    "avg_sleep_quality": round(sum(r["sleep"] for r in d_rows) / n, 2),
                    "high_severity_share_pct": round((high_sev_n / n) * 100.0, 1),
                    "improved_outcome_pct": round((improved_n / n) * 100.0, 1),
                    "top_therapies": [k for k, _ in therapies.most_common(3)],
                    "top_medications": [k for k, _ in meds.most_common(3)],
                    "common_emotional_states": [k for k, _ in emotions.most_common(4)],
                    "department_id": "DEPT-GEN",
                }
            )

        return {
            "source_files": [os.path.basename(p) for p in self._file_paths],
            "total_records": len(rows),
            "severity_classifier": {
                "engine": crisis_engine,
                "training_accuracy_pct": crisis_acc,
                "features": ["Bias", "Symptom Severity", "Stress Level", "Low Mood", "Poor Sleep"],
                "weights": crisis_weights,
            },
            "diagnoses": diagnoses,
        }


class EyeCancerDatasetIngestor(BaseDatasetIngestor):
    """Ingests Eye Cancer Clinical Patients dataset for ocular oncology triage & staging."""

    def load_and_summarize(self) -> Dict[str, Any]:
        rows: List[Dict[str, Any]] = []
        for path in self._file_paths:
            with open(path, mode="r", encoding="utf-8") as fh:
                reader = csv.DictReader(fh)
                for row in reader:
                    ctype = (row.get("Cancer_Type") or "").strip()
                    if not ctype:
                        continue
                    rows.append(
                        {
                            "age": int(float((row.get("Age") or "45").strip() or 45)),
                            "cancer_type": ctype,
                            "laterality": (row.get("Laterality") or "Left").strip(),
                            "stage": (row.get("Stage_at_Diagnosis") or "Stage I").strip(),
                            "treatment": (row.get("Treatment_Type") or "Surgery").strip(),
                            "outcome": (row.get("Outcome_Status") or "Active").strip(),
                            "survival_months": float((row.get("Survival_Time_Months") or "24").strip() or 24),
                            "genetic_markers": (row.get("Genetic_Markers") or "None").strip(),
                            "family_history": (row.get("Family_History") or "False").strip().lower() == "true",
                        }
                    )

        stage_map = {"Stage I": 1.0, "Stage II": 2.0, "Stage III": 3.0, "Stage IV": 4.0}
        X: List[List[float]] = []
        y: List[int] = []
        for r in rows:
            st = stage_map.get(r["stage"], 2.0)
            X.append(
                [
                    (st - 2.5) / 1.1,
                    1.0 if r["laterality"] == "Bilateral" else 0.0,
                    1.0 if r["genetic_markers"] != "None" else 0.0,
                    1.0 if r["family_history"] else 0.0,
                    (r["age"] - 45.0) / 22.0,
                ]
            )
            y.append(1 if st >= 3.0 or r["laterality"] == "Bilateral" else 0)

        stage_weights, stage_engine, stage_acc = _train_binary_logistic(X, y)

        grouped: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in rows:
            grouped[r["cancer_type"]].append(r)

        cancers: List[Dict[str, Any]] = []
        for ctype in sorted(grouped.keys()):
            c_rows = grouped[ctype]
            n = len(c_rows)
            stages = Counter(r["stage"] for r in c_rows)
            treatments = Counter(r["treatment"] for r in c_rows)
            outcomes = Counter(r["outcome"] for r in c_rows)
            genetic_n = sum(1 for r in c_rows if r["genetic_markers"] != "None")
            fam_n = sum(1 for r in c_rows if r["family_history"])
            bilateral_n = sum(1 for r in c_rows if r["laterality"] == "Bilateral")
            avg_age = round(sum(r["age"] for r in c_rows) / n, 1)
            avg_surv = round(sum(r["survival_months"] for r in c_rows) / n, 1)
            cancers.append(
                {
                    "cancer_type": ctype,
                    "sample_count": n,
                    "avg_age": avg_age,
                    "avg_survival_months": avg_surv,
                    "bilateral_pct": round((bilateral_n / n) * 100.0, 1),
                    "genetic_marker_pct": round((genetic_n / n) * 100.0, 1),
                    "family_history_pct": round((fam_n / n) * 100.0, 1),
                    "stage_distribution": dict(stages),
                    "top_treatments": [k for k, _ in treatments.most_common(3)],
                    "outcome_distribution": dict(outcomes),
                    "recommended_department_id": "DEPT-PED" if ctype == "Retinoblastoma" and avg_age < 30 else "DEPT-GEN",
                }
            )

        return {
            "source_files": [os.path.basename(p) for p in self._file_paths],
            "total_records": len(rows),
            "staging_urgency_classifier": {
                "engine": stage_engine,
                "training_accuracy_pct": stage_acc,
                "features": ["Bias", "Stage (I-IV)", "Bilateral", "Genetic Markers", "Family History", "Age"],
                "weights": stage_weights,
            },
            "cancer_types": cancers,
        }


class AppointmentCrowdDatasetIngestor(BaseDatasetIngestor):
    """Ingests hospital appointments CSV for crowd-aware slot recommendation."""

    def load_and_summarize(self) -> Dict[str, Any]:
        rows: List[Dict[str, Any]] = []
        for path in self._file_paths:
            with open(path, mode="r", encoding="utf-8") as fh:
                for row in csv.DictReader(fh):
                    if row.get("appointment_id"):
                        rows.append(row)
        hour_counts: Counter[str] = Counter()
        for r in rows:
            tm = (r.get("appointment_time") or "12:00").strip()
            hr = tm.split(":")[0].zfill(2) + ":00"
            hour_counts[hr] += 1
        sorted_hours = sorted(hour_counts.items(), key=lambda x: x[1])
        return {
            "source_files": [os.path.basename(p) for p in self._file_paths],
            "total_records": len(rows),
            "quietest_hours": [h for h, _ in sorted_hours[:3]],
            "peak_hours": [h for h, _ in sorted_hours[-3:][::-1]],
        }


class CancerMorphologyDatasetIngestor(BaseDatasetIngestor):
    """Ingests Cancer_Data diagnostic dataset (Benign vs Malignant tumor biopsy profiles)."""

    FEATURES = [
        "radius_mean",
        "texture_mean",
        "perimeter_mean",
        "area_mean",
        "smoothness_mean",
        "compactness_mean",
        "concavity_mean",
        "concave points_mean",
    ]

    def load_and_summarize(self) -> Dict[str, Any]:
        rows: List[Dict[str, Any]] = []
        for path in self._file_paths:
            with open(path, mode="r", encoding="utf-8-sig") as fh:
                for row in csv.DictReader(fh):
                    diag = (row.get("diagnosis") or "").strip().upper()
                    if diag not in ("M", "B"):
                        continue
                    vals = {}
                    for col in self.FEATURES:
                        try:
                            vals[col] = float((row.get(col) or "0").strip() or 0)
                        except ValueError:
                            vals[col] = 0.0
                    rows.append({"diagnosis": diag, "vals": vals})

        n = max(1, len(rows))
        means = {col: sum(r["vals"][col] for r in rows) / n for col in self.FEATURES}
        stds = {
            col: max(
                1e-6,
                (sum((r["vals"][col] - means[col]) ** 2 for r in rows) / n) ** 0.5,
            )
            for col in self.FEATURES
        }

        X: List[List[float]] = []
        y: List[int] = []
        for r in rows:
            X.append([(r["vals"][col] - means[col]) / stds[col] for col in self.FEATURES])
            y.append(1 if r["diagnosis"] == "M" else 0)

        weights, engine, acc = _train_binary_logistic(X, y)
        malignant_rows = [r for r in rows if r["diagnosis"] == "M"]
        benign_rows = [r for r in rows if r["diagnosis"] == "B"]

        return {
            "source_files": [os.path.basename(p) for p in self._file_paths],
            "total_records": len(rows),
            "malignant_count": len(malignant_rows),
            "benign_count": len(benign_rows),
            "malignant_pct": round((len(malignant_rows) / n) * 100.0, 1),
            "malignant_profile_means": {
                col: round(sum(r["vals"][col] for r in malignant_rows) / max(1, len(malignant_rows)), 3)
                for col in self.FEATURES
            },
            "benign_profile_means": {
                col: round(sum(r["vals"][col] for r in benign_rows) / max(1, len(benign_rows)), 3)
                for col in self.FEATURES
            },
            "malignancy_classifier": {
                "engine": engine,
                "training_accuracy_pct": acc,
                "features": ["Bias"] + self.FEATURES,
                "feature_means": {col: round(means[col], 4) for col in self.FEATURES},
                "feature_stds": {col: round(stds[col], 4) for col in self.FEATURES},
                "weights": weights,
            },
        }


class BrainStrokeDatasetIngestor(BaseDatasetIngestor):
    """Ingests brain_stroke clinical dataset for cerebrovascular & neurological risk triage."""

    def load_and_summarize(self) -> Dict[str, Any]:
        rows: List[Dict[str, Any]] = []
        for path in self._file_paths:
            with open(path, mode="r", encoding="utf-8-sig") as fh:
                for row in csv.DictReader(fh):
                    try:
                        age = float((row.get("age") or "40").strip() or 40)
                        htn = int(float((row.get("hypertension") or "0").strip() or 0))
                        hd = int(float((row.get("heart_disease") or "0").strip() or 0))
                        glu = float((row.get("avg_glucose_level") or "100").strip() or 100)
                        bmi_raw = (row.get("bmi") or "27").strip()
                        bmi = 27.0 if bmi_raw in ("", "N/A", "nan") else float(bmi_raw)
                        smoke = (row.get("smoking_status") or "never smoked").strip().lower()
                        stroke = int(float((row.get("stroke") or "0").strip() or 0))
                    except ValueError:
                        continue
                    rows.append(
                        {
                            "age": age,
                            "hypertension": 1 if htn else 0,
                            "heart_disease": 1 if hd else 0,
                            "avg_glucose_level": glu,
                            "bmi": bmi,
                            "ever_smoked": 1 if ("smok" in smoke and "never" not in smoke) else 0,
                            "stroke": 1 if stroke else 0,
                        }
                    )

        n = max(1, len(rows))
        X: List[List[float]] = []
        y: List[int] = []
        for r in rows:
            X.append(
                [
                    (r["age"] - 43.0) / 22.0,
                    float(r["hypertension"]),
                    float(r["heart_disease"]),
                    (r["avg_glucose_level"] - 106.0) / 45.0,
                    (r["bmi"] - 28.5) / 7.5,
                    float(r["ever_smoked"]),
                ]
            )
            y.append(r["stroke"])

        weights, engine, acc = _train_binary_logistic(X, y)

        def rate(subset: List[Dict[str, Any]]) -> float:
            return round((sum(r["stroke"] for r in subset) / max(1, len(subset))) * 100.0, 2)

        return {
            "source_files": [os.path.basename(p) for p in self._file_paths],
            "total_records": len(rows),
            "stroke_positive_count": sum(y),
            "overall_stroke_pct": rate(rows),
            "hypertension_stroke_pct": rate([r for r in rows if r["hypertension"] == 1]),
            "heart_disease_stroke_pct": rate([r for r in rows if r["heart_disease"] == 1]),
            "high_glucose_stroke_pct": rate([r for r in rows if r["avg_glucose_level"] >= 140.0]),
            "senior_60_plus_stroke_pct": rate([r for r in rows if r["age"] >= 60.0]),
            "stroke_classifier": {
                "engine": engine,
                "training_accuracy_pct": acc,
                "features": [
                    "Bias",
                    "Age (Standardized)",
                    "Hypertension",
                    "Heart Disease",
                    "Avg Glucose Level (Standardized)",
                    "BMI (Standardized)",
                    "Smoking History",
                ],
                "weights": weights,
            },
        }


class DiabetesReadmissionDatasetIngestor(BaseDatasetIngestor):
    """Ingests hospital diabetes clinical encounter dataset (101k+ encounters)."""

    AGE_MIDPOINTS = {
        "[0-10)": 5.0,
        "[10-20)": 15.0,
        "[20-30)": 25.0,
        "[30-40)": 35.0,
        "[40-50)": 45.0,
        "[50-60)": 55.0,
        "[60-70)": 65.0,
        "[70-80)": 75.0,
        "[80-90)": 85.0,
        "[90-100)": 95.0,
    }

    def load_and_summarize(self) -> Dict[str, Any]:
        total = 0
        early_readmit = 0
        any_readmit = 0
        a1c_high_total = 0
        a1c_high_readmit = 0
        glu_high_total = 0
        glu_high_readmit = 0
        insulin_total = 0
        insulin_readmit = 0
        emg_visit_total = 0
        emg_visit_readmit = 0
        specialty_counts: Counter[str] = Counter()

        X_sample: List[List[float]] = []
        y_sample: List[int] = []

        for path in self._file_paths:
            with open(path, mode="r", encoding="utf-8-sig") as fh:
                for idx, row in enumerate(csv.DictReader(fh)):
                    readmitted = (row.get("readmitted") or "").strip()
                    if not readmitted:
                        continue
                    total += 1
                    is_early = 1 if readmitted == "<30" else 0
                    is_any = 1 if readmitted in ("<30", ">30") else 0
                    early_readmit += is_early
                    any_readmit += is_any

                    age_val = self.AGE_MIDPOINTS.get((row.get("age") or "").strip(), 60.0)
                    time_hosp = float((row.get("time_in_hospital") or "4").strip() or 4)
                    num_meds = float((row.get("num_medications") or "15").strip() or 15)
                    num_emg = float((row.get("number_emergency") or "0").strip() or 0)
                    num_inp = float((row.get("number_inpatient") or "0").strip() or 0)
                    a1c = (row.get("A1Cresult") or "None").strip()
                    glu = (row.get("max_glu_serum") or "None").strip()
                    insulin = (row.get("insulin") or "No").strip()
                    spec = (row.get("medical_specialty") or "?").strip()
                    if spec and spec != "?":
                        specialty_counts[spec] += 1

                    high_a1c = 1 if a1c in (">7", ">8") else 0
                    high_glu = 1 if glu in (">200", ">300") else 0
                    on_insulin = 1 if insulin != "No" else 0

                    if high_a1c:
                        a1c_high_total += 1
                        a1c_high_readmit += is_any
                    if high_glu:
                        glu_high_total += 1
                        glu_high_readmit += is_any
                    if on_insulin:
                        insulin_total += 1
                        insulin_readmit += is_any
                    if num_emg > 0:
                        emg_visit_total += 1
                        emg_visit_readmit += is_any

                    # Deterministic 1-in-4 stratified subset for ultra-fast mini-batch GD (25k+ rows)
                    if idx % 4 == 0:
                        X_sample.append(
                            [
                                (age_val - 60.0) / 16.0,
                                (time_hosp - 4.4) / 3.0,
                                (num_meds - 16.0) / 8.0,
                                min(3.0, num_emg),
                                min(3.0, num_inp),
                                float(high_a1c),
                                float(high_glu),
                                float(on_insulin),
                            ]
                        )
                        y_sample.append(is_any)

        weights, engine, acc = _train_binary_logistic_minibatch(X_sample, y_sample, epochs=6)
        n = max(1, total)

        return {
            "source_files": [os.path.basename(p) for p in self._file_paths],
            "total_records": total,
            "early_readmission_30d_pct": round((early_readmit / n) * 100.0, 1),
            "any_readmission_pct": round((any_readmit / n) * 100.0, 1),
            "high_a1c_readmission_pct": round((a1c_high_readmit / max(1, a1c_high_total)) * 100.0, 1),
            "high_glucose_readmission_pct": round((glu_high_readmit / max(1, glu_high_total)) * 100.0, 1),
            "insulin_therapy_readmission_pct": round((insulin_readmit / max(1, insulin_total)) * 100.0, 1),
            "prior_emergency_readmission_pct": round((emg_visit_readmit / max(1, emg_visit_total)) * 100.0, 1),
            "top_specialties": [k for k, _ in specialty_counts.most_common(5)],
            "readmission_classifier": {
                "engine": engine,
                "training_accuracy_pct": acc,
                "training_sample_rows": len(X_sample),
                "features": [
                    "Bias",
                    "Age",
                    "Time in Hospital",
                    "Medication Count",
                    "Prior Emergency Visits",
                    "Prior Inpatient Visits",
                    "High A1C (>7)",
                    "High Serum Glucose (>200)",
                    "On Insulin",
                ],
                "weights": weights,
            },
        }


class HeartDiseaseDatasetIngestor(BaseDatasetIngestor):
    """Ingests BRFSS heart disease health indicators dataset (253k+ patient profiles)."""

    def load_and_summarize(self) -> Dict[str, Any]:
        total = 0
        hd_total = 0
        high_bp_n = 0
        high_bp_hd = 0
        high_chol_n = 0
        high_chol_hd = 0
        both_bp_chol_n = 0
        both_bp_chol_hd = 0
        diabetes_n = 0
        diabetes_hd = 0
        stroke_n = 0
        stroke_hd = 0

        X_sample: List[List[float]] = []
        y_sample: List[int] = []

        for path in self._file_paths:
            with open(path, mode="r", encoding="utf-8-sig") as fh:
                for idx, row in enumerate(csv.DictReader(fh)):
                    hd_raw = row.get("HeartDiseaseorAttack")
                    if hd_raw is None:
                        continue
                    total += 1
                    hd = 1 if float(hd_raw) >= 0.5 else 0
                    high_bp = 1 if float(row.get("HighBP") or 0) >= 0.5 else 0
                    high_chol = 1 if float(row.get("HighChol") or 0) >= 0.5 else 0
                    bmi = float(row.get("BMI") or 28.0)
                    smoker = 1 if float(row.get("Smoker") or 0) >= 0.5 else 0
                    stroke = 1 if float(row.get("Stroke") or 0) >= 0.5 else 0
                    diabetes = 1 if float(row.get("Diabetes") or 0) >= 0.5 else 0
                    phys_act = 1 if float(row.get("PhysActivity") or 0) >= 0.5 else 0
                    gen_hlth = float(row.get("GenHlth") or 3.0)
                    diff_walk = 1 if float(row.get("DiffWalk") or 0) >= 0.5 else 0
                    sex = 1 if float(row.get("Sex") or 0) >= 0.5 else 0
                    age_cat = float(row.get("Age") or 8.0)

                    hd_total += hd
                    if high_bp:
                        high_bp_n += 1
                        high_bp_hd += hd
                    if high_chol:
                        high_chol_n += 1
                        high_chol_hd += hd
                    if high_bp and high_chol:
                        both_bp_chol_n += 1
                        both_bp_chol_hd += hd
                    if diabetes:
                        diabetes_n += 1
                        diabetes_hd += hd
                    if stroke:
                        stroke_n += 1
                        stroke_hd += hd

                    if idx % 10 == 0:
                        X_sample.append(
                            [
                                float(high_bp),
                                float(high_chol),
                                (bmi - 28.0) / 6.5,
                                float(smoker),
                                float(stroke),
                                float(diabetes),
                                float(phys_act),
                                (gen_hlth - 2.5) / 1.1,
                                float(diff_walk),
                                (age_cat - 8.0) / 3.0,
                                float(sex),
                            ]
                        )
                        y_sample.append(hd)

        weights, engine, acc = _train_binary_logistic_minibatch(X_sample, y_sample, epochs=6)
        n = max(1, total)

        return {
            "source_files": [os.path.basename(p) for p in self._file_paths],
            "total_records": total,
            "cardiac_positive_count": hd_total,
            "overall_cardiac_pct": round((hd_total / n) * 100.0, 2),
            "high_bp_cardiac_pct": round((high_bp_hd / max(1, high_bp_n)) * 100.0, 1),
            "high_chol_cardiac_pct": round((high_chol_hd / max(1, high_chol_n)) * 100.0, 1),
            "both_bp_chol_cardiac_pct": round((both_bp_chol_hd / max(1, both_bp_chol_n)) * 100.0, 1),
            "diabetes_cardiac_pct": round((diabetes_hd / max(1, diabetes_n)) * 100.0, 1),
            "prior_stroke_cardiac_pct": round((stroke_hd / max(1, stroke_n)) * 100.0, 1),
            "cardiac_classifier": {
                "engine": engine,
                "training_accuracy_pct": acc,
                "training_sample_rows": len(X_sample),
                "features": [
                    "Bias",
                    "High BP",
                    "High Cholesterol",
                    "BMI",
                    "Smoker",
                    "Prior Stroke",
                    "Diabetes",
                    "Physical Activity",
                    "General Health (1-5)",
                    "Difficulty Walking",
                    "Age Bracket",
                    "Sex",
                ],
                "weights": weights,
            },
        }


class MultiDatasetClinicalModel:
    """Orchestrates polymorphic training across all attached clinical and appointment datasets."""

    def __init__(self, assets_dir: str) -> None:
        self.assets_dir = assets_dir
        self.artifact: Dict[str, Any] = {}

    def train_all(self) -> Dict[str, Any]:
        disease_files = [
            os.path.join(self.assets_dir, "Disease_symptom_and_patient_profile_dataset_79cd5314.csv"),
            os.path.join(self.assets_dir, "Disease_symptom_and_patient_profile_dataset__1__79cd5314.csv"),
        ]
        mental_files = [
            os.path.join(self.assets_dir, "mental_health_diagnosis_treatment__b5fadddf.csv"),
        ]
        eye_files = [
            os.path.join(self.assets_dir, "eye_cancer_patients_ac734b39.csv"),
        ]
        appt_files = [
            os.path.join(self.assets_dir, "appointments_f622eab3.csv"),
        ]
        cancer_files = [
            os.path.join(self.assets_dir, "Cancer_Data_1425d9af.csv"),
        ]
        stroke_files = [
            os.path.join(self.assets_dir, "brain_stroke_7a984ab8.csv"),
        ]
        diabetes_files = [
            os.path.join(self.assets_dir, "diabetes_f4e9f530.csv"),
        ]
        heart_files = [
            os.path.join(self.assets_dir, "heart_disease_health_indicators_BRFSS2015_953fb23b.csv"),
        ]

        ingestors: List[BaseDatasetIngestor] = [
            DiseaseSymptomDatasetIngestor(disease_files, "disease_symptom_profiles"),
            MentalHealthDatasetIngestor(mental_files, "mental_health_triage"),
            EyeCancerDatasetIngestor(eye_files, "eye_cancer_oncology"),
            AppointmentCrowdDatasetIngestor(appt_files, "appointment_crowd"),
            CancerMorphologyDatasetIngestor(cancer_files, "cancer_diagnostics"),
            BrainStrokeDatasetIngestor(stroke_files, "brain_stroke_risk"),
            DiabetesReadmissionDatasetIngestor(diabetes_files, "diabetes_clinical"),
            HeartDiseaseDatasetIngestor(heart_files, "heart_disease_indicators"),
        ]

        results: Dict[str, Any] = {}
        for ing in ingestors:
            results[ing.dataset_key] = ing.load_and_summarize()

        total_unique_records = (
            results["disease_symptom_profiles"]["deduplicated_records"]
            + results["mental_health_triage"]["total_records"]
            + results["eye_cancer_oncology"]["total_records"]
            + results["appointment_crowd"]["total_records"]
            + results["cancer_diagnostics"]["total_records"]
            + results["brain_stroke_risk"]["total_records"]
            + results["diabetes_clinical"]["total_records"]
            + results["heart_disease_indicators"]["total_records"]
        )

        self.artifact = {
            "model_version": "3.0.0",
            "trained_at": datetime.now().isoformat(timespec="seconds"),
            "sklearn_enabled": HAS_SKLEARN,
            "total_unique_clinical_records": total_unique_records,
            "datasets_trained": len(ingestors),
            "disease_symptom_profiles": results["disease_symptom_profiles"],
            "mental_health_triage": results["mental_health_triage"],
            "eye_cancer_oncology": results["eye_cancer_oncology"],
            "appointment_crowd": results["appointment_crowd"],
            "cancer_diagnostics": results["cancer_diagnostics"],
            "brain_stroke_risk": results["brain_stroke_risk"],
            "diabetes_clinical": results["diabetes_clinical"],
            "heart_disease_indicators": results["heart_disease_indicators"],
        }
        return self.artifact

    def save_artifact(self, output_path: str) -> None:
        if not self.artifact:
            self.train_all()
        with open(output_path, "w", encoding="utf-8") as fh:
            json.dump(self.artifact, fh, indent=2)


def train_clinical_models(
    assets_dir: Optional[str] = None,
    output_path: Optional[str] = None,
) -> Dict[str, Any]:
    root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    src_dir = assets_dir or os.path.join(root_dir, "public", "assets", "aistudio")
    out_json = output_path or os.path.join(root_dir, "hospital_python", "trained_clinical_model.json")
    trainer = MultiDatasetClinicalModel(src_dir)
    artifact = trainer.train_all()
    trainer.save_artifact(out_json)
    return artifact


if __name__ == "__main__":
    summary = train_clinical_models()
    print(
        json.dumps(
            {
                "model_version": summary["model_version"],
                "trained_at": summary["trained_at"],
                "datasets_trained": summary["datasets_trained"],
                "total_unique_clinical_records": summary["total_unique_clinical_records"],
                "disease_records": summary["disease_symptom_profiles"]["deduplicated_records"],
                "unique_diseases": summary["disease_symptom_profiles"]["unique_diseases"],
                "mental_health_records": summary["mental_health_triage"]["total_records"],
                "eye_cancer_records": summary["eye_cancer_oncology"]["total_records"],
                "appointment_records": summary["appointment_crowd"]["total_records"],
                "cancer_records": summary["cancer_diagnostics"]["total_records"],
                "brain_stroke_records": summary["brain_stroke_risk"]["total_records"],
                "diabetes_records": summary["diabetes_clinical"]["total_records"],
                "heart_disease_records": summary["heart_disease_indicators"]["total_records"],
            },
            indent=2,
        )
    )
