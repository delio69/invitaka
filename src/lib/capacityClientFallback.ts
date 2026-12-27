import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import {
  ActiveCapacityPackage,
  CAPACITY_PACKAGE_BY_ID,
  UpgradeQuoteFailure,
  buildPricedPackageOptions,
  calculateCapacityUpgradeQuote,
  isValidCapacityPackageId,
  resolvePackagePricesFromConfig,
} from '@/lib/capacityPackages';

const DEFAULT_PLAN_MAX_PAX: Record<string, number> = {
  free: 30,
  standard: 100,
  premium: 100,
};

function normalizeGuestName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function normalizePaymentRefClient(ref: string): string {
  return ref.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function parseApiJsonOrFallback<T>(
  res: Response,
  fallbackFn: () => Promise<T>
): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return fallbackFn();
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 404 && (!data || !data.code || data.code === 'NOT_FOUND')) {
      return fallbackFn();
    }
    const err: any = new Error(data?.error || `Request failed (${res.status}).`);
    if (data?.code) err.code = data.code;
    if (data) err.data = data;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

async function resolveWeddingClient(weddingIdOrSlug: string) {
  const directRef = doc(db, 'weddings', weddingIdOrSlug);
  const directSnap = await getDoc(directRef);
  if (directSnap.exists()) {
    return { id: directSnap.id, ref: directRef, data: directSnap.data() || {} };
  }
  const slugSnap = await getDocs(
    query(collection(db, 'weddings'), where('slug', '==', weddingIdOrSlug), limit(1))
  );
  if (!slugSnap.empty) {
    const first = slugSnap.docs[0];
    return { id: first.id, ref: first.ref, data: first.data() || {} };
  }
  return null;
}

function resolveBaseMaxPaxClient(
  ownerData: Record<string, any> | null | undefined,
  planData: Record<string, any> | null | undefined
): number {
  if (ownerData && typeof ownerData.maxPax === 'number' && Number.isFinite(ownerData.maxPax) && ownerData.maxPax > 0) {
    return Math.min(50_000, Math.round(ownerData.maxPax));
  }
  if (planData && typeof planData.maxPax === 'number' && Number.isFinite(planData.maxPax) && planData.maxPax > 0) {
    return Math.min(50_000, Math.round(planData.maxPax));
  }
  const roleOrPlan = String(ownerData?.planId || ownerData?.role || 'free').toLowerCase();
  if (roleOrPlan === 'superadmin') return 100;
  return DEFAULT_PLAN_MAX_PAX[roleOrPlan] ?? 30;
}

function extractActivePkgClient(weddingData: Record<string, any> | null | undefined): ActiveCapacityPackage | null {
  const raw = weddingData?.activeCapacityPackage;
  if (!raw || typeof raw !== 'object') return null;
  if (!isValidCapacityPackageId(raw.packageId)) return null;
  const def = CAPACITY_PACKAGE_BY_ID[raw.packageId];
  return {
    packageId: def.id,
    guests: def.guests,
    pricePaid:
      typeof raw.pricePaid === 'number' && Number.isFinite(raw.pricePaid) && raw.pricePaid >= 0
        ? Math.round(raw.pricePaid)
        : def.defaultPrice,
    orderId: typeof raw.orderId === 'string' ? raw.orderId : '',
    activatedAt: typeof raw.activatedAt === 'string' ? raw.activatedAt : '',
    approvedBy: typeof raw.approvedBy === 'string' ? raw.approvedBy : '',
    approvedByEmail: typeof raw.approvedByEmail === 'string' ? raw.approvedByEmail : undefined,
  };
}

async function resolveOwnerEffectiveCapacityClient(
  ownerId: string,
  weddingData: Record<string, any>
) {
  let ownerData: Record<string, any> = {};
  if (ownerId) {
    try {
      const ownerSnap = await getDoc(doc(db, 'users', ownerId));
      if (ownerSnap.exists()) ownerData = ownerSnap.data() || {};
    } catch {
      // Unauthenticated public RSVP flows cannot read /users/{ownerId};
      // wedding.maxPax / baseMaxPax will provide the persisted limit.
      ownerData = {};
    }
  }

  let planData: Record<string, any> | null = null;
  const rawPlan = String(ownerData?.planId || ownerData?.role || 'free').toLowerCase();
  const planId = rawPlan === 'superadmin' || rawPlan === 'premium' ? 'standard' : rawPlan;
  try {
    const planSnap = await getDoc(doc(db, 'plans', planId));
    if (planSnap.exists()) planData = planSnap.data() || null;
  } catch {
    planData = null;
  }

  const activePackage = extractActivePkgClient(weddingData);
  const bonusGuests = activePackage ? activePackage.guests : 0;

  let baseMaxPax = resolveBaseMaxPaxClient(ownerData, planData);
  // If /users/{ownerId} wasn't readable publicly, check weddingData.baseMaxPax/maxPax
  if (!ownerData.maxPax && typeof weddingData.baseMaxPax === 'number' && weddingData.baseMaxPax > 0) {
    baseMaxPax = Math.round(weddingData.baseMaxPax);
  } else if (!ownerData.maxPax && typeof weddingData.maxPax === 'number' && weddingData.maxPax > 0) {
    baseMaxPax = Math.max(1, Math.round(weddingData.maxPax) - bonusGuests);
  }

  return {
    ownerData,
    planData,
    baseMaxPax,
    activePackage,
    bonusGuests,
    effectiveMaxPax: baseMaxPax + bonusGuests,
  };
}

// ─── Capacity Status & Orders ────────────────────────────────────────────────

