import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';
import { getAuth, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

export const ADMIN_EMAIL = 'thilakdc358@gmail.com';

const firebaseConfig = {
  apiKey: 'AIzaSyBRQGrq_jnclX24zoVSFUPiMqgaGCA7wII',
  authDomain: 'hospital-crowd-management.firebaseapp.com',
  projectId: 'hospital-crowd-management',
  storageBucket: 'hospital-crowd-management.firebasestorage.app',
  messagingSenderId: '941322837030',
  appId: '1:941322837030:web:3b7e1e05749a4691ea9ae7',
  measurementId: 'G-3Y4D2MTK52',
};

const existingPrimary = getApps().find((a) => a.name === '[DEFAULT]');
const primaryApp = existingPrimary ?? initializeApp(firebaseConfig);
export const db = getFirestore(primaryApp);
export const auth = getAuth(primaryApp);

export let analytics: Analytics | null = null;
if (typeof window !== 'undefined') {
  void isSupported()
    .then((supported) => {
      if (supported) {
        analytics = getAnalytics(primaryApp);
      }
    })
    .catch(() => {});
}

/**
 * Secondary Firebase app instance used strictly by authenticated Hospital Admins
 * when provisioning new Doctor credentials so the Admin's own session stays active.
 */
export function getSecondaryCreatorAuth(): Auth {
  const name = 'medflow-doctor-creator';
  const existing: FirebaseApp | undefined = getApps().find((a) => a.name === name);
  const secondaryApp = existing ?? initializeApp(firebaseConfig, name);
  return getAuth(secondaryApp);
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
