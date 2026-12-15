import React, { useState } from 'react';
import { LogOut, Search, UserPlus } from 'lucide-react';
import type { DepartmentLoad, PatientRecord, TriageLevel } from '../types/hospital';

interface PatientsPanelProps {
  patients: PatientRecord[];
  departments: DepartmentLoad[];
  onRegisterPatient: (payload: {
    full_name: string;
    age: number;
    gender: string;
    phone: string;
    blood_group: string;
    medical_history: string;
    triage_level: TriageLevel;
    department_id: string;
    emergency_code?: string;
    severity_score?: number;
    arrival_mode?: string;
  }) => Promise<{ patient_id: string; token_number: string }>;
  onCheckoutPatient: (patientId: string) => Promise<void>;
}

export const PatientsPanel: React.FC<PatientsPanelProps> = ({
  patients,
  departments,
  onRegisterPatient,
  onCheckoutPatient,
}) => {
  const [search, setSearch] = useState('');
  const [triageFilter, setTriageFilter] = useState<'ALL' | TriageLevel>('ALL');
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('34');
  const [gender, setGender] = useState('Female');
  const [phone, setPhone] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [departmentId, setDepartmentId] = useState(departments[0]?.department_id || 'DEPT-GEN');
  const [triageLevel, setTriageLevel] = useState<TriageLevel>('Normal');
  const [medicalHistory, setMedicalHistory] = useState('');
  const [emergencyCode, setEmergencyCode] = useState('CODE-ACUTE');
  const [severityScore, setSeverityScore] = useState('4');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectedDept = departments.find((d) => d.department_id === departmentId);

  const visiblePatients = patients.filter((p) => {
    const matchesTriage = triageFilter === 'ALL' || p.triage_level === triageFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.full_name.toLowerCase().includes(q) ||
      p.patient_id.toLowerCase().includes(q) ||
      (p.department_name || '').toLowerCase().includes(q);
    return matchesTriage && matchesSearch;
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await onRegisterPatient({
        full_name: fullName,
        age: Number(age),
        gender,
        phone,
        blood_group: bloodGroup,
        medical_history: medicalHistory,
        triage_level: triageLevel,
        department_id: departmentId,
        emergency_code: triageLevel === 'Emergency' ? emergencyCode : undefined,
        severity_score: triageLevel === 'Emergency' ? Number(severityScore) : undefined,
      });
      setFeedback(`Registered ${res.patient_id} · Queue Token ${res.token_number} issued.`);
      setFullName('');
      setPhone('');
      setMedicalHistory('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-4">
        <div className="flex items-center gap-2.5">
          <UserPlus className="h-5 w-5 text-sky-700" />
          <h2 className="text-base font-semibold text-slate-900">Patient Registration & Check-In</h2>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Generates a unique patient ID and issues a priority queue token automatically.
        </p>

        {selectedDept?.suggested_diversion && triageLevel !== 'Emergency' && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <div className="font-semibold">
              {selectedDept.name} is at {selectedDept.utilization_pct}% capacity ({selectedDept.estimated_wait_minutes} min wait)
            </div>
            <div className="mt-1">
              Recommended less crowded option: {selectedDept.suggested_diversion.name} (
              {selectedDept.suggested_diversion.utilization_pct}% load,{' '}
              {selectedDept.suggested_diversion.estimated_wait_minutes} min wait).
            </div>
            <button
              type="button"
              onClick={() => setDepartmentId(selectedDept.suggested_diversion!.department_id)}
              className="mt-2 font-semibold text-sky-700 hover:underline"
            >
              Switch to {selectedDept.suggested_diversion.name}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700">Patient Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Jordan Vance"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Age</label>
              <input
                type="number"
                required
                min={0}
                max={130}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Gender</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                <option>Female</option>
                <option>Male</option>
                <option>Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Blood</label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                  <option key={bg}>{bg}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Contact Phone</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="555-0199"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Triage Category</label>
              <select
                value={triageLevel}
                onChange={(e) => setTriageLevel(e.target.value as TriageLevel)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-sky-600 focus:outline-none"
              >
                <option value="Normal">Normal</option>
                <option value="Urgent">Urgent</option>
                <option value="Emergency">Emergency (P1)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Target Department</label>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            >
              {departments.map((d) => (
                <option key={d.department_id} value={d.department_id}>
                  {d.name} · {d.utilization_pct}% ({d.crowd_level})
                </option>
              ))}
            </select>
          </div>

          {triageLevel === 'Emergency' && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
              <div>
                <label className="block text-xs font-medium text-red-900">Emergency Code</label>
                <select
                  value={emergencyCode}
                  onChange={(e) => setEmergencyCode(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option>CODE-CARDIAC</option>
                  <option>CODE-TRAUMA</option>
                  <option>CODE-STROKE</option>
                  <option>CODE-RESPIRATORY</option>
                  <option>CODE-ACUTE</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-red-900">Severity (1–5)</label>
                <select
                  value={severityScore}
                  onChange={(e) => setSeverityScore(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="5">5 · Critical</option>
                  <option value="4">4 · High Acuity</option>
                  <option value="3">3 · Moderate Acute</option>
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">Symptoms & Medical History</label>
            <textarea
              rows={2}
              value={medicalHistory}
              onChange={(e) => setMedicalHistory(e.target.value)}
              placeholder="Allergies, prior conditions, chief complaint..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>

          {feedback && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              {feedback}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-60"
          >
            {submitting ? 'Registering...' : 'Register Patient & Issue Token'}
          </button>
        </form>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white xl:col-span-8 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient ID, name, or department..."
              className="w-full rounded-lg border border-slate-200 py-1.5 pl-9 pr-3 text-sm focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(['ALL', 'Emergency', 'Urgent', 'Normal'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setTriageFilter(lvl)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  triageFilter === lvl ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lvl === 'ALL' ? 'All' : lvl}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-3">Patient</th>
                <th className="px-5 py-3">Department</th>
                <th className="px-5 py-3">Category</th>
                <th className="px-5 py-3">Check-In / Out</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiblePatients.map((p) => (
                <tr key={p.patient_id} className="hover:bg-slate-50/75">
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900">{p.full_name}</div>
                    <div className="text-xs text-slate-500 font-mono">
                      {p.patient_id} · {p.age}y · {p.blood_group}
                    </div>
                    {p.medical_history && (
                      <div className="mt-0.5 text-xs text-slate-500 truncate max-w-xs">{p.medical_history}</div>
                    )}
                  </td>
                  <td className="px-5 py-3 text-slate-700">{p.department_name}</td>
                  <td className="px-5 py-3">
                    <span
                      className={
                        p.triage_level === 'Emergency'
                          ? 'font-semibold text-red-700'
                          : p.triage_level === 'Urgent'
                            ? 'font-medium text-amber-700'
                            : 'text-slate-700'
                      }
                    >
                      {p.triage_level}
                    </span>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-600 tabular-nums">
                    <div>In: {p.check_in_time.slice(11, 16)}</div>
                    {p.check_out_time && <div>Out: {p.check_out_time.slice(11, 16)}</div>}
                  </td>
                  <td className="px-5 py-3 text-xs font-medium text-slate-700">{p.status}</td>
                  <td className="px-5 py-3 text-right">
                    {p.status !== 'Discharged' ? (
                      <button
                        type="button"
                        onClick={() => onCheckoutPatient(p.patient_id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                      >
                        <LogOut className="h-3 w-3" />
                        Check Out
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">Checked Out</span>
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
