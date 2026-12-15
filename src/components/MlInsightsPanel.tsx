import React, { useEffect, useState } from 'react';
import { Cpu, RefreshCw, Sparkles } from 'lucide-react';
import { hospitalApi } from '../lib/api';
import type { MlPredictionResponse, TrainedModelArtifact } from '../types/hospital';

interface MlInsightsPanelProps {
  onRetrainWithAuth: () => Promise<TrainedModelArtifact>;
}

const DOCTORS_CSV = ['D001', 'D002', 'D003', 'D004', 'D005', 'D006', 'D007', 'D008', 'D009', 'D010'];
const REASONS_CSV = ['Therapy', 'Consultation', 'Emergency', 'Checkup', 'Follow-up'];
const SLOTS_CSV = ['08:00', '09:15', '10:30', '11:45', '12:45', '13:30', '14:30', '15:15', '16:15', '17:15'];
const PATIENTS_CSV = ['NEW_PATIENT', 'P001', 'P005', 'P012', 'P016', 'P025', 'P029', 'P032', 'P036', 'P045', 'P049'];

export const MlInsightsPanel: React.FC<MlInsightsPanelProps> = ({ onRetrainWithAuth }) => {
  const [model, setModel] = useState<TrainedModelArtifact | null>(null);
  const [retraining, setRetraining] = useState(false);

  const [doctorId, setDoctorId] = useState('D005');
  const [patientId, setPatientId] = useState('P005');
  const [apptDate, setApptDate] = useState('2026-12-14');
  const [apptTime, setApptTime] = useState('15:15');
  const [reason, setReason] = useState('Therapy');
  const [prediction, setPrediction] = useState<MlPredictionResponse | null>(null);

  useEffect(() => {
    hospitalApi.getMlModel().then(setModel).catch(() => {});
  }, []);

  useEffect(() => {
    hospitalApi
      .predictAppointmentRisk({
        doctor_id: doctorId,
        appointment_date: apptDate,
        appointment_time: apptTime,
        reason_for_visit: reason,
        patient_id: patientId === 'NEW_PATIENT' ? undefined : patientId,
      })
      .then(setPrediction)
      .catch(() => {});
  }, [doctorId, patientId, apptDate, apptTime, reason]);

  async function handleRetrain() {
    setRetraining(true);
    try {
      const updated = await onRetrainWithAuth();
      setModel(updated);
    } finally {
      setRetraining(false);
    }
  }

  if (!model) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        Loading trained model metrics from appointments dataset...
      </div>
    );
  }

  const maxHourCount = Math.max(1, ...model.hourly_distribution.map((h) => h.total_appointments));
  const maxAbsWeight = Math.max(
    0.5,
    ...model.feature_weights.filter((f) => f.feature !== 'Bias').map((f) => Math.abs(f.weight))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-sky-700 dark:text-sky-400" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Trained Appointment &amp; Crowd Demand Model
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Dataset:{' '}
            <span className="font-mono text-slate-700 dark:text-slate-200">
              {model.dataset_file}
            </span>{' '}
            · {model.total_records} records ({model.train_records} train / {model.test_records} test)
            · Engine: {model.engine}
          </p>
        </div>

        <button
          type="button"
          disabled={retraining}
          onClick={handleRetrain}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${retraining ? 'animate-spin' : ''}`} />
          {retraining ? 'Retraining Forecast Model...' : 'Retrain on CSV Dataset'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Test Accuracy</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-white">
            {model.metrics.accuracy_pct}%
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Holdout 20% split</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">F1 Score</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-white">
            {model.metrics.f1_score_pct}%
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            P {model.metrics.precision_pct}% · R {model.metrics.recall_pct}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Completed</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
            {model.status_counts['Completed'] || 0}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Attended visits</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">No-Show</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums dark:text-amber-400">
            {model.status_counts['No-show'] || 0}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Missed slots</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Cancelled</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-red-700 tabular-nums dark:text-red-400">
            {model.status_counts['Cancelled'] || 0}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Advance cancellations</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Scheduled</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-sky-700 tabular-nums dark:text-sky-400">
            {model.status_counts['Scheduled'] || 0}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Scored in watchlist</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-sky-700 dark:text-sky-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Live Appointment Risk Simulator
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Score disruption risk &amp; slot crowd level using the logistic regression weights learned
            from the CSV
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Doctor ID
              </label>
              <select
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {DOCTORS_CSV.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Patient History
              </label>
              <select
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {PATIENTS_CSV.map((p) => (
                  <option key={p} value={p}>
                    {p === 'NEW_PATIENT' ? 'New Patient (Prior Avg)' : p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Date
              </label>
              <input
                type="date"
                value={apptDate}
                onChange={(e) => setApptDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Time Slot
              </label>
              <select
                value={apptTime}
                onChange={(e) => setApptTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {SLOTS_CSV.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Reason for Visit
              </label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {REASONS_CSV.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </div>
          </div>

          {prediction && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 dark:border-slate-700 dark:bg-slate-800/70">
              <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">No-Show / Cancel</div>
                  <div
                    className={`mt-0.5 font-mono text-xl font-semibold ${
                      prediction.risk_band === 'High'
                        ? 'text-red-700 dark:text-red-400'
                        : prediction.risk_band === 'Moderate'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {prediction.disruption_risk_pct}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Attendance Conf.</div>
                  <div className="mt-0.5 font-mono text-xl font-semibold text-slate-900 dark:text-white">
                    {prediction.attendance_confidence_pct}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Slot Crowd Band</div>
                  <div
                    className={`mt-0.5 text-sm font-semibold ${
                      prediction.hourly_crowd_band === 'High'
                        ? 'text-red-700 dark:text-red-400'
                        : prediction.hourly_crowd_band === 'Moderate'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {prediction.hourly_crowd_band} ({prediction.hourly_historical_volume} pts)
                  </div>
                </div>
              </div>
              <div className="border-t border-slate-200 pt-2.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Scheduling Guidance:{' '}
                </span>
                {prediction.recommendation}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Hourly Appointment Density (Trained from CSV)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Observed arrival concentration across hours 08:00–17:45 calibrated directly into the
            Crowd Monitor
          </p>

          <div className="mt-5 grid grid-cols-10 items-end gap-2 h-44 border-b border-slate-200 pb-2 dark:border-slate-700">
            {model.hourly_distribution.map((h) => {
              const pct = Math.round((h.total_appointments / maxHourCount) * 100);
              const color =
                h.crowd_band === 'High'
                  ? 'bg-red-600 dark:bg-red-500'
                  : h.crowd_band === 'Moderate'
                    ? 'bg-amber-500'
                    : 'bg-emerald-600 dark:bg-emerald-500';
              return (
                <div key={h.hour} className="flex h-full flex-col items-center justify-end gap-1.5">
                  <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                    {h.total_appointments}
                  </span>
                  <div
                    className={`w-full rounded-t-md transition-all ${color}`}
                    style={{ height: `${Math.max(12, pct)}%` }}
                    title={`${h.hour}: ${h.total_appointments} appointments (${h.crowd_band} Crowd)`}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 grid grid-cols-10 gap-2 text-center font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {model.hourly_distribution.map((h) => (
              <span key={h.hour}>{h.hour.slice(0, 2)}h</span>
            ))}
          </div>

          <div className="mt-5">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Top Learned Model Feature Weights
            </h4>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {model.feature_weights
                .filter((f) => f.feature !== 'Bias')
                .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
                .slice(0, 6)
                .map((fw) => {
                  const barPct = Math.min(
                    100,
                    Math.round((Math.abs(fw.weight) / maxAbsWeight) * 100)
                  );
                  const positive = fw.weight >= 0;
                  return (
                    <div key={fw.feature} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-slate-700 dark:text-slate-300">
                          {fw.feature}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            positive
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {positive ? '+' : ''}
                          {fw.weight.toFixed(2)}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            positive ? 'bg-red-500' : 'bg-emerald-600 dark:bg-emerald-500'
                          }`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Doctor Workload &amp; Disruption Rates (CSV D001–D010)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Doctor</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Completed</th>
                  <th className="px-4 py-2.5 text-right">No-Show</th>
                  <th className="px-4 py-2.5 text-right">Cancelled</th>
                  <th className="px-4 py-2.5 text-right">Disruption %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums dark:divide-slate-800">
                {model.doctor_summary.map((doc) => (
                  <tr key={doc.doctor_id} className="dark:text-slate-300">
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {doc.doctor_id}
                    </td>
                    <td className="px-4 py-2.5 text-right">{doc.total_appointments}</td>
                    <td className="px-4 py-2.5 text-right text-emerald-700 dark:text-emerald-400">
                      {doc.completed}
                    </td>
                    <td className="px-4 py-2.5 text-right text-amber-700 dark:text-amber-400">
                      {doc.noshow}
                    </td>
                    <td className="px-4 py-2.5 text-right text-red-700 dark:text-red-400">
                      {doc.cancelled}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold">
                      {doc.disruption_rate_pct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Scheduled Appointments Risk Watchlist
            </h3>
            <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
              Top {Math.min(10, model.scheduled_risk_watchlist.length)} of{' '}
              {model.scheduled_risk_watchlist.length}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Appt</th>
                  <th className="px-4 py-2.5">Patient / Doctor</th>
                  <th className="px-4 py-2.5">Reason</th>
                  <th className="px-4 py-2.5 text-right">Slot</th>
                  <th className="px-4 py-2.5 text-right">Risk Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {model.scheduled_risk_watchlist.slice(0, 10).map((item) => (
                  <tr key={item.appointment_id}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 dark:text-white">
                      {item.appointment_id}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700 dark:text-slate-300">
                      {item.patient_id} · {item.doctor_id}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                      {item.reason_for_visit}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-slate-400">
                      {item.appointment_time.slice(0, 5)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                        item.risk_band === 'High'
                          ? 'text-red-700 dark:text-red-400'
                          : item.risk_band === 'Moderate'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {item.disruption_risk_pct}% ({item.risk_band})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
