import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported, logEvent, type Analytics } from 'firebase/analytics';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

// Connected Firebase project configuration (user-provided medinova-f439e)
export const firebaseConfig = {
  apiKey: 'AIzaSyCYV9HAgISXJRBNr8J0Y5r1QSk9uikmAbI',
  authDomain: 'medinova-f439e.firebaseapp.com',
  projectId: 'medinova-f439e',
  storageBucket: 'medinova-f439e.firebasestorage.app',
  messagingSenderId: '1088717158739',
  appId: '1:1088717158739:web:0fbad5fcda215ea94c49a6',
  measurementId: 'G-0Y9JNJD5BK',
};

export const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
export const db = getFirestore(app);
export const storage = getStorage(app);

let analyticsInstance: Analytics | null = null;
let analyticsPromise: Promise<Analytics | null> | null = null;

export function initAnalytics(): Promise<Analytics | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!analyticsPromise) {
    analyticsPromise = isSupported()
      .then((supported) => {
        if (!supported) return null;
        analyticsInstance = getAnalytics(app);
        return analyticsInstance;
      })
      .catch(() => null);
  }
  return analyticsPromise;
}

export function trackEvent(eventName: string, params?: Record<string, string | number | boolean>): void {
  if (analyticsInstance) {
    try {
      logEvent(analyticsInstance, eventName, params);
    } catch {
      // Ignore analytics failures gracefully
    }
    return;
  }
  void initAnalytics().then((instance) => {
    if (!instance) return;
    try {
      logEvent(instance, eventName, params);
    } catch {
      // Ignore analytics failures gracefully
    }
  });
}

void initAnalytics();

// Structured Firestore error handling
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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(error instanceof Error ? error.message : 'Database request failed.');
}

// Non-blocking startup connectivity probe
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'articles', 'connection-check'));
    return true;
  } catch (err) {
    if (err instanceof Error && err.message.toLowerCase().includes('offline')) {
      console.warn('Firestore appears offline. Please verify Firebase Console setup.');
      return false;
    }
    return true;
  }
}

void testFirestoreConnection();