export async function fetchCapacityStatusHybrid(weddingIdOrSlug: string) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Authentication required.');
  const idToken = await currentUser.getIdToken();

  const res = await fetch(`/api/capacity/status/${encodeURIComponent(weddingIdOrSlug)}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });

  return parseApiJsonOrFallback(res, async () => {
    const resolved = await resolveWeddingClient(weddingIdOrSlug);
    if (!resolved) {
      throw new Error('Wedding event not found.');
    }
    const weddingId = resolved.id;
    const weddingData = resolved.data;
    const ownerId = String(weddingData.ownerId || '');

    const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid)).catch(() => null);
    const isAdmin = Boolean(adminSnap && adminSnap.exists());
    if (!isAdmin && ownerId !== currentUser.uid) {
      throw new Error('You do not have permission to access this event.');
    }

    const [capInfo, configSnap, pendingSnap, rsvpsCountSnap] = await Promise.all([
      resolveOwnerEffectiveCapacityClient(ownerId, weddingData),
      getDoc(doc(db, 'globals', 'app_config')),
      getDocs(
        query(
          collection(db, 'capacity_orders'),
          where('userId', '==', ownerId),
          limit(50)
        )
      ),
      getCountFromServer(query(collection(db, 'rsvps'), where('weddingId', '==', weddingId))),
    ]);

    const prices = resolvePackagePricesFromConfig(configSnap.exists() ? configSnap.data() : null);
    const pendingOrderDoc = pendingSnap.docs.find((d) => {
      const dd = d.data();
      return dd.weddingId === weddingId && dd.status === 'pending';
    });
    const pendingOrder: Record<string, any> | null = pendingOrderDoc
      ? { id: pendingOrderDoc.id, ...(pendingOrderDoc.data() as Record<string, any>) }
      : null;

    const currentGuestCount = rsvpsCountSnap.data().count;
    const packages = buildPricedPackageOptions({
      activePackage: capInfo.activePackage,
      prices,
      hasPendingOrder: !!pendingOrder,
    });

    return {
      weddingId,
      coupleNames: weddingData.coupleNames || weddingId,
      slug: weddingData.slug || weddingId,
      baseMaxPax: capInfo.baseMaxPax,
      activePackage: capInfo.activePackage,
      bonusGuests: capInfo.bonusGuests,
      effectiveMaxPax: capInfo.effectiveMaxPax,
      currentGuestCount,
      remainingGuests: Math.max(0, capInfo.effectiveMaxPax - currentGuestCount),
      pendingOrder,
      packages,
      gcashQrCodeUrl: configSnap.data()?.gcashQrCodeUrl || '',
      gcashAccountHolder: configSnap.data()?.gcashAccountHolder || 'INVITAKA SUPPORT',
    };
  });
}

export async function createCapacityOrderHybrid(payload: {
  weddingId: string;
  packageId: string;
  paymentMethod: 'gcash' | 'messenger';
  referenceNo?: string;
  paymentProofUrl?: string;
  notes?: string;
  idempotencyKey: string;
}) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Authentication required.');
  const idToken = await currentUser.getIdToken();

  const res = await fetch('/api/capacity/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  return parseApiJsonOrFallback(res, async () => {
    const cleanRef = (payload.referenceNo || '').trim();
    const normalizedRef = cleanRef ? normalizePaymentRefClient(cleanRef) : '';
    const cleanProofUrl = (payload.paymentProofUrl || '').trim();

    if (payload.paymentMethod === 'gcash') {
      if (normalizedRef.length < 6) {
        throw new Error('GCash reference number must contain at least 6 alphanumeric characters.');
      }
      if (!cleanProofUrl.startsWith('https://')) {
        throw new Error('A valid HTTPS payment proof screenshot URL is required for GCash orders.');
      }
    }

    const resolved = await resolveWeddingClient(payload.weddingId);
    if (!resolved) throw new Error('Wedding event not found.');
    const weddingId = resolved.id;

    const uid = currentUser.uid;
    const idemRef = doc(db, 'idempotency_keys', `cap_order_${uid}_${payload.idempotencyKey}`);
    const weddingRef = doc(db, 'weddings', weddingId);
    const pendingLockRef = doc(db, 'capacity_pending_locks', weddingId);
    const ownerRef = doc(db, 'users', uid);
    const configRef = doc(db, 'globals', 'app_config');
    const paymentRefDoc = normalizedRef ? doc(db, 'payment_references', `gcash_${normalizedRef}`) : null;

    return runTransaction(db, async (tx) => {
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        const existingOrderId = idemSnap.data()?.orderId;
        if (existingOrderId) {
          const existingSnap = await tx.get(doc(db, 'capacity_orders', existingOrderId));
          if (existingSnap.exists()) {
            return {
              order: { id: existingSnap.id, ...(existingSnap.data() as Record<string, any>) } as Record<string, any>,
              idempotentReplay: true,
            };
          }
        }
        throw new Error('This request key has already been processed.');
      }

      const [weddingSnap, lockSnap, ownerSnap, configSnap, refSnap] = await Promise.all([
        tx.get(weddingRef),
        tx.get(pendingLockRef),
        tx.get(ownerRef),
        tx.get(configRef),
        paymentRefDoc ? tx.get(paymentRefDoc) : Promise.resolve(null),
      ]);

      if (!weddingSnap.exists()) throw new Error('Wedding event not found.');
      const weddingData = weddingSnap.data() || {};
      if (weddingData.ownerId !== uid) {
        throw new Error('You can only purchase guest capacity for your own wedding event.');
      }
      if (lockSnap.exists()) {
        throw new Error('This event already has a pending guest capacity order awaiting admin review.');
      }
      if (refSnap && refSnap.exists()) {
        const st = refSnap.data()?.status;
        if (st === 'used' || st === 'pending') {
          throw new Error('This payment reference number has already been submitted or used.');
        }
      }

      const ownerData = ownerSnap.exists() ? ownerSnap.data() || {} : {};
      let planData: Record<string, any> | null = null;
      if (!ownerData.maxPax) {
        const rawPlan = String(ownerData.planId || ownerData.role || 'free').toLowerCase();
        const planKey = rawPlan === 'superadmin' || rawPlan === 'premium' ? 'standard' : rawPlan;
        const planSnap = await tx.get(doc(db, 'plans', planKey));
        if (planSnap.exists()) planData = planSnap.data() || null;
      }

      const baseMaxPax = resolveBaseMaxPaxClient(ownerData, planData);
      const activePackage = extractActivePkgClient(weddingData);
      const effectiveMaxPax = baseMaxPax + (activePackage ? activePackage.guests : 0);
      const prices = resolvePackagePricesFromConfig(configSnap.exists() ? configSnap.data() : null);

      const quote = calculateCapacityUpgradeQuote({
        activePackage,
        targetPackageId: payload.packageId,
        prices,
      });
      if (!quote.ok) {
        throw new Error((quote as UpgradeQuoteFailure).message);
      }

      const nowIso = new Date().toISOString();
      const orderRef = doc(collection(db, 'capacity_orders'));
      const txLogRef = doc(collection(db, 'capacity_transactions'));
      const previousMaxPax = effectiveMaxPax;
      const newMaxPax = baseMaxPax + quote.targetPackage.guests;

      const orderDoc = {
        orderType: 'guest_capacity',
        userId: uid,
        userEmail: currentUser.email || ownerData.email || '',
        userName: currentUser.displayName || ownerData.displayName || '',
        weddingId,
        coupleNames: weddingData.coupleNames || weddingId,
        weddingSlug: weddingData.slug || weddingId,
        status: 'pending',
        isUpgrade: quote.isUpgrade,
        previousPackageId: quote.previousPackageId,
        previousPackageGuests: quote.previousGuests,
        previousPricePaid: quote.previousPricePaid,
        targetPackageId: quote.targetPackage.id,
        targetPackageLabel: quote.targetPackage.label,
        targetPackageGuests: quote.targetPackage.guests,
        targetPackageFullPrice: quote.targetFullPrice,
        deltaGuests: quote.deltaGuests,
        serverCalculatedAmount: quote.amountDue,
        currency: 'PHP',
        baseMaxPax,
        previousMaxPax,
        newMaxPax,
        paymentMethod: payload.paymentMethod,
        referenceNo: cleanRef || null,
        normalizedRef: normalizedRef || null,
        paymentProofUrl: cleanProofUrl || null,
        notes: (payload.notes || '').trim() || null,
        idempotencyKey: payload.idempotencyKey,
        approvedBy: null,
        approvedByEmail: null,
        approvedAt: null,
        rejectedBy: null,
        rejectedByEmail: null,
        rejectedAt: null,
        rejectionReason: null,
        verificationNote: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.set(orderRef, orderDoc);
      tx.set(pendingLockRef, {
        weddingId,
        userId: uid,
        orderId: orderRef.id,
        createdAt: nowIso,
      });
      tx.set(txLogRef, {
        type: quote.isUpgrade ? 'UPGRADE_ORDER_CREATED' : 'ORDER_CREATED',
        orderId: orderRef.id,
        weddingId,
        coupleNames: orderDoc.coupleNames,
        userId: uid,
        userEmail: orderDoc.userEmail,
        actorUid: uid,
        actorEmail: orderDoc.userEmail,
        actorRole: 'customer',
        previousPackageId: quote.previousPackageId,
        newPackageId: quote.targetPackage.id,
        previousMaxPax,
        newMaxPax,
        amountDue: quote.amountDue,
        currency: 'PHP',
        paymentMethod: payload.paymentMethod,
        referenceNo: cleanRef || null,
        status: 'pending',
        note: quote.isUpgrade
          ? `Upgrade requested from +${quote.previousGuests} to +${quote.targetPackage.guests} (difference: ₱${quote.amountDue})`
          : `Package requested: ${quote.targetPackage.label} (₱${quote.amountDue})`,
        timestamp: nowIso,
      });

      if (paymentRefDoc) {
        tx.set(paymentRefDoc, {
          normalizedRef,
          referenceNo: cleanRef,
          status: 'pending',
          orderId: orderRef.id,
          orderCollection: 'capacity_orders',
          weddingId,
          userId: uid,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      tx.set(idemRef, {
        key: payload.idempotencyKey,
        userId: uid,
        orderId: orderRef.id,
        weddingId,
        createdAt: nowIso,
      });

      return {
        order: { id: orderRef.id, ...orderDoc } as Record<string, any>,
        idempotentReplay: false,
      };
    });
  });
}

export async function cancelCapacityOrderHybrid(orderId: string) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Authentication required.');
  const idToken = await currentUser.getIdToken();

  const res = await fetch(`/api/capacity/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
  });

  return parseApiJsonOrFallback(res, async () => {
    const orderRef = doc(db, 'capacity_orders', orderId);
    const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid)).catch(() => null);
    const isAdmin = Boolean(adminSnap && adminSnap.exists());

    return runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Capacity order not found.');
      const order = orderSnap.data() || {};

      if (!isAdmin && order.userId !== currentUser.uid) {
        throw new Error('You can only cancel your own orders.');
      }
      if (order.status !== 'pending') {
        throw new Error(`Only pending orders can be cancelled (current status: ${order.status}).`);
      }

      const pendingLockRef = order.weddingId ? doc(db, 'capacity_pending_locks', String(order.weddingId)) : null;
      const refDoc = order.normalizedRef ? doc(db, 'payment_references', `gcash_${order.normalizedRef}`) : null;

      const [lockSnap, refSnap] = await Promise.all([
        pendingLockRef ? tx.get(pendingLockRef) : Promise.resolve(null),
        refDoc ? tx.get(refDoc) : Promise.resolve(null),
      ]);

      const nowIso = new Date().toISOString();
      tx.update(orderRef, {
        status: 'cancelled',
        cancelledBy: currentUser.uid,
        cancelledAt: nowIso,
        updatedAt: nowIso,
      });

      if (pendingLockRef && lockSnap && lockSnap.exists() && lockSnap.data()?.orderId === orderId) {
        tx.delete(pendingLockRef);
      }

      if (
        refDoc &&
        refSnap &&
        refSnap.exists() &&
        refSnap.data()?.orderId === orderId &&
        refSnap.data()?.status === 'pending'
      ) {
        tx.update(refDoc, { status: 'released', updatedAt: nowIso });
      }

      tx.set(doc(collection(db, 'capacity_transactions')), {
        type: 'ORDER_CANCELLED',
        orderId,
        weddingId: order.weddingId || null,
        coupleNames: order.coupleNames || order.weddingId || null,
        userId: order.userId,
        userEmail: order.userEmail || '',
        actorUid: currentUser.uid,
        actorEmail: currentUser.email || '',
        actorRole: isAdmin ? 'superadmin' : 'customer',
        previousPackageId: order.previousPackageId || null,
        newPackageId: order.targetPackageId || null,
        previousMaxPax: order.previousMaxPax ?? null,
        newMaxPax: order.previousMaxPax ?? null,
        amountDue: order.serverCalculatedAmount ?? 0,
        currency: 'PHP',
        paymentMethod: order.paymentMethod || null,
        referenceNo: order.referenceNo || null,
        status: 'cancelled',
        note: 'Order cancelled before approval; guest limit unchanged.',
        timestamp: nowIso,
      });

      return { success: true, status: 'cancelled' };
    });
  });
}

