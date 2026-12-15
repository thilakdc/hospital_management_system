import React, { useEffect, useMemo, useState } from 'react';
import { Siren, Stethoscope } from 'lucide-react';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import {
  matchBestDoctorForEmergency,
  registerEmergencyCase,
  subscribeAdminEmergenciesAll,
  subscribeDoctorEmergencies,
  subscribeDoctors,
  updateEmergencyCaseStatus,
} from '../lib/firestoreHospital';
import type {
  DoctorProfile,
  EmergencyCase,
  EmergencySeverity,
  EmergencyStatusType,
} from '../types/firebaseHospital';

interface FirebaseEmergencyPanelProps {
  onNotify: (kind: 'info' | 'error' | 'success', text: string) => void;
}

export const FirebaseEmergencyPanel: React.FC<FirebaseEmergencyPanelProps> = ({ onNotify }) => {
  const { authReady, firebaseUser, role } = useFirebaseAuth();

  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [emergencies, setEmergencies] = useState<EmergencyCase[]>([]);

  // Registration form
  const [patientName, setPatientName] = useState('');
  const [emergencyDescription, setEmergencyDescription] = useState('');
  const [severityLevel, setSeverityLevel] = useState<EmergencySeverity>('Critical');
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('auto');
  const [submitting, setSubmitting] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'ActiveOnly' | 'All'>('ActiveOnly');

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const unsubDocs = subscribeDoctors(setDoctors);
    const unsubEmg =
      role === 'admin'
        ? subscribeAdminEmergenciesAll(setEmergencies)
        : subscribeDoctorEmergencies(firebaseUser.uid, setEmergencies);

    return () => {
      unsubDocs();
      unsubEmg();
    };
  }, [authReady, firebaseUser, role]);

  const autoMatchedDoctor = useMemo(
    () => matchBestDoctorForEmergency(doctors, emergencyDescription),
    [doctors, emergencyDescription]
  );

  const chosenDoctor = useMemo(() => {
    if (selectedDoctorId === 'auto') return autoMatchedDoctor;
    return doctors.find((d) => d.doctorId === selectedDoctorId) ?? autoMatchedDoctor;
  }, [selectedDoctorId, doctors, autoMatchedDoctor]);

  const visibleEmergencies = useMemo(() => {
    if (filterStatus === 'All') return emergencies;
    return emergencies.filter((e) => e.emergencyStatus !== 'Resolved');
  }, [emergencies, filterStatus]);

  async function handleSubmitEmergency(e: React.FormEvent) {
    e.preventDefault();
    if (!chosenDoctor) {
      onNotify('error', 'No doctors are available in Firestore to assign this emergency.');
      return;
    }
    setSubmitting(true);
    try {
      const emgId = await registerEmergencyCase({
        patientName,
        emergencyDescription,
        severityLevel,
        assignedDoctor: chosenDoctor,
      });
      onNotify(
        'success',
        `Emergency ${emgId} dispatched to ${chosenDoctor.fullName} (${chosenDoctor.department}).`
      );
      setPatientName('');
      setEmergencyDescription('');
      setSelectedDoctorId('auto');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to register emergency case.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusUpdate(emergencyId: string, nextStatus: EmergencyStatusType) {
    try {
      await updateEmergencyCaseStatus(emergencyId, nextStatus);
      onNotify('success', `Emergency ${emergencyId} updated to ${nextStatus}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update status.');
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Emergency Dispatch Form */}
      <section className="rounded-xl border border-red-200 bg-white p-6 lg:col-span-5">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Siren className="h-5 w-5 text-red-700" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Dispatch Emergency Case
            </h2>
            <p className="text-xs text-slate-500">
              Immediately matches an available specialist and broadcasts real-time triage alerts.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmitEmergency} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Patient Name</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              placeholder="e.g., Arjun Patel"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Emergency Description &amp; Clinical Notes
            </label>
            <textarea
              rows={3}
              required
              minLength={3}
              maxLength={500}
              value={emergencyDescription}
              onChange={(e) => setEmergencyDescription(e.target.value)}
              placeholder="e.g., Acute chest pain, shortness of breath, cardiac triage needed"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Severity Level</label>
              <select
                value={severityLevel}
                onChange={(e) => setSeverityLevel(e.target.value as EmergencySeverity)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
              >
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Moderate">Moderate</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Doctor Assignment</label>
              <select
                value={selectedDoctorId}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
              >
                <option value="auto">Auto-Match Best Specialist</option>
                {doctors.map((d) => (
                  <option key={d.doctorId} value={d.doctorId}>
                    {d.fullName} ({d.department} · {d.availabilityStatus})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {chosenDoctor && (
            <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-900">
              <div className="flex items-center gap-1.5 font-semibold">
                <Stethoscope className="h-3.5 w-3.5" />
                Matched Physician: {chosenDoctor.fullName}
              </div>
              <div className="mt-0.5 text-sky-800">
                {chosenDoctor.department} · {chosenDoctor.specialization} · Status:{' '}
                {chosenDoctor.availabilityStatus}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !chosenDoctor}
            className="w-full rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
          >
            {submitting ? 'Dispatching Trauma Team...' : 'Register & Dispatch Emergency'}
          </button>
        </form>
      </section>

      {/* Emergency Triage Feed & History */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Firestore Emergency Cases &amp; History
            </h2>
            <p className="text-xs text-slate-500">
              Real-time emergency coordination synced across doctors and hospital admin.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setFilterStatus('ActiveOnly')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                filterStatus === 'ActiveOnly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('All')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                filterStatus === 'All' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              All History
            </button>
          </div>
        </div>

        {visibleEmergencies.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            No {filterStatus === 'ActiveOnly' ? 'active ' : ''}emergency cases found.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {visibleEmergencies.map((emg) => {
              const canEdit = role === 'admin' || emg.assignedDoctorId === firebaseUser?.uid;
              return (
                <div key={emg.emergencyId} className="py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-slate-900">
                          {emg.emergencyId}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={`font-semibold ${
                            emg.severityLevel === 'Critical'
                              ? 'text-red-700'
                              : emg.severityLevel === 'High'
                                ? 'text-amber-700'
                                : 'text-sky-700'
                          }`}
                        >
                          {emg.severityLevel}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">{emg.assignedDepartment}</span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-slate-900">
                        {emg.patientName}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">{emg.emergencyDescription}</p>
                      <div className="mt-1.5 text-xs text-slate-500">
                        Assigned Physician: <span className="font-medium text-slate-800">{emg.assignedDoctorName}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {(['Active', 'In Treatment', 'Stabilized', 'Resolved'] as const).map(
                        (status) => (
                          <button
                            key={status}
                            type="button"
                            disabled={!canEdit || emg.emergencyStatus === status}
                            onClick={() => void handleStatusUpdate(emg.emergencyId, status)}
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                              emg.emergencyStatus === status
                                ? status === 'Resolved'
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                  : 'border-sky-300 bg-sky-50 text-sky-800'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50'
                            }`}
                          >
                            {status}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
