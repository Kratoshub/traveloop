import { getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

// Debug logging - remove in production
const allEnvKeys = Object.keys(import.meta.env).filter(key => key.includes('FIREBASE'));
console.log('🔥 Firebase Config Status:');
console.log('  API Key:', firebaseConfig.apiKey ? '✓' : '✗');
console.log('  Auth Domain:', firebaseConfig.authDomain ? '✓' : '✗');
console.log('  Project ID:', firebaseConfig.projectId ? '✓' : '✗');
console.log('  App ID:', firebaseConfig.appId ? '✓' : '✗');
console.log('  All FIREBASE env vars found:', allEnvKeys.length);
if (allEnvKeys.length === 0) {
  console.warn('⚠️ WARNING: No FIREBASE environment variables found. App will run in local mode.');
  console.warn('   Make sure .env file exists in the project root with VITE_FIREBASE_* variables.');
}

export const firebaseReady = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId,
);

if (!firebaseReady) {
  console.warn('⚠️ Firebase is not ready. App will use local mode.');
}

export const firebaseApp = firebaseReady ? getApps().length ? getApps()[0] : initializeApp(firebaseConfig) : null;
export const firebaseAuth = firebaseApp ? getAuth(firebaseApp) : null;
export const firestore = firebaseApp ? getFirestore(firebaseApp) : null;
