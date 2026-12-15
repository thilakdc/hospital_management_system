import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { ADMIN_EMAIL, auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  fetchDoctorDoc,
  fetchUserRoleDoc,
  registerPatientRecords,
  subscribeDoctorProfile,
  subscribePatientProfile,
} from '../lib/firestoreHospital';
import type {
  DoctorProfile,
  GenderType,
  PatientProfile,
  UserRoleType,
} from '../types/firebaseHospital';

interface FirebaseAuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  role: UserRoleType | null;
  needsPatientOnboarding: boolean;
  patientProfile: PatientProfile | null;
  doctorProfile: DoctorProfile | null;
  authBusy: boolean;
  authError: string | null;
  clearAuthError: () => void;
  loginPatientEmail: (email: string, password: string) => Promise<void>;
  registerPatientEmail: (input: {
    fullName: string;
    age: number;
    gender: GenderType;
    email: string;
    phone: string;
    medicalCondition: string;
    password: string;
  }) => Promise<void>;
  completeGooglePatientOnboarding: (input: {
    fullName: string;
    age: number;
    gender: GenderType;
    phone: string;
    medicalCondition: string;
  }) => Promise<void>;
  loginPatientGoogle: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  loginDoctorEmail: (email: string, password: string) => Promise<void>;
  loginDoctorGoogle: () => Promise<void>;
  loginAdminGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err);

  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method -> Email/Password). Enable it in Firebase Console or use Google Sign-In.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid email or password. Please verify your credentials.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Sign-in popup was closed before completion.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Add "${host}" under Authentication -> Settings -> Authorized domains in your hospital-crowd-management Firebase Console to enable Google Sign-In.`;
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many login attempts. Please wait a moment before trying again.';
  }
  return msg;
}

export function FirebaseAuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRoleType | null>(null);
  const [needsPatientOnboarding, setNeedsPatientOnboarding] = useState(false);
  const [patientProfile, setPatientProfile] = useState<PatientProfile | null>(null);
  const [doctorProfile, setDoctorProfile] = useState<DoctorProfile | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const resolveUserSession = useCallback(async (user: User | null) => {
    if (!user) {
      setRole(null);
      setNeedsPatientOnboarding(false);
      setPatientProfile(null);
      setDoctorProfile(null);
      setAuthReady(true);
      return;
    }

    try {
      if (user.email === ADMIN_EMAIL && user.emailVerified) {
        setRole('admin');
        setNeedsPatientOnboarding(false);
        setAuthReady(true);
        return;
      }

      // Check /admins/{uid}
      try {
        const adminSnap = await getDoc(doc(db, 'admins', user.uid));
        if (adminSnap.exists()) {
          setRole('admin');
          setNeedsPatientOnboarding(false);
          setAuthReady(true);
          return;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `admins/${user.uid}`);
      }

      const roleDoc = await fetchUserRoleDoc(user.uid);
      if (roleDoc?.role === 'admin') {
        setRole('admin');
        setNeedsPatientOnboarding(false);
      } else if (roleDoc?.role === 'doctor') {
        const docProf = await fetchDoctorDoc(user.uid);
        if (docProf) {
          setRole('doctor');
          setDoctorProfile(docProf);
          setNeedsPatientOnboarding(false);
        } else {
          setRole(null);
          setAuthError('Doctor directory profile missing. Contact Hospital Administrator.');
        }
      } else if (roleDoc?.role === 'patient') {
        setRole('patient');
        setNeedsPatientOnboarding(false);
      } else {
        // Newly authenticated Google user without patient profile yet
        setRole('patient');
        setNeedsPatientOnboarding(true);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to resolve user role.');
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      void resolveUserSession(user);
    });
    return unsub;
  }, [resolveUserSession]);

  // Live profile listeners gated on authReady and resolved role
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (role === 'patient' && !needsPatientOnboarding) {
      return subscribePatientProfile(firebaseUser.uid, (profile) => {
        setPatientProfile(profile);
        if (!profile) {
          setNeedsPatientOnboarding(true);
        }
      });
    }
    if (role === 'doctor') {
      return subscribeDoctorProfile(firebaseUser.uid, (docData) => {
        setDoctorProfile(docData);
      });
    }
    return undefined;
  }, [authReady, firebaseUser, role, needsPatientOnboarding]);

  const loginPatientEmail = useCallback(async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const roleDoc = await fetchUserRoleDoc(cred.user.uid);
      if (roleDoc?.role === 'doctor') {
        await signOut(auth);
        throw new Error('Doctor accounts must sign in through the Doctor Portal.');
      }
      if (roleDoc?.role === 'admin' || cred.user.email === ADMIN_EMAIL) {
        await signOut(auth);
        throw new Error('Administrator accounts must sign in through the Hospital Admin portal.');
      }
      await resolveUserSession(cred.user);
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, [resolveUserSession]);

  const registerPatientEmail = useCallback(
    async (input: {
      fullName: string;
      age: number;
      gender: GenderType;
      email: string;
      phone: string;
      medicalCondition: string;
      password: string;
    }) => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
        try {
          await updateProfile(cred.user, { displayName: input.fullName.trim() });
        } catch {
          // Non-critical
        }
        await registerPatientRecords({
          uid: cred.user.uid,
          fullName: input.fullName,
          age: input.age,
          gender: input.gender,
          email: input.email.trim(),
          phone: input.phone,
          medicalCondition: input.medicalCondition,
        });
        setRole('patient');
        setNeedsPatientOnboarding(false);
      } catch (err) {
        const msg = mapFirebaseAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const loginPatientGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      if (cred.user.email === ADMIN_EMAIL && cred.user.emailVerified) {
        setRole('admin');
        setNeedsPatientOnboarding(false);
        return;
      }
      const roleDoc = await fetchUserRoleDoc(cred.user.uid);
      if (roleDoc?.role === 'doctor') {
        await signOut(auth);
        throw new Error('This Google account belongs to an authorized Doctor. Please use the Doctor Portal.');
      }
      await resolveUserSession(cred.user);
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, [resolveUserSession]);

  const completeGooglePatientOnboarding = useCallback(
    async (input: {
      fullName: string;
      age: number;
      gender: GenderType;
      phone: string;
      medicalCondition: string;
    }) => {
      if (!firebaseUser) throw new Error('Please sign in first.');
      setAuthBusy(true);
      setAuthError(null);
      try {
        await registerPatientRecords({
          uid: firebaseUser.uid,
          fullName: input.fullName,
          age: input.age,
          gender: input.gender,
          email: firebaseUser.email || 'patient@medflow.local',
          phone: input.phone,
          medicalCondition: input.medicalCondition,
        });
        setRole('patient');
        setNeedsPatientOnboarding(false);
      } catch (err) {
        const msg = mapFirebaseAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setAuthBusy(false);
      }
    },
    [firebaseUser]
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const loginDoctorEmail = useCallback(async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const roleDoc = await fetchUserRoleDoc(cred.user.uid);
      const docProf = roleDoc?.role === 'doctor' ? await fetchDoctorDoc(cred.user.uid) : null;
      if (roleDoc?.role !== 'doctor' || !docProf) {
        await signOut(auth);
        throw new Error(
          'Access denied: This account is not registered as an authorized hospital doctor. Only Hospital Administrators can issue doctor accounts.'
        );
      }
      setRole('doctor');
      setDoctorProfile(docProf);
      setNeedsPatientOnboarding(false);
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const loginDoctorGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const roleDoc = await fetchUserRoleDoc(cred.user.uid);
      const docProf = roleDoc?.role === 'doctor' ? await fetchDoctorDoc(cred.user.uid) : null;
      if (roleDoc?.role !== 'doctor' || !docProf) {
        await signOut(auth);
        throw new Error(
          'Unauthorized Google account: Doctor portal access is restricted to administrator-provisioned doctors.'
        );
      }
      setRole('doctor');
      setDoctorProfile(docProf);
      setNeedsPatientOnboarding(false);
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const loginAdminGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const isMainAdmin = cred.user.email === ADMIN_EMAIL && cred.user.emailVerified;
      let isAdminDoc = false;
      if (!isMainAdmin) {
        const snap = await getDoc(doc(db, 'admins', cred.user.uid)).catch(() => null);
        isAdminDoc = Boolean(snap?.exists());
      }
      if (!isMainAdmin && !isAdminDoc) {
        await signOut(auth);
        throw new Error(`Admin access requires an authorized administrator account (${ADMIN_EMAIL}).`);
      }
      setRole('admin');
      setNeedsPatientOnboarding(false);
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setRole(null);
      setPatientProfile(null);
      setDoctorProfile(null);
      setNeedsPatientOnboarding(false);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  return (
    <FirebaseAuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        role,
        needsPatientOnboarding,
        patientProfile,
        doctorProfile,
        authBusy,
        authError,
        clearAuthError,
        loginPatientEmail,
        registerPatientEmail,
        completeGooglePatientOnboarding,
        loginPatientGoogle,
        requestPasswordReset,
        loginDoctorEmail,
        loginDoctorGoogle,
        loginAdminGoogle,
        logout,
      }}
    >
      {children}
    </FirebaseAuthContext.Provider>
  );
}

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseAuthProvider.');
  }
  return ctx;
}
