"""Intelligent crowd forecasting, peak-hour prediction, and staff allocation advisor."""

from typing import Any, Dict, List
from .database import DatabaseManager

try:
    import numpy as np
    import pandas as pd
except ImportError:  # Graceful fallback when running with Python stdlib only
    np = None  # type: ignore
    pd = None  # type: ignore


class CrowdPredictor:
    """Predicts peak hospital hours and recommends dynamic staff allocation."""

    def __init__(self, db: DatabaseManager) -> None:
        self._db = db

    def predict_hourly_demand(self) -> List[Dict[str, Any]]:
        with self._db.connection() as conn:
            rows = conn.execute(
                """
                SELECT recorded_hour, AVG(patient_count) AS avg_count, AVG(avg_wait_minutes) AS avg_wait
                FROM CrowdStatistics
                GROUP BY recorded_hour
                ORDER BY recorded_hour ASC
                """
            ).fetchall()

        if not rows:
            return []

        hours = [int(r["recorded_hour"]) for r in rows]
        counts = [float(r["avg_count"]) for r in rows]
        waits = [float(r["avg_wait"]) for r in rows]

        if np is not None and len(counts) >= 3:
            mean_val = float(np.mean(counts))
            std_val = float(np.std(counts))
        else:
            mean_val = sum(counts) / len(counts)
            std_val = (sum((c - mean_val) ** 2 for c in counts) / len(counts)) ** 0.5

        peak_threshold = mean_val + 0.6 * std_val
        predictions: List[Dict[str, Any]] = []
        for h, c, w in zip(hours, counts, waits):
            predicted = round(c * 1.06, 1)
            predictions.append(
                {
                    "hour": f"{h:02d}:00",
                    "historical_avg": round(c, 1),
                    "predicted_arrivals": predicted,
                    "expected_wait_minutes": round(w, 1),
                    "is_peak_hour": c >= peak_threshold,
                }
            )
        return predictions

    def recommend_staff_allocation(self) -> List[Dict[str, Any]]:
        with self._db.connection() as conn:
            rows = conn.execute(
                """
                SELECT d.department_id, d.name, d.max_capacity, d.avg_consult_minutes,
                       COUNT(DISTINCT CASE WHEN q.status IN ('Waiting', 'Serving') THEN q.token_id END) AS active_load,
                       COUNT(DISTINCT CASE WHEN doc.status IN ('Available', 'In Consultation') THEN doc.doctor_id END) AS active_doctors
                FROM Departments d
                LEFT JOIN QueueTokens q ON q.department_id = d.department_id
                LEFT JOIN Doctors doc ON doc.department_id = d.department_id
                GROUP BY d.department_id
                """
            ).fetchall()

        recommendations: List[Dict[str, Any]] = []
        for row in rows:
            load = int(row["active_load"])
            docs = max(1, int(row["active_doctors"]))
            est_wait = round((load * int(row["avg_consult_minutes"])) / docs, 1)
            ratio = load / int(row["max_capacity"])
            if est_wait > 25 or ratio >= 0.80:
                recommendations.append(
                    {
                        "department_id": row["department_id"],
                        "department_name": row["name"],
                        "estimated_wait_minutes": est_wait,
                        "action": "Assign +1 Float Doctor & +1 Triage Nurse",
                        "reason": f"Load {load}/{row['max_capacity']} with {est_wait} min estimated wait.",
                    }
                )
        return recommendations
