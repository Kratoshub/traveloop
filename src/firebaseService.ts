import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc as firestoreDoc,
  getDoc as getFirestoreDoc,
  getDocs,
  orderBy,
  query,
  setDoc as setFirestoreDoc,
  writeBatch,
} from 'firebase/firestore';
import type { Trip, UserProfile } from './types';
import { firebaseAuth, firebaseReady, firestore } from './firebase';

export interface FirebaseWorkspace {
  profile: UserProfile;
  trips: Trip[];
  selectedTripId: string;
}

interface WorkspaceStateDoc {
  selectedTripId: string;
  updatedAt: string;
}

export { firebaseReady };

export function observeAuthState(callback: Parameters<typeof onAuthStateChanged>[1]) {
  if (!firebaseAuth) {
    return () => undefined;
  }

  return onAuthStateChanged(firebaseAuth, callback);
}

export async function signIn(email: string, password: string) {
  if (!firebaseAuth) {
    throw new Error('Firebase is not configured.');
  }
  return signInWithEmailAndPassword(firebaseAuth, email, password);
}

export async function signUp(email: string, password: string, displayName: string) {
  if (!firebaseAuth) {
    throw new Error('Firebase is not configured.');
  }
  try {
    const result = await createUserWithEmailAndPassword(firebaseAuth, email, password);
    if (displayName.trim()) {
      await updateProfile(result.user, { displayName });
    }
    return result.user;
  } catch (error) {
    console.error('SignUp error:', error);
    throw error;
  }
}

export async function requestPasswordReset(email: string) {
  if (!firebaseAuth) {
    throw new Error('Firebase is not configured.');
  }
  return sendPasswordResetEmail(firebaseAuth, email);
}

export async function signOutCurrentUser() {
  if (!firebaseAuth) {
    return;
  }
  return signOut(firebaseAuth);
}

export async function loadWorkspace(uid: string) {
  if (!firestore) {
    throw new Error('Firestore is not configured.');
  }

  const userRoot = firestoreDoc(firestore, 'users', uid);
  const [profileSnapshot, stateSnapshot, tripsSnapshot] = await Promise.all([
    getFirestoreDoc(firestoreDoc(userRoot, 'profile', 'main')),
    getFirestoreDoc(firestoreDoc(userRoot, 'meta', 'state')),
    getDocs(query(collection(userRoot, 'trips'), orderBy('createdAt', 'desc'))),
  ]);

  if (!profileSnapshot.exists() && !stateSnapshot.exists() && tripsSnapshot.empty) {
    return null;
  }

  return {
    profile: profileSnapshot.exists() ? (profileSnapshot.data() as UserProfile) : undefined,
    selectedTripId: stateSnapshot.exists() ? (stateSnapshot.data() as WorkspaceStateDoc).selectedTripId : undefined,
    trips: tripsSnapshot.docs.map((snapshot) => snapshot.data() as Trip),
  } satisfies Partial<FirebaseWorkspace>;
}

export async function saveWorkspace(uid: string, workspace: FirebaseWorkspace) {
  if (!firestore) {
    throw new Error('Firestore is not configured.');
  }

  const userRoot = firestoreDoc(firestore, 'users', uid);
  const batch = writeBatch(firestore);
  const existingTripsSnapshot = await getDocs(collection(userRoot, 'trips'));
  const nextTripIds = new Set(workspace.trips.map((trip) => trip.id));

  batch.set(firestoreDoc(userRoot, 'profile', 'main'), workspace.profile, { merge: true });
  batch.set(
    firestoreDoc(userRoot, 'meta', 'state'),
    {
      selectedTripId: workspace.selectedTripId,
      updatedAt: new Date().toISOString(),
    } satisfies WorkspaceStateDoc,
    { merge: true },
  );

  workspace.trips.forEach((trip) => {
    batch.set(firestoreDoc(collection(userRoot, 'trips'), trip.id), trip, { merge: true });
  });

  existingTripsSnapshot.docs.forEach((snapshot) => {
    if (!nextTripIds.has(snapshot.id)) {
      batch.delete(snapshot.ref);
    }
  });

  await batch.commit();
}

export async function deleteWorkspace(uid: string) {
  if (!firestore) {
    return;
  }

  const userRoot = firestoreDoc(firestore, 'users', uid);
  const [profileSnapshot, stateSnapshot, tripsSnapshot] = await Promise.all([
    getFirestoreDoc(firestoreDoc(userRoot, 'profile', 'main')),
    getFirestoreDoc(firestoreDoc(userRoot, 'meta', 'state')),
    getDocs(collection(userRoot, 'trips')),
  ]);

  const batch = writeBatch(firestore);

  if (profileSnapshot.exists()) {
    batch.delete(firestoreDoc(userRoot, 'profile', 'main'));
  }

  if (stateSnapshot.exists()) {
    batch.delete(firestoreDoc(userRoot, 'meta', 'state'));
  }

  tripsSnapshot.docs.forEach((snapshot) => {
    batch.delete(snapshot.ref);
  });

  await batch.commit();
}
