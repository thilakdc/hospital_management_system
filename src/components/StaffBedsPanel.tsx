import React from 'react';
import { ArrowRightLeft, BedDouble, Stethoscope } from 'lucide-react';
import type {
  BedRecord,
  BedStatus,
  DoctorRecord,
  DoctorStatus,
  NurseRecord,
  PatientRecord,
  StaffRecommendation,
  StaffScheduleRecord,
} from '../types/hospital';

interface StaffBedsPanelProps {
  mode: 'staff' | 'beds';
  doctors: DoctorRecord[];
  nurses: NurseRecord[];
  beds: BedRecord[];
  patients: PatientRecord[];
  schedules: StaffScheduleRecord[];
  recommendations: StaffRecommendation[];
  onUpdateDoctorStatus: (doctorId: string, status: DoctorStatus) => Promise<void>;
  onReallocateDoctor: (doctorId: string, departmentId: string) => Promise<void>;
  onUpdateBed: (bedId: string, payload: { status: BedStatus; patient_id?: string | null }) => Promise<void>;
}

export const StaffBedsPanel: React.FC<StaffBedsPanelProps> = ({
  mode,
  doctors,
  nurses,
  beds,
  patients,
  schedules,
  recommendations,
  onUpdateDoctorStatus,
  onReallocateDoctor,
  onUpdateBed,
}) => {
  if (mode === 'staff') {
    return (
      <div className="space-y-6">
        {recommendations.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Intelligent Staff Allocation Recommendations
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              {recommendations.map((rec) => (
                <div
                  key={rec.department_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white p-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{rec.department_name}</div>
                    <div className="mt-0.5 text-xs text-slate-600">{rec.reason}</div>
                    <div className="mt-1 text-xs font-medium text-amber-800">{rec.action}</div>
                  </div>
                  {rec.suggested_doctor && (
                    <button
                      type="button"
                      onClick={() => onReallocateDoctor(rec.suggested_doctor!, rec.department_id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Reassign Now
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-sky-700" />
              <h3 className="text-base font-semibold text-slate-900">Physicians & Real-Time Availability</h3>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">{doctors.length} on roster</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Physician</th>
                  <th className="px-5 py-3">Department</th>
                  <th className="px-5 py-3 text-right">Avg Consult</th>
                  <th className="px-5 py-3">Availability Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {doctors.map((doc) => (
                  <tr key={doc.doctor_id} className="hover:bg-slate-50/75">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{doc.full_name}</div>
                      <div className="text-xs text-slate-500">
                        {doc.doctor_id} · {doc.specialty}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-slate-700">{doc.department_name}</td>
                    <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {doc.avg_consult_minutes} min
                    </td>
                    <td className="px-5 py-3">
                      <select
                        value={doc.status}
                        onChange={(e) => onUpdateDoctorStatus(doc.doctor_id, e.target.value as DoctorStatus)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                      >
                        <option value="Available">Available</option>
                        <option value="In Consultation">In Consultation</option>
                        <option value="Emergency Duty">Emergency Duty</option>
                        <option value="Off Shift">Off Shift</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">Nursing Staff Assignments</h3>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Nurse</th>
                  <th className="px-5 py-2.5">Ward</th>
                  <th className="px-5 py-2.5">Shift</th>
                  <th className="px-5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {nurses.map((n) => (
                  <tr key={n.nurse_id}>
                    <td className="px-5 py-2.5">
                      <div className="font-medium text-slate-900">{n.full_name}</div>
                      <div className="text-xs text-slate-500">{n.department_name}</div>
                    </td>
                    <td className="px-5 py-2.5 text-xs text-slate-700">{n.assigned_ward}</td>
                    <td className="px-5 py-2.5 text-xs text-slate-600">{n.shift}</td>
                    <td className="px-5 py-2.5 text-xs font-medium text-emerald-700">{n.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">Active Shift Schedules</h3>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Staff Member</th>
                  <th className="px-5 py-2.5">Department</th>
                  <th className="px-5 py-2.5">Shift Window</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schedules.map((s) => (
                  <tr key={s.schedule_id}>
                    <td className="px-5 py-2.5">
                      <div className="font-medium text-slate-900">{s.staff_name}</div>
                      <div className="text-xs text-slate-500">{s.staff_role}</div>
                    </td>
                    <td className="px-5 py-2.5 text-xs text-slate-700">{s.department_name}</td>
                    <td className="px-5 py-2.5 font-mono text-xs tabular-nums text-slate-700">
                      {s.shift_date} · {s.start_time}–{s.end_time}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  const wardGroups = ['ICU', 'Emergency Bay', 'General Ward', 'Pediatric Ward', 'Isolation'] as const;
  const activePatients = patients.filter((p) => p.status !== 'Discharged');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {wardGroups.map((ward) => {
          const list = beds.filter((b) => b.ward_type === ward);
          const avail = list.filter((b) => b.status === 'Available').length;
          return (
            <div key={ward} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">{ward}</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {avail}/{list.length}
              </div>
              <div className="mt-0.5 text-xs text-slate-600">Beds Available</div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <BedDouble className="h-5 w-5 text-sky-700" />
          <h3 className="text-base font-semibold text-slate-900">Ward Beds & Medical Equipment Matrix</h3>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {beds.map((bed) => {
            const stateStyles =
              bed.status === 'Available'
                ? 'border-emerald-200 bg-emerald-50/40'
                : bed.status === 'Occupied'
                  ? 'border-amber-200 bg-amber-50/40'
                  : 'border-slate-200 bg-slate-100/70';

            const labelColor =
              bed.status === 'Available'
                ? 'text-emerald-700'
                : bed.status === 'Occupied'
                  ? 'text-amber-700'
                  : 'text-slate-600';

            return (
              <div key={bed.bed_id} className={`rounded-xl border p-4 ${stateStyles}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-sm font-semibold text-slate-900">{bed.bed_id}</div>
                    <div className="text-xs text-slate-600">
                      {bed.ward_type} · {bed.department_name}
                    </div>
                  </div>
                  <span className={`text-xs font-semibold ${labelColor}`}>{bed.status}</span>
                </div>

                <div className="mt-2 text-xs text-slate-600">Equipment: {bed.equipment}</div>
                {bed.patient_name && (
                  <div className="mt-1 text-xs font-medium text-slate-900">Patient: {bed.patient_name}</div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {bed.status === 'Available' && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          onUpdateBed(bed.bed_id, { status: 'Occupied', patient_id: e.target.value });
                        }
                      }}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                    >
                      <option value="">Assign Patient...</option>
                      {activePatients.map((p) => (
                        <option key={p.patient_id} value={p.patient_id}>
                          {p.full_name} ({p.triage_level})
                        </option>
                      ))}
                    </select>
                  )}

                  {bed.status === 'Occupied' && (
                    <button
                      type="button"
                      onClick={() => onUpdateBed(bed.bed_id, { status: 'Available', patient_id: null })}
                      className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50"
                    >
                      Release & Sanitize
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBed(bed.bed_id, {
                        status: bed.status === 'Maintenance' ? 'Available' : 'Maintenance',
                        patient_id: null,
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    {bed.status === 'Maintenance' ? 'Set Ready' : 'Maintenance'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
