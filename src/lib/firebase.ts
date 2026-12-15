import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';

interface FirebaseAppletConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

const rawConfig = firebaseAppletConfig as FirebaseAppletConfig;

export const firebaseConfig = {
  apiKey: (rawConfig.apiKey || '').trim(),
  authDomain: (rawConfig.authDomain || '').trim(),
  projectId: (rawConfig.projectId || '').trim(),
  storageBucket: (rawConfig.storageBucket || '').trim(),
  messagingSenderId: (rawConfig.messagingSenderId || '').trim(),
  appId: (rawConfig.appId || '').trim(),
};

export const firestoreDatabaseId: string | undefined =
  typeof rawConfig.firestoreDatabaseId === 'string' && rawConfig.firestoreDatabaseId.trim().length > 0
    ? rawConfig.firestoreDatabaseId.trim()
    : undefined;

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

export const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function initAppFirestore(firebaseApp: FirebaseApp): Firestore {
  const settings = { experimentalAutoDetectLongPolling: true };
  if (firestoreDatabaseId) {
    try {
      return initializeFirestore(firebaseApp, settings, firestoreDatabaseId);
    } catch {
      return getFirestore(firebaseApp, firestoreDatabaseId);
    }
  }
  try {
    return initializeFirestore(firebaseApp, settings);
  } catch {
    return getFirestore(firebaseApp);
  }
}

export const db: Firestore = initAppFirestore(app);
export const auth: Auth | null = getAuth(app);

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
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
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
