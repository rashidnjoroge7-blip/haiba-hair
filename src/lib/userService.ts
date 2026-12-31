import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { Order, UserProfile } from './types';
import { userProfileSchema, validateOrThrow } from './validation';

const USERS_COLLECTION = 'users';
const ORDERS_COLLECTION = 'orders';

export type UserProfileInput = Omit<UserProfile, 'uid' | 'createdAt' | 'updatedAt'>;

export function mapAuthErrorMessage(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your details and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not yet enabled in Firebase Console. Please use Google Sign-In below or ask the store owner to enable Email/Password under Authentication → Sign-in method.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in window was closed before completing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error — please check your internet connection and try again.';
    case 'auth/requires-recent-login':
      return 'For your security, please sign out and sign back in before deleting your account.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact HaibaHair concierge for assistance.';
    default:
      if (err instanceof Error && err.message && !err.message.startsWith('{')) {
        return err.message;
      }
      return 'Authentication could not be completed. Please try again.';
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  if (!uid) return null;
  const path = `${USERS_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, USERS_COLLECTION, uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserProfile(
  uid: string,
  input: UserProfileInput,
): Promise<UserProfile> {
  const validated = validateOrThrow(userProfileSchema, {
    uid,
    displayName: input.displayName,
    email: input.email,
    phone: input.phone,
    deliveryZoneId: input.deliveryZoneId,
    deliveryAddress: input.deliveryAddress,
    marketingOptIn: input.marketingOptIn,
  });

  const ref = doc(db, USERS_COLLECTION, uid);
  const path = `${USERS_COLLECTION}/${uid}`;

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        displayName: validated.displayName,
        email: validated.email,
        phone: validated.phone,
        deliveryZoneId: validated.deliveryZoneId,
        deliveryAddress: validated.deliveryAddress,
        marketingOptIn: validated.marketingOptIn,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: validated.uid,
        displayName: validated.displayName,
        email: validated.email,
        phone: validated.phone,
        deliveryZoneId: validated.deliveryZoneId,
        deliveryAddress: validated.deliveryAddress,
        marketingOptIn: validated.marketingOptIn,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const fresh = await getDoc(ref);
    if (fresh.exists()) return fresh.data() as UserProfile;
    return validated;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteUserProfile(uid: string): Promise<void> {
  if (!uid) return;
  const path = `${USERS_COLLECTION}/${uid}`;
  try {
    await deleteDoc(doc(db, USERS_COLLECTION, uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function getOrderTimestampMs(order: Order): number {
  const raw = order.createdAt;
  if (!raw) return 0;
  if (raw instanceof Timestamp) return raw.toMillis();
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export async function listCustomerOrders(uid: string): Promise<Order[]> {
  if (!uid) return [];
  try {
    // Query without orderBy to avoid requiring a manual composite index; sort client-side.
    const q = query(
      collection(db, ORDERS_COLLECTION),
      where('customerUid', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Order)
      .sort((a, b) => getOrderTimestampMs(b) - getOrderTimestampMs(a));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, ORDERS_COLLECTION);
  }
}

export function isSafeAvatarUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}