// ─── SuperAdmin Hybrid Orders & Ledger ───────────────────────────────────────

export async function adminFetchCapacityDataHybrid() {
  const currentUser = auth.currentUser;
  if (!currentUser) return { orders: [], transactions: [] };
  const token = await currentUser.getIdToken();
  const headers = { Authorization: `Bearer ${token}` };

  const [ordersRes, txRes] = await Promise.all([
    fetch('/api/admin/capacity/orders', { headers }),
    fetch('/api/admin/capacity/transactions', { headers }),
  ]);

  const ordersPayload = await parseApiJsonOrFallback(ordersRes, async () => {
    const snap = await getDocs(query(collection(db, 'capacity_orders'), limit(200)));
    const orders = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a: any, b: any) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return { orders };
  });

  const txPayload = await parseApiJsonOrFallback(txRes, async () => {
    const snap = await getDocs(query(collection(db, 'capacity_transactions'), limit(300)));
    const transactions = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a: any, b: any) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
    return { transactions };
  });

  return {
    orders: Array.isArray(ordersPayload?.orders) ? ordersPayload.orders : [],
    transactions: Array.isArray(txPayload?.transactions) ? txPayload.transactions : [],
  };
}

export async function adminOrderActionHybrid(params: {
  kind: 'capacity' | 'legacy';
  legacyCollection?: 'payments' | 'website_purchases';
  orderId: string;
  mode: 'approve' | 'reject';
  noteOrReason: string;
}) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Authentication required.');
  const token = await currentUser.getIdToken();

  const endpoint =
    params.kind === 'capacity'
      ? `/api/admin/capacity/orders/${encodeURIComponent(params.orderId)}/${params.mode}`
      : `/api/admin/legacy-orders/${params.legacyCollection}/${encodeURIComponent(params.orderId)}/${params.mode}`;

  const payload =
    params.mode === 'approve'
      ? params.noteOrReason
        ? { verificationNote: params.noteOrReason }
        : {}
      : { reason: params.noteOrReason };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  return parseApiJsonOrFallback(res, async () => {
    const adminUid = currentUser.uid;
    const adminEmail = currentUser.email || '';

    if (params.kind === 'capacity') {
      const orderRef = doc(db, 'capacity_orders', params.orderId);
      if (params.mode === 'approve') {
        return runTransaction(db, async (tx) => {
          const orderSnap = await tx.get(orderRef);
          if (!orderSnap.exists()) throw new Error('Capacity order not found.');
          const order = orderSnap.data() || {};
          if (order.status === 'approved') {
            throw new Error(
              `This order was already approved by ${order.approvedByEmail || order.approvedBy || 'an admin'}. Duplicate approval blocked.`
            );
          }
          if (order.status !== 'pending') {
            throw new Error(`Cannot approve order in "${order.status}" status.`);
          }

          const weddingRef = doc(db, 'weddings', String(order.weddingId));
          const pendingLockRef = doc(db, 'capacity_pending_locks', String(order.weddingId));
          const ownerRef = doc(db, 'users', String(order.userId));
          const configRef = doc(db, 'globals', 'app_config');
          const refDoc = order.normalizedRef
            ? doc(db, 'payment_references', `gcash_${order.normalizedRef}`)
            : null;

          const [weddingSnap, lockSnap, ownerSnap, configSnap, refSnap] = await Promise.all([
            tx.get(weddingRef),
            tx.get(pendingLockRef),
            tx.get(ownerRef),
            tx.get(configRef),
            refDoc ? tx.get(refDoc) : Promise.resolve(null),
          ]);

          if (!weddingSnap.exists()) throw new Error('Associated wedding event no longer exists.');
          const weddingData = weddingSnap.data() || {};
          if (weddingData.ownerId !== order.userId) {
            throw new Error('Event ownership changed since this order was created.');
          }
          if (refSnap && refSnap.exists()) {
            const rd = refSnap.data() || {};
            if (rd.status === 'used' && rd.usedByOrderId !== params.orderId) {
              throw new Error('This payment reference number was already credited on another order.');
            }
          }

          const ownerData = ownerSnap.exists() ? ownerSnap.data() || {} : {};
          let planData: Record<string, any> | null = null;
          if (!ownerData.maxPax) {
            const rawPlan = String(ownerData.planId || ownerData.role || 'free').toLowerCase();
            const planKey = rawPlan === 'superadmin' || rawPlan === 'premium' ? 'standard' : rawPlan;
            const planSnap = await tx.get(doc(db, 'plans', planKey));
            if (planSnap.exists()) planData = planSnap.data() || null;
          }

          const baseMaxPax = resolveBaseMaxPaxClient(ownerData, planData);
          const activePackage = extractActivePkgClient(weddingData);
          const effectiveMaxPax = baseMaxPax + (activePackage ? activePackage.guests : 0);
          const prices = resolvePackagePricesFromConfig(configSnap.exists() ? configSnap.data() : null);

          const quote = calculateCapacityUpgradeQuote({
            activePackage,
            targetPackageId: order.targetPackageId,
            prices,
          });
          if (!quote.ok) {
            throw new Error((quote as UpgradeQuoteFailure).message);
          }

          const nowIso = new Date().toISOString();
          const previousMaxPax = effectiveMaxPax;
          const newMaxPax = baseMaxPax + quote.targetPackage.guests;
          const newActivePackage: ActiveCapacityPackage = {
            packageId: quote.targetPackage.id,
            guests: quote.targetPackage.guests,
            pricePaid: quote.targetFullPrice,
            orderId: params.orderId,
            activatedAt: nowIso,
            approvedBy: adminUid,
            approvedByEmail: adminEmail,
          };

          tx.update(weddingRef, {
            activeCapacityPackage: newActivePackage,
            capacityBonusGuests: quote.targetPackage.guests,
            baseMaxPax,
            maxPax: newMaxPax,
            capacityUpdatedAt: serverTimestamp(),
          });

          tx.update(orderRef, {
            status: 'approved',
            approvedBy: adminUid,
            approvedByEmail: adminEmail,
            approvedAt: nowIso,
            verificationNote: params.noteOrReason || null,
            previousMaxPax,
            newMaxPax,
            updatedAt: nowIso,
          });

          if (lockSnap.exists() && lockSnap.data()?.orderId === params.orderId) {
            tx.delete(pendingLockRef);
          }

          if (refDoc) {
            tx.set(
              refDoc,
              {
                normalizedRef: order.normalizedRef,
                referenceNo: order.referenceNo || order.normalizedRef,
                status: 'used',
                orderId: params.orderId,
                usedByOrderId: params.orderId,
                weddingId: order.weddingId,
                userId: order.userId,
                approvedBy: adminUid,
                approvedAt: nowIso,
                updatedAt: nowIso,
              },
              { merge: true }
            );
          }

          tx.set(doc(collection(db, 'capacity_transactions')), {
            type: 'ORDER_APPROVED',
            orderId: params.orderId,
            weddingId: order.weddingId,
            coupleNames: weddingData.coupleNames || order.coupleNames || order.weddingId,
            userId: order.userId,
            userEmail: order.userEmail || ownerData.email || '',
            actorUid: adminUid,
            actorEmail: adminEmail,
            actorRole: 'superadmin',
            previousPackageId: quote.previousPackageId,
            newPackageId: quote.targetPackage.id,
            previousMaxPax,
            newMaxPax,
            amountDue: order.serverCalculatedAmount ?? quote.amountDue,
            verifiedFullPackagePrice: quote.targetFullPrice,
            currency: 'PHP',
            paymentMethod: order.paymentMethod || null,
            referenceNo: order.referenceNo || null,
            status: 'approved',
            note:
              params.noteOrReason ||
              (quote.isUpgrade
                ? `Approved upgrade ${quote.previousPackageId} -> ${quote.targetPackage.id}. Limit ${previousMaxPax} -> ${newMaxPax}.`
                : `Approved ${quote.targetPackage.label}. Limit ${previousMaxPax} -> ${newMaxPax}.`),
            timestamp: nowIso,
          });

          tx.set(doc(collection(db, 'audit_logs')), {
            action: 'CAPACITY_ORDER_APPROVED',
            performedBy: adminUid,
            performedByEmail: adminEmail,
            targetUser: order.userId,
            weddingId: order.weddingId,
            orderId: params.orderId,
            previousMaxPax,
            newMaxPax,
            amount: order.serverCalculatedAmount ?? quote.amountDue,
            referenceNo: order.referenceNo || null,
            timestamp: serverTimestamp(),
          });

          return { success: true, orderId: params.orderId, previousMaxPax, newMaxPax };
        });
      }

      // Reject capacity order
      return runTransaction(db, async (tx) => {
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists()) throw new Error('Capacity order not found.');
        const order = orderSnap.data() || {};
        if (order.status !== 'pending') {
          throw new Error(`Cannot reject order in "${order.status}" status.`);
        }

        const pendingLockRef = order.weddingId ? doc(db, 'capacity_pending_locks', String(order.weddingId)) : null;
        const refDoc = order.normalizedRef
          ? doc(db, 'payment_references', `gcash_${order.normalizedRef}`)
          : null;

        const [lockSnap, refSnap] = await Promise.all([
          pendingLockRef ? tx.get(pendingLockRef) : Promise.resolve(null),
          refDoc ? tx.get(refDoc) : Promise.resolve(null),
        ]);

        const nowIso = new Date().toISOString();
        tx.update(orderRef, {
          status: 'rejected',
          rejectedBy: adminUid,
          rejectedByEmail: adminEmail,
          rejectedAt: nowIso,
          rejectionReason: params.noteOrReason,
          updatedAt: nowIso,
        });

        if (lockSnap && pendingLockRef && lockSnap.exists() && lockSnap.data()?.orderId === params.orderId) {
          tx.delete(pendingLockRef);
        }

        if (
          refDoc &&
          refSnap &&
          refSnap.exists() &&
          refSnap.data()?.orderId === params.orderId &&
          refSnap.data()?.status === 'pending'
        ) {
          tx.update(refDoc, { status: 'released', updatedAt: nowIso });
        }

        tx.set(doc(collection(db, 'capacity_transactions')), {
          type: 'ORDER_REJECTED',
          orderId: params.orderId,
          weddingId: order.weddingId,
          coupleNames: order.coupleNames || order.weddingId,
          userId: order.userId,
          userEmail: order.userEmail || '',
          actorUid: adminUid,
          actorEmail: adminEmail,
          actorRole: 'superadmin',
          previousPackageId: order.previousPackageId || null,
          newPackageId: order.targetPackageId || null,
          previousMaxPax: order.previousMaxPax ?? null,
          newMaxPax: order.previousMaxPax ?? null,
          amountDue: order.serverCalculatedAmount ?? 0,
          currency: 'PHP',
          paymentMethod: order.paymentMethod || null,
          referenceNo: order.referenceNo || null,
          status: 'rejected',
          note: `Rejected: ${params.noteOrReason}`,
          timestamp: nowIso,
        });

        tx.set(doc(collection(db, 'audit_logs')), {
          action: 'CAPACITY_ORDER_REJECTED',
          performedBy: adminUid,
          performedByEmail: adminEmail,
          targetUser: order.userId,
          weddingId: order.weddingId,
          orderId: params.orderId,
          reason: params.noteOrReason,
          timestamp: serverTimestamp(),
        });

        return { success: true, orderId: params.orderId, status: 'rejected' };
      });
    }

    // Legacy collection ('payments' or 'website_purchases')
    const colName = params.legacyCollection || 'payments';
    const orderRef = doc(db, colName, params.orderId);

    if (params.mode === 'approve') {
      return runTransaction(db, async (tx) => {
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists()) throw new Error('Order not found.');
        const order = orderSnap.data() || {};
        if (order.status === 'approved' || order.status === 'success') {
          throw new Error('Order is already approved. Duplicate approval blocked.');
        }
        if (order.status && order.status !== 'pending') {
          throw new Error(`Cannot approve order in "${order.status}" status.`);
        }

        const userRef = doc(db, 'users', String(order.userId));
        const refDoc = order.normalizedRef
          ? doc(db, 'payment_references', `gcash_${order.normalizedRef}`)
          : null;
        const planRef = colName === 'payments' ? doc(db, 'plans', 'standard') : null;

        const [userSnap, refSnap, planSnap] = await Promise.all([
          tx.get(userRef),
          refDoc ? tx.get(refDoc) : Promise.resolve(null),
          planRef ? tx.get(planRef) : Promise.resolve(null),
        ]);

        if (refSnap && refSnap.exists() && refSnap.data()?.status === 'used' && refSnap.data()?.usedByOrderId !== params.orderId) {
          throw new Error('Payment reference already credited.');
        }

        const userData = userSnap.exists() ? userSnap.data() || {} : {};
        const previousMaxPax = resolveBaseMaxPaxClient(userData, null);
        let newMaxPax = previousMaxPax;
        const nowIso = new Date().toISOString();

        if (colName === 'payments') {
          const standardMaxPax = planSnap && planSnap.exists() ? Number(planSnap.data()?.maxPax ?? 100) : 100;
          newMaxPax = Math.max(previousMaxPax, standardMaxPax);
          tx.set(
            userRef,
            {
              uid: order.userId,
              email: userData.email || order.userEmail || '',
              role: 'standard',
              planId: 'standard',
              maxPax: newMaxPax,
            },
            { merge: true }
          );
        } else {
          const currentSites = typeof userData.maxWebsites === 'number' ? userData.maxWebsites : 1;
          tx.set(
            userRef,
            {
              uid: order.userId,
              email: userData.email || order.userEmail || '',
              maxWebsites: currentSites + 1,
            },
            { merge: true }
          );
        }

        if (refDoc) {
          tx.set(
            refDoc,
            {
              status: 'used',
              usedByOrderId: params.orderId,
              approvedBy: adminUid,
              approvedAt: nowIso,
              updatedAt: nowIso,
            },
            { merge: true }
          );
        }

        tx.update(orderRef, {
          status: 'approved',
          approvedBy: adminUid,
          approvedByEmail: adminEmail,
          approvedAt: nowIso,
          previousMaxPax,
          newMaxPax,
          verificationNote: params.noteOrReason || null,
          updatedAt: nowIso,
        });

        tx.set(doc(collection(db, 'capacity_transactions')), {
          type: colName === 'payments' ? 'PLAN_UPGRADE_APPROVED' : 'WEBSITE_SLOT_APPROVED',
          orderId: params.orderId,
          weddingId: null,
          coupleNames: colName === 'payments' ? 'Account Plan: Standard' : 'Extra Website Slot',
          userId: order.userId,
          userEmail: order.userEmail || userData.email || '',
          actorUid: adminUid,
          actorEmail: adminEmail,
          actorRole: 'superadmin',
          previousMaxPax,
          newMaxPax,
          amountDue: Number(order.amount ?? 0),
          currency: 'PHP',
          paymentMethod: order.paymentMethod || null,
          referenceNo: order.referenceNo || null,
          status: 'approved',
          note: params.noteOrReason || `Approved ${colName} order.`,
          timestamp: nowIso,
        });

        return { success: true, orderId: params.orderId, previousMaxPax, newMaxPax };
      });
    }

    return runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error('Order not found.');
      const order = orderSnap.data() || {};
      if (order.status && order.status !== 'pending') {
        throw new Error(`Cannot reject order in "${order.status}" status.`);
      }
      const refDoc = order.normalizedRef
        ? doc(db, 'payment_references', `gcash_${order.normalizedRef}`)
        : null;
      const refSnap = refDoc ? await tx.get(refDoc) : null;
      const nowIso = new Date().toISOString();

      tx.update(orderRef, {
        status: 'rejected',
        rejectedBy: adminUid,
        rejectedByEmail: adminEmail,
        rejectedAt: nowIso,
        rejectionReason: params.noteOrReason,
        updatedAt: nowIso,
      });

      if (
        refDoc &&
        refSnap &&
        refSnap.exists() &&
        refSnap.data()?.orderId === params.orderId &&
        refSnap.data()?.status === 'pending'
      ) {
        tx.update(refDoc, { status: 'released', updatedAt: nowIso });
      }

      return { success: true, orderId: params.orderId, status: 'rejected' };
    });
  });
}

