import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';

const ENV_SPEC = [
  {
    key: 'VITE_FIREBASE_API_KEY',
    value: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  },
  {
    key: 'VITE_FIREBASE_AUTH_DOMAIN',
    value: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  },
  {
    key: 'VITE_FIREBASE_PROJECT_ID',
    value: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  },
  {
    key: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
    value: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  },
  {
    key: 'VITE_FIREBASE_APP_ID',
    value: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
  },
] as const;

export const missingFirebaseEnvVars: string[] = ENV_SPEC.filter(
  ({ value }) => !value || value.trim() === '' || value.startsWith('MY_')
).map(({ key }) => key);

export const isFirebaseConfigured = missingFirebaseEnvVars.length === 0;

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

if (isFirebaseConfigured) {
  const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as
    | string
    | undefined;

  app = initializeApp({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    ...(storageBucket ? { storageBucket } : {}),
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  });
  auth = getAuth(app);
  db = getFirestore(app);
}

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

export { app, auth, db };
