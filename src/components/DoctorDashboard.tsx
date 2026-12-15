import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  Siren,
  Stethoscope,
  Users,
  XCircle,
} from 'lucide-react';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import {
  callNextPatientForDoctor,
  subscribeDoctorEmergencies,
  subscribeDoctorQueue,
  updateDoctorAvailability,
  updateEmergencyCaseStatus,
  updateQueueStatusByDoctorOrAdmin,
} from '../lib/firestoreHospital';
import type {
  DoctorAvailability,
  EmergencyCase,
  EmergencyStatusType,
  QueueEntry,
  QueueStatusType,
} from '../types/firebaseHospital';

interface DoctorDashboardProps {
  onNotify: (kind: 'info' | 'error' | 'success', text: string) => void;
}

export const DoctorDashboard: React.FC<DoctorDashboardProps> = ({ onNotify }) => {
  const { authReady, firebaseUser, doctorProfile } = useFirebaseAuth();

  const [queueEntries, setQueueEntries] = useState<QueueEntry[]>([]);
  const [emergencies, setEmergencies] = useState<EmergencyCase[]>([]);
  const [statusFilter, setStatusFilter] = useState<'All' | QueueStatusType>('All');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [updatingAvailability, setUpdatingAvailability] = useState(false);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const unsubQ = subscribeDoctorQueue(firebaseUser.uid, setQueueEntries);
    const unsubE = subscribeDoctorEmergencies(firebaseUser.uid, setEmergencies);
    return () => {
      unsubQ();
      unsubE();
    };
  }, [authReady, firebaseUser]);

  const stats = useMemo(() => {
    const waiting = queueEntries.filter((q) => q.queueStatus === 'Waiting').length;
    const inConsultation = queueEntries.filter((q) => q.queueStatus === 'In Consultation').length;
    const completed = queueEntries.filter((q) => q.queueStatus === 'Completed').length;
    const queueEmergencies = queueEntries.filter(
      (q) => q.priority === 'Emergency' && (q.queueStatus === 'Waiting' || q.queueStatus === 'In Consultation')
    ).length;
    const activeAssignedEmergencies = emergencies.filter(
      (e) => e.emergencyStatus !== 'Resolved'
    ).length;

    return {
      totalAssigned: queueEntries.length,
      waiting,
      inConsultation,
      completed,
      emergencyTotal: queueEmergencies + activeAssignedEmergencies,
    };
  }, [queueEntries, emergencies]);

  const filteredQueue = useMemo(() => {
    if (statusFilter === 'All') return queueEntries;
    return queueEntries.filter((q) => q.queueStatus === statusFilter);
  }, [queueEntries, statusFilter]);

  async function handleAvailabilityChange(status: DoctorAvailability) {
    if (!firebaseUser) return;
    setUpdatingAvailability(true);
    try {
      await updateDoctorAvailability(firebaseUser.uid, status);
      onNotify('success', `Availability status updated to ${status}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update availability.');
    } finally {
      setUpdatingAvailability(false);
    }
  }

  async function handleCallNext() {
    setBusyId('call-next');
    try {
      const next = await callNextPatientForDoctor(queueEntries);
      if (next) {
        onNotify('success', `Now consulting ${next.queueNumber} (${next.patientName}).`);
      } else {
        onNotify('info', 'No waiting patients remaining in your queue.');
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to call next patient.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleQueueMutation(
    entry: QueueEntry,
    nextStatus: QueueStatusType,
    nextPriority?: 'Normal' | 'Emergency',
    label?: string
  ) {
    setBusyId(entry.queueId);
    try {
      await updateQueueStatusByDoctorOrAdmin(entry, nextStatus, nextPriority);
      onNotify('success', label || `Updated ${entry.queueNumber} to ${nextStatus}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update patient ticket.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleEmergencyStatus(emergencyId: string, nextStatus: EmergencyStatusType) {
    setBusyId(emergencyId);
    try {
      await updateEmergencyCaseStatus(emergencyId, nextStatus);
      onNotify('success', `Emergency case ${emergencyId} marked ${nextStatus}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update emergency status.');
    } finally {
      setBusyId(null);
    }
  }

  const currentAvailability = doctorProfile?.availabilityStatus ?? 'Available';

  return (
    <div className="space-y-6">
      {/* Doctor Header Card with Availability Controls */}
      <section className="rounded-xl border border-sky-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Stethoscope className="mt-1 h-6 w-6 text-sky-600 shrink-0" />
            <div>
              <div className="text-xs font-medium text-emerald-700">
                {doctorProfile?.department || 'Clinical Department'} · {doctorProfile?.specialization || 'Attending Physician'}
              </div>
              <h2 className="mt-0.5 text-xl font-bold text-slate-900">
                {doctorProfile?.fullName || firebaseUser?.displayName || 'Physician Dashboard'}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Capacity Load:{' '}
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  {doctorProfile?.currentPatientCount ?? 0}/{doctorProfile?.maxCapacity ?? 10}
                </span>{' '}
                patients
              </p>
            </div>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-2">
            <span className="text-xs font-medium text-slate-600">Availability Status</span>
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              {(['Available', 'Busy', 'Unavailable'] as const).map((status) => {
                const active = currentAvailability === status;
                const activeStyles =
                  status === 'Available'
                    ? 'bg-emerald-600 text-white'
                    : status === 'Busy'
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-700 text-white';
                return (
                  <button
                    key={status}
                    type="button"
                    disabled={updatingAvailability}
                    onClick={() => void handleAvailabilityChange(status)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active ? activeStyles : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {status}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Doctor Queue Statistics */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Assigned</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.totalAssigned}
          </div>
          <div className="mt-1 text-xs text-slate-500">All queue records</div>
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4">
          <div className="text-xs font-medium text-sky-800">Waiting Patients</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-sky-700 tabular-nums">
            {stats.waiting}
          </div>
          <div className="mt-1 text-xs text-sky-700">Pending consultation</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="text-xs font-medium text-emerald-800">In Consultation</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {stats.inConsultation}
          </div>
          <div className="mt-1 text-xs text-emerald-700">Active sessions</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Completed</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.completed}
          </div>
          <div className="mt-1 text-xs text-slate-500">Discharged today</div>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/40 p-4 col-span-2 md:col-span-1">
          <div className="text-xs font-medium text-red-800">Emergencies</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-red-700 tabular-nums">
            {stats.emergencyTotal}
          </div>
          <div className="mt-1 text-xs text-red-700">Priority assigned</div>
        </div>
      </section>

      {/* Assigned Emergency Alerts */}
      {emergencies.filter((e) => e.emergencyStatus !== 'Resolved').length > 0 && (
        <section className="rounded-xl border border-red-200 bg-white p-6">
          <div className="flex items-center justify-between gap-2 border-b border-red-100 pb-3">
            <div className="flex items-center gap-2">
              <Siren className="h-4 w-4 text-red-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Assigned Emergency Trauma Cases
              </h3>
            </div>
            <span className="text-xs font-semibold text-red-700">Immediate Triage</span>
          </div>
          <div className="mt-3 divide-y divide-slate-100">
            {emergencies
              .filter((e) => e.emergencyStatus !== 'Resolved')
              .map((emg) => (
                <div
                  key={emg.emergencyId}
                  className="flex flex-wrap items-center justify-between gap-4 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900">
                        {emg.emergencyId}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-semibold text-red-700">{emg.severityLevel}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">{emg.emergencyStatus}</span>
                    </div>
                    <div className="mt-1 font-medium text-slate-900">{emg.patientName}</div>
                    <div className="text-xs text-slate-600">{emg.emergencyDescription}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(['In Treatment', 'Stabilized', 'Resolved'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busyId === emg.emergencyId || emg.emergencyStatus === st}
                        onClick={() => void handleEmergencyStatus(emg.emergencyId, st)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                          emg.emergencyStatus === st
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Assigned Patient Queue Table & Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Assigned Patient Queue</h3>
            <p className="text-xs text-slate-500">
              Patients assigned specifically to you, automatically prioritized with Emergency cases first.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['All', 'Waiting', 'In Consultation', 'Completed', 'Cancelled'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st}
                  </button>
                )
              )}
            </div>

            <button
              type="button"
              disabled={busyId === 'call-next' || stats.waiting === 0}
              onClick={() => void handleCallNext()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              {busyId === 'call-next' ? 'Calling...' : 'Call Next Patient'}
            </button>
          </div>
        </div>

        {filteredQueue.length === 0 ? (
          <div className="py-10 text-center">
            <Users className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-800">
              No patients in {statusFilter === 'All' ? 'your queue' : `${statusFilter} status`}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              New patients joining your queue will appear here automatically in real time.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-4">Queue #</th>
                  <th className="py-2.5 pr-4">Patient</th>
                  <th className="py-2.5 pr-4">Age</th>
                  <th className="py-2.5 pr-4">Medical Condition</th>
                  <th className="py-2.5 pr-4">Priority</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Queue Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredQueue.map((entry) => (
                  <tr key={entry.queueId} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {entry.queueNumber}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-900">{entry.patientName}</div>
                      <div className="font-mono text-xs text-slate-400">{entry.patientId.slice(0, 12)}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-700 tabular-nums">
                      {entry.age}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-700 max-w-xs">
                      {entry.medicalCondition}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          entry.priority === 'Emergency' ? 'text-red-700' : 'text-slate-600'
                        }`}
                      >
                        {entry.priority}
                      </span>
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          entry.queueStatus === 'In Consultation'
                            ? 'text-emerald-700'
                            : entry.queueStatus === 'Waiting'
                              ? 'text-sky-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {entry.queueStatus}
                      </span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {entry.queueStatus === 'Waiting' && (
                          <button
                            type="button"
                            disabled={busyId === entry.queueId}
                            onClick={() =>
                              void handleQueueMutation(entry, 'In Consultation', entry.priority)
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100"
                          >
                            <Play className="h-3 w-3" />
                            Start
                          </button>
                        )}
                        {(entry.queueStatus === 'Waiting' ||
                          entry.queueStatus === 'In Consultation') && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === entry.queueId}
                              onClick={() =>
                                void handleQueueMutation(entry, 'Completed', entry.priority)
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Complete
                            </button>
                            {entry.priority !== 'Emergency' && (
                              <button
                                type="button"
                                disabled={busyId === entry.queueId}
                                onClick={() =>
                                  void handleQueueMutation(
                                    entry,
                                    entry.queueStatus,
                                    'Emergency',
                                    `${entry.queueNumber} escalated to Emergency priority.`
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                Emergency
                              </button>
                            )}
                          </>
                        )}
                        {entry.queueStatus === 'Waiting' && (
                          <button
                            type="button"
                            disabled={busyId === entry.queueId}
                            onClick={() =>
                              void handleQueueMutation(entry, 'Cancelled', entry.priority)
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                          >
                            <XCircle className="h-3 w-3" />
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