// ─── Account Plan & Website Slot Orders ──────────────────────────────────────

export async function createPlanOrderHybrid(payload: {
  planId: 'standard';
  paymentMethod: 'gcash' | 'messenger';
  referenceNo?: string;
  paymentProofUrl?: string;
  promoCode?: string;
  idempotencyKey: string;
}) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Authentication required.');
  const idToken = await currentUser.getIdToken();

  const res = await fetch('/api/orders/plan-upgrade', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  return parseApiJsonOrFallback(res, async () => {
    const cleanRef = (payload.referenceNo || '').trim();
    const normalizedRef = cleanRef ? normalizePaymentRefClient(cleanRef) : '';
    const cleanProofUrl = (payload.paymentProofUrl || '').trim();

    if (payload.paymentMethod === 'gcash') {
      if (normalizedRef.length < 6 || !cleanProofUrl.startsWith('https://')) {
        throw new Error('Valid GCash reference number and HTTPS screenshot URL are required.');
      }
    }

    const uid = currentUser.uid;
    const idemRef = doc(db, 'idempotency_keys', `plan_order_${uid}_${payload.idempotencyKey}`);
    const refDoc = normalizedRef ? doc(db, 'payment_references', `gcash_${normalizedRef}`) : null;

    const existingPendingSnap = await getDocs(
      query(
        collection(db, 'payments'),
        where('userId', '==', uid),
        limit(25)
      )
    );
    if (existingPendingSnap.docs.some((d) => d.data()?.status === 'pending')) {
      throw new Error('You already have a pending upgrade payment awaiting review.');
    }

    return runTransaction(db, async (tx) => {
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        const eid = idemSnap.data()?.orderId;
        if (eid) {
          const snap = await tx.get(doc(db, 'payments', eid));
          if (snap.exists()) return { order: { id: snap.id, ...snap.data() }, idempotentReplay: true };
        }
        throw new Error('Duplicate request.');
      }

      const [refSnap, configSnap] = await Promise.all([
        refDoc ? tx.get(refDoc) : Promise.resolve(null),
        tx.get(doc(db, 'globals', 'app_config')),
      ]);

      if (refSnap && refSnap.exists() && (refSnap.data()?.status === 'used' || refSnap.data()?.status === 'pending')) {
        throw new Error('This payment reference number has already been submitted.');
      }

      const appConfig = configSnap.exists() ? configSnap.data() || {} : {};
      const basePrice = Number(appConfig?.pricingTiers?.standard?.price ?? 750);
      const tierDisc = Math.max(0, Math.min(100, Number(appConfig?.pricingTiers?.standard?.discount ?? 0)));

      let promoDisc = 0;
      let appliedPromo: string | null = null;
      if (payload.promoCode && payload.promoCode.trim()) {
        const qCode = payload.promoCode.toUpperCase().trim().replace(/\s+/g, ' ');
        const globalPromo = appConfig?.promotions;
        if (globalPromo && String(globalPromo.code || '').toUpperCase().trim().replace(/\s+/g, ' ') === qCode) {
          const nowStr = new Date().toISOString().split('T')[0];
          let expiry = globalPromo.expiry || '';
          if (expiry.includes('/')) {
            const [d, m, y] = expiry.split('/');
            expiry = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
          }
          if (!expiry || nowStr <= expiry) {
            promoDisc = Math.max(0, Math.min(100, Number(globalPromo.discount) || 0));
            appliedPromo = qCode;
          }
        } else {
          const promoSnap = await tx.get(doc(db, 'promos', qCode));
          if (promoSnap.exists() && promoSnap.data()?.enabled) {
            const pData = promoSnap.data() || {};
            if (!pData.expiryDate || new Date().toISOString() <= pData.expiryDate) {
              promoDisc = Math.max(0, Math.min(100, Number(pData.discount) || 0));
              appliedPromo = qCode;
            }
          }
        }
      }

      const finalPrice = Math.max(0, Math.round(basePrice * (1 - tierDisc / 100) * (1 - promoDisc / 100)));
      const nowIso = new Date().toISOString();
      const orderRef = doc(collection(db, 'payments'));

      const docData = {
        userId: uid,
        userEmail: currentUser.email || '',
        userName: currentUser.displayName || '',
        amount: finalPrice,
        originalAmount: basePrice,
        tierDiscountPercent: tierDisc,
        promoDiscountPercent: promoDisc,
        plan: 'standard',
        status: 'pending',
        paymentMethod: payload.paymentMethod,
        referenceNo: cleanRef || null,
        normalizedRef: normalizedRef || null,
        paymentProofUrl: cleanProofUrl || null,
        promoCode: appliedPromo,
        idempotencyKey: payload.idempotencyKey,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.set(orderRef, docData);
      if (refDoc) {
        tx.set(refDoc, {
          normalizedRef,
          referenceNo: cleanRef,
          status: 'pending',
          orderId: orderRef.id,
          orderCollection: 'payments',
          userId: uid,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      tx.set(idemRef, { key: payload.idempotencyKey, userId: uid, orderId: orderRef.id, createdAt: nowIso });

      return { order: { id: orderRef.id, ...docData }, idempotentReplay: false };
    });
  });
}

export async function createWebsiteSlotOrderHybrid(payload: {
  paymentMethod: 'gcash' | 'messenger';
  referenceNo?: string;
  paymentProofUrl?: string;
  idempotencyKey: string;
}) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Authentication required.');
  const idToken = await currentUser.getIdToken();

  const res = await fetch('/api/orders/website-slot', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  return parseApiJsonOrFallback(res, async () => {
    const cleanRef = (payload.referenceNo || '').trim();
    const normalizedRef = cleanRef ? normalizePaymentRefClient(cleanRef) : '';
    const cleanProofUrl = (payload.paymentProofUrl || '').trim();

    if (payload.paymentMethod === 'gcash') {
      if (normalizedRef.length < 6 || !cleanProofUrl.startsWith('https://')) {
        throw new Error('Valid GCash reference number and HTTPS screenshot URL are required.');
      }
    }

    const uid = currentUser.uid;
    const idemRef = doc(db, 'idempotency_keys', `slot_order_${uid}_${payload.idempotencyKey}`);
    const refDoc = normalizedRef ? doc(db, 'payment_references', `gcash_${normalizedRef}`) : null;

    return runTransaction(db, async (tx) => {
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        const eid = idemSnap.data()?.orderId;
        if (eid) {
          const snap = await tx.get(doc(db, 'website_purchases', eid));
          if (snap.exists()) return { order: { id: snap.id, ...snap.data() }, idempotentReplay: true };
        }
        throw new Error('Duplicate request.');
      }

      const [refSnap, configSnap] = await Promise.all([
        refDoc ? tx.get(refDoc) : Promise.resolve(null),
        tx.get(doc(db, 'globals', 'app_config')),
      ]);

      if (refSnap && refSnap.exists() && (refSnap.data()?.status === 'used' || refSnap.data()?.status === 'pending')) {
        throw new Error('This payment reference number has already been submitted.');
      }

      const weddingPrice = Math.max(0, Math.round(Number(configSnap.data()?.weddingPrice ?? 750)));
      const nowIso = new Date().toISOString();
      const orderRef = doc(collection(db, 'website_purchases'));

      const docData = {
        userId: uid,
        userEmail: currentUser.email || '',
        amount: weddingPrice,
        paymentMethod: payload.paymentMethod,
        referenceNo: cleanRef || null,
        normalizedRef: normalizedRef || null,
        paymentProofUrl: cleanProofUrl || null,
        status: 'pending',
        idempotencyKey: payload.idempotencyKey,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.set(orderRef, docData);
      if (refDoc) {
        tx.set(refDoc, {
          normalizedRef,
          referenceNo: cleanRef,
          status: 'pending',
          orderId: orderRef.id,
          orderCollection: 'website_purchases',
          userId: uid,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      tx.set(idemRef, { key: payload.idempotencyKey, userId: uid, orderId: orderRef.id, createdAt: nowIso });

      return { order: { id: orderRef.id, ...docData }, idempotentReplay: false };
    });
  });
}

// ─── Atomic RSVP & Host Guest Creation Fallbacks ─────────────────────────────

async function createSingleRsvpWithCounterTx(params: {
  weddingId: string;
  ownerId: string;
  effectiveMaxPax: number;
  guestPayload: {
    name: string;
    attendance: string;
    message?: string;
    dietary?: string;
    isPlusOne?: boolean;
    approved?: boolean;
    companionOf?: string;
    group?: string;
    tableNo?: string;
    isVip?: boolean;
  };
}): Promise<{ id: string; guestId: string; name: string }> {
  const { weddingId, ownerId, effectiveMaxPax, guestPayload } = params;
  const counterRef = doc(db, 'wedding_counters', weddingId);

  try {
    return await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      if (!counterSnap.exists()) {
        throw new Error('Event guest counter is not initialized.');
      }
      const c = counterSnap.data() || {};
      const seq = Number(c.nextSeq || 1);
      const currentCount = Number(c.guestCount || 0);

      if (currentCount + 1 > effectiveMaxPax) {
        const limitErr: any = new Error(
          `Guest limit reached for this wedding (${effectiveMaxPax}). Please ask the host to increase guest capacity.`
        );
        limitErr.code = 'GUEST_LIMIT_REACHED';
        throw limitErr;
      }

      const guestId = `Guest-${String(seq).padStart(3, '0')}`;
      const docId = `${guestId}_${weddingId}`;
      const rsvpRef = doc(db, 'rsvps', docId);
      const nowTs = serverTimestamp();

      const docData: Record<string, any> = {
        id: docId,
        guestId,
        seq,
        name: guestPayload.name,
        normalizedName: normalizeGuestName(guestPayload.name),
        attendance: guestPayload.attendance,
        message: guestPayload.message || '',
        dietary: guestPayload.dietary || '',
        weddingId,
        ownerId,
        isPlusOne: Boolean(guestPayload.isPlusOne),
        approved: guestPayload.approved !== undefined ? guestPayload.approved : !guestPayload.isPlusOne,
        isVip: Boolean(guestPayload.isVip),
        createdAt: nowTs,
        updatedAt: nowTs,
      };
      if (guestPayload.companionOf) docData.companionOf = guestPayload.companionOf;
      if (guestPayload.group) docData.group = guestPayload.group;
      if (guestPayload.tableNo) {
        docData.tableNo = guestPayload.tableNo;
        docData.placement = guestPayload.tableNo;
      }

      tx.set(rsvpRef, docData);
      tx.update(counterRef, {
        weddingId,
        guestCount: currentCount + 1,
        nextSeq: seq + 1,
        version: Number(c.version || 0) + 1,
        updatedAt: nowTs,
      });

      return { id: docId, guestId, name: guestPayload.name };
    });
  } catch (err: any) {
    if (err?.code === 'GUEST_LIMIT_REACHED') throw err;
    if (err?.code === 'permission-denied') {
      const limitErr: any = new Error(
        `Guest limit reached for this wedding (${effectiveMaxPax}).`
      );
      limitErr.code = 'GUEST_LIMIT_REACHED';
      throw limitErr;
    }
    throw err;
  }
}

export async function submitGuestRsvpHybrid(payload: {
  weddingId: string;
  partyNames: string[];
  guests: {
    name: string;
    attendance: 'yes' | 'no' | 'N/A' | 'Not Response Yet';
    isPlusOne?: boolean;
    companionOf?: string;
  }[];
  message?: string;
  dietary?: string;
  removedCompanionIds?: string[];
}) {
  const res = await fetch('/api/rsvps/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  return parseApiJsonOrFallback(res, async () => {
    const resolved = await resolveWeddingClient(payload.weddingId);
    if (!resolved) throw new Error('Wedding event not found.');
    const weddingId = resolved.id;
    const weddingData = resolved.data;
    const ownerId = String(weddingData.ownerId || '');

    const [capInfo, rsvpsSnap] = await Promise.all([
      resolveOwnerEffectiveCapacityClient(ownerId, weddingData),
      getDocs(query(collection(db, 'rsvps'), where('weddingId', '==', weddingId))),
    ]);

    const seenNorm = new Set<string>();
    const uniqueGuests = payload.guests.filter((g) => {
      const n = normalizeGuestName(g.name);
      if (!n || seenNorm.has(n)) return false;
      seenNorm.add(n);
      return true;
    });

    const existingByNorm = new Map<string, { id: string; data: Record<string, any> }>();
    for (const d of rsvpsSnap.docs) {
      const dd = d.data() || {};
      const n = normalizeGuestName(String(dd.normalizedName || dd.name || ''));
      if (n) existingByNorm.set(n, { id: d.id, data: dd });
    }

    const messageTrimmed = (payload.message || '').trim();
    const dietaryTrimmed = (payload.dietary || '').trim();
    const updatedIds: string[] = [];
    const createdIds: string[] = [];

    const toCreate: typeof uniqueGuests = [];
    for (const g of uniqueGuests) {
      const match = existingByNorm.get(normalizeGuestName(g.name));
      if (match) {
        const msgVal =
          g.isPlusOne && g.companionOf
            ? `${messageTrimmed} (Companion of ${g.companionOf})`.trim()
            : messageTrimmed;
        await runTransaction(db, async (tx) => {
          const ref = doc(db, 'rsvps', match.id);
          tx.set(
            ref,
            {
              normalizedName: normalizeGuestName(g.name),
              attendance: g.attendance,
              message: msgVal,
              ...(dietaryTrimmed ? { dietary: dietaryTrimmed } : {}),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        });
        updatedIds.push(match.id);
      } else {
        toCreate.push(g);
      }
    }

    // Handle removed companion IDs: if signed in as owner, delete atomically; otherwise mark declined
    if (payload.removedCompanionIds && payload.removedCompanionIds.length > 0) {
      const isOwner = auth.currentUser?.uid === ownerId;
      for (const compId of payload.removedCompanionIds) {
        const matchDoc = rsvpsSnap.docs.find((d) => d.id === compId);
        if (!matchDoc) continue;
        const cd = matchDoc.data() || {};
        const partyNormSet = new Set(payload.partyNames.map(normalizeGuestName));
        if (cd.weddingId === weddingId && cd.isPlusOne === true && partyNormSet.has(normalizeGuestName(String(cd.companionOf || '')))) {
          if (isOwner) {
            await deleteRsvpWithCounterHybrid(compId, weddingId);
          } else {
            await runTransaction(db, async (tx) => {
              tx.set(doc(db, 'rsvps', compId), { attendance: 'no', updatedAt: serverTimestamp() }, { merge: true });
            });
          }
        }
      }
    }

    if (toCreate.length > 0 && rsvpsSnap.size + toCreate.length > capInfo.effectiveMaxPax) {
      const limitErr: any = new Error(
        `Guest limit reached for this wedding (${capInfo.effectiveMaxPax}). Please ask the host to increase guest capacity.`
      );
      limitErr.code = 'GUEST_LIMIT_REACHED';
      throw limitErr;
    }

    for (const g of toCreate) {
      const created = await createSingleRsvpWithCounterTx({
        weddingId,
        ownerId,
        effectiveMaxPax: capInfo.effectiveMaxPax,
        guestPayload: {
          name: g.name,
          attendance: g.attendance,
          message:
            g.isPlusOne && g.companionOf
              ? `${messageTrimmed} (Companion of ${g.companionOf})`.trim()
              : messageTrimmed,
          dietary: dietaryTrimmed,
          isPlusOne: Boolean(g.isPlusOne),
          approved: !g.isPlusOne,
          companionOf: g.companionOf,
        },
      });
      createdIds.push(created.id);
    }

    return {
      success: true,
      weddingId,
      createdIds,
      updatedIds,
      guestCount: rsvpsSnap.size + createdIds.length,
      maxPax: capInfo.effectiveMaxPax,
    };
  });
}

export async function hostAddGuestsHybrid(payload: {
  weddingId: string;
  guests: {
    firstName?: string;
    lastName?: string;
    name?: string;
    companionName?: string;
    group?: string;
    tableNo?: string;
    isVip?: boolean;
    attendance?: 'yes' | 'no' | 'N/A';
  }[];
}) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('You must be signed in to add guests.');
  const idToken = await currentUser.getIdToken();

  const res = await fetch('/api/host/rsvps/add', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  return parseApiJsonOrFallback(res, async () => {
    const resolved = await resolveWeddingClient(payload.weddingId);
    if (!resolved) throw new Error('Wedding event not found.');
    const weddingId = resolved.id;
    const weddingData = resolved.data;
    const ownerId = String(weddingData.ownerId || '');

    const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid)).catch(() => null);
    const isAdmin = Boolean(adminSnap && adminSnap.exists());
    if (!isAdmin && ownerId !== currentUser.uid) {
      throw new Error('You can only add guests to your own wedding event.');
    }

    const [capInfo, rsvpsSnap] = await Promise.all([
      resolveOwnerEffectiveCapacityClient(ownerId, weddingData),
      getDocs(query(collection(db, 'rsvps'), where('weddingId', '==', weddingId))),
    ]);

    const existingNorms = new Set<string>();
    for (const d of rsvpsSnap.docs) {
      const dd = d.data() || {};
      const n = normalizeGuestName(String(dd.normalizedName || dd.name || ''));
      if (n) existingNorms.add(n);
      const parts = n.split(' ');
      if (parts.length === 2) existingNorms.add(`${parts[1]} ${parts[0]}`);
    }

    const toCreate: {
      name: string;
      isPlusOne: boolean;
      companionOf?: string;
      group?: string;
      tableNo?: string;
      isVip?: boolean;
      attendance: 'yes' | 'no' | 'N/A';
    }[] = [];
    let duplicateCount = 0;
    const pendingNorms = new Set<string>();

    for (const item of payload.guests) {
      const fullName = (item.name || `${item.firstName || ''} ${item.lastName || ''}`).trim();
      if (!fullName) continue;
      const norm = normalizeGuestName(fullName);
      if (existingNorms.has(norm) || pendingNorms.has(norm)) {
        duplicateCount++;
        continue;
      }
      pendingNorms.add(norm);
      const effectiveGroup = (item.group || '').trim() || ((item.companionName || '').trim() ? fullName : '');
      const cleanTable = (item.tableNo || '').trim();
      toCreate.push({
        name: fullName,
        isPlusOne: false,
        group: effectiveGroup || undefined,
        tableNo: cleanTable || undefined,
        isVip: Boolean(item.isVip) || cleanTable.startsWith('vip_'),
        attendance: item.attendance || 'N/A',
      });

      const compName = (item.companionName || '').trim();
      if (compName) {
        const compNorm = normalizeGuestName(compName);
        if (!existingNorms.has(compNorm) && !pendingNorms.has(compNorm)) {
          pendingNorms.add(compNorm);
          toCreate.push({
            name: compName,
            isPlusOne: true,
            companionOf: fullName,
            group: effectiveGroup || undefined,
            tableNo: cleanTable || undefined,
            isVip: Boolean(item.isVip) || cleanTable.startsWith('vip_'),
            attendance: item.attendance || 'N/A',
          });
        } else {
          duplicateCount++;
        }
      }
    }

    if (toCreate.length > 0 && rsvpsSnap.size + toCreate.length > capInfo.effectiveMaxPax) {
      const limitErr: any = new Error(
        `Adding ${toCreate.length} guest(s) exceeds your event limit of ${capInfo.effectiveMaxPax} (currently ${rsvpsSnap.size}).`
      );
      limitErr.code = 'GUEST_LIMIT_REACHED';
      throw limitErr;
    }

    const created: { id: string; guestId: string; name: string }[] = [];
    for (const g of toCreate) {
      const c = await createSingleRsvpWithCounterTx({
        weddingId,
        ownerId,
        effectiveMaxPax: capInfo.effectiveMaxPax,
        guestPayload: {
          name: g.name,
          attendance: g.attendance,
          isPlusOne: g.isPlusOne,
          approved: true,
          companionOf: g.companionOf,
          group: g.group,
          tableNo: g.tableNo,
          isVip: g.isVip,
        },
      });
      created.push(c);
    }

    return {
      success: true,
      importedCount: created.length,
      duplicateCount,
      guestCount: rsvpsSnap.size + created.length,
      maxPax: capInfo.effectiveMaxPax,
      created,
    };
  });
}

export async function coordinatorAddGuestHybrid(payload: {
  weddingId: string;
  name: string;
  attendance: 'yes' | 'no' | 'N/A';
  tableNo?: string;
  isVip?: boolean;
  group?: string;
}) {
  const res = await fetch('/api/rsvps/coordinator-add', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  return parseApiJsonOrFallback(res, async () => {
    const resolved = await resolveWeddingClient(payload.weddingId);
    if (!resolved) throw new Error('Wedding event not found.');
    const weddingId = resolved.id;
    const weddingData = resolved.data;
    const ownerId = String(weddingData.ownerId || '');

    const settingsSnap = await getDoc(doc(db, 'settings', weddingId)).catch(() => null);
    const settingsData = settingsSnap && settingsSnap.exists() ? settingsSnap.data() || {} : {};
    if (settingsData.coordinatorPortalEnabled === false || weddingData.coordinatorPortalEnabled === false) {
      throw new Error('Coordinator portal is disabled for this event.');
    }

    const [capInfo, rsvpsCountSnap] = await Promise.all([
      resolveOwnerEffectiveCapacityClient(ownerId, weddingData),
      getCountFromServer(query(collection(db, 'rsvps'), where('weddingId', '==', weddingId))),
    ]);

    if (rsvpsCountSnap.data().count + 1 > capInfo.effectiveMaxPax) {
      const limitErr: any = new Error(
        `Guest limit reached for this wedding (${capInfo.effectiveMaxPax}).`
      );
      limitErr.code = 'GUEST_LIMIT_REACHED';
      throw limitErr;
    }

    const created = await createSingleRsvpWithCounterTx({
      weddingId,
      ownerId,
      effectiveMaxPax: capInfo.effectiveMaxPax,
      guestPayload: {
        name: payload.name.trim(),
        attendance: payload.attendance || 'N/A',
        tableNo: (payload.tableNo || '').trim() || undefined,
        isVip: Boolean(payload.isVip) || (payload.tableNo || '').trim().startsWith('vip_'),
        group: (payload.group || '').trim() || undefined,
        isPlusOne: false,
        approved: true,
      },
    });

    return {
      success: true,
      importedCount: 1,
      created: [created],
    };
  });
}

export async function deleteRsvpWithCounterHybrid(rsvpId: string, weddingId: string) {
  const counterRef = doc(db, 'wedding_counters', weddingId);
  const rsvpRef = doc(db, 'rsvps', rsvpId);
  try {
    await runTransaction(db, async (tx) => {
      const [counterSnap, rsvpSnap] = await Promise.all([tx.get(counterRef), tx.get(rsvpRef)]);
      if (!rsvpSnap.exists()) return;
      tx.delete(rsvpRef);
      if (counterSnap.exists()) {
        const c = counterSnap.data() || {};
        const nextCount = Math.max(0, Number(c.guestCount || 0) - 1);
        tx.update(counterRef, {
          weddingId,
          guestCount: nextCount,
          nextSeq: Number(c.nextSeq || 1),
          version: Number(c.version || 0) + 1,
          lastDeletedRsvpId: rsvpId,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    // Fallback to plain deleteDoc only if counter tx fails cleanly
    await deleteDoc(rsvpRef);
    console.warn('Counter decrement fallback delete used:', err);
  }
}

export async function zeroAmountUpgradeHybrid(payload: {
  planSelected: string;
  promoCode: string;
}) {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Authentication required.');
  const idToken = await currentUser.getIdToken();

  const res = await fetch('/api/payments/zero-amount', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  return parseApiJsonOrFallback(res, async () => {
    const idempotencyKey = `zero_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const result = await createPlanOrderHybrid({
      planId: 'standard',
      paymentMethod: 'messenger',
      promoCode: payload.promoCode,
      idempotencyKey,
    });
    if ((result.order as any)?.amount > 0) {
      throw new Error('This promo code does not cover 100% of the plan price.');
    }
    return { ...result, pendingReview: true };
  });
}
