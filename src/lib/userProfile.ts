import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { db, auth } from './firebase';
import { User, signOut, onAuthStateChanged } from 'firebase/auth';

export interface UserProfile {
  uid: string;
  displayName: string | null;
  email: string | null;
  role: 'free' | 'standard' | 'premium' | 'superadmin';
  status: 'active' | 'suspended';
  createdAt: string;
  lastLogin: string;
  planId?: string;
  maxPax?: number;
  maxWebsites?: number;
}

export const SUPERADMIN_UIDS = ['NVAOxUq8EER3UrqbCGj4dV2LvL92'];

// In-memory only cache set strictly after verifying /admins/{uid} in Firestore.
// Never read or trust admin status from localStorage/sessionStorage.
let verifiedAdminUidInSession: string | null = null;

export function setLocalAdminInSession(val: boolean, uid?: string | null) {
  if (val && uid) {
    verifiedAdminUidInSession = uid;
  } else {
    verifiedAdminUidInSession = null;
  }
  try {
    localStorage.removeItem('invitaka_isAdmin');
  } catch (e) {}
}

// Automatically clear the in-memory administration state on Firebase signOut/auth changes
onAuthStateChanged(auth, (authUser) => {
  if (!authUser || (verifiedAdminUidInSession && authUser.uid !== verifiedAdminUidInSession)) {
    setLocalAdminInSession(false);
  }
});

export function isSuperAdmin(email: string | null | undefined, uid?: string | null | undefined): boolean {
  const currentUid = uid || auth.currentUser?.uid;
  if (!currentUid) {
    return false;
  }
  if (verifiedAdminUidInSession && verifiedAdminUidInSession === currentUid) {
    return true;
  }
  return SUPERADMIN_UIDS.includes(currentUid);
}

export function isSuperAdminOrOwner(email: string | null | undefined, uid?: string | null | undefined): boolean {
  return isSuperAdmin(email, uid);
}

/**
 * Fetches the user profile from Firestore without creating it.
 */
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  // Check admins collection first
  try {
    const adminSnap = await getDoc(doc(db, 'admins', uid));
    if (adminSnap.exists()) {
      setLocalAdminInSession(true, uid);
      return {
        uid,
        role: 'superadmin',
        displayName: adminSnap.data()?.displayName || 'Super Admin',
        email: adminSnap.data()?.email || null,
        status: 'active',
        createdAt: adminSnap.data()?.createdAt || new Date().toISOString(),
        lastLogin: new Date().toISOString(),
      };
    }
  } catch (e) {
    console.warn("Error looking up admin profile, falling back", e);
  }

  const userDocRef = doc(db, 'users', uid);
  const snap = await getDoc(userDocRef);
  if (snap.exists()) {
    return snap.data() as UserProfile;
  }
  return null;
}

/**
 * Syncs and fetches the user profile from Firestore users collection
 * @param createIfMissing Defaults to true. If false, returns null if profile doesn't exist.
 */
export async function syncUserProfile(user: User, createIfMissing: boolean = true): Promise<UserProfile | null> {
  const nowStr = new Date().toISOString();
  
  // 1. Check if user is inside /admins collection
  let isAdmin = false;
  try {
    const adminDocRef = doc(db, 'admins', user.uid);
    const adminSnap = await getDoc(adminDocRef);
    if (adminSnap.exists()) {
      isAdmin = true;
      setLocalAdminInSession(true, user.uid);
    }
  } catch (err) {
    console.warn("Sync: Error reading admin collection, falling back.", err);
  }

  if (!isAdmin && isSuperAdmin(user.email, user.uid)) {
    isAdmin = true;
    setLocalAdminInSession(true, user.uid);
  }

  // 2. If the user is a superadmin, return early and bypass /users collection writes
  if (isAdmin) {
    return {
      uid: user.uid,
      displayName: user.displayName || 'Super Admin',
      email: user.email,
      role: 'superadmin',
      status: 'active',
      createdAt: nowStr,
      lastLogin: nowStr,
    };
  }

  // Otherwise, standard user sync flow
  const userDocRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userDocRef);
    if (!snap.exists()) {
      if (!createIfMissing) return null;

      const newProfile: UserProfile = {
        uid: user.uid,
        displayName: user.displayName || 'User',
        email: user.email,
        role: 'free',
        planId: 'free',
        status: 'active',
        createdAt: nowStr,
        lastLogin: nowStr,
      };
      await setDoc(userDocRef, newProfile);
      return newProfile;
    } else {
      const data = snap.data() as UserProfile;
      const updatedProfile: Partial<UserProfile> = {
        lastLogin: nowStr,
        displayName: user.displayName || data.displayName || 'User',
        role: data.role || 'free',
        planId: data.planId || data.role || 'free',
      };
      await updateDoc(userDocRef, updatedProfile);
      return {
        ...data,
        ...updatedProfile,
      } as UserProfile;
    }
  } catch (err) {
    console.warn("Failed to sync user profile. Falling back.", err);
    return {
      uid: user.uid,
      displayName: user.displayName || 'Guest',
      email: user.email,
      role: 'free',
      status: 'active',
      createdAt: nowStr,
      lastLogin: nowStr,
    };
  }
}

/**
 * Subscribes to changes on a user profile.
 */
export function isUserSuspended(profile: UserProfile | null): boolean {
  return profile?.status === 'suspended';
}
