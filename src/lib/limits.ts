import { collection, getDocs, doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

export interface Plan {
  id: string; // e.g. 'free', 'standard', 'premium' (all lowercase/custom ID)
  name: string; // e.g. 'Free', 'Standard', 'Premium'
  maxPax: number;
  maxWebsites: number;
}

export const SYSTEM_LIMITS = {
  DEFAULT_MAX_PAX: 30,
  DEFAULT_MAX_WEBSITES: 1,
};

export const DEFAULT_PLANS: Record<string, Plan> = {
  free: {
    id: 'free',
    name: 'Free',
    maxPax: 30,
    maxWebsites: 1,
  },
  standard: {
    id: 'standard',
    name: 'Standard',
    maxPax: 100,
    maxWebsites: 1,
  },
};

export const PLAN_FEATURES = {
  free: {
    summary: 'Includes 1 live wedding website and up to 30 guest RSVPs.',
    features: [
      '1 live wedding website',
      'Up to 30 guest RSVPs',
      '3 curated color palettes',
      'Up to 7 custom pages, sections & blocks',
      'Ceremony, map, FAQ & RSVP blocks',
      'Typography switcher & custom link',
    ],
  },
  standard: {
    summary: 'Up to 100 guest RSVPs, all 12 palettes, seating charts, and gift tracking.',
    features: [
      '1 live wedding website',
      'Up to 100 guest RSVPs & companions',
      'All 12 color palettes & custom colors',
      'Unlimited custom pages, sections & blocks',
      'Custom logo & image library uploads',
      'Table seating chart & Word (.docx) export',
      'Live check-in, gift tracker & Excel (.xlsx) export',
    ],
  },
} as const;

// Global cache of plans to ensure immediate, zero-latency synchronous reads during rendering
let cachedPlans: Plan[] = Object.values(DEFAULT_PLANS);

export function getCachedPlans(): Plan[] {
  return cachedPlans;
}

export function setCachedPlans(plans: Plan[]) {
  cachedPlans = plans;
}

/**
 * Gets a clean, lowercase id for role/plan lookup
 */
export function getPlanLimit(roleOrPlanId: string | undefined, plansList: Plan[] = cachedPlans): Plan {
  let cleanId = (roleOrPlanId || 'free').toLowerCase();
  if (cleanId === 'superadmin' || cleanId === 'premium') cleanId = 'standard';
  const found = plansList.find(p => p.id === cleanId);
  if (found) return found;
  return DEFAULT_PLANS[cleanId] || DEFAULT_PLANS.free;
}

/**
 * Resolves user guest limit maxPax:
 * 1. User custom override (profile.maxPax)
 * 2. Assigned plan limit (plan.maxPax)
 * 3. System default value
 */
export function getUserMaxPax(profile: any, plansList: Plan[] = cachedPlans): number {
  if (!profile) return SYSTEM_LIMITS.DEFAULT_MAX_PAX;
  if (profile.maxPax !== undefined && profile.maxPax !== null) {
    return profile.maxPax;
  }
  const planId = profile.planId || profile.role || 'free';
  const plan = getPlanLimit(planId, plansList);
  return plan.maxPax ?? SYSTEM_LIMITS.DEFAULT_MAX_PAX;
}

/**
 * Resolves effective max guest capacity for a specific wedding event:
 * Base account/plan limit + single verified active capacity package bonus (never stacked).
 */
export function getEventMaxPax(
  ownerProfile: any,
  wedding: { maxPax?: number; activeCapacityPackage?: { guests?: number } | null; capacityBonusGuests?: number } | null | undefined,
  plansList: Plan[] = cachedPlans
): number {
  const baseLimit = getUserMaxPax(ownerProfile, plansList);
  const bonus =
    wedding?.activeCapacityPackage && typeof wedding.activeCapacityPackage.guests === 'number' && wedding.activeCapacityPackage.guests > 0
      ? wedding.activeCapacityPackage.guests
      : 0;
  return baseLimit + bonus;
}

/**
 * Resolves user websites limit:
 * 1. User custom override (profile.maxWebsites)
 * 2. Assigned plan limit (plan.maxWebsites)
 * 3. System default value
 */
export function getUserMaxWebsites(profile: any, plansList: Plan[] = cachedPlans): number {
  if (!profile) return SYSTEM_LIMITS.DEFAULT_MAX_WEBSITES;
  if (profile.maxWebsites !== undefined && profile.maxWebsites !== null) {
    return profile.maxWebsites;
  }
  const planId = profile.planId || profile.role || 'free';
  const plan = getPlanLimit(planId, plansList);
  return plan.maxWebsites ?? SYSTEM_LIMITS.DEFAULT_MAX_WEBSITES;
}

/**
 * Seed the plans to the Firestore database if they do not exist
 */
export async function bootstrapPlans(plansList: Plan[] = Object.values(DEFAULT_PLANS)): Promise<void> {
  try {
    for (const plan of plansList) {
      const planDocRef = doc(db, 'plans', plan.id);
      await setDoc(planDocRef, plan, { merge: true });
    }
    console.log('Plans bootstrapped successfully in database.');
  } catch (error) {
    console.error('Failed to bootstrap plans:', error);
  }
}
