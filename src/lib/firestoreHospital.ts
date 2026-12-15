import { createUserWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  getSecondaryCreatorAuth,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  clampInt,
  clampText,
  sanitizeId,
  type DoctorAvailability,
  type DoctorProfile,
  type EmergencyCase,
  type EmergencyFeedItem,
  type EmergencySeverity,
  type EmergencyStatusType,
  type GenderType,
  type PatientProfile,
  type QueueEntry,
  type QueuePriorityType,
  type QueuePublicSlot,
  type QueueStatusType,
  type UserRoleDoc,
} from '../types/firebaseHospital';

// ---------------------------------------------------------------------------
// Role & Profile Lookups / Registration
// ---------------------------------------------------------------------------

export async function fetchUserRoleDoc(uid: string): Promise<UserRoleDoc | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserRoleDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchDoctorDoc(uid: string): Promise<DoctorProfile | null> {
  const path = `doctors/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'doctors', uid));
    if (!snap.exists()) return null;
    return snap.data() as DoctorProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function registerPatientRecords(input: {
  uid: string;
  fullName: string;
  age: number;
  gender: GenderType;
  email: string;
  phone: string;
  medicalCondition: string;
}): Promise<void> {
  const uid = sanitizeId(input.uid, 'pat');
  const fullName = clampText(input.fullName, 100, 'Patient User');
  const age = clampInt(input.age, 0, 130);
  const phone = clampText(input.phone, 30, '000-000-0000');
  const email = clampText(input.email, 160, 'patient@medflow.local');
  const medicalCondition = clampText(input.medicalCondition, 400, 'General checkup');

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), {
    uid,
    role: 'patient',
    fullName: fullName.length >= 2 ? fullName : `${fullName} Patient`,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'patients', uid), {
    patientId: uid,
    uid,
    fullName: fullName.length >= 2 ? fullName : `${fullName} Patient`,
    age,
    gender: input.gender,
    email,
    phone: phone.length >= 3 ? phone : '000-0000',
    medicalCondition,
    assignedDoctorId: '',
    assignedDoctorName: '',
    queueNumber: '',
    appointmentDate: '',
    registrationTimestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `patients/${uid}`);
  }
}

// ---------------------------------------------------------------------------
// Real-Time Firestore Subscriptions (Gated, Bounded, Cleaned Up)
// ---------------------------------------------------------------------------

export function subscribeDoctors(
  onData: (doctors: DoctorProfile[]) => void
): Unsubscribe {
  const path = 'doctors';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => d.data() as DoctorProfile)
        .sort((a, b) => a.fullName.localeCompare(b.fullName));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeQueuePublic(
  onData: (slots: QueuePublicSlot[]) => void
): Unsubscribe {
  const path = 'queue_public';
  const q = query(collection(db, path), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => d.data() as QueuePublicSlot)
        .sort((a, b) => a.queueSeq - b.queueSeq);
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeEmergencyFeed(
  onData: (items: EmergencyFeedItem[]) => void
): Unsubscribe {
  const path = 'emergency_feed';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => d.data() as EmergencyFeedItem)
        .sort((a, b) => {
          const ta = a.registrationTime?.toMillis?.() ?? 0;
          const tb = b.registrationTime?.toMillis?.() ?? 0;
          return tb - ta;
        });
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribePatientProfile(
  uid: string,
  onData: (profile: PatientProfile | null) => void
): Unsubscribe {
  const path = `patients/${uid}`;
  return onSnapshot(
    doc(db, 'patients', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as PatientProfile) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribePatientQueue(
  uid: string,
  onData: (entries: QueueEntry[]) => void
): Unsubscribe {
  const path = 'queue';
  const q = query(collection(db, path), where('patientUid', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => d.data() as QueueEntry)
        .sort((a, b) => b.queueSeq - a.queueSeq);
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeDoctorProfile(
  doctorId: string,
  onData: (doctor: DoctorProfile | null) => void
): Unsubscribe {
  const path = `doctors/${doctorId}`;
  return onSnapshot(
    doc(db, 'doctors', doctorId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as DoctorProfile) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeDoctorQueue(
  doctorId: string,
  onData: (entries: QueueEntry[]) => void
): Unsubscribe {
  const path = 'queue';
  const q = query(collection(db, path), where('assignedDoctorId', '==', doctorId), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => d.data() as QueueEntry)
        .sort((a, b) => {
          const pa = a.priority === 'Emergency' ? 0 : 1;
          const pb = b.priority === 'Emergency' ? 0 : 1;
          if (pa !== pb) return pa - pb;
          return a.queueSeq - b.queueSeq;
        });
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeDoctorEmergencies(
  doctorId: string,
  onData: (items: EmergencyCase[]) => void
): Unsubscribe {
  const path = 'emergencies';
  const q = query(collection(db, path), where('assignedDoctorId', '==', doctorId), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => d.data() as EmergencyCase)
        .sort((a, b) => (b.registrationTime?.toMillis?.() ?? 0) - (a.registrationTime?.toMillis?.() ?? 0));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeAdminQueueAll(
  onData: (entries: QueueEntry[]) => void
): Unsubscribe {
  const path = 'queue';
  const q = query(collection(db, path), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => d.data() as QueueEntry)
        .sort((a, b) => {
          const pa = a.priority === 'Emergency' ? 0 : 1;
          const pb = b.priority === 'Emergency' ? 0 : 1;
          if (pa !== pb) return pa - pb;
          return a.queueSeq - b.queueSeq;
        });
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeAdminEmergenciesAll(
  onData: (items: EmergencyCase[]) => void
): Unsubscribe {
  const path = 'emergencies';
  const q = query(collection(db, path), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => d.data() as EmergencyCase)
        .sort((a, b) => (b.registrationTime?.toMillis?.() ?? 0) - (a.registrationTime?.toMillis?.() ?? 0));
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// ---------------------------------------------------------------------------
// Patient Queue Transactions
// ---------------------------------------------------------------------------

export async function joinDoctorQueueTransaction(
  patient: PatientProfile,
  doctor: DoctorProfile,
  appointmentDate?: string
): Promise<{ queueId: string; queueNumber: string; queueSeq: number }> {
  const counterRef = doc(db, 'counters', 'queue');
  const doctorRef = doc(db, 'doctors', doctor.doctorId);
  const patientRef = doc(db, 'patients', patient.uid);

  try {
    return await runTransaction(db, async (tx) => {
      const [counterSnap, doctorSnap, patientSnap] = await Promise.all([
        tx.get(counterRef),
        tx.get(doctorRef),
        tx.get(patientRef),
      ]);

      if (!doctorSnap.exists()) {
        throw new Error('Selected doctor profile no longer exists.');
      }
      const docData = doctorSnap.data() as DoctorProfile;
      if (docData.availabilityStatus !== 'Available') {
        throw new Error(`Dr. ${docData.fullName} is currently ${docData.availabilityStatus}.`);
      }
      if (docData.currentPatientCount >= docData.maxCapacity) {
        throw new Error(`Dr. ${docData.fullName} has reached maximum patient capacity.`);
      }
      if (!patientSnap.exists()) {
        throw new Error('Patient profile not found. Please complete registration first.');
      }

      const prevSeq = counterSnap.exists() ? Number(counterSnap.data().nextSeq || 0) : 0;
      const nextSeq = prevSeq + 1;
      const queueNumber = `Q-${String(nextSeq).padStart(3, '0')}`;
      const queueId = sanitizeId(`q_${nextSeq}_${patient.uid.slice(0, 10)}`, 'queue');

      const queueRef = doc(db, 'queue', queueId);
      const queuePublicRef = doc(db, 'queue_public', queueId);

      const safePatientName = clampText(patient.fullName, 100, 'Hospital Patient');
      const safeCondition = clampText(patient.medicalCondition, 400, 'General consultation');
      const safeDocName = clampText(docData.fullName, 100, 'Attending Doctor');
      const safeDept = clampText(docData.department, 80, 'General Medicine');
      const apptDate = clampText(appointmentDate || new Date().toISOString().slice(0, 10), 32);

      if (!counterSnap.exists()) {
        tx.set(counterRef, {
          nextSeq: 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(counterRef, {
          nextSeq,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(queueRef, {
        queueId,
        patientId: patient.patientId,
        patientUid: patient.uid,
        patientName: safePatientName.length >= 2 ? safePatientName : `${safePatientName} P`,
        age: clampInt(patient.age, 0, 130),
        medicalCondition: safeCondition,
        assignedDoctorId: docData.doctorId,
        assignedDoctorName: safeDocName.length >= 2 ? safeDocName : `Dr ${safeDocName}`,
        department: safeDept.length >= 2 ? safeDept : 'General',
        queueNumber,
        queueSeq: nextSeq,
        queueStatus: 'Waiting',
        priority: 'Normal',
        timestamp: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(queuePublicRef, {
        queueId,
        patientUid: patient.uid,
        assignedDoctorId: docData.doctorId,
        assignedDoctorName: safeDocName.length >= 2 ? safeDocName : `Dr ${safeDocName}`,
        department: safeDept.length >= 2 ? safeDept : 'General',
        queueNumber,
        queueSeq: nextSeq,
        queueStatus: 'Waiting',
        priority: 'Normal',
        timestamp: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(doctorRef, {
        currentPatientCount: docData.currentPatientCount + 1,
        updatedAt: serverTimestamp(),
      });

      tx.update(patientRef, {
        assignedDoctorId: docData.doctorId,
        assignedDoctorName: safeDocName,
        queueNumber,
        appointmentDate: apptDate,
      });

      return { queueId, queueNumber, queueSeq: nextSeq };
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('currently') || error.message.includes('capacity') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'queue');
  }
}

export async function cancelPatientQueueTransaction(
  entry: QueueEntry,
  patientUid: string
): Promise<void> {
  const queueRef = doc(db, 'queue', entry.queueId);
  const queuePublicRef = doc(db, 'queue_public', entry.queueId);
  const patientRef = doc(db, 'patients', patientUid);
  const doctorRef = doc(db, 'doctors', entry.assignedDoctorId);

  try {
    await runTransaction(db, async (tx) => {
      const [qSnap, pSnap, dSnap] = await Promise.all([
        tx.get(queueRef),
        tx.get(patientRef),
        tx.get(doctorRef),
      ]);
      if (!qSnap.exists()) return;
      const qData = qSnap.data() as QueueEntry;
      if (qData.queueStatus !== 'Waiting') {
        throw new Error('Only Waiting queue slots can be cancelled.');
      }

      tx.update(queueRef, {
        queueStatus: 'Cancelled',
        updatedAt: serverTimestamp(),
      });
      tx.update(queuePublicRef, {
        queueStatus: 'Cancelled',
        updatedAt: serverTimestamp(),
      });
      if (pSnap.exists()) {
        tx.update(patientRef, {
          queueNumber: '',
          assignedDoctorId: '',
          assignedDoctorName: '',
        });
      }
      if (dSnap.exists()) {
        const docData = dSnap.data() as DoctorProfile;
        if (
          docData.currentPatientCount > 0 &&
          pSnap.exists() &&
          pSnap.data().assignedDoctorId === entry.assignedDoctorId &&
          pSnap.data().queueNumber !== ''
        ) {
          tx.update(doctorRef, {
            currentPatientCount: docData.currentPatientCount - 1,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Only Waiting')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `queue/${entry.queueId}`);
  }
}

// ---------------------------------------------------------------------------
// Doctor Operations
// ---------------------------------------------------------------------------

export async function updateDoctorAvailability(
  doctorId: string,
  availabilityStatus: DoctorAvailability
): Promise<void> {
  const path = `doctors/${doctorId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'doctors', doctorId), {
      availabilityStatus,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateQueueStatusByDoctorOrAdmin(
  entry: QueueEntry,
  nextStatus: QueueStatusType,
  nextPriority?: QueuePriorityType
): Promise<void> {
  const queueRef = doc(db, 'queue', entry.queueId);
  const queuePublicRef = doc(db, 'queue_public', entry.queueId);
  const doctorRef = doc(db, 'doctors', entry.assignedDoctorId);

  const wasActive = entry.queueStatus === 'Waiting' || entry.queueStatus === 'In Consultation';
  const becomesTerminal = nextStatus === 'Completed' || nextStatus === 'Cancelled';

  try {
    await runTransaction(db, async (tx) => {
      const doctorSnap = wasActive && becomesTerminal ? await tx.get(doctorRef) : null;
      const priority = nextPriority ?? entry.priority;

      tx.update(queueRef, {
        queueStatus: nextStatus,
        priority,
        updatedAt: serverTimestamp(),
      });
      tx.update(queuePublicRef, {
        queueStatus: nextStatus,
        priority,
        updatedAt: serverTimestamp(),
      });

      if (doctorSnap && doctorSnap.exists()) {
        const docData = doctorSnap.data() as DoctorProfile;
        const currentUid = auth.currentUser?.uid;
        if (docData.currentPatientCount > 0 && (currentUid === docData.doctorId || auth.currentUser?.email === 'thilakdc358@gmail.com')) {
          tx.update(doctorRef, {
            currentPatientCount: docData.currentPatientCount - 1,
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `queue/${entry.queueId}`);
  }
}

export async function callNextPatientForDoctor(
  entries: QueueEntry[]
): Promise<QueueEntry | null> {
  const waiting = entries
    .filter((e) => e.queueStatus === 'Waiting')
    .sort((a, b) => {
      const pa = a.priority === 'Emergency' ? 0 : 1;
      const pb = b.priority === 'Emergency' ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return a.queueSeq - b.queueSeq;
    });

  if (waiting.length === 0) return null;
  const nextEntry = waiting[0];
  await updateQueueStatusByDoctorOrAdmin(nextEntry, 'In Consultation');
  return nextEntry;
}

// ---------------------------------------------------------------------------
// Emergency Management System
// ---------------------------------------------------------------------------

export function matchBestDoctorForEmergency(
  doctors: DoctorProfile[],
  preferredDepartmentOrHint: string
): DoctorProfile | null {
  if (doctors.length === 0) return null;
  const hint = preferredDepartmentOrHint.trim().toLowerCase();

  const scoreDoctor = (d: DoctorProfile): number => {
    let score = 0;
    if (d.availabilityStatus === 'Available') score += 100;
    else if (d.availabilityStatus === 'Busy') score += 30;
    else score -= 100;

    if (hint) {
      if (d.department.toLowerCase().includes(hint)) score += 60;
      if (d.specialization.toLowerCase().includes(hint)) score += 50;
      if (d.treatableConditions.toLowerCase().includes(hint)) score += 45;
    } else if (d.department.toLowerCase().includes('emergency') || d.specialization.toLowerCase().includes('emergency')) {
      score += 40;
    }

    const loadRatio = d.maxCapacity > 0 ? d.currentPatientCount / d.maxCapacity : 1;
    score -= Math.round(loadRatio * 20);
    return score;
  };

  const candidates = doctors
    .filter((d) => d.availabilityStatus !== 'Unavailable')
    .sort((a, b) => scoreDoctor(b) - scoreDoctor(a));

  return candidates[0] ?? doctors[0];
}

export async function registerEmergencyCase(input: {
  patientName: string;
  emergencyDescription: string;
  severityLevel: EmergencySeverity;
  assignedDoctor: DoctorProfile;
}): Promise<string> {
  const emergencyId = sanitizeId(
    `emg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    'emg'
  );
  const patientName = clampText(input.patientName, 100, 'Emergency Patient');
  const emergencyDescription = clampText(
    input.emergencyDescription,
    500,
    'Acute emergency triage'
  );
  const assignedDoctorName = clampText(input.assignedDoctor.fullName, 100, 'On-Call Physician');
  const assignedDepartment = clampText(input.assignedDoctor.department, 80, 'Emergency');

  const batch = writeBatch(db);
  batch.set(doc(db, 'emergencies', emergencyId), {
    emergencyId,
    patientName: patientName.length >= 2 ? patientName : `${patientName} Case`,
    emergencyDescription:
      emergencyDescription.length >= 3 ? emergencyDescription : `${emergencyDescription} alert`,
    severityLevel: input.severityLevel,
    assignedDoctorId: input.assignedDoctor.doctorId,
    assignedDoctorName:
      assignedDoctorName.length >= 2 ? assignedDoctorName : `Dr ${assignedDoctorName}`,
    assignedDepartment:
      assignedDepartment.length >= 2 ? assignedDepartment : 'Emergency',
    emergencyStatus: 'Active',
    registrationTime: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'emergency_feed', emergencyId), {
    emergencyId,
    severityLevel: input.severityLevel,
    assignedDepartment:
      assignedDepartment.length >= 2 ? assignedDepartment : 'Emergency',
    emergencyStatus: 'Active',
    registrationTime: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return emergencyId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `emergencies/${emergencyId}`);
  }
}

export async function updateEmergencyCaseStatus(
  emergencyId: string,
  emergencyStatus: EmergencyStatusType
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'emergencies', emergencyId), {
    emergencyStatus,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'emergency_feed', emergencyId), {
    emergencyStatus,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `emergencies/${emergencyId}`);
  }
}

// ---------------------------------------------------------------------------
// Admin Doctor Account Provisioning & Explicit Sample Seeding
// ---------------------------------------------------------------------------

export async function adminCreateDoctorAccount(input: {
  fullName: string;
  email: string;
  password: string;
  department: string;
  specialization: string;
  treatableConditions: string;
  maxCapacity: number;
}): Promise<string> {
  const email = clampText(input.email, 160);
  const fullName = clampText(input.fullName, 100, 'Attending Physician');
  const department = clampText(input.department, 80, 'General Medicine');
  const specialization = clampText(input.specialization, 100, 'Internal Medicine');
  const treatableConditions = clampText(
    input.treatableConditions,
    300,
    'General checkup, fever, acute care'
  );
  const maxCapacity = clampInt(input.maxCapacity, 1, 500);

  const secondaryAuth = getSecondaryCreatorAuth();
  const cred = await createUserWithEmailAndPassword(secondaryAuth, email, input.password);
  const doctorUid = sanitizeId(cred.user.uid, 'doc');

  try {
    await updateProfile(cred.user, { displayName: fullName });
  } catch {
    // Non-critical displayName update
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', doctorUid), {
    uid: doctorUid,
    role: 'doctor',
    fullName: fullName.length >= 2 ? fullName : `Dr ${fullName}`,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'doctors', doctorUid), {
    doctorId: doctorUid,
    fullName: fullName.length >= 2 ? fullName : `Dr ${fullName}`,
    department: department.length >= 2 ? department : 'General',
    specialization: specialization.length >= 2 ? specialization : 'Physician',
    treatableConditions:
      treatableConditions.length >= 2 ? treatableConditions : 'General consultations',
    availabilityStatus: 'Available',
    currentPatientCount: 0,
    maxCapacity,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'doctor_accounts', doctorUid), {
    doctorId: doctorUid,
    email,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return doctorUid;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `doctors/${doctorUid}`);
  }
}

export async function seedSampleHospitalData(): Promise<number> {
  const existingDocs = await getDocs(query(collection(db, 'doctors'), limit(5))).catch((error) =>
    handleFirestoreError(error, OperationType.LIST, 'doctors')
  );
  if (existingDocs.size >= 5) {
    return 0;
  }

  const sampleDoctors: Array<Omit<DoctorProfile, 'updatedAt'>> = [
    {
      doctorId: 'doc_er_mehta',
      fullName: 'Dr. Aarav Mehta',
      department: 'Emergency',
      specialization: 'Emergency & Trauma Medicine',
      treatableConditions: 'Chest pain, acute trauma, shock, fracture, severe bleeding, shortness of breath',
      availabilityStatus: 'Available',
      currentPatientCount: 2,
      maxCapacity: 12,
    },
    {
      doctorId: 'doc_cardio_iyer',
      fullName: 'Dr. Kavita Iyer',
      department: 'Cardiology',
      specialization: 'Interventional Cardiology',
      treatableConditions: 'Hypertension, arrhythmia, chest pain, palpitations, heart murmur',
      availabilityStatus: 'Available',
      currentPatientCount: 3,
      maxCapacity: 10,
    },
    {
      doctorId: 'doc_neuro_kapoor',
      fullName: 'Dr. Rohan Kapoor',
      department: 'Neurology',
      specialization: 'Clinical Neurology',
      treatableConditions: 'Migraine, seizure, dizziness, stroke triage, numbness',
      availabilityStatus: 'Available',
      currentPatientCount: 1,
      maxCapacity: 8,
    },
    {
      doctorId: 'doc_peds_nair',
      fullName: 'Dr. Ananya Nair',
      department: 'Pediatrics',
      specialization: 'Pediatric Care',
      treatableConditions: 'Pediatric fever, cough, ear infection, asthma, vaccination',
      availabilityStatus: 'Busy',
      currentPatientCount: 6,
      maxCapacity: 10,
    },
    {
      doctorId: 'doc_ortho_verma',
      fullName: 'Dr. Vikram Verma',
      department: 'Orthopedics',
      specialization: 'Orthopedic Surgery',
      treatableConditions: 'Sprain, fracture, joint pain, back injury, sports trauma',
      availabilityStatus: 'Available',
      currentPatientCount: 2,
      maxCapacity: 10,
    },
    {
      doctorId: 'doc_gen_sharma',
      fullName: 'Dr. Priya Sharma',
      department: 'General Medicine',
      specialization: 'Internal Medicine',
      treatableConditions: 'Fever, viral infection, diabetes, fatigue, flu, blood pressure',
      availabilityStatus: 'Available',
      currentPatientCount: 2,
      maxCapacity: 15,
    },
  ];

  const batch = writeBatch(db);
  for (const d of sampleDoctors) {
    batch.set(doc(db, 'doctors', d.doctorId), {
      ...d,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'emergencies', 'emg_sample_cardiac'), {
    emergencyId: 'emg_sample_cardiac',
    patientName: 'Emergency Intake #104',
    emergencyDescription: 'Acute chest pain with elevated troponin triage alert',
    severityLevel: 'Critical',
    assignedDoctorId: 'doc_er_mehta',
    assignedDoctorName: 'Dr. Aarav Mehta',
    assignedDepartment: 'Emergency',
    emergencyStatus: 'In Treatment',
    registrationTime: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'emergency_feed', 'emg_sample_cardiac'), {
    emergencyId: 'emg_sample_cardiac',
    severityLevel: 'Critical',
    assignedDepartment: 'Emergency',
    emergencyStatus: 'In Treatment',
    registrationTime: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return sampleDoctors.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'doctors');
  }
}
