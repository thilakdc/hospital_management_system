import React, { useState } from 'react';
import { BellRing, Siren } from 'lucide-react';
import type { BedRecord, DoctorRecord, EmergencyRecord, EmergencyStage } from '../types/hospital';

interface EmergencyPanelProps {
  emergencies: EmergencyRecord[];
  doctors: DoctorRecord[];
  beds: BedRecord[];
  onRegisterEmergency: (payload: {
    full_name: string;
    age: number;
    gender: string;
    phone: string;
    blood_group: string;
    medical_history: string;
    triage_level: 'Emergency';
    department_id: string;
    emergency_code: string;
    severity_score: number;
    arrival_mode: string;
  }) => Promise<{ patient_id: string; token_number: string }>;
  onUpdateStage: (
    emergencyId: string,
    payload: { treatment_stage: EmergencyStage; assigned_doctor_id?: string | null; assigned_bed_id?: string | null }
  ) => Promise<void>;
}

const STAGES: EmergencyStage[] = ['Triage', 'Stabilizing', 'In Procedure', 'ICU Transfer', 'Cleared'];

export const EmergencyPanel: React.FC<EmergencyPanelProps> = ({
  emergencies,
  doctors,
  beds,
  onRegisterEmergency,
  onUpdateStage,
}) => {
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('46');
  const [bloodGroup, setBloodGroup] = useState('O-');
  const [code, setCode] = useState('CODE-TRAUMA');
  const [severity, setSeverity] = useState('5');
  const [arrivalMode, setArrivalMode] = useState('EMS Ambulance');
  const [complaint, setComplaint] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const availableBeds = beds.filter((b) => (b.ward_type === 'ICU' || b.ward_type === 'Emergency Bay') && b.status === 'Available');

  async function handleRapidDispatch(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onRegisterEmergency({
        full_name: fullName,
        age: Number(age),
        gender: 'Unspecified',
        phone: 'EMS-DISPATCH',
        blood_group: bloodGroup,
        medical_history: complaint || 'Acute emergency intake',
        triage_level: 'Emergency',
        department_id: 'DEPT-EMG',
        emergency_code: code,
        severity_score: Number(severity),
        arrival_mode: arrivalMode,
      });
      setFullName('');
      setComplaint('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="rounded-xl border border-red-200 bg-white p-5 xl:col-span-4">
        <div className="flex items-center gap-2.5 text-red-700">
          <Siren className="h-5 w-5" />
          <h2 className="text-base font-semibold text-slate-900">Rapid Emergency Intake</h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Bypasses normal queue procedures immediately, assigns an available Emergency/ICU bed, and notifies on-call trauma staff.
        </p>

        <form onSubmit={handleRapidDispatch} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">Patient Name / EMS Identifier</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Trauma Intake #402"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-red-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Approx. Age</label>
              <input
                type="number"
                required
                min={0}
                max={130}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Blood Group</label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              >
                {['O-', 'O+', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Emergency Code</label>
              <select
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              >
                <option>CODE-TRAUMA</option>
                <option>CODE-CARDIAC</option>
                <option>CODE-STROKE</option>
                <option>CODE-RESPIRATORY</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Acuity Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              >
                <option value="5">Level 5 · Resuscitation</option>
                <option value="4">Level 4 · Emergent</option>
                <option value="3">Level 3 · Urgent Acute</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Arrival Mode</label>
            <select
              value={arrivalMode}
              onChange={(e) => setArrivalMode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
            >
              <option>EMS Ambulance</option>
              <option>Air Ambulance / MedEvac</option>
              <option>Walk-In Emergency</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Chief Complaint & Vitals</label>
            <textarea
              rows={2}
              required
              value={complaint}
              onChange={(e) => setComplaint(e.target.value)}
              placeholder="BP, SpO2, trauma notes..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {submitting ? 'Dispatching...' : 'Dispatch Immediate Emergency Priority'}
          </button>
        </form>
      </div>

      <div className="space-y-4 xl:col-span-8">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Active Emergency Cases & Staff Notifications</h3>
              <p className="text-xs text-slate-500">
                {availableBeds.length} Emergency Bay / ICU beds ready for immediate intake
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {emergencies.map((emg) => {
              const isCleared = emg.treatment_stage === 'Cleared';
              return (
                <div
                  key={emg.emergency_id}
                  className={`rounded-xl border p-4 ${
                    isCleared ? 'border-slate-200 bg-slate-50' : 'border-red-200 bg-red-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span className={`font-semibold ${isCleared ? 'text-slate-600' : 'text-red-700'}`}>
                          {emg.emergency_code}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-700">Severity {emg.severity_score}/5</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600">{emg.arrival_mode}</span>
                      </div>
                      <h4 className="mt-1 text-base font-semibold text-slate-900">
                        {emg.patient_name}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({emg.age}y · {emg.blood_group})
                        </span>
                      </h4>
                      <p className="mt-1 text-sm text-slate-700">{emg.chief_complaint}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <BellRing className="h-3.5 w-3.5 text-red-600" />
                          Notified: {emg.notified_staff}
                        </span>
                        <span>·</span>
                        <span>Bed: {emg.assigned_bed_id || 'Pending Assignment'}</span>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <select
                        value={emg.treatment_stage}
                        onChange={(e) =>
                          onUpdateStage(emg.emergency_id, { treatment_stage: e.target.value as EmergencyStage })
                        }
                        aria-label={`Treatment stage for ${emg.patient_name}`}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
                      >
                        {STAGES.map((st) => (
                          <option key={st} value={st}>
                            Stage: {st}
                          </option>
                        ))}
                      </select>

                      <select
                        value={emg.assigned_doctor_id || ''}
                        onChange={(e) =>
                          onUpdateStage(emg.emergency_id, {
                            treatment_stage: emg.treatment_stage,
                            assigned_doctor_id: e.target.value || null,
                          })
                        }
                        aria-label={`Assign doctor for ${emg.patient_name}`}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700"
                      >
                        <option value="">Assign Lead Physician</option>
                        {doctors.map((d) => (
                          <option key={d.doctor_id} value={d.doctor_id}>
                            {d.full_name} ({d.status})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
