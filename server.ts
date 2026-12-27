import express from "express";
import path from "path";
import fs from "fs";
import admin from "firebase-admin";
import { initializeApp, getApps, getApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import helmet from "helmet";
import { GoogleGenAI } from "@google/genai";
import {
  HttpError,
  approveCapacityOrder,
  approveLegacyOrder,
  cancelCapacityOrder,
  coordinatorAddGuestAtomic,
  createCapacityOrder,
  createPlanUpgradeOrder,
  createRateLimiter,
  createWebsiteSlotOrder,
  escapeHtml,
  getEventCapacityStatus,
  getPublicEventCapacitySummary,
  hostAddGuestsAtomic,
  isSafeHttpsUrl,
  rejectCapacityOrder,
  rejectLegacyOrder,
  submitGuestRsvpAtomic,
} from "./server/capacitySecurity";

// Initialize Firebase Admin with credentials from the environment
const firebaseConfigPath = path.join(process.cwd(), "firebase-applet-config.json");
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, "utf8"));

// Route API quota and service enablement checks (such as Identity Toolkit) to the
// target Firebase project rather than the preview container's host project.
if (!process.env.GOOGLE_CLOUD_QUOTA_PROJECT && firebaseConfig.projectId) {
  process.env.GOOGLE_CLOUD_QUOTA_PROJECT = firebaseConfig.projectId;
}

const firebaseAdminApp = getApps().length
  ? getApp()
  : initializeApp({
      credential: applicationDefault(),
      projectId: firebaseConfig.projectId,
    });

const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== "(default)"
    ? getFirestore(firebaseAdminApp, firebaseConfig.firestoreDatabaseId)
    : getFirestore(firebaseAdminApp);

const adminAuth = getAuth(firebaseAdminApp);

// Helper functions for Firestore REST API JSON structures
function parseFirestoreValue(value: any): any {
  if (!value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return value.booleanValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('nullValue' in value) return null;
  if ('mapValue' in value) {
    const obj: any = {};
    const fields = value.mapValue.fields || {};
    for (const key in fields) {
      obj[key] = parseFirestoreValue(fields[key]);
    }
    return obj;
  }
  if ('arrayValue' in value) {
    const arr = value.arrayValue.values || [];
    return arr.map((item: any) => parseFirestoreValue(item));
  }
  return null;
}

function parseFirestoreDoc(doc: any): any {
  if (!doc || !doc.fields) return null;
  const obj: any = {};
  for (const key in doc.fields) {
    obj[key] = parseFirestoreValue(doc.fields[key]);
  }
  return obj;
}

function convertToFirestoreValue(val: any): any {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === "string") {
    return { stringValue: val };
  }
  if (typeof val === "number") {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === "boolean") {
    return { booleanValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map(item => convertToFirestoreValue(item))
      }
    };
  }
  if (typeof val === "object") {
    const fields: any = {};
    for (const key in val) {
      if (val[key] !== undefined) {
        fields[key] = convertToFirestoreValue(val[key]);
      }
    }
    return {
      mapValue: {
        fields
      }
    };
  }
  return { nullValue: null };
}

function convertToFirestoreDocFields(obj: any): any {
  const fields: any = {};
  for (const key in obj) {
    if (obj[key] !== undefined) {
      fields[key] = convertToFirestoreValue(obj[key]);
    }
  }
  return { fields };
}

