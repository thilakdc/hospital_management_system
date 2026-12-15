import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  Clock,
  Search,
  Siren,
  Stethoscope,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import {
  cancelPatientQueueTransaction,
  joinDoctorQueueTransaction,
  subscribeDoctors,
  subscribeEmergencyFeed,
  subscribePatientQueue,
  subscribeQueuePublic,
} from '../lib/firestoreHospital';
import type {
  DoctorProfile,
  EmergencyFeedItem,
  GenderType,
  QueueEntry,
  QueuePublicSlot,
} from '../types/firebaseHospital';

interface PatientDashboardProps {
  onNotify: (kind: 'info' | 'error' | 'success', text: string) => void;
}

export const PatientDashboard: React.FC<PatientDashboardProps> = ({ onNotify }) => {
  const {
    authReady,
    firebaseUser,
    needsPatientOnboarding,
    patientProfile,
    completeGooglePatientOnboarding,
    authBusy,
  } = useFirebaseAuth();

  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [queuePublic, setQueuePublic] = useState<QueuePublicSlot[]>([]);
  const [emergencyFeed, setEmergencyFeed] = useState<EmergencyFeedItem[]>([]);
  const [myQueues, setMyQueues] = useState<QueueEntry[]>([]);
  const [loadingLive, setLoadingLive] = useState(true);

  // Doctor search & filters
  const [searchQuery, setSearchQuery] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState<'All' | 'Available' | 'Busy' | 'Unavailable'>('All');
  const [joiningDoctorId, setJoiningDoctorId] = useState<string | null>(null);
  const [cancellingQueueId, setCancellingQueueId] = useState<string | null>(null);

  // Google user onboarding state
  const [onboardName, setOnboardName] = useState(firebaseUser?.displayName || '');
  const [onboardAge, setOnboardAge] = useState(30);
  const [onboardGender, setOnboardGender] = useState<GenderType>('Female');
  const [onboardPhone, setOnboardPhone] = useState('');
  const [onboardCondition, setOnboardCondition] = useState('');

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const unsubDocs = subscribeDoctors((rows) => {
      setDoctors(rows);
      setLoadingLive(false);
    });
    const unsubPubQ = subscribeQueuePublic(setQueuePublic);
    const unsubEmg = subscribeEmergencyFeed(setEmergencyFeed);
    const unsubMyQ = subscribePatientQueue(firebaseUser.uid, setMyQueues);

    return () => {
      unsubDocs();
      unsubPubQ();
      unsubEmg();
      unsubMyQ();
    };
  }, [authReady, firebaseUser]);

  const activeTicket = useMemo(
    () =>
      myQueues.find(
        (q) => q.queueStatus === 'Waiting' || q.queueStatus === 'In Consultation'
      ) || null,
    [myQueues]
  );

  const overviewStats = useMemo(() => {
    const totalWaiting = queuePublic.filter((q) => q.queueStatus === 'Waiting').length;
    const activeEmergencies = emergencyFeed.filter((e) => e.emergencyStatus !== 'Resolved').length;
    const availableDoctors = doctors.filter((d) => d.availabilityStatus === 'Available').length;
    const busyDoctors = doctors.filter((d) => d.availabilityStatus === 'Busy').length;
    const unavailableDoctors = doctors.filter((d) => d.availabilityStatus === 'Unavailable').length;
    return {
      totalWaiting,
      activeEmergencies,
      availableDoctors,
      busyDoctors,
      unavailableDoctors,
    };
  }, [queuePublic, emergencyFeed, doctors]);

  const patientsAhead = useMemo(() => {
    if (!activeTicket) return 0;
    if (activeTicket.queueStatus === 'In Consultation') return 0;

    return queuePublic.filter((slot) => {
      if (slot.assignedDoctorId !== activeTicket.assignedDoctorId) return false;
      if (slot.queueStatus !== 'Waiting') return false;
      if (slot.queueId === activeTicket.queueId) return false;
      if (activeTicket.priority === 'Normal' && slot.priority === 'Emergency') return true;
      if (activeTicket.priority === slot.priority) return slot.queueSeq < activeTicket.queueSeq;
      return false;
    }).length;
  }, [activeTicket, queuePublic]);

  const estimatedWaitMinutes = useMemo(() => {
    if (!activeTicket) return 0;
    if (activeTicket.queueStatus === 'In Consultation') return 0;
    return (patientsAhead + 1) * 10;
  }, [activeTicket, patientsAhead]);

  const filteredDoctors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return doctors.filter((docItem) => {
      if (availabilityFilter !== 'All' && docItem.availabilityStatus !== availabilityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        docItem.fullName.toLowerCase().includes(q) ||
        docItem.department.toLowerCase().includes(q) ||
        docItem.specialization.toLowerCase().includes(q) ||
        docItem.treatableConditions.toLowerCase().includes(q)
      );
    });
  }, [doctors, searchQuery, availabilityFilter]);

  async function handleJoinQueue(doctor: DoctorProfile) {
    if (!patientProfile) {
      onNotify('error', 'Please complete your patient profile first.');
      return;
    }
    if (activeTicket) {
      onNotify('info', `You already hold active queue ticket ${activeTicket.queueNumber}.`);
      return;
    }
    setJoiningDoctorId(doctor.doctorId);
    try {
      const res = await joinDoctorQueueTransaction(patientProfile, doctor);
      onNotify(
        'success',
        `Assigned queue number ${res.queueNumber} with ${doctor.fullName} (${doctor.department}).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to join queue.');
    } finally {
      setJoiningDoctorId(null);
    }
  }

  async function handleCancelTicket() {
    if (!activeTicket || !firebaseUser) return;
    setCancellingQueueId(activeTicket.queueId);
    try {
      await cancelPatientQueueTransaction(activeTicket, firebaseUser.uid);
      onNotify('info', `Queue ticket ${activeTicket.queueNumber} cancelled.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not cancel queue ticket.');
    } finally {
      setCancellingQueueId(null);
    }
  }

  if (needsPatientOnboarding) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-sky-200 bg-white p-6 sm:p-8">
        <h2 className="text-lg font-semibold text-slate-900">Complete Your Patient Registration</h2>
        <p className="mt-1 text-xs text-slate-500">
          Save your clinical profile to Cloud Firestore so physicians and queue triage can route you accurately.
        </p>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await completeGooglePatientOnboarding({
                fullName: onboardName,
                age: onboardAge,
                gender: onboardGender,
                phone: onboardPhone,
                medicalCondition: onboardCondition,
              });
              onNotify('success', 'Patient profile saved.');
            } catch (err) {
              onNotify('error', err instanceof Error ? err.message : 'Failed to save profile.');
            }
          }}
          className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">Full Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={onboardName}
              onChange={(e) => setOnboardName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Age</label>
            <input
              type="number"
              required
              min={0}
              max={130}
              value={onboardAge}
              onChange={(e) => setOnboardAge(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Gender</label>
            <select
              value={onboardGender}
              onChange={(e) => setOnboardGender(e.target.value as GenderType)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
            >
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">Phone Number</label>
            <input
              type="tel"
              required
              minLength={3}
              value={onboardPhone}
              onChange={(e) => setOnboardPhone(e.target.value)}
              placeholder="+1 555 234 5678"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">Medical Condition / Symptoms</label>
            <input
              type="text"
              required
              value={onboardCondition}
              onChange={(e) => setOnboardCondition(e.target.value)}
              placeholder="e.g., Hypertension checkup, persistent headache"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {authBusy ? 'Saving Profile...' : 'Save & Open Patient Dashboard'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Hospital Queue Overview KPI Strip */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Patients Waiting</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {overviewStats.totalWaiting}
          </div>
          <div className="mt-1 text-xs text-slate-500">Hospital-wide queue</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Active Emergencies</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-red-700 tabular-nums">
            {overviewStats.activeEmergencies}
          </div>
          <div className="mt-1 text-xs text-slate-500">Priority triage cases</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="text-xs font-medium text-emerald-800">Available Doctors</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {overviewStats.availableDoctors}
          </div>
          <div className="mt-1 text-xs text-emerald-700">Open for queue</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
          <div className="text-xs font-medium text-amber-800">Busy Doctors</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {overviewStats.busyDoctors}
          </div>
          <div className="mt-1 text-xs text-amber-700">In high demand</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 col-span-2 md:col-span-1">
          <div className="text-xs font-medium text-slate-500">Unavailable Doctors</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-700 tabular-nums">
            {overviewStats.unavailableDoctors}
          </div>
          <div className="mt-1 text-xs text-slate-500">Off shift</div>
        </div>
      </section>

      {/* Patient's Own Queue Ticket & Anonymized Active Emergencies */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Patient Queue Information */}
        <section className="rounded-xl border border-sky-200 bg-white p-6 lg:col-span-7 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Your Queue Information</h2>
                <p className="text-xs text-slate-500">
                  {patientProfile ? `${patientProfile.fullName} · Condition: ${patientProfile.medicalCondition}` : 'Loading patient profile...'}
                </p>
              </div>
              {activeTicket && (
                <span
                  className={`text-xs font-semibold ${
                    activeTicket.queueStatus === 'In Consultation'
                      ? 'text-emerald-700'
                      : 'text-sky-700'
                  }`}
                >
                  {activeTicket.queueStatus}
                </span>
              )}
            </div>

            {activeTicket ? (
              <div className="mt-5 space-y-5">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 border-y border-slate-100 py-4">
                  <div>
                    <div className="text-xs text-slate-500">Queue Number</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-sky-700 tabular-nums">
                      {activeTicket.queueNumber}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Patients Ahead</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {patientsAhead}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Est. Wait Time</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                      {estimatedWaitMinutes === 0 ? 'Now' : `${estimatedWaitMinutes}m`}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Priority</div>
                    <div
                      className={`mt-1 text-base font-semibold ${
                        activeTicket.priority === 'Emergency' ? 'text-red-700' : 'text-slate-900'
                      }`}
                    >
                      {activeTicket.priority}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="text-sm text-slate-700">
                    <span className="text-slate-500">Assigned Doctor:</span>{' '}
                    <span className="font-semibold text-slate-900">{activeTicket.assignedDoctorName}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="text-slate-600">{activeTicket.department}</span>
                  </div>
                  {activeTicket.queueStatus === 'Waiting' && (
                    <button
                      type="button"
                      disabled={cancellingQueueId === activeTicket.queueId}
                      onClick={() => void handleCancelTicket()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      {cancellingQueueId === activeTicket.queueId ? 'Cancelling...' : 'Cancel Queue Slot'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-5 w-5 text-sky-600 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      No Active Queue Ticket
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Search available doctors below by medical condition or specialization and click &ldquo;Join Queue&rdquo; to receive your real-time queue token.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {myQueues.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="text-xs font-semibold text-slate-600">Recent Queue History</div>
              <div className="mt-2 divide-y divide-slate-100">
                {myQueues.slice(0, 4).map((q) => (
                  <div key={q.queueId} className="flex items-center justify-between py-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {q.queueNumber}
                      </span>
                      <span className="truncate text-slate-700">{q.assignedDoctorName}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500">{q.department}</span>
                    </div>
                    <span
                      className={`font-medium whitespace-nowrap ${
                        q.queueStatus === 'Completed'
                          ? 'text-emerald-700'
                          : q.queueStatus === 'Cancelled'
                            ? 'text-slate-500'
                            : 'text-sky-700'
                      }`}
                    >
                      {q.queueStatus}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Active Emergency Cases (Privacy-safe Anonymized View) */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Active Emergency Triage Board</h2>
              <p className="text-xs text-slate-500">
                Anonymized department triage alerts impacting waiting times
              </p>
            </div>
            <Siren className="h-4 w-4 text-red-600 shrink-0" />
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {emergencyFeed.filter((e) => e.emergencyStatus !== 'Resolved').length === 0 ? (
              <p className="py-6 text-xs text-slate-500">
                No active emergency disruptions reported across departments.
              </p>
            ) : (
              emergencyFeed
                .filter((e) => e.emergencyStatus !== 'Resolved')
                .slice(0, 6)
                .map((emg) => (
                  <div key={emg.emergencyId} className="flex items-center justify-between gap-3 py-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 truncate">
                        {emg.emergencyId}
                      </div>
                      <div className="mt-0.5 text-slate-600">{emg.assignedDepartment}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`font-semibold ${
                          emg.severityLevel === 'Critical'
                            ? 'text-red-700'
                            : emg.severityLevel === 'High'
                              ? 'text-amber-700'
                              : 'text-sky-700'
                        }`}
                      >
                        {emg.severityLevel}
                      </div>
                      <div className="mt-0.5 text-slate-500">{emg.emergencyStatus}</div>
                    </div>
                  </div>
                ))
            )}
          </div>
        </section>
      </div>

      {/* Doctor Directory & Search */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Find Doctors &amp; Join Consultation Queue
            </h2>
            <p className="text-xs text-slate-500">
              Search by medical condition, department, or specialization to view real-time availability and capacity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search condition or specialty..."
                className="w-64 rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['All', 'Available', 'Busy', 'Unavailable'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setAvailabilityFilter(status)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    availabilityFilter === status
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loadingLive ? (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="h-44 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
            ))}
          </div>
        ) : filteredDoctors.length === 0 ? (
          <div className="py-10 text-center">
            <Stethoscope className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-800">
              {doctors.length === 0
                ? 'No doctors are currently published in the directory.'
                : 'No doctors match your condition or availability filter.'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {doctors.length === 0
                ? 'Ask your Hospital Administrator to create or seed doctor schedules.'
                : 'Try clearing the search query or selecting "All" availability.'}
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredDoctors.map((docItem) => {
              const capacityPct =
                docItem.maxCapacity > 0
                  ? Math.min(100, Math.round((docItem.currentPatientCount / docItem.maxCapacity) * 100))
                  : 0;
              const isAvailable =
                docItem.availabilityStatus === 'Available' &&
                docItem.currentPatientCount < docItem.maxCapacity;
              const statusColor =
                docItem.availabilityStatus === 'Available'
                  ? 'text-emerald-700'
                  : docItem.availabilityStatus === 'Busy'
                    ? 'text-amber-700'
                    : 'text-slate-500';

              return (
                <div
                  key={docItem.doctorId}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 hover:border-sky-300 transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs text-slate-500">
                          {docItem.department} · {docItem.specialization}
                        </div>
                        <h3 className="mt-0.5 text-base font-semibold text-slate-900 truncate">
                          {docItem.fullName}
                        </h3>
                      </div>
                      <span className={`text-xs font-semibold whitespace-nowrap ${statusColor}`}>
                        {docItem.availabilityStatus}
                      </span>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-slate-600">
                      <span className="font-medium text-slate-800">Treats:</span>{' '}
                      {docItem.treatableConditions}
                    </p>

                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-slate-500">Current Patient Load</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {docItem.currentPatientCount}/{docItem.maxCapacity}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full transition-all ${
                            capacityPct >= 85
                              ? 'bg-red-500'
                              : capacityPct >= 60
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                          }`}
                          style={{ width: `${capacityPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={!isAvailable || Boolean(activeTicket) || joiningDoctorId === docItem.doctorId}
                      onClick={() => void handleJoinQueue(docItem)}
                      className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                        isAvailable && !activeTicket
                          ? 'bg-sky-600 text-white hover:bg-sky-700'
                          : 'bg-slate-100 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {activeTicket?.assignedDoctorId === docItem.doctorId ? (
                        <>
                          <UserCheck className="h-3.5 w-3.5" />
                          Currently Assigned ({activeTicket.queueNumber})
                        </>
                      ) : (
                        <>
                          <CalendarCheck className="h-3.5 w-3.5" />
                          {joiningDoctorId === docItem.doctorId
                            ? 'Allocating Queue Number...'
                            : activeTicket
                              ? 'Active Queue Ticket Held'
                              : isAvailable
                                ? 'Join Queue'
                                : docItem.currentPatientCount >= docItem.maxCapacity
                                  ? 'At Full Capacity'
                                  : `Doctor ${docItem.availabilityStatus}`}
                        </>
                      )}
                    </button>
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
