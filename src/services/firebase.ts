import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';

function readTrimmedEnv(raw: string | undefined): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

const apiKey = readTrimmedEnv(
  import.meta.env.VITE_FIREBASE_API_KEY as string | undefined
);
const authDomain = readTrimmedEnv(
  import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined
);
const projectId = readTrimmedEnv(
  import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined
);
const messagingSenderId = readTrimmedEnv(
  import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined
);
const appId = readTrimmedEnv(
  import.meta.env.VITE_FIREBASE_APP_ID as string | undefined
);
const storageBucket = readTrimmedEnv(
  import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined
);

const ENV_SPEC = [
  { key: 'VITE_FIREBASE_API_KEY', value: apiKey },
  { key: 'VITE_FIREBASE_AUTH_DOMAIN', value: authDomain },
  { key: 'VITE_FIREBASE_PROJECT_ID', value: projectId },
  { key: 'VITE_FIREBASE_MESSAGING_SENDER_ID', value: messagingSenderId },
  { key: 'VITE_FIREBASE_APP_ID', value: appId },
] as const;

export const missingFirebaseEnvVars: string[] = ENV_SPEC.filter(
  ({ value }) => !value || value.startsWith('MY_')
).map(({ key }) => key);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let firebaseInitError: string | null = null;

if (missingFirebaseEnvVars.length === 0) {
  try {
    app = initializeApp({
      apiKey,
      authDomain,
      projectId,
      ...(storageBucket ? { storageBucket } : {}),
      messagingSenderId,
      appId,
    });
    auth = getAuth(app);
    db = getFirestore(app);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    firebaseInitError = `Variables VITE_FIREBASE_* inválidas al inicializar Firebase: ${msg}`;
    app = null;
    auth = null;
    db = null;
  }
}

export const isFirebaseConfigured =
  missingFirebaseEnvVars.length === 0 &&
  firebaseInitError === null &&
  auth !== null &&
  db !== null;

export async function testFirestoreConnection(): Promise<boolean> {
  if (!db) return false;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Verifica tu configuración de Firebase.');
    }
    return false;
  }
}

export { app, auth, db, firebaseInitError };
