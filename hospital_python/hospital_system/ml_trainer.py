"""Trains Crowd Demand & Appointment No-Show models directly from appointments CSV."""

import csv
import json
import math
import os
from collections import Counter, defaultdict
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

try:
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import accuracy_score
    HAS_SKLEARN = True
except ImportError:
    HAS_SKLEARN = False


REASONS = ["Therapy", "Consultation", "Emergency", "Checkup", "Follow-up"]
DOCTORS = [f"D{str(i).zfill(3)}" for i in range(1, 11)]


def _parse_hour(time_str: str) -> int:
    parts = time_str.strip().split(":")
    return int(parts[0]) if parts and parts[0].isdigit() else 12


def _parse_date(date_str: str) -> datetime:
    return datetime.strptime(date_str.strip(), "%Y-%m-%d")


def _sigmoid(z: float) -> float:
    if z >= 0:
        return 1.0 / (1.0 + math.exp(-min(z, 30.0)))
    ez = math.exp(max(z, -30.0))
    return ez / (1.0 + ez)


def load_appointments_csv(csv_path: str) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    with open(csv_path, mode="r", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            if not row.get("appointment_id"):
                continue
            dt = _parse_date(row["appointment_date"])
            hr = _parse_hour(row["appointment_time"])
            rows.append(
                {
                    "appointment_id": row["appointment_id"].strip(),
                    "patient_id": row["patient_id"].strip(),
                    "doctor_id": row["doctor_id"].strip(),
                    "appointment_date": row["appointment_date"].strip(),
                    "appointment_time": row["appointment_time"].strip(),
                    "reason_for_visit": row["reason_for_visit"].strip(),
                    "status": row["status"].strip(),
                    "hour": hr,
                    "day_of_week": dt.weekday(),  # 0=Mon..6=Sun
                    "day_name": dt.strftime("%a"),
                    "month": dt.month,
                }
            )
    return rows


def _build_feature_vector(
    row: Dict[str, Any],
    patient_risk_map: Dict[str, float],
    doctor_risk_map: Dict[str, float],
) -> Tuple[List[float], List[str]]:
    hr_norm = (row["hour"] - 12.0) / 5.0
    is_afternoon = 1.0 if row["hour"] >= 13 else 0.0
    is_early_morning = 1.0 if row["hour"] <= 9 else 0.0
    is_weekend = 1.0 if row["day_of_week"] >= 5 else 0.0
    pat_hist = patient_risk_map.get(row["patient_id"], 0.30)
    doc_hist = doctor_risk_map.get(row["doctor_id"], 0.30)

    reason_flags = [1.0 if row["reason_for_visit"] == r else 0.0 for r in REASONS]
    features = [1.0, hr_norm, is_afternoon, is_early_morning, is_weekend, pat_hist, doc_hist] + reason_flags
    names = [
        "Bias",
        "Hour of Day (Centered)",
        "Afternoon Slot (>=13:00)",
        "Early Morning Slot (<=09:00)",
        "Weekend Day",
        "Patient Historical Disruption Rate",
        "Doctor Historical Disruption Rate",
    ] + [f"Reason: {r}" for r in REASONS]
    return features, names


def _train_logistic_gd(
    X: List[List[float]],
    y: List[int],
    lr: float = 0.25,
    epochs: int = 700,
    l2: float = 0.02,
) -> List[float]:
    n_features = len(X[0])
    weights = [0.0] * n_features
    n = max(1, len(X))
    for _ in range(epochs):
        grads = [0.0] * n_features
        for xi, yi in zip(X, y):
            z = sum(w * v for w, v in zip(weights, xi))
            pred = _sigmoid(z)
            err = pred - yi
            for j in range(n_features):
                grads[j] += err * xi[j]
        for j in range(n_features):
            reg = l2 * weights[j] if j > 0 else 0.0
            weights[j] -= lr * ((grads[j] / n) + reg)
    return weights


class AppointmentCrowdModel:
    """Trained predictor for appointment disruption (No-show/Cancelled) & hourly crowd volume."""

    def __init__(self, csv_path: str) -> None:
        self.csv_path = csv_path
        self.rows = load_appointments_csv(csv_path)
        self.model_artifact: Dict[str, Any] = {}

    def train(self) -> Dict[str, Any]:
        if not self.rows:
            raise ValueError("CSV file contains zero valid appointment rows.")

        # Historical outcome counts across entire CSV
        status_counts = Counter(r["status"] for r in self.rows)
        reason_counts = Counter(r["reason_for_visit"] for r in self.rows)

        # Supervised rows: Completed (0 = attended) vs No-show / Cancelled (1 = disrupted)
        supervised = [r for r in self.rows if r["status"] in ("Completed", "No-show", "Cancelled")]
        # Deterministic 80/20 split
        train_rows = [r for idx, r in enumerate(supervised) if idx % 5 != 0]
        test_rows = [r for idx, r in enumerate(supervised) if idx % 5 == 0]

        # Smoothed empirical priors computed ONLY from train_rows to prevent leakage
        pat_stats: Dict[str, List[int]] = defaultdict(lambda: [0, 0])
        doc_stats: Dict[str, List[int]] = defaultdict(lambda: [0, 0])
        global_disrupt = sum(1 for r in train_rows if r["status"] != "Completed") / max(1, len(train_rows))

        for r in train_rows:
            disrupted = 1 if r["status"] != "Completed" else 0
            pat_stats[r["patient_id"]][0] += disrupted
            pat_stats[r["patient_id"]][1] += 1
            doc_stats[r["doctor_id"]][0] += disrupted
            doc_stats[r["doctor_id"]][1] += 1

        patient_risk_map = {
            pid: (cnt[0] + 2.0 * global_disrupt) / (cnt[1] + 2.0)
            for pid, cnt in pat_stats.items()
        }
        doctor_risk_map = {
            did: (cnt[0] + 3.0 * global_disrupt) / (cnt[1] + 3.0)
            for did, cnt in doc_stats.items()
        }

        X_train, feat_names = zip(
            *[_build_feature_vector(r, patient_risk_map, doctor_risk_map) for r in train_rows]
        )
        y_train = [1 if r["status"] != "Completed" else 0 for r in train_rows]

        X_test = [_build_feature_vector(r, patient_risk_map, doctor_risk_map)[0] for r in test_rows]
        y_test = [1 if r["status"] != "Completed" else 0 for r in test_rows]

        engine_used = "scikit-learn LogisticRegression" if HAS_SKLEARN else "Python L2 LogisticRegression (GD)"
        if HAS_SKLEARN:
            clf = LogisticRegression(C=1.5, max_iter=500)
            clf.fit(list(X_train), y_train)
            weights = [float(clf.intercept_[0])] + [float(w) for w in clf.coef_[0][1:]]
            y_pred_test = [int(p) for p in clf.predict(X_test)]
            y_prob_test = [float(p[1]) for p in clf.predict_proba(X_test)]
        else:
            weights = _train_logistic_gd(list(X_train), y_train)
            y_prob_test = [_sigmoid(sum(w * v for w, v in zip(weights, xi))) for xi in X_test]
            y_pred_test = [1 if p >= 0.5 else 0 for p in y_prob_test]

        tp = sum(1 for yt, yp in zip(y_test, y_pred_test) if yt == 1 and yp == 1)
        tn = sum(1 for yt, yp in zip(y_test, y_pred_test) if yt == 0 and yp == 0)
        fp = sum(1 for yt, yp in zip(y_test, y_pred_test) if yt == 0 and yp == 1)
        fn = sum(1 for yt, yp in zip(y_test, y_pred_test) if yt == 1 and yp == 0)

        accuracy = round((tp + tn) / max(1, len(y_test)), 4)
        precision = round(tp / max(1, tp + fp), 4)
        recall = round(tp / max(1, tp + fn), 4)
        f1 = round((2 * precision * recall) / max(1e-9, precision + recall), 4)

        # Hourly crowd distribution from all 200 CSV records
        hour_buckets: Dict[int, Dict[str, int]] = defaultdict(
            lambda: {"total": 0, "completed": 0, "noshow": 0, "cancelled": 0, "scheduled": 0, "emergency": 0}
        )
        for r in self.rows:
            hb = hour_buckets[r["hour"]]
            hb["total"] += 1
            if r["status"] == "Completed":
                hb["completed"] += 1
            elif r["status"] == "No-show":
                hb["noshow"] += 1
            elif r["status"] == "Cancelled":
                hb["cancelled"] += 1
            else:
                hb["scheduled"] += 1
            if r["reason_for_visit"] == "Emergency":
                hb["emergency"] += 1

        max_hour_total = max((v["total"] for v in hour_buckets.values()), default=1)
        hourly_distribution = []
        for hr in sorted(hour_buckets.keys()):
            b = hour_buckets[hr]
            crowd_ratio = b["total"] / max_hour_total
            band = "High" if crowd_ratio >= 0.78 else "Moderate" if crowd_ratio >= 0.52 else "Low"
            hourly_distribution.append(
                {
                    "hour": f"{hr:02d}:00",
                    "hour_num": hr,
                    "total_appointments": b["total"],
                    "completed": b["completed"],
                    "noshow": b["noshow"],
                    "cancelled": b["cancelled"],
                    "scheduled": b["scheduled"],
                    "emergency_count": b["emergency"],
                    "crowd_band": band,
                }
            )

        # Doctor workload & disruption summary from CSV
        doctor_summary = []
        for doc_id in DOCTORS:
            d_rows = [r for r in self.rows if r["doctor_id"] == doc_id]
            if not d_rows:
                continue
            d_noshow = sum(1 for r in d_rows if r["status"] == "No-show")
            d_cancel = sum(1 for r in d_rows if r["status"] == "Cancelled")
            d_comp = sum(1 for r in d_rows if r["status"] == "Completed")
            d_sched = sum(1 for r in d_rows if r["status"] == "Scheduled")
            d_emg = sum(1 for r in d_rows if r["reason_for_visit"] == "Emergency")
            disrupt_pct = round(((d_noshow + d_cancel) / len(d_rows)) * 100, 1)
            doctor_summary.append(
                {
                    "doctor_id": doc_id,
                    "total_appointments": len(d_rows),
                    "completed": d_comp,
                    "noshow": d_noshow,
                    "cancelled": d_cancel,
                    "scheduled": d_sched,
                    "emergencies": d_emg,
                    "disruption_rate_pct": disrupt_pct,
                }
            )

        # Reason-for-visit breakdown
        reason_summary = []
        for rsn in REASONS:
            r_rows = [r for r in self.rows if r["reason_for_visit"] == rsn]
            if not r_rows:
                continue
            r_noshow = sum(1 for r in r_rows if r["status"] == "No-show")
            r_cancel = sum(1 for r in r_rows if r["status"] == "Cancelled")
            r_comp = sum(1 for r in r_rows if r["status"] == "Completed")
            r_sched = sum(1 for r in r_rows if r["status"] == "Scheduled")
            reason_summary.append(
                {
                    "reason": rsn,
                    "total": len(r_rows),
                    "completed": r_comp,
                    "noshow": r_noshow,
                    "cancelled": r_cancel,
                    "scheduled": r_sched,
                    "disruption_rate_pct": round(((r_noshow + r_cancel) / len(r_rows)) * 100, 1),
                }
            )

        # Score all currently 'Scheduled' appointments in the CSV
        scored_scheduled = []
        for r in self.rows:
            if r["status"] == "Scheduled":
                xi, _ = _build_feature_vector(r, patient_risk_map, doctor_risk_map)
                prob = _sigmoid(sum(w * v for w, v in zip(weights, xi)))
                scored_scheduled.append(
                    {
                        "appointment_id": r["appointment_id"],
                        "patient_id": r["patient_id"],
                        "doctor_id": r["doctor_id"],
                        "appointment_date": r["appointment_date"],
                        "appointment_time": r["appointment_time"],
                        "reason_for_visit": r["reason_for_visit"],
                        "disruption_risk_pct": round(prob * 100, 1),
                        "risk_band": "High" if prob >= 0.70 else "Moderate" if prob >= 0.50 else "Low",
                    }
                )
        scored_scheduled.sort(key=lambda x: x["disruption_risk_pct"], reverse=True)

        feature_weights = [
            {"feature": name, "weight": round(w, 4)}
            for name, w in zip(feat_names[0], weights)
        ]

        self.model_artifact = {
            "trained_at": datetime.now().isoformat(timespec="seconds"),
            "dataset_file": os.path.basename(self.csv_path),
            "engine": engine_used,
            "total_records": len(self.rows),
            "supervised_records": len(supervised),
            "train_records": len(train_rows),
            "test_records": len(test_rows),
            "status_counts": dict(status_counts),
            "reason_counts": dict(reason_counts),
            "metrics": {
                "accuracy_pct": round(accuracy * 100, 1),
                "precision_pct": round(precision * 100, 1),
                "recall_pct": round(recall * 100, 1),
                "f1_score_pct": round(f1 * 100, 1),
                "baseline_disruption_pct": round(global_disrupt * 100, 1),
                "confusion_matrix": {"tp": tp, "tn": tn, "fp": fp, "fn": fn},
            },
            "weights": weights,
            "feature_weights": feature_weights,
            "patient_risk_map": {k: round(v, 4) for k, v in patient_risk_map.items()},
            "doctor_risk_map": {k: round(v, 4) for k, v in doctor_risk_map.items()},
            "global_disruption_prior": round(global_disrupt, 4),
            "hourly_distribution": hourly_distribution,
            "doctor_summary": doctor_summary,
            "reason_summary": reason_summary,
            "scheduled_risk_watchlist": scored_scheduled,
        }
        return self.model_artifact

    def save_artifact(self, output_path: str) -> None:
        if not self.model_artifact:
            self.train()
        with open(output_path, "w", encoding="utf-8") as fh:
            json.dump(self.model_artifact, fh, indent=2)


def train_from_default_csv(
    csv_path: Optional[str] = None,
    output_path: Optional[str] = None,
) -> Dict[str, Any]:
    root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    src_csv = csv_path or os.path.join(root_dir, "public", "assets", "aistudio", "appointments_f622eab3.csv")
    out_json = output_path or os.path.join(root_dir, "hospital_python", "trained_model.json")
    trainer = AppointmentCrowdModel(src_csv)
    artifact = trainer.train()
    trainer.save_artifact(out_json)
    return artifact


if __name__ == "__main__":
    result = train_from_default_csv()
    print(
        json.dumps(
            {
                "engine": result["engine"],
                "total_records": result["total_records"],
                "metrics": result["metrics"],
            },
            indent=2,
        )
    )