// Commit an arbitrary number of document deletions safely, respecting
// Firestore's 500-operations-per-batch limit. Returns the number of
// documents deleted.
async function deleteDocsInChunks(
  docRefs: admin.firestore.DocumentReference[],
  chunkSize = 450 // stay comfortably under the 500 op/batch ceiling
): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < docRefs.length; i += chunkSize) {
    const chunk = docRefs.slice(i, i + chunkSize);
    const batch = db.batch();
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

async function fetchSettingsFromFirestore(cleanId: string): Promise<any> {
  if (cleanId === "main") return null;
  try {
    // 1. Try direct fetch by document ID
    const docRef = db.collection("settings").doc(cleanId);
    const snap = await docRef.get();
    if (snap.exists) {
      return snap.data();
    }

    // 2. Try runQuery search by slug
    const qSnap = await db
      .collection("settings")
      .where("slug", "==", cleanId)
      .limit(1)
      .get();
    if (!qSnap.empty) {
      return qSnap.docs[0].data();
    }
  } catch (err: any) {
    if (err?.code !== 7) {
      console.warn(`[SEO-RENDER] Firestore fetch failed for doc: ${cleanId}, error:`, err);
    }
  }
  return null;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  let viteInstance: any = null;

  // Security Headers
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "script-src": ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://apis.google.com", "https://www.gstatic.com"],
          // Added https://api.cloudinary.com so client-side fetch()/XHR uploads
          // to Cloudinary's upload endpoint aren't blocked by CSP (this was the
          // cause of the "Failed to fetch" -> Firebase fallback errors).
          "connect-src": [
            "'self'",
            "https://*.googleapis.com",
            "https://*.firebaseio.com",
            "https://*.cloudfunctions.net",
            "https://vitals.vercel-insights.com",
            "https://api.cloudinary.com",
            "https://itunes.apple.com",
            "https://*.itunes.apple.com",
            "https://*.apple.com",
            "https://audio-ssl.itunes.apple.com",
            "https://*.mzstatic.com",
            "wss://*.run.app",
            "ws://*.run.app",
            "wss:",
            "ws:"
          ],
          "img-src": ["'self'", "data:", "blob:", "*"],
          "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://fonts.cdnfonts.com"],
          "font-src": ["'self'", "data:", "https://fonts.gstatic.com", "https://fonts.cdnfonts.com"],
          "media-src": ["'self'", "data:", "blob:", "*"],
          "frame-src": [
            "'self'",
            "https://*.firebaseapp.com",
            "https://*.web.app",
            "https://*.facebook.com",
            "https://*.messenger.com",
            "https://*.google.com",
            "https://docs.google.com",
            "https://m.me",
            "https://*.vimeo.com",
            "https://player.vimeo.com",
            "https://*.youtube.com",
            "https://youtube.com",
            "https://*.youtube-nocookie.com",
            "https://www.youtube-nocookie.com",
            "https://*.spotify.com",
            "https://open.spotify.com"
          ],
          "frame-ancestors": ["'self'", "https://*.google.com", "https://*.ai.studio", "https://*.run.app"],
          "object-src": ["'none'"],
          "upgrade-insecure-requests": [],
        },
      },
      // X-Frame-Options set to SAMEORIGIN as requested
      // Note: CSP frame-ancestors is prefered by modern browsers and allows the preview
      frameguard: { action: 'sameorigin' },
      // X-Content-Type-Options: nosniff (default in helmet)
      noSniff: true,
      // Referrer-Policy: no-referrer as requested
      referrerPolicy: { policy: "no-referrer" },
      // Cross-Origin policies for better isolation
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
      // HSTS
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
    })
  );

  // Custom Permissions Policy middleware
  app.use((req, res, next) => {
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), interest-cohort=(), accelerometer=(), gyroscope=(), magnetometer=()"
    );
    // Explicitly set X-Content-Type-Options if not already handled
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });

  // Middleware for parsing JSON bodies
  app.use(express.json());

  // API routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/music-search", async (req, res) => {
    const query = (req.query.q as string) || "wedding piano";
    try {
      const response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=16`);
      if (response.ok) {
        const data = await response.json();
        return res.json(data);
      }
      return res.status(response.status).json({ results: [] });
    } catch (err: any) {
      console.warn("[MUSIC-SEARCH-API] Search error:", err);
      return res.status(500).json({ error: err?.message || "Search failed", results: [] });
    }
  });


  // Static whitelist fallback - only used if the requester has no doc in the
  // dedicated "admins" collection yet (e.g. bootstrapping the very first
  // superadmin). Keep this list as small as possible and remove entries once
  // the corresponding "admins/{uid}" document exists.
  const superAdminUids = ["NVAOxUq8EER3UrqbCGj4dV2LvL92"];

  // Centralized authorization check for destructive/admin-only endpoints.
  //
  // IMPORTANT: this intentionally does NOT trust the "role" field on the
  // user's own "users/{uid}" document. Authorization is based solely on the
  // dedicated "admins" collection (server-managed) or the bootstrap UID.
  async function isSuperAdmin(requesterId: string): Promise<boolean> {
    if (superAdminUids.includes(requesterId)) {
      return true;
    }
    const adminSnap = await db.collection("admins").doc(requesterId).get();
    if (!adminSnap.exists) {
      return false;
    }
    const adminData = adminSnap.data();
    return adminData?.role === "superadmin" || adminData?.role === "owner";
  }

  function handleRouteError(res: express.Response, err: any, fallbackMessage: string) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({
        error: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      });
    }
    console.error(`[API_ERROR] ${fallbackMessage}:`, err?.message || err);
    return res.status(500).json({ error: fallbackMessage, code: "INTERNAL_ERROR" });
  }

  async function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Unauthorized: Missing or malformed token", code: "UNAUTHORIZED" });
      }
      const idToken = authHeader.slice("Bearer ".length).trim();
      if (!idToken) {
        return res.status(401).json({ error: "Unauthorized: Empty token", code: "UNAUTHORIZED" });
      }
      const decodedToken = await adminAuth.verifyIdToken(idToken);
      (req as any).authUser = {
        uid: decodedToken.uid,
        email: decodedToken.email || "",
        emailVerified: decodedToken.email_verified === true,
        name: decodedToken.name || "",
      };
      return next();
    } catch (err: any) {
      return res.status(401).json({ error: "Unauthorized: Invalid or expired token", code: "INVALID_TOKEN" });
    }
  }

  async function requireSuperAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
    try {
      const authUser = (req as any).authUser;
      if (!authUser?.uid) {
        return res.status(401).json({ error: "Unauthorized", code: "UNAUTHORIZED" });
      }
      if (!authUser.emailVerified) {
        return res.status(403).json({ error: "Forbidden: Verified email required for administrator access", code: "EMAIL_NOT_VERIFIED" });
      }
      const authorized = await isSuperAdmin(authUser.uid);
      if (!authorized) {
        return res.status(403).json({ error: "Forbidden: SuperAdmin access required", code: "FORBIDDEN" });
      }
      return next();
    } catch (err) {
      return res.status(500).json({ error: "Authorization check failed", code: "INTERNAL_ERROR" });
    }
  }

  // Rate limiters for sensitive endpoints
  const capacityOrderLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: 10, keyPrefix: "cap_order" });
  const adminActionLimiter = createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: "admin_act" });
  const rsvpSubmitLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    keyPrefix: "rsvp_submit",
    keyFn: (req) => `${req.ip || "anon"}:${String(req.body?.weddingId || "none").slice(0, 64)}`,
  });
  const hostAddGuestLimiter = createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: "host_add_guest" });
  const promoLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: 10, keyPrefix: "promo_zero" });
  const publicCapReadLimiter = createRateLimiter({ windowMs: 60_000, max: 120, keyPrefix: "pub_cap_read", keyFn: (req) => req.ip || "anon" });

  // Full User Deletion (Hard Delete) - SuperAdmin Only
  app.post("/api/admin/delete-user", requireAuth, requireSuperAdmin, adminActionLimiter, async (req, res) => {
    try {
      const requesterId = (req as any).authUser.uid;

      const { targetUid } = req.body;
      if (!targetUid || typeof targetUid !== "string") {
        return res.status(400).json({ error: "Target user ID is required and must be a string" });
      }

      if (!/^[a-zA-Z0-9_\-]+$/.test(targetUid) || targetUid.length > 128) {
        return res.status(400).json({ error: "Invalid target user ID format or length" });
      }

      if (targetUid === requesterId) {
        return res.status(400).json({ error: "Cannot delete yourself" });
      }

      console.log(`[ADMIN] Starting full deletion for user: ${targetUid} by ${requesterId}`);

      // 2. Delete from Firebase Auth
      try {
        await adminAuth.deleteUser(targetUid);
      } catch (authErr: any) {
        if (authErr.code !== 'auth/user-not-found') {
          console.error("Auth deletion failed:", authErr);
          throw authErr;
        }
      }

      // 3. Collect all Firestore docs to delete, then commit in chunks of
      // <=500 to stay within Firestore's per-batch operation limit. Doing
      // this avoids partial failures for users with large amounts of
      // associated data (many payments, RSVPs, etc.).
      const docsToDelete: admin.firestore.DocumentReference[] = [];

      // Collections to search by userId/ownerId/uid/adminId
      const collections = [
        { name: "users", field: admin.firestore.FieldPath.documentId() },
        { name: "weddings", field: "ownerId" },
        { name: "website_purchases", field: "userId" },
        { name: "payments", field: "userId" },
        { name: "zero_amount_upgrades", field: "userId" },
        { name: "developer_settings", field: admin.firestore.FieldPath.documentId() },
        { name: "settings", field: "ownerId" }, // Note: settings can have ownerId or userId
        { name: "admins", field: admin.firestore.FieldPath.documentId() }
      ];

      for (const coll of collections) {
        const snap = await db.collection(coll.name).where(coll.field, "==", targetUid).get();
        snap.docs.forEach(doc => docsToDelete.push(doc.ref));

        // Handle 'settings' case where it might be 'userId'
        if (coll.name === "settings") {
          const snap2 = await db.collection("settings").where("userId", "==", targetUid).get();
          snap2.docs.forEach(doc => docsToDelete.push(doc.ref));
        }
      }

      // 4. Delete RSVPs (tied to weddings)
      const weddingsSnap = await db.collection("weddings").where("ownerId", "==", targetUid).get();
      for (const weddingDoc of weddingsSnap.docs) {
        const rsvpsSnap = await db.collection("rsvps").where("weddingId", "==", weddingDoc.id).get();
        rsvpsSnap.docs.forEach(doc => docsToDelete.push(doc.ref));
      }

      // Also search RSVPs by ownerId or userId just in case
      const rsvpUserSnap1 = await db.collection("rsvps").where("ownerId", "==", targetUid).get();
      rsvpUserSnap1.docs.forEach(doc => docsToDelete.push(doc.ref));
      const rsvpUserSnap2 = await db.collection("rsvps").where("userId", "==", targetUid).get();
      rsvpUserSnap2.docs.forEach(doc => docsToDelete.push(doc.ref));

      const uniqueDocsToDelete = Array.from(
        new Map(docsToDelete.map(ref => [ref.path, ref])).values()
      );
      const deletedCount = await deleteDocsInChunks(uniqueDocsToDelete);

      // 5. Audit Log
      await db.collection("audit_logs").add({
        action: "USER_DELETED_PERMANENTLY",
        performedBy: requesterId,
        targetUser: targetUid,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        documentsDeleted: deletedCount,
        details: "Full deletion of Auth account and all associated Firestore records."
      });

      console.log(`[ADMIN] Successfully deleted user ${targetUid} (${deletedCount} Firestore docs removed)`);
      return res.json({ success: true, message: `User ${targetUid} and all associated data deleted permanently.`, documentsDeleted: deletedCount });

    } catch (err: any) {
      console.error("Error in delete-user endpoint:", err);
      return res.status(500).json({ error: err.message || "Internal server error during deletion" });
    }
  });

  // Secure validation for zero-amount upgrades via Admin SDK to bypass security rules for role updates
  app.post("/api/payments/zero-amount", requireAuth, promoLimiter, async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const userId = authUser.uid;
      const userEmail = authUser.email || "";

      const { planSelected, promoCode } = req.body;

      if (!planSelected || typeof planSelected !== "string" || !['standard', 'premium'].includes(planSelected)) {
        return res.status(400).json({ error: "Invalid plan selected. Must be standard or premium." });
      }

      if (!promoCode || typeof promoCode !== "string" || !promoCode.trim()) {
        return res.status(400).json({ error: "Promo code is required." });
      }

      const queryCode = promoCode.toUpperCase().trim().replace(/\s+/g, ' ');
      const codeRegex = /^[A-Z0-9_\-\s]+$/;
      if (!codeRegex.test(queryCode) || queryCode.length > 64) {
        return res.status(400).json({ error: "Invalid promo code format." });
      }

      // Redemption ledger doc id - one per (user, code) pair.
      // Normalize space for the ID
      const normalizedId = queryCode.replace(/\s+/g, '_');
      const redemptionId = `${userId}_${normalizedId}`;
      const redemptionRef = db.collection("promo_redemptions").doc(redemptionId);

      // 2. Resolve the promo code to a discount, from either the global
      // app_config promotion or the dedicated "promos" collection.
      let promoDiscount = 0;
      let promoFound = false;
      let promoRef: admin.firestore.DocumentReference | null = null;
      let promoHasUsageLimit = false;

      // Check globals/app_config
      const appConfigDoc = await db.collection("globals").doc("app_config").get();
      if (appConfigDoc.exists) {
        const appConfig = appConfigDoc.data();
        const globalPromo = appConfig?.promotions;
        if (globalPromo && globalPromo.code?.toUpperCase().trim().replace(/\s+/g, ' ') === queryCode) {
          const nowStr = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
          let expiry = globalPromo.expiry;
          // Normalize legacy DD/MM/YYYY to YYYY-MM-DD if needed for comparison
          if (expiry && expiry.includes('/')) {
            const [d, m, y] = expiry.split('/');
            expiry = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
          }
          if (expiry && nowStr > expiry) {
            return res.status(400).json({ error: "This promo code has expired." });
          } else {
            promoDiscount = Number(globalPromo.discount) || 0;
            promoFound = true;
          }
        }
      }

      // 3. Fallback to checking separate 'promos' collection if not in globals
      if (!promoFound) {
        const promoDoc = await db.collection("promos").doc(queryCode).get();
        if (promoDoc.exists) {
          const pData = promoDoc.data();
          if (pData && pData.enabled) {
            const nowStr = new Date().toISOString();
            if (pData.expiryDate && nowStr > pData.expiryDate) {
              return res.status(400).json({ error: "This promo code has expired." });
            } else {
              promoDiscount = Number(pData.discount) || 0;
              promoFound = true;
              promoRef = promoDoc.ref;
              promoHasUsageLimit = typeof pData.maxUses === "number";
            }
          }
        }
      }

      if (!promoFound) {
        return res.status(400).json({ error: "Invalid promo code." });
      }

      // 4. Calculate final price strictly on backend server from app_config
      const appConfigForPrice = appConfigDoc.exists ? appConfigDoc.data() || {} : {};
      const basePrice = planSelected === 'standard'
        ? Math.max(0, Math.round(Number(appConfigForPrice?.pricingTiers?.standard?.price ?? 750)))
        : Math.max(0, Math.round(Number(appConfigForPrice?.pricingTiers?.premium?.price ?? 1299)));
      const tierDisc = planSelected === 'standard'
        ? Math.max(0, Math.min(100, Number(appConfigForPrice?.pricingTiers?.standard?.discount ?? 0)))
        : 0;
      const finalPrice = Math.max(0, Math.round(basePrice * (1 - tierDisc / 100) * (1 - promoDiscount / 100)));

      if (finalPrice !== 0) {
        return res.status(400).json({
          error: `Tampering detected: Calculated price is ₱${finalPrice}.00. Zero amount flow is only valid for ₱0.00 checkout.`
        });
      }

      // Determine user name
      let userName = authUser.name || "";
      if (!userName) {
        const userDoc = await db.collection("users").doc(userId).get();
        if (userDoc.exists) {
          const userData = userDoc.data();
          userName = userData?.displayName || userData?.firstName || `${planSelected.charAt(0).toUpperCase() + planSelected.slice(1)} User`;
        } else {
          userName = `${planSelected.charAt(0).toUpperCase() + planSelected.slice(1)} User`;
        }
      }

      const timestamp = new Date().toISOString();
      const referenceNo = `PROMO-FREE-${Date.now()}`;

      // 5. Atomically check + record the redemption, and (for promos with a
      // maxUses field) enforce + increment the usage counter, all inside a
      // transaction so concurrent requests can't double-redeem or exceed the
      // configured cap.
      const paymentRef = db.collection("payments").doc();
      const auditRef = db.collection("zero_amount_upgrades").doc();
      const userRef = db.collection("users").doc(userId);

      try {
        await db.runTransaction(async (tx) => {
          const redemptionSnap = await tx.get(redemptionRef);
          if (redemptionSnap.exists) {
            throw new Error("ALREADY_REDEEMED");
          }

          if (promoRef && promoHasUsageLimit) {
            const promoSnap = await tx.get(promoRef);
            const pData = promoSnap.data() || {};
            const maxUses = Number(pData.maxUses) || 0;
            const usedCount = Number(pData.usedCount) || 0;
            if (usedCount >= maxUses) {
              throw new Error("PROMO_EXHAUSTED");
            }
            tx.update(promoRef, { usedCount: usedCount + 1 });
          }

          const paymentDoc = {
            userId,
            userEmail,
            userName,
            amount: 0,
            plan: planSelected,
            status: "success",
            paymentMethod: "promotion",
            referenceNo,
            paymentProofUrl: "zero-value-promotional",
            promoCode: queryCode,
            createdAt: timestamp
          };
          tx.set(paymentRef, paymentDoc);

          const auditDoc = {
            userId,
            userEmail,
            userName,
            planId: planSelected,
            promoCodeUsed: queryCode,
            originalPrice: basePrice,
            discountAmount: basePrice, // 100% discount
            finalAmount: 0,
            timestamp,
            activationSource: "server-api",
            paymentId: paymentRef.id
          };
          tx.set(auditRef, auditDoc);

          tx.set(userRef, { 
            role: planSelected, 
            planId: planSelected,
            maxPax: planSelected === 'standard' ? 100 : (planSelected === 'premium' ? 5000 : 30)
          }, { merge: true });

          tx.set(redemptionRef, {
            userId,
            promoCode: queryCode,
            plan: planSelected,
            paymentId: paymentRef.id,
            redeemedAt: timestamp
          });
        });
      } catch (txErr: any) {
        if (txErr.message === "ALREADY_REDEEMED") {
          return res.status(409).json({ error: "This promo code has already been used on your account." });
        }
        if (txErr.message === "PROMO_EXHAUSTED") {
          return res.status(400).json({ error: "This promo code has reached its maximum number of uses." });
        }
        throw txErr;
      }

      console.log(`[AUDIT] Secure Zero-Amount Promo Upgrade Complete for ${userId}: plan=${planSelected} code=${queryCode} paymentId=${paymentRef.id}`);

      return res.json({
        success: true,
        message: `Your account has been upgraded to ${planSelected.toUpperCase()} successfully.`,
        plan: planSelected,
        paymentId: paymentRef.id
      });

    } catch (err: any) {
      console.error("Error handling zero-amount upgrade:", err);
      return res.status(500).json({ error: "Failed to verify or apply promotional upgrade." });
    }
  });

  // ─── Guest Capacity Package & Payment Integrity API ────────────────────────

  // Get server-verified capacity status & upgrade quotes for a specific wedding event
  app.get("/api/capacity/status/:weddingId", requireAuth, async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const adminOk = authUser.emailVerified && (await isSuperAdmin(authUser.uid));
      const status = await getEventCapacityStatus(db, String(req.params.weddingId || ""), authUser.uid, adminOk);
      return res.json(status);
    } catch (err) {
      return handleRouteError(res, err, "Failed to load event capacity status.");
    }
  });

  // Create a pending guest capacity package order (server prices, no stacking, upgrade difference only)
  app.post("/api/capacity/orders", requireAuth, capacityOrderLimiter, async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const result = await createCapacityOrder({
        db,
        rawBody: req.body,
        userId: authUser.uid,
        userEmail: authUser.email,
        userName: authUser.name,
      });
      return res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to submit capacity package order.");
    }
  });

  // Cancel a pending capacity order (owner or superadmin)
  app.post("/api/capacity/orders/:orderId/cancel", requireAuth, capacityOrderLimiter, async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const adminOk = authUser.emailVerified && (await isSuperAdmin(authUser.uid));
      const result = await cancelCapacityOrder({
        db,
        orderId: String(req.params.orderId || ""),
        actorUid: authUser.uid,
        actorEmail: authUser.email,
        isAdmin: adminOk,
      });
      return res.json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to cancel capacity order.");
    }
  });

  // SuperAdmin: list all capacity orders
  app.get("/api/admin/capacity/orders", requireAuth, requireSuperAdmin, async (req, res) => {
    try {
      const snap = await db.collection("capacity_orders").orderBy("createdAt", "desc").limit(300).get();
      const orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      return res.json({ orders });
    } catch (err) {
      return handleRouteError(res, err, "Failed to fetch capacity orders.");
    }
  });

  // SuperAdmin: list immutable capacity & order transaction ledger
  app.get("/api/admin/capacity/transactions", requireAuth, requireSuperAdmin, async (req, res) => {
    try {
      const snap = await db.collection("capacity_transactions").orderBy("timestamp", "desc").limit(400).get();
      const transactions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      return res.json({ transactions });
    } catch (err) {
      return handleRouteError(res, err, "Failed to fetch transaction ledger.");
    }
  });

  // SuperAdmin: atomically approve a pending capacity order (idempotent, duplicate-blocked)
  app.post("/api/admin/capacity/orders/:orderId/approve", requireAuth, requireSuperAdmin, adminActionLimiter, async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const result = await approveCapacityOrder({
        db,
        orderId: String(req.params.orderId || ""),
        adminUid: authUser.uid,
        adminEmail: authUser.email,
        rawBody: req.body,
      });
      return res.json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to approve capacity order.");
    }
  });

  // SuperAdmin: atomically reject a pending capacity order
  app.post("/api/admin/capacity/orders/:orderId/reject", requireAuth, requireSuperAdmin, adminActionLimiter, async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const result = await rejectCapacityOrder({
        db,
        orderId: String(req.params.orderId || ""),
        adminUid: authUser.uid,
        adminEmail: authUser.email,
        rawBody: req.body,
      });
      return res.json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to reject capacity order.");
    }
  });

  // ─── Secured Plan Upgrade & Extra Website Slot Endpoints ───────────────────

  app.post("/api/orders/plan-upgrade", requireAuth, capacityOrderLimiter, async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const result = await createPlanUpgradeOrder({
        db,
        rawBody: req.body,
        userId: authUser.uid,
        userEmail: authUser.email,
        userName: authUser.name,
      });
      return res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to submit plan upgrade order.");
    }
  });

  app.post("/api/orders/website-slot", requireAuth, capacityOrderLimiter, async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const result = await createWebsiteSlotOrder({
        db,
        rawBody: req.body,
        userId: authUser.uid,
        userEmail: authUser.email,
      });
      return res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to submit website slot order.");
    }
  });

  app.post("/api/admin/legacy-orders/:collection/:orderId/approve", requireAuth, requireSuperAdmin, adminActionLimiter, async (req, res) => {
    try {
      const collectionParam = String(req.params.collection || "");
      if (collectionParam !== "payments" && collectionParam !== "website_purchases") {
        return res.status(400).json({ error: "Invalid order collection.", code: "INVALID_COLLECTION" });
      }
      const authUser = (req as any).authUser;
      const result = await approveLegacyOrder({
        db,
        collectionName: collectionParam,
        orderId: String(req.params.orderId || ""),
        adminUid: authUser.uid,
        adminEmail: authUser.email,
        rawBody: req.body,
      });
      return res.json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to approve order.");
    }
  });

  app.post("/api/admin/legacy-orders/:collection/:orderId/reject", requireAuth, requireSuperAdmin, adminActionLimiter, async (req, res) => {
    try {
      const collectionParam = String(req.params.collection || "");
      if (collectionParam !== "payments" && collectionParam !== "website_purchases") {
        return res.status(400).json({ error: "Invalid order collection.", code: "INVALID_COLLECTION" });
      }
      const authUser = (req as any).authUser;
      const result = await rejectLegacyOrder({
        db,
        collectionName: collectionParam,
        orderId: String(req.params.orderId || ""),
        adminUid: authUser.uid,
        adminEmail: authUser.email,
        rawBody: req.body,
      });
      return res.json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to reject order.");
    }
  });

  // ─── Atomic Guest Registration & RSVP Enforcement Endpoints ────────────────

  // Public non-PII capacity summary for invitation RSVP forms
  app.get("/api/rsvps/capacity/:weddingId", publicCapReadLimiter, async (req, res) => {
    try {
      const summary = await getPublicEventCapacitySummary(db, String(req.params.weddingId || ""));
      return res.json(summary);
    } catch (err) {
      return handleRouteError(res, err, "Failed to check event capacity.");
    }
  });

  // Public RSVP submission enforced atomically on the backend
  app.post("/api/rsvps/submit", rsvpSubmitLimiter, async (req, res) => {
    try {
      const result = await submitGuestRsvpAtomic({ db, rawBody: req.body });
      return res.json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to submit RSVP.");
    }
  });

  // Host manual add / bulk import (authenticated event owner or superadmin)
  app.post("/api/host/rsvps/add", requireAuth, hostAddGuestLimiter, async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const adminOk = authUser.emailVerified && (await isSuperAdmin(authUser.uid));
      const result = await hostAddGuestsAtomic({
        db,
        rawBody: req.body,
        requesterUid: authUser.uid,
        isAdmin: adminOk,
      });
      return res.json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to add guest(s).");
    }
  });

  // Coordinator walk-in guest add enforced atomically against event capacity
  app.post("/api/rsvps/coordinator-add", rsvpSubmitLimiter, async (req, res) => {
    try {
      const result = await coordinatorAddGuestAtomic({ db, rawBody: req.body });
      return res.json(result);
    } catch (err) {
      return handleRouteError(res, err, "Failed to add walk-in guest.");
    }
  });

  // Lazy initializer for Gemini API client
  let aiInstance: GoogleGenAI | null = null;
  function getGenAI() {
    if (!aiInstance) {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("GEMINI_API_KEY is not configured on this server. Please set it in Settings > Secrets.");
      }
      aiInstance = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });
    }
    return aiInstance;
  }

  // AI Wedding Copilot Generation endpoint
  app.post("/api/ai/generate", async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Unauthorized: Missing token" });
      }
      const idToken = authHeader.split("Bearer ")[1];
      const decodedToken = await adminAuth.verifyIdToken(idToken);
      const userId = decodedToken.uid;

      const { task, params } = req.body;
      if (!task) {
        return res.status(400).json({ error: "Task name is required" });
      }

      const ai = getGenAI();
      let prompt = "";
      let systemInstruction = "You are a warm, elegant, and highly professional wedding copywriter. Write beautiful, inviting, and personalized copy that sounds authentic, charming, and free of typical robotic clichés or generic marketing jargon.";

      if (task === "hashtag") {
        const { names, style, keyword } = params || {};
        prompt = `Generate 5 creative, catchy, and unique wedding hashtags for a couple named: "${names || "the couple"}".
Style/Vibe requested: "${style || "romantic"}".
Optional specific keyword/theme to include: "${keyword || "none"}".
Return the output as a clean bulleted list of hashtags (each starting with #), with a brief 1-2 sentence charming tip or comment at the very end.`;
      } else if (task === "story") {
        const { names, howMet, milestones, tone } = params || {};
        prompt = `Write a beautiful "Our Story" narrative for the couple: "${names || "the couple"}".
How they met: "${howMet || "not specified"}".
Key milestones or moments (e.g., proposal, first date, travels): "${milestones || "not specified"}".
Requested tone: "${tone || "romantic and heartfelt"}".
Keep the narrative warm, sweet, and cohesive. Write exactly 2 paragraphs. Make it feel intimate, elegant, and personal.`;
      } else if (task === "style") {
        const { theme, formality, details } = params || {};
        prompt = `Write a stylish and clear "What to Wear" / Dress Code guide.
Wedding Theme: "${theme || "garden chic"}".
Formality: "${formality || "semi-formal"}".
Special requests or details (color theme, shoes, etc.): "${details || "not specified"}".
Provide a brief inviting opening, then describe what guests are encouraged to wear (clearly distinguishing for ladies and gentlemen if appropriate). Keep it stylish, friendly, and practical.`;
      } else if (task === "rsvp") {
        const { names, location, date, tone } = params || {};
        prompt = `Write a compelling and warm RSVP page intro invitation text.
Couple Names: "${names || "us"}".
Venue / Location: "${location || "our wedding venue"}".
Wedding Date: "${date || "our wedding day"}".
Requested Tone: "${tone || "heartfelt"}".
Write a 1-2 paragraph invitation message that will make guests excited to RSVP.`;
      } else if (task === "faq") {
        const { style, venue, children, transportation } = params || {};
        prompt = `Generate a set of 3 standard and helpful wedding FAQ questions and detailed answers based on these details:
Wedding Style/Venue: "${style || "not specified"}" at "${venue || "not specified"}".
Children Policy: "${children || "Children are welcome under supervision / or adults-only"}".
Parking/Transportation: "${transportation || "Parking is available at the venue"}".
Return the output in a clean, professional Q&A format. No technical jargon. Keep the voice polite, warm, and helpful.`;
      } else if (task === "custom_rewrite") {
        const { text, tone, length } = params || {};
        prompt = `Please rewrite the following text for a wedding website to make it sound "${tone || "more elegant and romantic"}".
Original text: "${text || ""}".
Length constraint: "${length || "keep similar length"}".
Return only the refined rewritten text with no surrounding conversational comments.`;
      } else {
        return res.status(400).json({ error: "Invalid task" });
      }

      const response = await ai.models.generateContent({
        model: "gemini-3.6-flash",
        contents: prompt,
        config: {
          systemInstruction,
          temperature: 0.8,
        }
      });

      return res.json({ text: response.text });
    } catch (err: any) {
      console.error("AI Generation error:", err);
      return res.status(500).json({ error: err.message || "Failed to generate AI copy." });
    }
  });

  // Intercept wedding invitation views to inject dynamic SEO and Open Graph (OG) tags
  // so they display beautifully on all devices, social media platforms, search engines, and browsers.
  app.get("/site/:weddingId*", async (req, res, next) => {
    // Skip static assets if any matches this route by accident (though assets are on different paths)
    if (req.path.includes(".") || req.path.includes("/assets/")) {
      return next();
    }

    // Extract weddingId safely from path segments (to bypass Express wildcard type-casting quirks)
    const pathParts = req.path.split("/").filter(Boolean);
    
    // Check if it's the featured route
    let weddingId = "";
    if (pathParts[0] === 'site' && pathParts[1] === 'featured') {
      weddingId = pathParts[2] || "";
    } else {
      weddingId = pathParts[1] || "";
    }
    
    // Resolve clean wedding ID
    // If it's a subpath like /site/id/home, we only care about the segment 'id'
    let cleanId = weddingId.trim();
    if (!cleanId) {
      return next();
    }

    console.log(`[SEO-RENDER] Generating metadata tags for cleanId: ${cleanId}`);

    let coupleNames = "";
    let homeSubtitle = "";
    let weddingDate = "";
    let heroImage = "";
    let rsvpDescription = "";

    try {
      // Fetch settings from Firestore using native admin sdk
      let settingsData = await fetchSettingsFromFirestore(cleanId);
      let hasData = settingsData !== null;

      // 3. Fallback to template files/wedding dates if not found
      if (hasData && settingsData) {
        coupleNames = settingsData.coupleNames || "";
        homeSubtitle = settingsData.homeSubtitle || "";
        weddingDate = settingsData.weddingDate || "";
        heroImage = settingsData.heroImage || settingsData.rsvpImage || settingsData.proposedImage || settingsData.wearImage || "";
        rsvpDescription = settingsData.rsvpDescription || "";
      } else {
        // If it starts with preview-, template, or main
        if (cleanId === "main" || cleanId === "preview-template-1" || cleanId.startsWith("preview-")) {
          coupleNames = "Rodel & Joyce";
          weddingDate = "2026-12-18";
          homeSubtitle = "We are getting married!";
          rsvpDescription = "You are invited to celebrate our special day with us. Please RSVP and check the schedules.";
        }
      }
    } catch (dbErr) {
      // Suppress permission denied noise
    }

    // Default fallbacks if empty
    if (!coupleNames) {
      coupleNames = "Rodel & Joyce";
    }
    const rawDocTitle = `${coupleNames} | invitado`;
    const rawDocDesc = rsvpDescription || homeSubtitle || (weddingDate ? `We are getting married on ${weddingDate}! Please RSVP to let us know if you can join our celebration.` : "Save the Date! Please RSVP to let us know if you can join our special celebration.");
    const defaultOgImage = "https://images.unsplash.com/photo-1519741497674-611481863552?w=1200&auto=format&fit=crop&q=80";
    const safeDocImage = isSafeHttpsUrl(heroImage) ? escapeHtml(heroImage.trim()) : defaultOgImage;
    const safeDocTitle = escapeHtml(rawDocTitle);
    const safeDocDesc = escapeHtml(rawDocDesc);

    // Load index.html
    let template = "";
    try {
      const isProduction = process.env.NODE_ENV === "production";
      const htmlPath = isProduction 
        ? path.resolve(process.cwd(), "dist", "index.html")
        : path.resolve(process.cwd(), "index.html");

      if (fs.existsSync(htmlPath)) {
        template = fs.readFileSync(htmlPath, "utf-8");
      } else {
        template = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf-8");
      }

      // If in development, transform via Vite
      if (!isProduction && viteInstance) {
        template = await viteInstance.transformIndexHtml(req.originalUrl, template);
      }
    } catch (fsErr) {
      console.error("[SEO-RENDER] Failed to read index.html template:", fsErr);
      return next();
    }

    // Replace or insert meta tags
    // Remove existing title tags if any
    template = template.replace(/<title>[^<]*<\/title>/gi, "");

    const isFeatured = pathParts[0] === 'site' && pathParts[1] === 'featured';
    const canonicalUrlBase = isFeatured ? `/site/featured/${encodeURIComponent(cleanId)}` : `/site/${encodeURIComponent(cleanId)}`;
    const safeCanonicalUrl = escapeHtml(`${req.protocol}://${req.get("host")}${canonicalUrlBase}`);

    const seoTags = `
    <title>${safeDocTitle}</title>
    <meta name="description" content="${safeDocDesc}" />
    <!-- Open Graph / Facebook -->
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${safeCanonicalUrl}" />
    <meta property="og:title" content="${safeDocTitle}" />
    <meta property="og:description" content="${safeDocDesc}" />
    <meta property="og:image" content="${safeDocImage}" />
    <!-- Twitter / X -->
    <meta property="twitter:card" content="summary_large_image" />
    <meta property="twitter:url" content="${safeCanonicalUrl}" />
    <meta property="twitter:title" content="${safeDocTitle}" />
    <meta property="twitter:description" content="${safeDocDesc}" />
    <meta property="twitter:image" content="${safeDocImage}" />
    `;

    // Inject after <head>
    if (template.includes("<head>")) {
      template = template.replace("<head>", `<head>${seoTags}`);
    } else {
      template = `<head>${seoTags}</head>` + template;
    }

    return res.status(200).set({ "Content-Type": "text/html" }).end(template);
  });

  app.all("/api/*", (req, res) => {
    res.status(404).json({ error: "API route not found", code: "NOT_FOUND" });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT,
        hmr: process.env.DISABLE_HMR !== 'true'
      },
      appType: "spa",
    });
    viteInstance = vite;
    app.use(vite.middlewares);

    // Dynamic fallback for all single page app routes in development
    app.get("*", async (req, res, next) => {
      const url = req.originalUrl;
      try {
        let template = fs.readFileSync(
          path.resolve(process.cwd(), "index.html"),
          "utf-8"
        );
        // Transform via Vite to inject HMR and compile scripts
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ "Content-Type": "text/html" }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", async () => {
    console.log(`Server running on http://localhost:${PORT}`);
    
    // Ensure SuperAdmin document exists in 'admins' collection
    try {
      const superAdminId = "NVAOxUq8EER3UrqbCGj4dV2LvL92";
      const adminRef = db.collection("admins").doc(superAdminId);
      const snap = await adminRef.get();
      if (!snap.exists) {
        await adminRef.set({
          uid: superAdminId,
          role: "superadmin",
          email: "cal.rlacaba@gmail.com",
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`[SEED] SuperAdmin document restored for ${superAdminId}`);
      }
    } catch (err: any) {
      if (err.code === 7) {
        console.log("[SEED] Skipping SuperAdmin seed: Environment lacks Datastore access (expected in some previews).");
      } else {
        console.warn("[SEED] Failed to restore SuperAdmin document:", err.message);
      }
    }
  });
}

startServer();