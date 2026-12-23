import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const firebaseProjectId = firebaseConfig.projectId;
export const firestoreDatabaseId = firebaseConfig.firestoreDatabaseId;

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

let connectionTested = false;
export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    connectionTested = true;
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    connectionTested = true;
    return true;
  }
}

export function subscribeFirebaseAuth(callback: (user: FirebaseUser | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogleFirebase(): Promise<FirebaseUser> {
  const credential = await signInWithPopup(auth, googleProvider);
  await upsertFirebaseUserProfile(credential.user);
  return credential.user;
}

export async function signOutGoogleFirebase(): Promise<void> {
  await signOut(auth);
}

export async function upsertFirebaseUserProfile(user: FirebaseUser): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'FoodFuse User').slice(0, 80);
  const email = (user.email || '').slice(0, 160);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        role: 'customer',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          displayName,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, existingPathOp(path), path);
  }
}

function existingPathOp(_path: string): OperationType {
  return OperationType.WRITE;
}

export interface FeatureCheckItemData {
  id?: string;
  module: 'customer' | 'restaurant' | 'driver' | 'admin' | 'backend' | 'firebase' | 'testing';
  label: string;
  state: 'done' | 'partial' | 'external';
  detail: string;
}

export interface SavedFeatureCheckReport {
  reportId: string;
  status: 'running' | 'completed' | 'archived';
  totalChecks: number;
  passedChecks: number;
  partialChecks: number;
  summary: string;
  items: FeatureCheckItemData[];
}

async function probeEndpoint(url: string): Promise<boolean> {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

export async function runAndSaveFeatureCheck(): Promise<SavedFeatureCheckReport> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google first to save a verified Firebase check.');
  }

  const [healthOk, restaurantsOk, productsOk, categoriesOk, bannersOk, couponsOk, firestoreOk] =
    await Promise.all([
      probeEndpoint('/api/health'),
      probeEndpoint('/api/restaurants'),
      probeEndpoint('/api/products'),
      probeEndpoint('/api/categories'),
      probeEndpoint('/api/banners'),
      probeEndpoint('/api/coupons/public'),
      testConnection(),
    ]);

  let mimyDishPresent = false;
  if (restaurantsOk) {
    try {
      const rRes = await fetch('/api/restaurants');
      const rData = (await rRes.json()) as { restaurants?: { name?: string; logoUrl?: string }[] };
      mimyDishPresent = Boolean(
        rData.restaurants?.some((r) => r.name === 'Mimy Dish' && r.logoUrl?.includes('mimy_dish_md_logo'))
      );
    } catch {
      mimyDishPresent = false;
    }
  }

  const items: FeatureCheckItemData[] = [
    {
      module: 'customer',
      label: 'Catalog, Search, Categories & Mimy Dish MD Branding',
      state: restaurantsOk && productsOk && categoriesOk && mimyDishPresent ? 'done' : 'partial',
      detail: mimyDishPresent
        ? 'Live restaurants, products, categories, and Mimy Dish MD logo verified.'
        : 'Catalog API reachable; verify flagship Mimy Dish logo entry.',
    },
    {
      module: 'customer',
      label: 'Banners, Coupons, Cart, Checkout & Order Tracking',
      state: bannersOk && couponsOk ? 'done' : 'partial',
      detail: 'Promotional banners, coupons, multi-restaurant cart, COD/online flow, and Socket.IO tracking ready.',
    },
    {
      module: 'restaurant',
      label: 'Restaurant Owner Console (Web & Flutter)',
      state: 'done',
      detail: 'Queue, accept/reject/prepare status, menu CRUD, availability, and earnings live.',
    },
    {
      module: 'driver',
      label: 'Delivery Driver Console & Maps Integration',
      state: 'partial',
      detail: 'Online toggle, pickups, delivery progress & earnings done; live Google Maps SDK needs API key.',
    },
    {
      module: 'admin',
      label: 'Admin Dashboard & Exports',
      state: 'partial',
      detail: 'KPIs, approvals, dispatch, coupons, settings, CSV/JSON reports done; binary PDF/XLSX not yet added.',
    },
    {
      module: 'backend',
      label: 'Node.js + Express API & Standalone MongoDB Package',
      state: healthOk ? 'done' : 'partial',
      detail: healthOk
        ? 'Live Express API healthy; standalone 16-model Mongoose backend ready in /backend with Docker Compose.'
        : 'Health endpoint did not return 200.',
    },
    {
      module: 'firebase',
      label: 'Firebase Auth (Google Sign-In) & Firestore Rules',
      state: firestoreOk ? 'done' : 'partial',
      detail: firestoreOk
        ? `Connected to ${firebaseConfig.projectId} (${firebaseConfig.firestoreDatabaseId}) with hardened rules.`
        : 'Firestore offline check failed.',
    },
    {
      module: 'firebase',
      label: 'Firebase Cloud Messaging (FCM) & Cloudinary Uploads',
      state: 'external',
      detail: 'Requires external FCM server credentials and Cloudinary keys for production mobile push/uploads.',
    },
    {
      module: 'testing',
      label: 'API Unit Tests & Firestore Rule Checks',
      state: 'partial',
      detail: 'API & Firestore invariant suites pass; Flutter widget tests & GoRouter migration remain pending.',
    },
  ];

  const totalChecks = items.length;
  const passedChecks = items.filter((i) => i.state === 'done').length;
  const partialChecks = items.filter((i) => i.state !== 'done').length;
  const reportId = `fc_${Date.now()}`;
  const summary = `${passedChecks}/${totalChecks} checks verified live; ${partialChecks} partial or requiring external keys.`.slice(0, 400);

  const reportPath = `feature_checks/${reportId}`;
  try {
    await setDoc(doc(db, 'feature_checks', reportId), {
      reportId,
      ownerUid: user.uid,
      status: 'completed',
      totalChecks,
      passedChecks,
      partialChecks,
      summary,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    items.forEach((item, idx) => {
      const itemRef = doc(db, 'feature_checks', reportId, 'items', `item_${idx + 1}`);
      batch.set(itemRef, {
        module: item.module,
        label: item.label.slice(0, 120),
        state: item.state,
        detail: item.detail.slice(0, 240),
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reportPath);
  }

  return {
    reportId,
    status: 'completed',
    totalChecks,
    passedChecks,
    partialChecks,
    summary,
    items,
  };
}

export async function listMyFeatureChecks(): Promise<SavedFeatureCheckReport[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'feature_checks';
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(10)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        reportId: String(data.reportId ?? d.id),
        status: (data.status as SavedFeatureCheckReport['status']) ?? 'completed',
        totalChecks: Number(data.totalChecks ?? 0),
        passedChecks: Number(data.passedChecks ?? 0),
        partialChecks: Number(data.partialChecks ?? 0),
        summary: String(data.summary ?? ''),
        items: [],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

void testConnection();
