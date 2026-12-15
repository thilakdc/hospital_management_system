import React, { useEffect, useState } from 'react';
import { CalendarCheck, Check, Cpu, XCircle } from 'lucide-react';
import { hospitalApi } from '../lib/api';
import type {
  AppointmentRecord,
  DepartmentLoad,
  DoctorRecord,
  MlPredictionResponse,
  PatientRecord,
} from '../types/hospital';

interface AppointmentsPanelProps {
  appointments: AppointmentRecord[];
  patients: PatientRecord[];
  doctors: DoctorRecord[];
  departments: DepartmentLoad[];
  onBookAppointment: (payload: {
    patient_id: string;
    doctor_id: string;
    department_id: string;
    appointment_date: string;
    time_slot: string;
    reason: string;
  }) => Promise<{ appointment_id: string }>;
  onUpdateAppointment: (
    appointmentId: string,
    payload: { status?: string; appointment_date?: string; time_slot?: string }
  ) => Promise<void>;
}

const TIME_SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00', '15:30'];

export const AppointmentsPanel: React.FC<AppointmentsPanelProps> = ({
  appointments,
  patients,
  doctors,
  departments,
  onBookAppointment,
  onUpdateAppointment,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [patientId, setPatientId] = useState(patients[0]?.patient_id || '');
  const [doctorId, setDoctorId] = useState(doctors[0]?.doctor_id || '');
  const [appointmentDate, setAppointmentDate] = useState(todayStr);
  const [timeSlot, setTimeSlot] = useState('11:30');
  const [reason, setReason] = useState('Consultation');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleSlot, setRescheduleSlot] = useState('14:00');
  const [mlPreview, setMlPreview] = useState<MlPredictionResponse | null>(null);

  const selectedDoctor = doctors.find((d) => d.doctor_id === doctorId);
  const departmentId = selectedDoctor?.department_id || departments[0]?.department_id || 'DEPT-GEN';

  useEffect(() => {
    const csvDocMap: Record<string, string> = {
      'DOC-101': 'D001',
      'DOC-102': 'D002',
      'DOC-201': 'D003',
      'DOC-202': 'D004',
      'DOC-301': 'D005',
      'DOC-302': 'D006',
      'DOC-401': 'D007',
      'DOC-501': 'D008',
    };
    hospitalApi
      .predictAppointmentRisk({
        doctor_id: csvDocMap[doctorId] || 'D005',
        appointment_date: appointmentDate,
        appointment_time: timeSlot,
        reason_for_visit: ['Therapy', 'Consultation', 'Emergency', 'Checkup', 'Follow-up'].includes(reason)
          ? reason
          : 'Consultation',
      })
      .then(setMlPreview)
      .catch(() => setMlPreview(null));
  }, [doctorId, appointmentDate, timeSlot, reason]);

  const bookedSlots = new Set(
    appointments
      .filter(
        (a) =>
          a.doctor_id === doctorId &&
          a.appointment_date === appointmentDate &&
          (a.status === 'Pending' || a.status === 'Confirmed')
      )
      .map((a) => a.time_slot)
  );

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await onBookAppointment({
        patient_id: patientId,
        doctor_id: doctorId,
        department_id: departmentId,
        appointment_date: appointmentDate,
        time_slot: timeSlot,
        reason: reason || 'Scheduled Consultation',
      });
      setSuccessMsg(`Booked ${res.appointment_id} for ${appointmentDate} at ${timeSlot}.`);
      setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to book appointment.');
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-4">
        <div className="flex items-center gap-2.5">
          <CalendarCheck className="h-5 w-5 text-sky-700" />
          <h2 className="text-base font-semibold text-slate-900">Online Appointment Booking</h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Checks real-time doctor availability and prevents double-booking across time slots.
        </p>

        <form onSubmit={handleBook} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">Registered Patient</label>
            <select
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {patients.map((p) => (
                <option key={p.patient_id} value={p.patient_id}>
                  {p.full_name} ({p.patient_id})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Physician</label>
            <select
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {doctors.map((d) => (
                <option key={d.doctor_id} value={d.doctor_id}>
                  {d.full_name} · {d.department_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Date</label>
            <input
              type="date"
              value={appointmentDate}
              onChange={(e) => setAppointmentDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Available Time Slots</label>
            <div className="mt-1.5 grid grid-cols-5 gap-1.5">
              {TIME_SLOTS.map((slot) => {
                const taken = bookedSlots.has(slot);
                const active = timeSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    disabled={taken}
                    onClick={() => setTimeSlot(slot)}
                    className={`rounded-md border px-2 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                      taken
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through'
                        : active
                          ? 'border-sky-600 bg-sky-600 font-semibold text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-sky-400'
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Visit Reason</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="Consultation">Consultation</option>
              <option value="Checkup">Checkup</option>
              <option value="Follow-up">Follow-up</option>
              <option value="Therapy">Therapy</option>
              <option value="Emergency">Emergency</option>
            </select>
          </div>

          {mlPreview && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-center justify-between gap-2 font-semibold text-slate-800">
                <span className="inline-flex items-center gap-1.5">
                  <Cpu className="h-3.5 w-3.5 text-sky-700" />
                  Trained Model Slot Forecast
                </span>
                <span
                  className={
                    mlPreview.risk_band === 'High'
                      ? 'text-red-700 font-mono'
                      : mlPreview.risk_band === 'Moderate'
                        ? 'text-amber-700 font-mono'
                        : 'text-emerald-700 font-mono'
                  }
                >
                  {mlPreview.disruption_risk_pct}% risk · {mlPreview.hourly_crowd_band} Crowd
                </span>
              </div>
              <p className="mt-1 text-slate-600">{mlPreview.recommendation}</p>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}
          {successMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {successMsg}
            </div>
          )}

          <button
            type="submit"
            className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-700"
          >
            Confirm Time Slot
          </button>
        </form>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white xl:col-span-8 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h3 className="text-base font-semibold text-slate-900">Scheduled Appointments</h3>
          <span className="text-xs text-slate-500 tabular-nums">{appointments.length} total bookings</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-3">Date & Slot</th>
                <th className="px-5 py-3">Patient</th>
                <th className="px-5 py-3">Doctor & Department</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.map((a) => (
                <tr key={a.appointment_id} className="hover:bg-slate-50/75">
                  <td className="px-5 py-3 font-mono text-xs tabular-nums">
                    <div className="font-semibold text-slate-900">{a.appointment_date}</div>
                    <div className="text-slate-600">{a.time_slot}</div>
                  </td>
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900">{a.patient_name}</div>
                    <div className="text-xs text-slate-500">{a.reason}</div>
                  </td>
                  <td className="px-5 py-3">
                    <div className="text-slate-900">{a.doctor_name}</div>
                    <div className="text-xs text-slate-500">{a.department_name}</div>
                  </td>
                  <td className="px-5 py-3 text-xs font-medium">
                    <span
                      className={
                        a.status === 'Cancelled'
                          ? 'text-red-700'
                          : a.status === 'Confirmed' || a.status === 'Completed'
                            ? 'text-emerald-700'
                            : 'text-sky-700'
                      }
                    >
                      {a.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    {a.status === 'Pending' && (
                      <div className="inline-flex items-center gap-2">
                        {rescheduleId === a.appointment_id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              value={rescheduleSlot}
                              onChange={(e) => setRescheduleSlot(e.target.value)}
                              className="rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                            >
                              {TIME_SLOTS.map((s) => (
                                <option key={s}>{s}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={async () => {
                                await onUpdateAppointment(a.appointment_id, {
                                  appointment_date: a.appointment_date,
                                  time_slot: rescheduleSlot,
                                });
                                setRescheduleId(null);
                              }}
                              className="rounded bg-sky-600 px-2 py-1 text-xs text-white"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onUpdateAppointment(a.appointment_id, { status: 'Confirmed' })}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                            >
                              <Check className="h-3 w-3" />
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setRescheduleId(a.appointment_id)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                            >
                              Reschedule
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateAppointment(a.appointment_id, { status: 'Cancelled' })}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50 whitespace-nowrap"
                            >
                              <XCircle className="h-3 w-3" />
                              Cancel
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
