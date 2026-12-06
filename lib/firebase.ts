import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer, type Firestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);

const ADMIN_VERIFY_APP_NAME = 'votecom-admin-verify';

export function getIsolatedAdminVerifyClients(): {
  verifyAuth: Auth;
  verifyDb: Firestore;
} {
  const existing = getApps().find((a) => a.name === ADMIN_VERIFY_APP_NAME);
  const verifyApp = existing ?? initializeApp(firebaseConfig, ADMIN_VERIFY_APP_NAME);
  let verifyAuth: Auth;
  if (existing) {
    verifyAuth = getAuth(verifyApp);
  } else {
    try {
      verifyAuth = initializeAuth(verifyApp, {
        persistence: inMemoryPersistence,
        popupRedirectResolver: browserPopupRedirectResolver,
      });
    } catch {
      verifyAuth = getAuth(verifyApp);
    }
  }
  const verifyDb = getFirestore(verifyApp, firebaseConfig.firestoreDatabaseId);
  return { verifyAuth, verifyDb };
}

if (typeof window !== 'undefined') {
  setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback to Firebase default persistence if browser storage is restricted
  });
}

let connectionChecked = false;

export async function testConnection(): Promise<boolean> {
  if (connectionChecked) return true;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}
