import type { Request, Response, NextFunction } from "express";
import admin from "firebase-admin";
import { z } from "zod";
import {
  CAPACITY_PACKAGE_BY_ID,
  ActiveCapacityPackage,
  CapacityPackageId,
  UpgradeQuoteFailure,
  buildPricedPackageOptions,
  calculateCapacityUpgradeQuote,
  isValidCapacityPackageId,
  resolvePackagePricesFromConfig,
} from "../src/lib/capacityPackages";

export const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const REF_NO_REGEX = /^[a-zA-Z0-9_\-\s]{6,64}$/;

export class HttpError extends Error {
  status: number;
  code: string;
  details?: Record<string, any>;

  constructor(status: number, code: string, message: string, details?: Record<string, any>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function escapeHtml(input: string): string {
  return String(input || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isSafeHttpsUrl(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizePaymentRef(ref: string): string {
  return ref.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidDocId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 && ID_REGEX.test(value);
}

/**
 * In-memory sliding-window rate limiter for sensitive endpoints.
 * Note: For multi-instance deployments, back this with Redis or Cloud Armor.
 */
export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  keyPrefix: string;
  keyFn?: (req: Request) => string;
}) {
  const buckets = new Map<string, number[]>();

  // Periodic pruning so memory stays bounded.
  const pruneTimer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [k, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) buckets.delete(k);
      else buckets.set(k, fresh);
    }
  }, Math.max(options.windowMs, 60_000));
  if (typeof pruneTimer.unref === "function") pruneTimer.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const rawKey = options.keyFn
      ? options.keyFn(req)
      : (req as any).authUser?.uid || req.ip || "anonymous";
    const bucketKey = `${options.keyPrefix}:${rawKey}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;

    const existing = buckets.get(bucketKey) || [];
    const recent = existing.filter((t) => t > cutoff);

    if (recent.length >= options.max) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: "Too many requests. Please wait before trying again.",
        code: "RATE_LIMITED",
        retryAfterSeconds: retryAfterSec,
      });
    }

    recent.push(now);
    buckets.set(bucketKey, recent);
    return next();
  };
}

// ─── Strict Request Schemas ──────────────────────────────────────────────────

// Explicitly block clients from sending server-authoritative fields.
const FORBIDDEN_CAPACITY_FIELDS = [
  "price",
  "amount",
  "totalAmount",
  "serverCalculatedAmount",
  "currency",
  "guests",
  "deltaGuests",
  "bonusGuests",
  "capacityBonusGuests",
  "maxPax",
  "baseMaxPax",
  "previousMaxPax",
  "newMaxPax",
  "status",
  "approved",
  "approvedBy",
  "approvedAt",
  "rejectedBy",
  "rejectedAt",
  "userId",
  "ownerId",
  "role",
  "planId",
  "isUpgrade",
];

export function detectTamperedFields(body: unknown, forbiddenKeys: string[]): string[] {
  if (!body || typeof body !== "object" || Array.isArray(body)) return [];
  const obj = body as Record<string, unknown>;
  return forbiddenKeys.filter((k) => k in obj);
}

export const CreateCapacityOrderSchema = z.object({
  weddingId: z.string().min(1).max(128).regex(ID_REGEX),
  packageId: z.enum(["cap_10", "cap_20", "cap_50", "cap_100"]),
  paymentMethod: z.enum(["gcash", "messenger"]),
  referenceNo: z.string().max(64).optional(),
  paymentProofUrl: z.string().max(2000).optional(),
  notes: z.string().max(500).optional(),
  idempotencyKey: z.string().min(12).max(128).regex(ID_REGEX),
}).strict();

export const ApproveOrderSchema = z.object({
  verificationNote: z.string().max(500).optional(),
  idempotencyKey: z.string().min(8).max(128).regex(ID_REGEX).optional(),
}).strict();

export const RejectOrderSchema = z.object({
  reason: z.string().min(2).max(500),
}).strict();

export const CreatePlanOrderSchema = z.object({
  planId: z.enum(["standard"]),
  paymentMethod: z.enum(["gcash", "messenger"]),
  referenceNo: z.string().min(6).max(64).regex(REF_NO_REGEX).optional(),
  paymentProofUrl: z.string().max(2000).optional(),
  promoCode: z.string().max(64).optional(),
  idempotencyKey: z.string().min(12).max(128).regex(ID_REGEX),
}).strict();

export const CreateWebsiteSlotOrderSchema = z.object({
  paymentMethod: z.enum(["gcash", "messenger"]),
  referenceNo: z.string().min(6).max(64).regex(REF_NO_REGEX).optional(),
  paymentProofUrl: z.string().max(2000).optional(),
  idempotencyKey: z.string().min(12).max(128).regex(ID_REGEX),
}).strict();

export const SubmitRsvpGuestSchema = z.object({
  name: z.string().trim().min(1).max(128),
  attendance: z.enum(["yes", "no", "N/A", "Not Response Yet"]).default("N/A"),
  isPlusOne: z.boolean().optional(),
  companionOf: z.string().trim().max(128).optional(),
});

export const SubmitRsvpSchema = z.object({
  weddingId: z.string().min(1).max(128).regex(ID_REGEX),
  partyNames: z.array(z.string().trim().min(1).max(128)).min(1).max(20),
  guests: z.array(SubmitRsvpGuestSchema).min(1).max(40),
  message: z.string().max(1000).optional().default(""),
  dietary: z.string().max(500).optional().default(""),
  removedCompanionIds: z.array(z.string().min(1).max(200).regex(ID_REGEX)).max(20).optional().default([]),
}).strict();

export const HostAddGuestItemSchema = z.object({
  firstName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().max(80).optional(),
  name: z.string().trim().max(128).optional(),
  companionName: z.string().trim().max(128).optional(),
  group: z.string().trim().max(128).optional(),
  tableNo: z.string().trim().max(64).optional(),
  isVip: z.boolean().optional(),
  attendance: z.enum(["yes", "no", "N/A"]).optional(),
});

export const HostAddGuestsSchema = z.object({
  weddingId: z.string().min(1).max(128).regex(ID_REGEX),
  guests: z.array(HostAddGuestItemSchema).min(1).max(200),
}).strict();

export const CoordinatorAddGuestSchema = z.object({
  weddingId: z.string().min(1).max(128).regex(ID_REGEX),
  name: z.string().trim().min(1).max(128),
  attendance: z.enum(["yes", "no", "N/A"]).optional().default("N/A"),
  tableNo: z.string().trim().max(64).optional().default(""),
  isVip: z.boolean().optional().default(false),
  group: z.string().trim().max(128).optional().default(""),
  coordinatorCode: z.string().max(128).optional(),
}).strict();

// ─── Trusted Capacity & Pricing Computation ──────────────────────────────────

export const DEFAULT_PLAN_MAX_PAX: Record<string, number> = {
  free: 30,
  standard: 100,
  premium: 100,
};

export function resolvePlanBaseMaxPax(
  ownerData: Record<string, any> | null | undefined,
  planData: Record<string, any> | null | undefined
): number {
  if (ownerData && typeof ownerData.maxPax === "number" && Number.isFinite(ownerData.maxPax) && ownerData.maxPax > 0) {
    return Math.min(50_000, Math.round(ownerData.maxPax));
  }
  if (planData && typeof planData.maxPax === "number" && Number.isFinite(planData.maxPax) && planData.maxPax > 0) {
    return Math.min(50_000, Math.round(planData.maxPax));
  }
  const roleOrPlan = String(ownerData?.planId || ownerData?.role || "free").toLowerCase();
  if (roleOrPlan === "superadmin") return 100;
  return DEFAULT_PLAN_MAX_PAX[roleOrPlan] ?? 30;
}

export function extractActivePackage(weddingData: Record<string, any> | null | undefined): ActiveCapacityPackage | null {
  const raw = weddingData?.activeCapacityPackage;
  if (!raw || typeof raw !== "object") return null;
  if (!isValidCapacityPackageId(raw.packageId)) return null;
  const def = CAPACITY_PACKAGE_BY_ID[raw.packageId];
  return {
    packageId: def.id,
    guests: def.guests,
    pricePaid: typeof raw.pricePaid === "number" && Number.isFinite(raw.pricePaid) && raw.pricePaid >= 0
      ? Math.round(raw.pricePaid)
      : def.defaultPrice,
    orderId: typeof raw.orderId === "string" ? raw.orderId : "",
    activatedAt: typeof raw.activatedAt === "string" ? raw.activatedAt : "",
    approvedBy: typeof raw.approvedBy === "string" ? raw.approvedBy : "",
    approvedByEmail: typeof raw.approvedByEmail === "string" ? raw.approvedByEmail : undefined,
  };
}

export function computeEffectiveMaxPax(
  ownerData: Record<string, any> | null | undefined,
  weddingData: Record<string, any> | null | undefined,
  planData: Record<string, any> | null | undefined
): { baseMaxPax: number; activePackage: ActiveCapacityPackage | null; bonusGuests: number; effectiveMaxPax: number } {
  const baseMaxPax = resolvePlanBaseMaxPax(ownerData, planData);
  const activePackage = extractActivePackage(weddingData);
  const bonusGuests = activePackage ? activePackage.guests : 0;
  return {
    baseMaxPax,
    activePackage,
    bonusGuests,
    effectiveMaxPax: baseMaxPax + bonusGuests,
  };
}

export async function resolveWeddingRef(
  db: admin.firestore.Firestore,
  weddingIdOrSlug: string
): Promise<{ ref: admin.firestore.DocumentReference; data: Record<string, any> } | null> {
  if (!isValidDocId(weddingIdOrSlug)) return null;
  const directRef = db.collection("weddings").doc(weddingIdOrSlug);
  const directSnap = await directRef.get();
  if (directSnap.exists) {
    return { ref: directRef, data: directSnap.data() || {} };
  }
  const slugSnap = await db.collection("weddings").where("slug", "==", weddingIdOrSlug).limit(1).get();
  if (!slugSnap.empty) {
    const docSnap = slugSnap.docs[0];
    return { ref: docSnap.ref, data: docSnap.data() || {} };
  }
  return null;
}

// Helper to resolve base plan doc inside or outside a transaction
async function fetchPlanData(
  db: admin.firestore.Firestore,
  ownerData: Record<string, any> | null | undefined,
  tx?: admin.firestore.Transaction
): Promise<Record<string, any> | null> {
  const rawPlanId = String(ownerData?.planId || ownerData?.role || "free").toLowerCase();
  const planId = rawPlanId === "superadmin" ? "standard" : (rawPlanId === "premium" ? "standard" : rawPlanId);
  if (!isValidDocId(planId)) return null;
  const ref = db.collection("plans").doc(planId);
  const snap = tx ? await tx.get(ref) : await ref.get();
  return snap.exists ? (snap.data() || null) : null;
}

function getNextSeqFromDocs(docs: admin.firestore.QueryDocumentSnapshot[]): number {
  let maxNum = 0;
  for (const d of docs) {
    if (d.id.startsWith("Guest-")) {
      const numPart = d.id.split("_")[0].split("-")[1];
      const num = parseInt(numPart, 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  }
  return maxNum + 1;
}

// ─── Service Functions ───────────────────────────────────────────────────────

export async function getEventCapacityStatus(
  db: admin.firestore.Firestore,
  weddingIdOrSlug: string,
  requesterUid: string,
  requesterIsAdmin: boolean
) {
  const resolved = await resolveWeddingRef(db, weddingIdOrSlug);
  if (!resolved) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Wedding event not found.");
  }

  const weddingId = resolved.ref.id;
  const weddingData = resolved.data;
  const ownerId = String(weddingData.ownerId || "");

  if (!requesterIsAdmin && ownerId !== requesterUid) {
    throw new HttpError(403, "FORBIDDEN", "You do not have permission to access this event.");
  }

  const [ownerSnap, configSnap, pendingSnap, rsvpsSnap] = await Promise.all([
    ownerId ? db.collection("users").doc(ownerId).get() : Promise.resolve(null),
    db.collection("globals").doc("app_config").get(),
    db.collection("capacity_orders")
      .where("weddingId", "==", weddingId)
      .where("status", "==", "pending")
      .limit(5)
      .get(),
    db.collection("rsvps").where("weddingId", "==", weddingId).get(),
  ]);

  const ownerData = ownerSnap && ownerSnap.exists ? ownerSnap.data() || {} : {};
  const planData = await fetchPlanData(db, ownerData);
  const { baseMaxPax, activePackage, bonusGuests, effectiveMaxPax } = computeEffectiveMaxPax(
    ownerData,
    weddingData,
    planData
  );
  const prices = resolvePackagePricesFromConfig(configSnap.exists ? configSnap.data() : null);

  const pendingOrder = pendingSnap.empty
    ? null
    : {
        id: pendingSnap.docs[0].id,
        ...pendingSnap.docs[0].data(),
      };

  const packages = buildPricedPackageOptions({
    activePackage,
    prices,
    hasPendingOrder: !!pendingOrder,
  });

  return {
    weddingId,
    coupleNames: weddingData.coupleNames || weddingId,
    slug: weddingData.slug || weddingId,
    baseMaxPax,
    activePackage,
    bonusGuests,
    effectiveMaxPax,
    currentGuestCount: rsvpsSnap.size,
    remainingGuests: Math.max(0, effectiveMaxPax - rsvpsSnap.size),
    pendingOrder,
    packages,
    gcashQrCodeUrl: configSnap.data()?.gcashQrCodeUrl || "",
    gcashAccountHolder: configSnap.data()?.gcashAccountHolder || "INVITAKA SUPPORT",
  };
}

export async function createCapacityOrder(params: {
  db: admin.firestore.Firestore;
  rawBody: unknown;
  userId: string;
  userEmail: string;
  userName: string;
}) {
  const { db, rawBody, userId, userEmail, userName } = params;

  const tampered = detectTamperedFields(rawBody, FORBIDDEN_CAPACITY_FIELDS);
  if (tampered.length > 0) {
    throw new HttpError(
      400,
      "TAMPERED_FIELDS_REJECTED",
      `Protected fields cannot be supplied by the client: ${tampered.join(", ")}.`
    );
  }

  const parsed = CreateCapacityOrderSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(400, "INVALID_INPUT", "Invalid capacity order payload.", {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }

  const input = parsed.data;

  // Validate GCash proof requirements
  let cleanRef = "";
  let normalizedRef = "";
  let cleanProofUrl = "";

  if (input.paymentMethod === "gcash") {
    cleanRef = (input.referenceNo || "").trim();
    if (!REF_NO_REGEX.test(cleanRef)) {
      throw new HttpError(400, "INVALID_REFERENCE", "Please provide a valid GCash reference number (6–64 characters).");
    }
    normalizedRef = normalizePaymentRef(cleanRef);
    if (normalizedRef.length < 6) {
      throw new HttpError(400, "INVALID_REFERENCE", "GCash reference number must contain at least 6 alphanumeric characters.");
    }
    if (!isSafeHttpsUrl(input.paymentProofUrl)) {
      throw new HttpError(400, "INVALID_PROOF_URL", "A valid HTTPS payment proof screenshot URL is required for GCash orders.");
    }
    cleanProofUrl = input.paymentProofUrl!.trim();
  } else if (input.referenceNo) {
    cleanRef = input.referenceNo.trim();
    if (!REF_NO_REGEX.test(cleanRef)) {
      throw new HttpError(400, "INVALID_REFERENCE", "Invalid reference number format.");
    }
    normalizedRef = normalizePaymentRef(cleanRef);
  }

  const resolved = await resolveWeddingRef(db, input.weddingId);
  if (!resolved) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Wedding event not found.");
  }
  const weddingId = resolved.ref.id;

  const idempotencyRef = db.collection("idempotency_keys").doc(`cap_order_${userId}_${input.idempotencyKey}`);
  const weddingRef = db.collection("weddings").doc(weddingId);
  const ownerRef = db.collection("users").doc(userId);
  const configRef = db.collection("globals").doc("app_config");
  const paymentRefDoc = normalizedRef ? db.collection("payment_references").doc(`gcash_${normalizedRef}`) : null;

  return db.runTransaction(async (tx) => {
    // 1. Idempotency replay protection
    const idemSnap = await tx.get(idempotencyRef);
    if (idemSnap.exists) {
      const existingOrderId = idemSnap.data()?.orderId;
      if (existingOrderId) {
        const existingOrderSnap = await tx.get(db.collection("capacity_orders").doc(existingOrderId));
        if (existingOrderSnap.exists) {
          return {
            order: { id: existingOrderSnap.id, ...existingOrderSnap.data() },
            idempotentReplay: true,
          };
        }
      }
      throw new HttpError(409, "DUPLICATE_REQUEST", "This request key has already been processed.");
    }

    // 2. Ownership & event existence validation
    const weddingSnap = await tx.get(weddingRef);
    if (!weddingSnap.exists) {
      throw new HttpError(404, "EVENT_NOT_FOUND", "Wedding event not found.");
    }
    const weddingData = weddingSnap.data() || {};
    if (weddingData.ownerId !== userId) {
      throw new HttpError(403, "FORBIDDEN", "You can only purchase guest capacity for your own wedding event.");
    }

    // 3. Enforce single pending capacity order per event (via lock doc + query)
    const pendingLockRef = db.collection("capacity_pending_locks").doc(weddingId);
    const pendingQuery = db
      .collection("capacity_orders")
      .where("weddingId", "==", weddingId)
      .where("status", "==", "pending");
    const [lockSnap, pendingSnap] = await Promise.all([
      tx.get(pendingLockRef),
      tx.get(pendingQuery),
    ]);
    if (lockSnap.exists || !pendingSnap.empty) {
      throw new HttpError(
        409,
        "PENDING_ORDER_EXISTS",
        "This event already has a pending guest capacity order awaiting admin review."
      );
    }

    // 4. Duplicate payment reference protection
    if (paymentRefDoc) {
      const refSnap = await tx.get(paymentRefDoc);
      if (refSnap.exists) {
        const refStatus = refSnap.data()?.status;
        if (refStatus === "used" || refStatus === "pending") {
          throw new HttpError(
            409,
            "DUPLICATE_PAYMENT_REFERENCE",
            "This payment reference number has already been submitted or used."
          );
        }
      }
    }

    // 5. Read trusted account, plan, and pricing config inside transaction
    const [ownerSnap, configSnap] = await Promise.all([tx.get(ownerRef), tx.get(configRef)]);
    const ownerData = ownerSnap.exists ? ownerSnap.data() || {} : {};
    const planData = await fetchPlanData(db, ownerData, tx);
    const prices = resolvePackagePricesFromConfig(configSnap.exists ? configSnap.data() : null);

    const { baseMaxPax, activePackage, effectiveMaxPax } = computeEffectiveMaxPax(
      ownerData,
      weddingData,
      planData
    );

    // 6. Validate package business rules & compute trusted server-side amount
    const quote = calculateCapacityUpgradeQuote({
      activePackage,
      targetPackageId: input.packageId,
      prices,
    });
    if (!quote.ok) {
      const failure = quote as UpgradeQuoteFailure;
      const status = failure.code === "SAME_PACKAGE" ? 409 : 400;
      throw new HttpError(status, failure.code, failure.message);
    }

    const nowIso = new Date().toISOString();
    const orderRef = db.collection("capacity_orders").doc();
    const txLogRef = db.collection("capacity_transactions").doc();

    const previousMaxPax = effectiveMaxPax;
    const newMaxPax = baseMaxPax + quote.targetPackage.guests;

    const orderDoc = {
      orderType: "guest_capacity",
      userId,
      userEmail: userEmail || ownerData.email || "",
      userName: userName || ownerData.displayName || "",
      weddingId,
      coupleNames: weddingData.coupleNames || weddingId,
      weddingSlug: weddingData.slug || weddingId,
      status: "pending", // NEVER granted on creation!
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
      currency: "PHP",
      baseMaxPax,
      previousMaxPax,
      newMaxPax,
      paymentMethod: input.paymentMethod,
      referenceNo: cleanRef || null,
      normalizedRef: normalizedRef || null,
      paymentProofUrl: cleanProofUrl || null,
      notes: (input.notes || "").trim() || null,
      idempotencyKey: input.idempotencyKey,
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

    tx.set(txLogRef, {
      type: quote.isUpgrade ? "UPGRADE_ORDER_CREATED" : "ORDER_CREATED",
      orderId: orderRef.id,
      weddingId,
      coupleNames: orderDoc.coupleNames,
      userId,
      userEmail: orderDoc.userEmail,
      actorUid: userId,
      actorEmail: orderDoc.userEmail,
      actorRole: "customer",
      previousPackageId: quote.previousPackageId,
      newPackageId: quote.targetPackage.id,
      previousMaxPax,
      newMaxPax,
      amountDue: quote.amountDue,
      currency: "PHP",
      paymentMethod: input.paymentMethod,
      referenceNo: cleanRef || null,
      status: "pending",
      note: quote.isUpgrade
        ? `Upgrade requested from +${quote.previousGuests} to +${quote.targetPackage.guests} (difference: ₱${quote.amountDue})`
        : `Package requested: ${quote.targetPackage.label} (₱${quote.amountDue})`,
      timestamp: nowIso,
    });

    if (paymentRefDoc) {
      tx.set(paymentRefDoc, {
        normalizedRef,
        referenceNo: cleanRef,
        status: "pending",
        orderId: orderRef.id,
        weddingId,
        userId,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    tx.set(pendingLockRef, {
      weddingId,
      userId,
      orderId: orderRef.id,
      createdAt: nowIso,
    });

    tx.set(idempotencyRef, {
      key: input.idempotencyKey,
      userId,
      orderId: orderRef.id,
      weddingId,
      createdAt: nowIso,
    });

    return {
      order: { id: orderRef.id, ...orderDoc },
      idempotentReplay: false,
    };
  });
}

export async function cancelCapacityOrder(params: {
  db: admin.firestore.Firestore;
  orderId: string;
  actorUid: string;
  actorEmail: string;
  isAdmin: boolean;
}) {
  const { db, orderId, actorUid, actorEmail, isAdmin } = params;
  if (!isValidDocId(orderId)) {
    throw new HttpError(400, "INVALID_ORDER_ID", "Invalid order ID.");
  }

  const orderRef = db.collection("capacity_orders").doc(orderId);
  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpError(404, "ORDER_NOT_FOUND", "Capacity order not found.");
    }
    const order = orderSnap.data() || {};
    if (!isAdmin && order.userId !== actorUid) {
      throw new HttpError(403, "FORBIDDEN", "You can only cancel your own orders.");
    }
    if (order.status !== "pending") {
      throw new HttpError(409, "INVALID_ORDER_STATE", `Only pending orders can be cancelled (current status: ${order.status}).`);
    }

    // Read payment reference & pending lock before any transaction write
    let refDoc: admin.firestore.DocumentReference | null = null;
    let refSnap: admin.firestore.DocumentSnapshot | null = null;
    if (order.normalizedRef) {
      refDoc = db.collection("payment_references").doc(`gcash_${order.normalizedRef}`);
      refSnap = await tx.get(refDoc);
    }
    const pendingLockRef = order.weddingId
      ? db.collection("capacity_pending_locks").doc(String(order.weddingId))
      : null;
    const lockSnap = pendingLockRef ? await tx.get(pendingLockRef) : null;

    const nowIso = new Date().toISOString();
    tx.update(orderRef, {
      status: "cancelled",
      cancelledBy: actorUid,
      cancelledAt: nowIso,
      updatedAt: nowIso,
    });

    if (pendingLockRef && lockSnap && lockSnap.exists && lockSnap.data()?.orderId === orderId) {
      tx.delete(pendingLockRef);
    }

    if (refDoc && refSnap && refSnap.exists && refSnap.data()?.orderId === orderId && refSnap.data()?.status === "pending") {
      tx.update(refDoc, { status: "released", updatedAt: nowIso });
    }

    tx.set(db.collection("capacity_transactions").doc(), {
      type: "ORDER_CANCELLED",
      orderId,
      weddingId: order.weddingId,
      coupleNames: order.coupleNames || order.weddingId,
      userId: order.userId,
      userEmail: order.userEmail || "",
      actorUid,
      actorEmail,
      actorRole: isAdmin ? "superadmin" : "customer",
      previousPackageId: order.previousPackageId || null,
      newPackageId: order.targetPackageId || null,
      previousMaxPax: order.previousMaxPax ?? null,
      newMaxPax: order.previousMaxPax ?? null,
      amountDue: order.serverCalculatedAmount ?? 0,
      currency: "PHP",
      paymentMethod: order.paymentMethod || null,
      referenceNo: order.referenceNo || null,
      status: "cancelled",
      note: "Order cancelled before approval; guest limit unchanged.",
      timestamp: nowIso,
    });

    return { success: true, status: "cancelled" };
  });
}

export async function approveCapacityOrder(params: {
  db: admin.firestore.Firestore;
  orderId: string;
  adminUid: string;
  adminEmail: string;
  rawBody: unknown;
}) {
  const { db, orderId, adminUid, adminEmail, rawBody } = params;
  if (!isValidDocId(orderId)) {
    throw new HttpError(400, "INVALID_ORDER_ID", "Invalid order ID.");
  }

  const parsed = ApproveOrderSchema.safeParse(rawBody || {});
  if (!parsed.success) {
    throw new HttpError(400, "INVALID_INPUT", "Invalid approval request payload.");
  }

  const verificationNote = (parsed.data.verificationNote || "").trim() || null;
  const orderRef = db.collection("capacity_orders").doc(orderId);

  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpError(404, "ORDER_NOT_FOUND", "Capacity order not found.");
    }
    const order = orderSnap.data() || {};

    // Duplicate approval & replay protection!
    if (order.status === "approved") {
      throw new HttpError(
        409,
        "ALREADY_APPROVED",
        `This order was already approved by ${order.approvedByEmail || order.approvedBy || "an admin"} at ${order.approvedAt || "an earlier time"}. Duplicate approval blocked.`
      );
    }
    if (order.status !== "pending") {
      throw new HttpError(
        409,
        "INVALID_ORDER_STATE",
        `Cannot approve order in "${order.status}" status.`
      );
    }

    const weddingRef = db.collection("weddings").doc(String(order.weddingId));
    const pendingLockRef = db.collection("capacity_pending_locks").doc(String(order.weddingId));
    const ownerRef = db.collection("users").doc(String(order.userId));
    const configRef = db.collection("globals").doc("app_config");
    const paymentRefDoc = order.normalizedRef
      ? db.collection("payment_references").doc(`gcash_${order.normalizedRef}`)
      : null;

    const [weddingSnap, lockSnap, ownerSnap, configSnap, refSnap] = await Promise.all([
      tx.get(weddingRef),
      tx.get(pendingLockRef),
      tx.get(ownerRef),
      tx.get(configRef),
      paymentRefDoc ? tx.get(paymentRefDoc) : Promise.resolve(null),
    ]);

    if (!weddingSnap.exists) {
      throw new HttpError(404, "EVENT_NOT_FOUND", "Associated wedding event no longer exists.");
    }

    const weddingData = weddingSnap.data() || {};
    if (weddingData.ownerId !== order.userId) {
      throw new HttpError(
        409,
        "OWNERSHIP_CHANGED",
        "Event ownership changed since this order was created. Please reject and recreate."
      );
    }

    // Re-check reference uniqueness so no reference can ever be credited twice.
    if (refSnap && refSnap.exists) {
      const refData = refSnap.data() || {};
      if (refData.status === "used" && refData.usedByOrderId !== orderId) {
        throw new HttpError(
          409,
          "DUPLICATE_PAYMENT_REFERENCE",
          "This payment reference number was already credited on another approved order."
        );
      }
    }

    const ownerData = ownerSnap.exists ? ownerSnap.data() || {} : {};
    const planData = await fetchPlanData(db, ownerData, tx);
    const prices = resolvePackagePricesFromConfig(configSnap.exists ? configSnap.data() : null);

    const { baseMaxPax, activePackage, effectiveMaxPax } = computeEffectiveMaxPax(
      ownerData,
      weddingData,
      planData
    );

    // Re-validate upgrade/no-stacking/no-downgrade rules inside the approval transaction!
    const quote = calculateCapacityUpgradeQuote({
      activePackage,
      targetPackageId: order.targetPackageId,
      prices,
    });
    if (!quote.ok) {
      const failure = quote as UpgradeQuoteFailure;
      throw new HttpError(
        409,
        failure.code,
        `Order cannot be approved against current event package state: ${failure.message}`
      );
    }

    const nowIso = new Date().toISOString();
    const previousMaxPax = effectiveMaxPax;
    const newMaxPax = baseMaxPax + quote.targetPackage.guests; // STRICT replacement, never stacking!

    const newActivePackage: ActiveCapacityPackage = {
      packageId: quote.targetPackage.id,
      guests: quote.targetPackage.guests,
      pricePaid: quote.targetFullPrice,
      orderId,
      activatedAt: nowIso,
      approvedBy: adminUid,
      approvedByEmail: adminEmail,
    };

    tx.update(weddingRef, {
      activeCapacityPackage: newActivePackage,
      capacityBonusGuests: quote.targetPackage.guests,
      baseMaxPax,
      maxPax: newMaxPax,
      capacityUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    tx.update(orderRef, {
      status: "approved",
      approvedBy: adminUid,
      approvedByEmail: adminEmail,
      approvedAt: nowIso,
      verificationNote,
      previousMaxPax,
      newMaxPax,
      updatedAt: nowIso,
    });

    if (lockSnap.exists && lockSnap.data()?.orderId === orderId) {
      tx.delete(pendingLockRef);
    }

    if (paymentRefDoc) {
      tx.set(
        paymentRefDoc,
        {
          normalizedRef: order.normalizedRef,
          referenceNo: order.referenceNo || order.normalizedRef,
          status: "used",
          orderId,
          usedByOrderId: orderId,
          weddingId: order.weddingId,
          userId: order.userId,
          approvedBy: adminUid,
          approvedAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }

    tx.set(db.collection("capacity_transactions").doc(), {
      type: "ORDER_APPROVED",
      orderId,
      weddingId: order.weddingId,
      coupleNames: weddingData.coupleNames || order.coupleNames || order.weddingId,
      userId: order.userId,
      userEmail: order.userEmail || ownerData.email || "",
      actorUid: adminUid,
      actorEmail: adminEmail,
      actorRole: "superadmin",
      previousPackageId: quote.previousPackageId,
      newPackageId: quote.targetPackage.id,
      previousMaxPax,
      newMaxPax,
      amountDue: order.serverCalculatedAmount ?? quote.amountDue,
      verifiedFullPackagePrice: quote.targetFullPrice,
      currency: "PHP",
      paymentMethod: order.paymentMethod || null,
      referenceNo: order.referenceNo || null,
      status: "approved",
      note: verificationNote || (quote.isUpgrade
        ? `Approved upgrade ${quote.previousPackageId} -> ${quote.targetPackage.id}. Limit ${previousMaxPax} -> ${newMaxPax}.`
        : `Approved ${quote.targetPackage.label}. Limit ${previousMaxPax} -> ${newMaxPax}.`),
      timestamp: nowIso,
    });

    tx.set(db.collection("audit_logs").doc(), {
      action: "CAPACITY_ORDER_APPROVED",
      performedBy: adminUid,
      performedByEmail: adminEmail,
      targetUser: order.userId,
      weddingId: order.weddingId,
      orderId,
      previousMaxPax,
      newMaxPax,
      amount: order.serverCalculatedAmount ?? quote.amountDue,
      referenceNo: order.referenceNo || null,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    return {
      success: true,
      orderId,
      weddingId: order.weddingId,
      previousMaxPax,
      newMaxPax,
      activePackage: newActivePackage,
      approvedBy: adminUid,
      approvedByEmail: adminEmail,
      approvedAt: nowIso,
    };
  });
}

export async function rejectCapacityOrder(params: {
  db: admin.firestore.Firestore;
  orderId: string;
  adminUid: string;
  adminEmail: string;
  rawBody: unknown;
}) {
  const { db, orderId, adminUid, adminEmail, rawBody } = params;
  if (!isValidDocId(orderId)) {
    throw new HttpError(400, "INVALID_ORDER_ID", "Invalid order ID.");
  }

  const parsed = RejectOrderSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(400, "INVALID_INPUT", "A rejection reason (2–500 characters) is required.");
  }

  const reason = parsed.data.reason.trim();
  const orderRef = db.collection("capacity_orders").doc(orderId);

  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpError(404, "ORDER_NOT_FOUND", "Capacity order not found.");
    }
    const order = orderSnap.data() || {};

    if (order.status !== "pending") {
      throw new HttpError(
        409,
        "INVALID_ORDER_STATE",
        `Cannot reject order in "${order.status}" status.`
      );
    }

    // Read payment reference & pending lock before any transaction write
    let refDoc: admin.firestore.DocumentReference | null = null;
    let refSnap: admin.firestore.DocumentSnapshot | null = null;
    if (order.normalizedRef) {
      refDoc = db.collection("payment_references").doc(`gcash_${order.normalizedRef}`);
      refSnap = await tx.get(refDoc);
    }
    const pendingLockRef = order.weddingId
      ? db.collection("capacity_pending_locks").doc(String(order.weddingId))
      : null;
    const lockSnap = pendingLockRef ? await tx.get(pendingLockRef) : null;

    const nowIso = new Date().toISOString();
    tx.update(orderRef, {
      status: "rejected",
      rejectedBy: adminUid,
      rejectedByEmail: adminEmail,
      rejectedAt: nowIso,
      rejectionReason: reason,
      updatedAt: nowIso,
    });

    if (pendingLockRef && lockSnap && lockSnap.exists && lockSnap.data()?.orderId === orderId) {
      tx.delete(pendingLockRef);
    }

    if (refDoc && refSnap && refSnap.exists && refSnap.data()?.orderId === orderId && refSnap.data()?.status === "pending") {
      tx.update(refDoc, { status: "released", updatedAt: nowIso });
    }

    tx.set(db.collection("capacity_transactions").doc(), {
      type: "ORDER_REJECTED",
      orderId,
      weddingId: order.weddingId,
      coupleNames: order.coupleNames || order.weddingId,
      userId: order.userId,
      userEmail: order.userEmail || "",
      actorUid: adminUid,
      actorEmail: adminEmail,
      actorRole: "superadmin",
      previousPackageId: order.previousPackageId || null,
      newPackageId: order.targetPackageId || null,
      previousMaxPax: order.previousMaxPax ?? null,
      newMaxPax: order.previousMaxPax ?? null,
      amountDue: order.serverCalculatedAmount ?? 0,
      currency: "PHP",
      paymentMethod: order.paymentMethod || null,
      referenceNo: order.referenceNo || null,
      status: "rejected",
      note: `Rejected: ${reason}`,
      timestamp: nowIso,
    });

    tx.set(db.collection("audit_logs").doc(), {
      action: "CAPACITY_ORDER_REJECTED",
      performedBy: adminUid,
      performedByEmail: adminEmail,
      targetUser: order.userId,
      weddingId: order.weddingId,
      orderId,
      reason,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    return {
      success: true,
      orderId,
      status: "rejected",
      rejectedBy: adminUid,
      rejectedByEmail: adminEmail,
      rejectedAt: nowIso,
      rejectionReason: reason,
    };
  });
}

// ─── Legacy Plan Upgrade & Extra Website Slot (Secured Server-Side) ──────────

export async function createPlanUpgradeOrder(params: {
  db: admin.firestore.Firestore;
  rawBody: unknown;
  userId: string;
  userEmail: string;
  userName: string;
}) {
  const { db, rawBody, userId, userEmail, userName } = params;

  const tampered = detectTamperedFields(rawBody, ["amount", "price", "status", "userId", "maxPax", "role"]);
  if (tampered.length > 0) {
    throw new HttpError(400, "TAMPERED_FIELDS_REJECTED", `Protected fields rejected: ${tampered.join(", ")}.`);
  }

  const parsed = CreatePlanOrderSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(400, "INVALID_INPUT", "Invalid plan upgrade request.");
  }

  const input = parsed.data;
  if (input.paymentMethod === "gcash") {
    if (!input.referenceNo || !isSafeHttpsUrl(input.paymentProofUrl)) {
      throw new HttpError(400, "INVALID_PROOF", "Valid GCash reference number and HTTPS screenshot URL are required.");
    }
  }

  const idemRef = db.collection("idempotency_keys").doc(`plan_order_${userId}_${input.idempotencyKey}`);
  const normalizedRef = input.referenceNo ? normalizePaymentRef(input.referenceNo) : "";
  const paymentRefDoc = normalizedRef ? db.collection("payment_references").doc(`gcash_${normalizedRef}`) : null;

  return db.runTransaction(async (tx) => {
    const idemSnap = await tx.get(idemRef);
    if (idemSnap.exists) {
      const existingId = idemSnap.data()?.orderId;
      if (existingId) {
        const snap = await tx.get(db.collection("payments").doc(existingId));
        if (snap.exists) return { order: { id: snap.id, ...snap.data() }, idempotentReplay: true };
      }
      throw new HttpError(409, "DUPLICATE_REQUEST", "Duplicate request.");
    }

    const pendingSnap = await tx.get(
      db.collection("payments").where("userId", "==", userId).where("status", "==", "pending")
    );
    if (!pendingSnap.empty) {
      throw new HttpError(409, "PENDING_ORDER_EXISTS", "You already have a pending upgrade payment awaiting review.");
    }

    if (paymentRefDoc) {
      const refSnap = await tx.get(paymentRefDoc);
      if (refSnap.exists && (refSnap.data()?.status === "used" || refSnap.data()?.status === "pending")) {
        throw new HttpError(409, "DUPLICATE_PAYMENT_REFERENCE", "This payment reference number has already been submitted.");
      }
    }

    const configSnap = await tx.get(db.collection("globals").doc("app_config"));
    const appConfig = configSnap.exists ? configSnap.data() || {} : {};
    const basePrice = Number(appConfig?.pricingTiers?.standard?.price ?? 750);
    const tierDisc = Math.max(0, Math.min(100, Number(appConfig?.pricingTiers?.standard?.discount ?? 0)));

    let promoDisc = 0;
    let appliedPromo: string | null = null;
    if (input.promoCode && input.promoCode.trim()) {
      const qCode = input.promoCode.toUpperCase().trim().replace(/\s+/g, " ");
      const globalPromo = appConfig?.promotions;
      if (globalPromo && String(globalPromo.code || "").toUpperCase().trim().replace(/\s+/g, " ") === qCode) {
        const nowStr = new Date().toISOString().split("T")[0];
        let expiry = globalPromo.expiry || "";
        if (expiry.includes("/")) {
          const [d, m, y] = expiry.split("/");
          expiry = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
        }
        if (!expiry || nowStr <= expiry) {
          promoDisc = Math.max(0, Math.min(100, Number(globalPromo.discount) || 0));
          appliedPromo = qCode;
        }
      } else {
        const promoDoc = await tx.get(db.collection("promos").doc(qCode));
        if (promoDoc.exists && promoDoc.data()?.enabled) {
          const pData = promoDoc.data() || {};
          if (!pData.expiryDate || new Date().toISOString() <= pData.expiryDate) {
            promoDisc = Math.max(0, Math.min(100, Number(pData.discount) || 0));
            appliedPromo = qCode;
          }
        }
      }
    }

    const finalPrice = Math.max(0, Math.round(basePrice * (1 - tierDisc / 100) * (1 - promoDisc / 100)));
    const nowIso = new Date().toISOString();
    const orderRef = db.collection("payments").doc();

    const docData = {
      userId,
      userEmail,
      userName,
      amount: finalPrice,
      originalAmount: basePrice,
      tierDiscountPercent: tierDisc,
      promoDiscountPercent: promoDisc,
      plan: "standard",
      status: "pending",
      paymentMethod: input.paymentMethod,
      referenceNo: input.referenceNo?.trim() || null,
      normalizedRef: normalizedRef || null,
      paymentProofUrl: input.paymentProofUrl?.trim() || null,
      promoCode: appliedPromo,
      idempotencyKey: input.idempotencyKey,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    tx.set(orderRef, docData);
    if (paymentRefDoc) {
      tx.set(paymentRefDoc, {
        normalizedRef,
        referenceNo: input.referenceNo?.trim(),
        status: "pending",
        orderId: orderRef.id,
        orderCollection: "payments",
        userId,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    tx.set(idemRef, { key: input.idempotencyKey, userId, orderId: orderRef.id, createdAt: nowIso });

    return { order: { id: orderRef.id, ...docData }, idempotentReplay: false };
  });
}

export async function createWebsiteSlotOrder(params: {
  db: admin.firestore.Firestore;
  rawBody: unknown;
  userId: string;
  userEmail: string;
}) {
  const { db, rawBody, userId, userEmail } = params;

  const tampered = detectTamperedFields(rawBody, ["amount", "price", "status", "userId", "maxWebsites"]);
  if (tampered.length > 0) {
    throw new HttpError(400, "TAMPERED_FIELDS_REJECTED", `Protected fields rejected: ${tampered.join(", ")}.`);
  }

  const parsed = CreateWebsiteSlotOrderSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(400, "INVALID_INPUT", "Invalid website slot purchase request.");
  }

  const input = parsed.data;
  if (input.paymentMethod === "gcash") {
    if (!input.referenceNo || !isSafeHttpsUrl(input.paymentProofUrl)) {
      throw new HttpError(400, "INVALID_PROOF", "Valid GCash reference number and HTTPS screenshot URL are required.");
    }
  }

  const idemRef = db.collection("idempotency_keys").doc(`slot_order_${userId}_${input.idempotencyKey}`);
  const normalizedRef = input.referenceNo ? normalizePaymentRef(input.referenceNo) : "";
  const paymentRefDoc = normalizedRef ? db.collection("payment_references").doc(`gcash_${normalizedRef}`) : null;

  return db.runTransaction(async (tx) => {
    const idemSnap = await tx.get(idemRef);
    if (idemSnap.exists) {
      const existingId = idemSnap.data()?.orderId;
      if (existingId) {
        const snap = await tx.get(db.collection("website_purchases").doc(existingId));
        if (snap.exists) return { order: { id: snap.id, ...snap.data() }, idempotentReplay: true };
      }
      throw new HttpError(409, "DUPLICATE_REQUEST", "Duplicate request.");
    }

    if (paymentRefDoc) {
      const refSnap = await tx.get(paymentRefDoc);
      if (refSnap.exists && (refSnap.data()?.status === "used" || refSnap.data()?.status === "pending")) {
        throw new HttpError(409, "DUPLICATE_PAYMENT_REFERENCE", "This payment reference number has already been submitted.");
      }
    }

    const configSnap = await tx.get(db.collection("globals").doc("app_config"));
    const weddingPrice = Math.max(0, Math.round(Number(configSnap.data()?.weddingPrice ?? 750)));
    const nowIso = new Date().toISOString();
    const orderRef = db.collection("website_purchases").doc();

    const docData = {
      userId,
      userEmail,
      amount: weddingPrice,
      paymentMethod: input.paymentMethod,
      referenceNo: input.referenceNo?.trim() || null,
      normalizedRef: normalizedRef || null,
      paymentProofUrl: input.paymentProofUrl?.trim() || null,
      status: "pending",
      idempotencyKey: input.idempotencyKey,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    tx.set(orderRef, docData);
    if (paymentRefDoc) {
      tx.set(paymentRefDoc, {
        normalizedRef,
        referenceNo: input.referenceNo?.trim(),
        status: "pending",
        orderId: orderRef.id,
        orderCollection: "website_purchases",
        userId,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    tx.set(idemRef, { key: input.idempotencyKey, userId, orderId: orderRef.id, createdAt: nowIso });

    return { order: { id: orderRef.id, ...docData }, idempotentReplay: false };
  });
}

export async function approveLegacyOrder(params: {
  db: admin.firestore.Firestore;
  collectionName: "payments" | "website_purchases";
  orderId: string;
  adminUid: string;
  adminEmail: string;
  rawBody: unknown;
}) {
  const { db, collectionName, orderId, adminUid, adminEmail, rawBody } = params;
  if (!isValidDocId(orderId)) {
    throw new HttpError(400, "INVALID_ORDER_ID", "Invalid order ID.");
  }
  const parsed = ApproveOrderSchema.safeParse(rawBody || {});
  if (!parsed.success) {
    throw new HttpError(400, "INVALID_INPUT", "Invalid approval payload.");
  }

  const orderRef = db.collection(collectionName).doc(orderId);
  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpError(404, "ORDER_NOT_FOUND", "Order not found.");
    }
    const order = orderSnap.data() || {};
    if (order.status === "approved" || order.status === "success") {
      throw new HttpError(409, "ALREADY_APPROVED", "Order is already approved. Duplicate approval blocked.");
    }
    if (order.status && order.status !== "pending") {
      throw new HttpError(409, "INVALID_ORDER_STATE", `Cannot approve order in "${order.status}" status.`);
    }

    const userRef = db.collection("users").doc(String(order.userId));
    const userSnap = await tx.get(userRef);
    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const nowIso = new Date().toISOString();

    // Perform all reads before any writes inside the transaction
    let refDoc: admin.firestore.DocumentReference | null = null;
    let refSnap: admin.firestore.DocumentSnapshot | null = null;
    if (order.normalizedRef) {
      refDoc = db.collection("payment_references").doc(`gcash_${order.normalizedRef}`);
      refSnap = await tx.get(refDoc);
    }

    let previousMaxPax = resolvePlanBaseMaxPax(userData, null);
    let newMaxPax = previousMaxPax;
    let targetPlanSnap: admin.firestore.DocumentSnapshot | null = null;
    if (collectionName === "payments") {
      targetPlanSnap = await tx.get(db.collection("plans").doc("standard"));
    }

    if (refSnap && refSnap.exists && refSnap.data()?.status === "used" && refSnap.data()?.usedByOrderId !== orderId) {
      throw new HttpError(409, "DUPLICATE_PAYMENT_REFERENCE", "Payment reference already credited.");
    }

    if (collectionName === "payments") {
      const standardMaxPax = targetPlanSnap && targetPlanSnap.exists
        ? Number(targetPlanSnap.data()?.maxPax ?? 100)
        : 100;
      newMaxPax = Math.max(previousMaxPax, standardMaxPax);
      tx.set(
        userRef,
        {
          uid: order.userId,
          email: userData.email || order.userEmail || "",
          role: "standard",
          planId: "standard",
          maxPax: newMaxPax,
        },
        { merge: true }
      );
    } else {
      const currentSites = typeof userData.maxWebsites === "number" ? userData.maxWebsites : 1;
      tx.set(
        userRef,
        {
          uid: order.userId,
          email: userData.email || order.userEmail || "",
          maxWebsites: currentSites + 1,
        },
        { merge: true }
      );
    }

    if (refDoc) {
      tx.set(
        refDoc,
        {
          status: "used",
          usedByOrderId: orderId,
          approvedBy: adminUid,
          approvedAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }

    tx.update(orderRef, {
      status: "approved",
      approvedBy: adminUid,
      approvedByEmail: adminEmail,
      approvedAt: nowIso,
      previousMaxPax,
      newMaxPax,
      verificationNote: (parsed.data.verificationNote || "").trim() || null,
      updatedAt: nowIso,
    });

    tx.set(db.collection("capacity_transactions").doc(), {
      type: collectionName === "payments" ? "PLAN_UPGRADE_APPROVED" : "WEBSITE_SLOT_APPROVED",
      orderId,
      weddingId: null,
      coupleNames: collectionName === "payments" ? "Account Plan: Standard" : "Extra Website Slot",
      userId: order.userId,
      userEmail: order.userEmail || userData.email || "",
      actorUid: adminUid,
      actorEmail: adminEmail,
      actorRole: "superadmin",
      previousMaxPax,
      newMaxPax,
      amountDue: Number(order.amount ?? 0),
      currency: "PHP",
      paymentMethod: order.paymentMethod || null,
      referenceNo: order.referenceNo || null,
      status: "approved",
      note: (parsed.data.verificationNote || "").trim() || `Approved ${collectionName} order.`,
      timestamp: nowIso,
    });

    return { success: true, orderId, previousMaxPax, newMaxPax, approvedByEmail: adminEmail, approvedAt: nowIso };
  });
}

export async function rejectLegacyOrder(params: {
  db: admin.firestore.Firestore;
  collectionName: "payments" | "website_purchases";
  orderId: string;
  adminUid: string;
  adminEmail: string;
  rawBody: unknown;
}) {
  const { db, collectionName, orderId, adminUid, adminEmail, rawBody } = params;
  if (!isValidDocId(orderId)) throw new HttpError(400, "INVALID_ORDER_ID", "Invalid order ID.");
  const parsed = RejectOrderSchema.safeParse(rawBody);
  if (!parsed.success) throw new HttpError(400, "INVALID_INPUT", "Rejection reason is required.");

  const orderRef = db.collection(collectionName).doc(orderId);
  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) throw new HttpError(404, "ORDER_NOT_FOUND", "Order not found.");
    const order = orderSnap.data() || {};
    if (order.status && order.status !== "pending") {
      throw new HttpError(409, "INVALID_ORDER_STATE", `Cannot reject order in "${order.status}" status.`);
    }

    // Read payment reference lock before any transaction write
    let refDoc: admin.firestore.DocumentReference | null = null;
    let refSnap: admin.firestore.DocumentSnapshot | null = null;
    if (order.normalizedRef) {
      refDoc = db.collection("payment_references").doc(`gcash_${order.normalizedRef}`);
      refSnap = await tx.get(refDoc);
    }

    const nowIso = new Date().toISOString();
    tx.update(orderRef, {
      status: "rejected",
      rejectedBy: adminUid,
      rejectedByEmail: adminEmail,
      rejectedAt: nowIso,
      rejectionReason: parsed.data.reason.trim(),
      updatedAt: nowIso,
    });

    if (refDoc && refSnap && refSnap.exists && refSnap.data()?.orderId === orderId && refSnap.data()?.status === "pending") {
      tx.update(refDoc, { status: "released", updatedAt: nowIso });
    }

    return { success: true, orderId, status: "rejected", rejectedByEmail: adminEmail, rejectedAt: nowIso };
  });
}

// ─── Atomic RSVP & Guest Registration Enforcement ────────────────────────────

export async function getPublicEventCapacitySummary(db: admin.firestore.Firestore, weddingIdOrSlug: string) {
  const resolved = await resolveWeddingRef(db, weddingIdOrSlug);
  if (!resolved) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Wedding event not found.");
  }
  const weddingId = resolved.ref.id;
  const weddingData = resolved.data;
  const ownerId = String(weddingData.ownerId || "");
  const [ownerSnap, rsvpsSnap] = await Promise.all([
    ownerId ? db.collection("users").doc(ownerId).get() : Promise.resolve(null),
    db.collection("rsvps").where("weddingId", "==", weddingId).get(),
  ]);
  const ownerData = ownerSnap && ownerSnap.exists ? ownerSnap.data() || {} : {};
  const planData = await fetchPlanData(db, ownerData);
  const { effectiveMaxPax } = computeEffectiveMaxPax(ownerData, weddingData, planData);
  const currentCount = rsvpsSnap.size;
  return {
    weddingId,
    maxPax: effectiveMaxPax,
    currentCount,
    remaining: Math.max(0, effectiveMaxPax - currentCount),
    isFull: currentCount >= effectiveMaxPax,
  };
}

/**
 * Atomically submits guest RSVPs for a wedding event.
 * Uses a per-event counter/lock document inside a Firestore transaction to prevent
 * simultaneous tabs, replay attacks, race conditions, and sequential ID collisions
 * from ever exceeding the event's authorized guest limit.
 */
export async function submitGuestRsvpAtomic(params: {
  db: admin.firestore.Firestore;
  rawBody: unknown;
}) {
  const { db, rawBody } = params;

  const tampered = detectTamperedFields(rawBody, ["maxPax", "baseMaxPax", "approved", "ownerId", "userId", "limit", "bonusGuests"]);
  if (tampered.length > 0) {
    throw new HttpError(400, "TAMPERED_FIELDS_REJECTED", `Protected fields rejected: ${tampered.join(", ")}.`);
  }

  const parsed = SubmitRsvpSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(400, "INVALID_INPUT", "Invalid RSVP submission.", {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }

  const input = parsed.data;
  const resolved = await resolveWeddingRef(db, input.weddingId);
  if (!resolved) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Wedding event not found.");
  }

  const weddingId = resolved.ref.id;
  const weddingRef = db.collection("weddings").doc(weddingId);
  const counterRef = db.collection("wedding_counters").doc(weddingId);

  // Deduplicate incoming guest list inside request payload to block same-request duplicate inflation.
  const seenNormalized = new Set<string>();
  const uniqueGuests = input.guests.filter((g) => {
    const norm = normalizeName(g.name);
    if (!norm || seenNormalized.has(norm)) return false;
    seenNormalized.add(norm);
    return true;
  });

  if (uniqueGuests.length === 0) {
    throw new HttpError(400, "INVALID_INPUT", "At least one valid guest name is required.");
  }

  const partyNormSet = new Set(input.partyNames.map((n) => normalizeName(n)));

  return db.runTransaction(async (tx) => {
    const weddingSnap = await tx.get(weddingRef);
    if (!weddingSnap.exists) {
      throw new HttpError(404, "EVENT_NOT_FOUND", "Wedding event not found.");
    }
    const weddingData = weddingSnap.data() || {};
    const ownerId = String(weddingData.ownerId || "");
    const ownerRef = ownerId ? db.collection("users").doc(ownerId) : null;

    const [ownerSnap, counterSnap, rsvpsSnap] = await Promise.all([
      ownerRef ? tx.get(ownerRef) : Promise.resolve(null),
      tx.get(counterRef),
      tx.get(db.collection("rsvps").where("weddingId", "==", weddingId)),
    ]);

    const ownerData = ownerSnap && ownerSnap.exists ? ownerSnap.data() || {} : {};
    const planData = await fetchPlanData(db, ownerData, tx);
    const { effectiveMaxPax } = computeEffectiveMaxPax(ownerData, weddingData, planData);

    const existingDocs = rsvpsSnap.docs;
    const deletedIds = new Set<string>();

    // Only allow deleting companions strictly owned by one of the submitted primary guests in THIS wedding.
    for (const compId of input.removedCompanionIds) {
      const compSnap = existingDocs.find((d) => d.id === compId);
      if (!compSnap) continue;
      const compData = compSnap.data() || {};
      const companionOfNorm = normalizeName(String(compData.companionOf || ""));
      if (compData.weddingId === weddingId && compData.isPlusOne === true && partyNormSet.has(companionOfNorm)) {
        tx.delete(compSnap.ref);
        deletedIds.add(compId);
      }
    }

    const activeExisting = existingDocs.filter((d) => !deletedIds.has(d.id));
    const existingByNorm = new Map<string, admin.firestore.QueryDocumentSnapshot>();
    for (const d of activeExisting) {
      const data = d.data() || {};
      const n = normalizeName(String(data.normalizedName || data.name || ""));
      if (n) existingByNorm.set(n, d);
    }

    // Separate updates vs net-new guests
    const toUpdate: { docSnap: admin.firestore.QueryDocumentSnapshot; guest: z.infer<typeof SubmitRsvpGuestSchema> }[] = [];
    const toCreate: z.infer<typeof SubmitRsvpGuestSchema>[] = [];

    for (const guest of uniqueGuests) {
      const norm = normalizeName(guest.name);
      const match = existingByNorm.get(norm);
      if (match) {
        toUpdate.push({ docSnap: match, guest });
      } else {
        toCreate.push(guest);
      }
    }

    // Atomic capacity guard! Check total guest records including pending/new guests so limits can never be bypassed.
    const currentCount = activeExisting.length;
    if (toCreate.length > 0 && currentCount + toCreate.length > effectiveMaxPax) {
      throw new HttpError(
        403,
        "GUEST_LIMIT_REACHED",
        `Guest limit reached for this wedding (${effectiveMaxPax}). Please ask the host to increase guest capacity.`,
        { currentCount, attemptedNew: toCreate.length, maxPax: effectiveMaxPax }
      );
    }

    const counterData = counterSnap.exists ? counterSnap.data() || {} : {};
    let nextSeq = Math.max(
      typeof counterData.nextSeq === "number" ? counterData.nextSeq : 1,
      getNextSeqFromDocs(existingDocs)
    );
    const nowTs = admin.firestore.FieldValue.serverTimestamp();
    const messageTrimmed = (input.message || "").trim();
    const dietaryTrimmed = (input.dietary || "").trim();

    const createdIds: string[] = [];
    const updatedIds: string[] = [];

    for (const { docSnap, guest } of toUpdate) {
      const prevData = docSnap.data() || {};
      const updatePayload: Record<string, any> = {
        name: guest.name,
        normalizedName: normalizeName(guest.name),
        attendance: guest.attendance,
        message: guest.isPlusOne && guest.companionOf
          ? `${messageTrimmed} (Companion of ${guest.companionOf})`.trim()
          : messageTrimmed,
        updatedAt: nowTs,
      };
      if (dietaryTrimmed) updatePayload.dietary = dietaryTrimmed;
      // Preserve existing approval state on updates for plus-ones; primary guests remain approved.
      if (!prevData.isPlusOne) {
        updatePayload.approved = true;
      }
      tx.set(docSnap.ref, updatePayload, { merge: true });
      updatedIds.push(docSnap.id);
    }

    for (const guest of toCreate) {
      const nextGuestId = `Guest-${String(nextSeq).padStart(3, "0")}`;
      const docId = `${nextGuestId}_${weddingId}`;
      nextSeq++;

      const docRef = db.collection("rsvps").doc(docId);
      const isPlusOne = Boolean(guest.isPlusOne);
      const docData: Record<string, any> = {
        id: docId,
        guestId: nextGuestId,
        name: guest.name,
        normalizedName: normalizeName(guest.name),
        attendance: guest.attendance,
        message: isPlusOne && guest.companionOf
          ? `${messageTrimmed} (Companion of ${guest.companionOf})`.trim()
          : messageTrimmed,
        dietary: dietaryTrimmed || "",
        weddingId,
        ownerId,
        isPlusOne,
        approved: !isPlusOne,
        createdAt: nowTs,
        updatedAt: nowTs,
      };
      if (isPlusOne && guest.companionOf) {
        docData.companionOf = guest.companionOf;
      }

      tx.set(docRef, docData);
      createdIds.push(docId);
    }

    // Write the per-event counter/lock document so concurrent requests are strictly serialized!
    const nextCount = currentCount + createdIds.length;
    tx.set(
      counterRef,
      {
        weddingId,
        guestCount: nextCount,
        nextSeq,
        version: (typeof counterData.version === "number" ? counterData.version : 0) + 1,
        updatedAt: nowTs,
      },
      { merge: true }
    );

    return {
      success: true,
      weddingId,
      createdIds,
      updatedIds,
      deletedCount: deletedIds.size,
      guestCount: nextCount,
      maxPax: effectiveMaxPax,
    };
  });
}

/**
 * Atomically adds one or more guests from the host's Management Portal (manual add or CSV/Excel import).
 */
export async function hostAddGuestsAtomic(params: {
  db: admin.firestore.Firestore;
  rawBody: unknown;
  requesterUid: string;
  isAdmin: boolean;
}) {
  const { db, rawBody, requesterUid, isAdmin } = params;

  const tampered = detectTamperedFields(rawBody, ["maxPax", "baseMaxPax", "bonusGuests", "ownerId", "limit"]);
  if (tampered.length > 0) {
    throw new HttpError(400, "TAMPERED_FIELDS_REJECTED", `Protected fields rejected: ${tampered.join(", ")}.`);
  }

  const parsed = HostAddGuestsSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(400, "INVALID_INPUT", "Invalid guest list payload.", {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }

  const input = parsed.data;
  const resolved = await resolveWeddingRef(db, input.weddingId);
  if (!resolved) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Wedding event not found.");
  }

  const weddingId = resolved.ref.id;
  const weddingRef = db.collection("weddings").doc(weddingId);
  const counterRef = db.collection("wedding_counters").doc(weddingId);

  return db.runTransaction(async (tx) => {
    const weddingSnap = await tx.get(weddingRef);
    if (!weddingSnap.exists) throw new HttpError(404, "EVENT_NOT_FOUND", "Wedding event not found.");
    const weddingData = weddingSnap.data() || {};
    const ownerId = String(weddingData.ownerId || "");

    if (!isAdmin && ownerId !== requesterUid) {
      throw new HttpError(403, "FORBIDDEN", "You can only add guests to your own wedding event.");
    }

    const ownerRef = ownerId ? db.collection("users").doc(ownerId) : null;
    const [ownerSnap, counterSnap, rsvpsSnap] = await Promise.all([
      ownerRef ? tx.get(ownerRef) : Promise.resolve(null),
      tx.get(counterRef),
      tx.get(db.collection("rsvps").where("weddingId", "==", weddingId)),
    ]);

    const ownerData = ownerSnap && ownerSnap.exists ? ownerSnap.data() || {} : {};
    const planData = await fetchPlanData(db, ownerData, tx);
    const { effectiveMaxPax } = computeEffectiveMaxPax(ownerData, weddingData, planData);

    const existingDocs = rsvpsSnap.docs;
    const existingNorms = new Set<string>();
    for (const d of existingDocs) {
      const data = d.data() || {};
      const n = normalizeName(String(data.normalizedName || data.name || ""));
      if (n) existingNorms.add(n);
      const parts = n.split(" ");
      if (parts.length === 2) existingNorms.add(`${parts[1]} ${parts[0]}`);
    }

    const toCreate: {
      name: string;
      isPlusOne: boolean;
      companionOf?: string;
      group?: string;
      tableNo?: string;
      isVip?: boolean;
      attendance: "yes" | "no" | "N/A";
    }[] = [];

    let duplicateCount = 0;
    const pendingNorms = new Set<string>();

    for (const item of input.guests) {
      const fullName = (item.name || `${item.firstName || ""} ${item.lastName || ""}`).trim();
      if (!fullName) continue;
      const norm = normalizeName(fullName);
      if (existingNorms.has(norm) || pendingNorms.has(norm)) {
        duplicateCount++;
        continue;
      }
      pendingNorms.add(norm);
      const effectiveGroup = (item.group || "").trim() || ((item.companionName || "").trim() ? fullName : "");
      const cleanTable = (item.tableNo || "").trim();
      toCreate.push({
        name: fullName,
        isPlusOne: false,
        group: effectiveGroup || undefined,
        tableNo: cleanTable || undefined,
        isVip: Boolean(item.isVip) || cleanTable.startsWith("vip_"),
        attendance: item.attendance || "N/A",
      });

      const compName = (item.companionName || "").trim();
      if (compName) {
        const compNorm = normalizeName(compName);
        if (!existingNorms.has(compNorm) && !pendingNorms.has(compNorm)) {
          pendingNorms.add(compNorm);
          toCreate.push({
            name: compName,
            isPlusOne: true,
            companionOf: fullName,
            group: effectiveGroup || undefined,
            tableNo: cleanTable || undefined,
            isVip: Boolean(item.isVip) || cleanTable.startsWith("vip_"),
            attendance: item.attendance || "N/A",
          });
        } else {
          duplicateCount++;
        }
      }
    }

    const currentCount = existingDocs.length;
    if (toCreate.length > 0 && currentCount + toCreate.length > effectiveMaxPax) {
      throw new HttpError(
        403,
        "GUEST_LIMIT_REACHED",
        `Adding ${toCreate.length} guest(s) exceeds your event limit of ${effectiveMaxPax} (currently ${currentCount}).`,
        { currentCount, attemptedNew: toCreate.length, maxPax: effectiveMaxPax }
      );
    }

    const counterData = counterSnap.exists ? counterSnap.data() || {} : {};
    let nextSeq = Math.max(
      typeof counterData.nextSeq === "number" ? counterData.nextSeq : 1,
      getNextSeqFromDocs(existingDocs)
    );
    const nowTs = admin.firestore.FieldValue.serverTimestamp();
    const created: { id: string; guestId: string; name: string }[] = [];

    for (const g of toCreate) {
      const nextGuestId = `Guest-${String(nextSeq).padStart(3, "0")}`;
      const docId = `${nextGuestId}_${weddingId}`;
      nextSeq++;

      const docData: Record<string, any> = {
        id: docId,
        guestId: nextGuestId,
        name: g.name,
        normalizedName: normalizeName(g.name),
        attendance: g.attendance,
        message: "",
        isVip: Boolean(g.isVip),
        weddingId,
        ownerId,
        isPlusOne: g.isPlusOne,
        approved: true,
        createdAt: nowTs,
        updatedAt: nowTs,
      };
      if (g.group) docData.group = g.group;
      if (g.tableNo) {
        docData.tableNo = g.tableNo;
        docData.placement = g.tableNo;
      }
      if (g.companionOf) docData.companionOf = g.companionOf;

      tx.set(db.collection("rsvps").doc(docId), docData);
      created.push({ id: docId, guestId: nextGuestId, name: g.name });
    }

    const nextCount = currentCount + created.length;
    tx.set(
      counterRef,
      {
        weddingId,
        guestCount: nextCount,
        nextSeq,
        version: (typeof counterData.version === "number" ? counterData.version : 0) + 1,
        updatedAt: nowTs,
      },
      { merge: true }
    );

    return {
      success: true,
      importedCount: created.length,
      duplicateCount,
      guestCount: nextCount,
      maxPax: effectiveMaxPax,
      created,
    };
  });
}

/**
 * Atomically adds a walk-in guest from the Coordinator Portal, strictly enforcing event capacity.
 */
export async function coordinatorAddGuestAtomic(params: {
  db: admin.firestore.Firestore;
  rawBody: unknown;
}) {
  const { db, rawBody } = params;

  const parsed = CoordinatorAddGuestSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpError(400, "INVALID_INPUT", "Invalid guest entry.");
  }

  const input = parsed.data;
  const resolved = await resolveWeddingRef(db, input.weddingId);
  if (!resolved) {
    throw new HttpError(404, "EVENT_NOT_FOUND", "Wedding event not found.");
  }

  const weddingId = resolved.ref.id;
  const settingsSnap = await db.collection("settings").doc(weddingId).get();
  const settingsData = settingsSnap.exists ? settingsSnap.data() || {} : {};

  // Require that coordinator access is enabled for this wedding event
  if (settingsData.coordinatorPortalEnabled === false || resolved.data.coordinatorPortalEnabled === false) {
    throw new HttpError(403, "PORTAL_DISABLED", "Coordinator portal is disabled for this event.");
  }

  // If the wedding configured a passcode/pin, verify it
  if (settingsData.coordinatorPin && String(settingsData.coordinatorPin).trim() !== "") {
    if (String(input.coordinatorCode || "").trim() !== String(settingsData.coordinatorPin).trim()) {
      throw new HttpError(403, "INVALID_PIN", "Valid coordinator code is required.");
    }
  }

  return hostAddGuestsAtomic({
    db,
    rawBody: {
      weddingId,
      guests: [
        {
          name: input.name,
          attendance: input.attendance,
          tableNo: input.tableNo,
          isVip: input.isVip,
          group: input.group,
        },
      ],
    },
    requesterUid: String(resolved.data.ownerId || ""),
    isAdmin: true,
  });
}
