import React, { useEffect, useState } from 'react';
import { Database, ShieldCheck, Stethoscope, UserPlus } from 'lucide-react';
import { useFirebaseAuth } from '../context/FirebaseAuthContext';
import {
  adminCreateDoctorAccount,
  seedSampleHospitalData,
  subscribeAdminQueueAll,
  subscribeDoctors,
  updateDoctorAvailability,
  updateQueueStatusByDoctorOrAdmin,
} from '../lib/firestoreHospital';
import type { DoctorAvailability, DoctorProfile, QueueEntry } from '../types/firebaseHospital';

interface AdminDoctorManagerProps {
  onNotify: (kind: 'info' | 'error' | 'success', text: string) => void;
}

export const AdminDoctorManager: React.FC<AdminDoctorManagerProps> = ({ onNotify }) => {
  const { authReady, firebaseUser, role } = useFirebaseAuth();

  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [allQueue, setAllQueue] = useState<QueueEntry[]>([]);
  const [creating, setCreating] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // New doctor form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('Cardiology');
  const [specialization, setSpecialization] = useState('');
  const [treatableConditions, setTreatableConditions] = useState('');
  const [maxCapacity, setMaxCapacity] = useState(12);

  useEffect(() => {
    if (!authReady || !firebaseUser || role !== 'admin') return;
    const unsubDocs = subscribeDoctors(setDoctors);
    const unsubQueue = subscribeAdminQueueAll(setAllQueue);
    return () => {
      unsubDocs();
      unsubQueue();
    };
  }, [authReady, firebaseUser, role]);

  async function handleCreateDoctor(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      await adminCreateDoctorAccount({
        fullName,
        email,
        password,
        department,
        specialization,
        treatableConditions,
        maxCapacity,
      });
      onNotify(
        'success',
        `Authorized doctor account created for ${fullName} (${email}).`
      );
      setFullName('');
      setEmail('');
      setPassword('');
      setSpecialization('');
      setTreatableConditions('');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg =
        code === 'auth/operation-not-allowed'
          ? 'Enable Email/Password sign-in in Firebase Console (Authentication -> Sign-in method -> Email/Password) to create doctor login accounts.'
          : err instanceof Error
            ? err.message
            : 'Unable to create doctor account.';
      onNotify('error', msg);
    } finally {
      setCreating(false);
    }
  }

  async function handleSeedData() {
    setSeeding(true);
    try {
      const count = await seedSampleHospitalData();
      if (count === 0) {
        onNotify('info', 'Sample hospital doctors are already populated.');
      } else {
        onNotify('success', `Populated ${count} sample doctors and active triage records.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to seed sample data.');
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-700 shrink-0" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Administrator Doctor Provisioning &amp; Live Firestore Control
            </h2>
            <p className="text-xs text-slate-600">
              Only Hospital Administrators can create doctor credentials, assign departments, and oversee live Firestore queues.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={seeding}
          onClick={() => void handleSeedData()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3.5 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-50 whitespace-nowrap"
        >
          <Database className="h-3.5 w-3.5" />
          {seeding ? 'Populating...' : 'Seed Sample Doctors'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Create Authorized Doctor Account */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <UserPlus className="h-4 w-4 text-sky-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Register Authorized Doctor
            </h3>
          </div>

          <form onSubmit={handleCreateDoctor} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700">Doctor Full Name</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Dr. Meera Krishnan"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Work Email</label>
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="meera@hospital.org"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Initial Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Department</label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                >
                  <option value="Emergency">Emergency</option>
                  <option value="Cardiology">Cardiology</option>
                  <option value="Neurology">Neurology</option>
                  <option value="Pediatrics">Pediatrics</option>
                  <option value="Orthopedics">Orthopedics</option>
                  <option value="General Medicine">General Medicine</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Max Capacity</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={500}
                  value={maxCapacity}
                  onChange={(e) => setMaxCapacity(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Specialization</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                placeholder="e.g., Interventional Cardiology"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Treatable Medical Conditions
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={300}
                value={treatableConditions}
                onChange={(e) => setTreatableConditions(e.target.value)}
                placeholder="e.g., Chest pain, hypertension, arrhythmia"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {creating ? 'Creating Doctor Credentials...' : 'Create Doctor Login & Directory Profile'}
            </button>
          </form>
        </section>

        {/* Live Firestore Doctor Roster */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-emerald-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Firestore Doctor Directory ({doctors.length})
              </h3>
            </div>
          </div>

          {doctors.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No doctors in Firestore yet. Register a physician or click &ldquo;Seed Sample Doctors&rdquo;.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {doctors.map((docItem) => (
                <div key={docItem.doctorId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">{docItem.fullName}</div>
                    <div className="text-xs text-slate-500">
                      {docItem.department} · {docItem.specialization} · Load{' '}
                      <span className="font-mono font-semibold text-slate-800 tabular-nums">
                        {docItem.currentPatientCount}/{docItem.maxCapacity}
                      </span>
                    </div>
                  </div>
                  <select
                    value={docItem.availabilityStatus}
                    onChange={(e) =>
                      void updateDoctorAvailability(
                        docItem.doctorId,
                        e.target.value as DoctorAvailability
                      ).then(() =>
                        onNotify('success', `${docItem.fullName} set to ${e.target.value}.`)
                      )
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                  >
                    <option value="Available">Available</option>
                    <option value="Busy">Busy</option>
                    <option value="Unavailable">Unavailable</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Hospital-Wide Live Firestore Queue Oversight */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h3 className="text-base font-semibold text-slate-900">
          Hospital-Wide Live Queue Tickets ({allQueue.length})
        </h3>
        <p className="text-xs text-slate-500">
          Real-time patient queue tickets across all departments synced with Cloud Firestore.
        </p>

        {allQueue.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No live Firestore queue tickets created yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2 pr-4">Queue #</th>
                  <th className="py-2 pr-4">Patient</th>
                  <th className="py-2 pr-4">Condition</th>
                  <th className="py-2 pr-4">Assigned Doctor</th>
                  <th className="py-2 pr-4">Priority</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allQueue.slice(0, 30).map((q) => (
                  <tr key={q.queueId}>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900 tabular-nums">
                      {q.queueNumber}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{q.patientName}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600">{q.medicalCondition}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-700">
                      {q.assignedDoctorName} · {q.department}
                    </td>
                    <td className="py-2.5 pr-4 text-xs font-semibold">
                      <span className={q.priority === 'Emergency' ? 'text-red-700' : 'text-slate-600'}>
                        {q.priority}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-xs font-semibold text-sky-700">
                      {q.queueStatus}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {(q.queueStatus === 'Waiting' || q.queueStatus === 'In Consultation') && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void updateQueueStatusByDoctorOrAdmin(q, 'Completed').then(() =>
                                onNotify('success', `Marked ${q.queueNumber} Completed.`)
                              )
                            }
                            className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                          >
                            Complete
                          </button>
                          {q.priority !== 'Emergency' && (
                            <button
                              type="button"
                              onClick={() =>
                                void updateQueueStatusByDoctorOrAdmin(
                                  q,
                                  q.queueStatus,
                                  'Emergency'
                                ).then(() =>
                                  onNotify('info', `Escalated ${q.queueNumber} to Emergency.`)
                                )
                              }
                              className="rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                            >
                              Escalate
                            </button>
                          )}
                        </div>
                      )}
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
