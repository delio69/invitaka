import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { auth, db } from '@/lib/firebase';
import { getPublicSiteUrl } from '@/lib/urls';
import {
  collection,
  query,
  onSnapshot,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  getDocs,
} from 'firebase/firestore';
import { onAuthStateChanged, User, signOut } from 'firebase/auth';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import {
  Globe,
  Loader2,
  Trash2,
  ExternalLink,
  Star,
  Edit2,
  Grid,
  List,
  Calendar,
  Sparkles,
  Heart,
  Check,
  X,
  AlertTriangle,
  RotateCcw,
  MoreVertical,
  Download,
  ArrowRight,
  Copy,
  ImageIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { WeddingSite } from '@/types';
import { isSuperAdminOrOwner, UserProfile, SUPERADMIN_UIDS } from '@/lib/userProfile';
import { ImageUploadInput } from '@/components/ImageUploadInput';
import { getUserMaxPax, getUserMaxWebsites, getPlanLimit, Plan, bootstrapPlans } from '@/lib/limits';

import { AdminSidebar } from '@/components/admin/AdminSidebar';
import { AdminTopNav } from '@/components/admin/AdminTopNav';
import { AdminStatsOverview, TierAndTemplatePanel } from '@/components/admin/AdminStats';
import { DeleteUserModal } from '@/components/admin/DeleteUserModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import editorialWeddingHero from '@/assets/images/editorial_wedding_hero_1797870973707.jpg';

type AdminTab = 'templates' | 'sites' | 'users' | 'purchases' | 'settings' | 'promos' | 'plans';
type ActiveTier = 'free' | 'standard';

/** Normalize legacy 'premium' or empty roles/planIds into the active Free / Standard model. */
function normalizeTier(value?: string | null): ActiveTier {
  const clean = (value || 'free').toLowerCase();
  if (clean === 'standard' || clean === 'premium') return 'standard';
  return 'free';
}

function getTierLabel(tier: ActiveTier): string {
  return tier === 'standard' ? 'Standard' : 'Free';
}

function getOrderTimestamp(item: any): number {
  if (!item?.createdAt) return 0;
  if (typeof item.createdAt.toDate === 'function') return item.createdAt.toDate().getTime();
  if (item.createdAt.seconds) return item.createdAt.seconds * 1000;
  const parsed = new Date(item.createdAt).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getSiteTimestamp(site: any): number {
  if (!site?.createdAt) return 0;
  if (typeof site.createdAt.toDate === 'function') return site.createdAt.toDate().getTime();
  if (site.createdAt.seconds) return site.createdAt.seconds * 1000;
  const parsed = new Date(site.createdAt).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function isSystemTemplateSite(site: any): boolean {
  return (
    site.ownerId === 'system_template' ||
    site.id?.toLowerCase().includes('template') ||
    site.id === 'preview-template-1' ||
    site.id?.toLowerCase().includes('sammitch') ||
    site.isTemplate === true ||
    site.role === 'template'
  );
}

interface ToastState {
  message: string;
  variant: 'success' | 'error';
}

export function SuperAdmin() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [websites, setWebsites] = useState<WeddingSite[]>([]);
  const [featuredSiteIds, setFeaturedSiteIds] = useState<string[]>([]);
  const [isSuperAdminState, setIsSuperAdminState] = useState(false);
  const [authValidating, setAuthValidating] = useState(true);

  // GCash settings
  const [gcashQrUrl, setGcashQrUrl] = useState<string>('');
  const [gcashAccountName, setGcashAccountName] = useState<string>('WEDDING MANAGER SUPPORT');
  const [qrLoadError, setQrLoadError] = useState(false);

  // Global Cloudinary settings
  const [cloudinaryCloudName, setCloudinaryCloudName] = useState<string>('');
  const [cloudinaryUploadPreset, setCloudinaryUploadPreset] = useState<string>('');
  const [globalMediaLibraryVisible, setGlobalMediaLibraryVisible] = useState<boolean>(false);
  const [globalMediaLibraryText, setGlobalMediaLibraryText] = useState<string>('');

  // Dynamic pricing settings
  const [weddingPrice, setWeddingPrice] = useState<number>(750);
  const [price10Guests, setPrice10Guests] = useState<number>(50);
  const [price20Guests, setPrice20Guests] = useState<number>(100);
  const [price50Guests, setPrice50Guests] = useState<number>(150);
  const [price100Guests, setPrice100Guests] = useState<number>(250);

  // Pricing tiers: strictly Free (stored as basic for backwards compatibility) & Standard
  const [pricingTiers, setPricingTiers] = useState<{
    basic: { price: number; discount: number };
    standard: { price: number; discount: number };
  }>({
    basic: { price: 0, discount: 0 },
    standard: { price: 750, discount: 60 },
  });
  const [promotions, setPromotions] = useState<{ code: string; discount: number; expiry: string }>({
    code: '',
    discount: 0,
    expiry: '',
  });
  const [validUntil, setValidUntil] = useState<string>('');
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // Data collections
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [rsvps, setRsvps] = useState<any[]>([]);
  const [websitePurchases, setWebsitePurchases] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [purchasesLoading, setPurchasesLoading] = useState(true);

  // Navigation & filters
  const [activeViewTab, setActiveViewTab] = useState<AdminTab>(() => {
    const saved = localStorage.getItem('superadmin_active_tab') as AdminTab | null;
    const valid: AdminTab[] = ['templates', 'sites', 'users', 'purchases', 'settings', 'promos', 'plans'];
    return saved && valid.includes(saved) ? saved : 'templates';
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Sites tab controls
  const [sitesSubTab, setSitesSubTab] = useState<'active' | 'templates'>('active');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'alphabetical' | 'weddingDate'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedUserFilter, setSelectedUserFilter] = useState<UserProfile | null>(null);

  // Users tab controls
  const [userTierFilter, setUserTierFilter] = useState<'all' | ActiveTier>('all');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [editingPaxUserId, setEditingPaxUserId] = useState<string | null>(null);
  const [editingPaxValue, setEditingPaxValue] = useState<number>(30);
  const [editingMaxWebsitesUserId, setEditingMaxWebsitesUserId] = useState<string | null>(null);
  const [editingMaxWebsitesValue, setEditingMaxWebsitesValue] = useState<number>(1);

  // Orders tab controls
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  // Plans tab controls
  const [newPlanId, setNewPlanId] = useState('');
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanMaxPax, setNewPlanMaxPax] = useState<number>(100);
  const [newPlanMaxWebsites, setNewPlanMaxWebsites] = useState<number>(1);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editingPlanName, setEditingPlanName] = useState('');
  const [editingPlanMaxPax, setEditingPlanMaxPax] = useState<number>(100);
  const [editingPlanMaxWebsites, setEditingPlanMaxWebsites] = useState<number>(1);
  const [planToDelete, setPlanToDelete] = useState<Plan | null>(null);
  const [isMigrating, setIsMigrating] = useState(false);

  // Modals & toast
  const [deletingSite, setDeletingSite] = useState<WeddingSite | null>(null);
  const [isDeletingSite, setIsDeletingSite] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);
  const [duplicatingSite, setDuplicatingSite] = useState<any>(null);
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [newTemplateNames, setNewTemplateNames] = useState('');
  const [newTemplateSlug, setNewTemplateSlug] = useState('');
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [purchaseToDelete, setPurchaseToDelete] = useState<any>(null);
  const [receiptToPreview, setReceiptToPreview] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    localStorage.setItem('superadmin_active_tab', activeViewTab);
  }, [activeViewTab]);

  useEffect(() => {
    setQrLoadError(false);
  }, [gcashQrUrl]);

  const showToast = useCallback((message: string, variant: 'success' | 'error' = 'success') => {
    setToast({ message, variant });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  }, []);

  const addToMediaLibrary = useCallback(
    (url: string) => {
      if (!url || !user?.uid) return;
      const globalMediaRef = doc(db, 'settings', `media_global_${user.uid}`);
      getDoc(globalMediaRef)
        .then((snap) => {
          const existing = snap.exists() ? snap.data().urls || [] : [];
          if (!existing.includes(url)) {
            setDoc(
              globalMediaRef,
              {
                urls: [...existing, url],
                ownerId: user.uid,
                updatedAt: new Date(),
              },
              { merge: true }
            );
          }
        })
        .catch((err) => console.warn('Failed to sync global media:', err));
    },
    [user]
  );

  // Auth verification
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!u) {
        navigate('/');
        return;
      }
      setUser(u);

      if (isSuperAdminOrOwner(null, u.uid)) {
        setIsSuperAdminState(true);
      }

      try {
        const userDocSnap = await getDoc(doc(db, 'users', u.uid));
        if (userDocSnap.exists()) {
          const profile = userDocSnap.data() as UserProfile;
          if (profile.role === 'superadmin' || isSuperAdminOrOwner(null, u.uid)) {
            setIsSuperAdminState(true);
            setAuthValidating(false);
            return;
          }
        } else if (isSuperAdminOrOwner(null, u.uid)) {
          setIsSuperAdminState(true);
          setAuthValidating(false);
          return;
        }
        setIsSuperAdminState(false);
        setAuthValidating(false);
      } catch (err) {
        console.error('Error verifying authorization state:', err);
        setIsSuperAdminState(isSuperAdminOrOwner(null, u.uid));
        setAuthValidating(false);
      }
    });

    return () => unsub();
  }, [navigate]);

  // Firestore listeners
  useEffect(() => {
    if (!user || !isSuperAdminState) return;

    const unsubWeddings = onSnapshot(
      query(collection(db, 'weddings')),
      (snap) => {
        setWebsites(snap.docs.map((d) => ({ id: d.id, ...d.data() })) as WeddingSite[]);
        setLoading(false);
      },
      (error) => {
        console.error('SuperAdmin weddings snapshot error:', error);
        handleFirestoreError(error, OperationType.LIST, 'weddings');
        setLoading(false);
      }
    );

    const unsubGlobals = onSnapshot(
      doc(db, 'globals', 'app_config'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        if (Array.isArray(data.featuredSampleSiteIds)) {
          setFeaturedSiteIds(data.featuredSampleSiteIds);
        } else if (data.featuredSampleSiteId) {
          setFeaturedSiteIds([data.featuredSampleSiteId]);
        } else {
          setFeaturedSiteIds([]);
        }
        if (data.gcashQrCodeUrl) setGcashQrUrl(data.gcashQrCodeUrl);
        if (data.gcashAccountHolder) setGcashAccountName(data.gcashAccountHolder);
        if (data.weddingPrice !== undefined) setWeddingPrice(Number(data.weddingPrice));
        if (data.price10Guests !== undefined) setPrice10Guests(Number(data.price10Guests));
        if (data.price20Guests !== undefined) setPrice20Guests(Number(data.price20Guests));
        if (data.price50Guests !== undefined) setPrice50Guests(Number(data.price50Guests));
        if (data.price100Guests !== undefined) setPrice100Guests(Number(data.price100Guests));
        if (data.pricingTiers) {
          setPricingTiers({
            basic: {
              price: 0,
              discount: 0,
            },
            standard: {
              price: Number(data.pricingTiers.standard?.price ?? 750),
              discount: Number(data.pricingTiers.standard?.discount ?? 0),
            },
          });
        }
        if (data.promotions) {
          setPromotions({
            code: data.promotions.code || '',
            discount: Number(data.promotions.discount ?? 0),
            expiry: data.promotions.expiry || '',
          });
        }
        if (data.validUntil) setValidUntil(data.validUntil);
        if (data.cloudinaryCloudName) setCloudinaryCloudName(data.cloudinaryCloudName);
        if (data.cloudinaryUploadPreset) setCloudinaryUploadPreset(data.cloudinaryUploadPreset);
        if (data.globalMediaLibraryVisible !== undefined) {
          setGlobalMediaLibraryVisible(Boolean(data.globalMediaLibraryVisible));
        }
        if (Array.isArray(data.globalMediaLibrary)) {
          setGlobalMediaLibraryText(data.globalMediaLibrary.join('\n'));
        }
      },
      (error) => {
        console.error('SuperAdmin app_config snapshot error:', error);
        handleFirestoreError(error, OperationType.GET, 'globals/app_config');
      }
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'users')),
      (snap) => {
        const data = snap.docs.map((d) => ({ uid: d.id, ...d.data() })) as UserProfile[];
        setUsers(data.filter((u) => u.role !== 'superadmin' && !SUPERADMIN_UIDS.includes(u.uid)));
      },
      (error) => {
        console.error('SuperAdmin users snapshot error:', error);
        handleFirestoreError(error, OperationType.LIST, 'users');
      }
    );

    bootstrapPlans().catch((err) => console.error('Error bootstrapping plans:', err));
    const unsubPlans = onSnapshot(
      query(collection(db, 'plans')),
      (snap) => {
        setPlans(snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Plan[]);
      },
      (error) => console.error('SuperAdmin plans snapshot error:', error)
    );

    const unsubRsvps = onSnapshot(
      query(collection(db, 'rsvps')),
      (snap) => {
        setRsvps(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (error) => console.error('SuperAdmin rsvps snapshot error:', error)
    );

    const unsubPurchases = onSnapshot(
      query(collection(db, 'website_purchases')),
      (snap) => {
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as any[];
        setWebsitePurchases(data.sort((a, b) => getOrderTimestamp(b) - getOrderTimestamp(a)));
        setPurchasesLoading(false);
      },
      (error) => {
        console.error('SuperAdmin purchases snapshot error:', error);
        setPurchasesLoading(false);
      }
    );

    const unsubPayments = onSnapshot(
      query(collection(db, 'payments')),
      (snap) => {
        setPayments(snap.docs.map((d) => ({ id: d.id, ...d.data(), type: 'payment' })));
      },
      (error) => console.error('SuperAdmin payments snapshot error:', error)
    );

    return () => {
      unsubWeddings();
      unsubGlobals();
      unsubUsers();
      unsubPlans();
      unsubRsvps();
      unsubPurchases();
      unsubPayments();
    };
  }, [user, isSuperAdminState]);

  // Derived order helper so Overview KPI and Orders table stay 100% consistent
  const computeOrderPricing = useCallback(
    (item: any) => {
      const originalPrice =
        item.type === 'payment'
          ? pricingTiers.standard?.price || 750
          : weddingPrice ?? 750;
      const tierDisc =
        item.type === 'payment'
          ? Number(pricingTiers.standard?.discount ?? 0)
          : 0;

      let promoDiscPercent = 0;
      if (item.promoCode) {
        if (
          promotions?.code &&
          item.promoCode.toUpperCase().trim() === promotions.code.toUpperCase().trim()
        ) {
          promoDiscPercent = Number(promotions.discount) || 0;
        }
      }

      let finalPrice = item.amount ?? originalPrice;
      const hasDiscount = tierDisc > 0 || promoDiscPercent > 0;
      if (hasDiscount && (item.amount === undefined || item.amount === originalPrice)) {
        finalPrice = Math.max(
          0,
          Math.round(originalPrice * (1 - tierDisc / 100) * (1 - promoDiscPercent / 100))
        );
      }

      return {
        originalPrice,
        finalPrice: Number(finalPrice) || 0,
        isDiscounted: hasDiscount || (item.amount !== undefined && item.amount < originalPrice),
      };
    },
    [pricingTiers, weddingPrice, promotions]
  );

  // Actions
  const handleSetFeatured = async (siteId: string) => {
    try {
      const isCurrentlyFeatured = featuredSiteIds.includes(siteId);
      const updatedIds = isCurrentlyFeatured
        ? featuredSiteIds.filter((id) => id !== siteId)
        : [...featuredSiteIds, siteId];

      await setDoc(
        doc(db, 'globals', 'app_config'),
        {
          featuredSampleSiteId: updatedIds.length > 0 ? updatedIds[0] : null,
          featuredSampleSiteIds: updatedIds,
        },
        { merge: true }
      );

      try {
        await setDoc(doc(db, 'settings', siteId), { isFeatured: !isCurrentlyFeatured }, { merge: true });
      } catch (e) {
        console.warn('Failed to update isFeatured on settings doc:', e);
      }

      showToast(isCurrentlyFeatured ? 'Removed from featured sites.' : 'Added to featured sites.');
    } catch (err) {
      console.error('Failed to set featured site:', err);
      handleFirestoreError(err, OperationType.WRITE, 'globals/app_config');
    }
  };

  const handleTogglePublish = async (siteId: string, currentStatus: boolean | undefined) => {
    try {
      await updateDoc(doc(db, 'weddings', siteId), { isPublished: !currentStatus });
      showToast(`Site updated to ${!currentStatus ? 'Live' : 'Draft'}.`);
    } catch (err) {
      console.error('Failed to toggle publish status:', err);
      handleFirestoreError(err, OperationType.WRITE, `weddings/${siteId}`);
    }
  };

  const handleInitiateDuplicate = (site: any) => {
    setDuplicatingSite(site);
    setNewTemplateNames(`${site.coupleNames || 'Template'} (Copy)`);
    let baseSlug = site.slug || site.id || 'template-copy';
    const match = baseSlug.match(/^(.*)-(\d+)$/);
    if (match) {
      baseSlug = `${match[1]}-${parseInt(match[2], 10) + 1}`;
    } else {
      baseSlug = `${baseSlug}-copy`;
    }
    setNewTemplateSlug(baseSlug);
    setDuplicateModalOpen(true);
  };

  const handleDuplicateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!duplicatingSite) return;
    setIsDuplicating(true);
    try {
      const cleanedSlug = newTemplateSlug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
      if (!cleanedSlug) {
        showToast('Please enter a valid URL slug.', 'error');
        setIsDuplicating(false);
        return;
      }

      const siteSnap = await getDoc(doc(db, 'weddings', cleanedSlug));
      if (siteSnap.exists()) {
        showToast('A site or template with that slug already exists.', 'error');
        setIsDuplicating(false);
        return;
      }

      let templateDefaults: any = {};
      const sourceSnap = await getDoc(doc(db, 'settings', duplicatingSite.id));
      if (sourceSnap.exists()) {
        templateDefaults = sourceSnap.data();
      } else {
        const fallbackSnap = await getDoc(doc(db, 'settings', 'preview-template-1'));
        if (fallbackSnap.exists()) templateDefaults = fallbackSnap.data();
      }

      const sourceHeroImage =
        duplicatingSite.heroImage || templateDefaults.heroImage || templateDefaults.homeSection?.image || '';
      const sourceCoverImage = duplicatingSite.coverImage || templateDefaults.coverImage || '';

      await setDoc(doc(db, 'weddings', cleanedSlug), {
        ownerId: user?.uid || 'system_template',
        templateId: duplicatingSite.templateId || 'template-1',
        coupleNames: newTemplateNames || duplicatingSite.coupleNames || 'New Template',
        weddingDate: duplicatingSite.weddingDate || '2026-10-15',
        createdAt: new Date(),
        isPublished: true,
        slug: cleanedSlug,
        isTemplate: true,
        role: 'template',
        heroImage: sourceHeroImage,
        coverImage: sourceCoverImage,
      });

      const { id, ownerId, slug, isPublished, createdAt, updatedAt, ...cleanDefaults } = templateDefaults;
      await setDoc(doc(db, 'settings', cleanedSlug), {
        ...cleanDefaults,
        coupleNames: newTemplateNames || cleanDefaults.coupleNames || 'New Template',
        weddingDate: duplicatingSite.weddingDate || '2026-10-15',
        templateId: duplicatingSite.templateId || 'template-1',
        ownerId: user?.uid || 'system_template',
        slug: cleanedSlug,
        isPublished: true,
        createdAt: new Date(),
        heroImage: sourceHeroImage,
        coverImage: sourceCoverImage,
      });

      showToast(`Template duplicated to /site/${cleanedSlug}`);
      setDuplicateModalOpen(false);
      setDuplicatingSite(null);
    } catch (err: any) {
      console.error('Duplication failed:', err);
      showToast(`Failed to duplicate template: ${err.message || err}`, 'error');
    } finally {
      setIsDuplicating(false);
    }
  };

  const handleToggleUserRole = async (targetUid: string, currentRole?: string | null) => {
    const currentTier = normalizeTier(currentRole);
    const nextTier: ActiveTier = currentTier === 'free' ? 'standard' : 'free';
    const nextPlan = getPlanLimit(nextTier, plans);

    try {
      await updateDoc(doc(db, 'users', targetUid), {
        role: nextTier,
        planId: nextTier,
        maxPax: nextPlan.maxPax,
      });
      showToast(`User plan updated to ${getTierLabel(nextTier)}.`);
    } catch (err) {
      console.error('Failed to update user tier:', err);
      handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);
    }
  };

  const handleSaveMaxPax = async (targetUid: string, newMaxPax: number) => {
    const safeVal = Math.max(1, Math.min(50000, Math.round(newMaxPax)));
    try {
      await updateDoc(doc(db, 'users', targetUid), { maxPax: safeVal });
      showToast(`Guest limit updated to ${safeVal.toLocaleString()}.`);
    } catch (err) {
      console.error('Failed to update max pax:', err);
      handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);
    }
  };

  const handleSaveMaxWebsites = async (targetUid: string, newMaxWebsites: number) => {
    const safeVal = Math.max(1, Math.min(100, Math.round(newMaxWebsites)));
    try {
      await updateDoc(doc(db, 'users', targetUid), { maxWebsites: safeVal });
      showToast(`Site quota updated to ${safeVal}.`);
    } catch (err) {
      console.error('Failed to update max websites:', err);
      handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = newPlanId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    if (!cleanId || !newPlanName.trim()) {
      showToast('Plan key and display name are required.', 'error');
      return;
    }
    try {
      await setDoc(doc(db, 'plans', cleanId), {
        id: cleanId,
        name: newPlanName.trim(),
        maxPax: Number(newPlanMaxPax),
        maxWebsites: Number(newPlanMaxWebsites),
        createdAt: new Date().toISOString(),
      });
      setNewPlanId('');
      setNewPlanName('');
      setNewPlanMaxPax(100);
      setNewPlanMaxWebsites(1);
      showToast(`Plan "${newPlanName.trim()}" created.`);
    } catch (err: any) {
      console.error(err);
      showToast(`Failed to create plan: ${err.message || err}`, 'error');
    }
  };

  const handleUpdatePlan = async () => {
    if (!editingPlanId || !editingPlanName.trim()) return;
    try {
      await updateDoc(doc(db, 'plans', editingPlanId), {
        name: editingPlanName.trim(),
        maxPax: Number(editingPlanMaxPax),
        maxWebsites: Number(editingPlanMaxWebsites),
      });
      setEditingPlanId(null);
      showToast('Plan limits saved.');
    } catch (err: any) {
      console.error(err);
      showToast(`Failed to update plan: ${err.message || err}`, 'error');
    }
  };

  const handleConfirmDeletePlan = async () => {
    if (!planToDelete) return;
    const assignedUsers = users.filter((u) => u.planId === planToDelete.id);
    if (assignedUsers.length > 0) {
      showToast(
        `Cannot delete "${planToDelete.name}" — ${assignedUsers.length} user(s) still assigned.`,
        'error'
      );
      setPlanToDelete(null);
      return;
    }
    try {
      await deleteDoc(doc(db, 'plans', planToDelete.id));
      showToast(`Plan "${planToDelete.name}" deleted.`);
      setPlanToDelete(null);
    } catch (err: any) {
      console.error(err);
      showToast(`Failed to delete plan: ${err.message || err}`, 'error');
    }
  };

  const runMigration = async () => {
    try {
      setIsMigrating(true);
      const batch = writeBatch(db);
      let updatedCount = 0;

      for (const usr of users) {
        const normalizedRole = normalizeTier(usr.role);
        const normalizedPlanId = normalizeTier(usr.planId || usr.role);
        const needsUpdate =
          !usr.planId ||
          usr.role === 'premium' ||
          usr.planId === 'premium';

        if (needsUpdate) {
          const targetPlan = getPlanLimit(normalizedPlanId, plans);
          const payload: any = {
            role: normalizedRole,
            planId: normalizedPlanId,
          };
          if (usr.role === 'premium' || usr.planId === 'premium') {
            payload.maxPax = usr.maxPax && usr.maxPax < 5000 ? usr.maxPax : targetPlan.maxPax;
          }
          batch.update(doc(db, 'users', usr.uid), payload);
          updatedCount++;
        }
      }

      if (updatedCount > 0) {
        await batch.commit();
        showToast(`Normalized ${updatedCount} account(s) to Free / Standard plans.`);
      } else {
        showToast('All accounts are already aligned to Free / Standard.');
      }
    } catch (err: any) {
      console.error(err);
      showToast(`Migration failed: ${err.message || err}`, 'error');
    } finally {
      setIsMigrating(false);
    }
  };

  const handleToggleUserStatus = async (targetUid: string, currentStatus: string | undefined) => {
    const nextStatus = currentStatus === 'suspended' ? 'active' : 'suspended';
    try {
      await updateDoc(doc(db, 'users', targetUid), { status: nextStatus });
      showToast(`Account marked ${nextStatus}.`);
    } catch (err) {
      console.error('Failed to update user status:', err);
      handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);
    }
  };

  const handleDeleteSite = async () => {
    if (!deletingSite) return;
    setIsDeletingSite(true);
    try {
      const rsvpSnap = await getDocs(query(collection(db, 'rsvps'), where('weddingId', '==', deletingSite.id)));
      if (!rsvpSnap.empty) {
        await Promise.all(rsvpSnap.docs.map((d) => deleteDoc(d.ref)));
      }
      await Promise.all([
        deleteDoc(doc(db, 'settings', `media_${deletingSite.id}`)),
        deleteDoc(doc(db, 'settings', `guests_${deletingSite.id}`)),
      ]);
      await deleteDoc(doc(db, 'settings', deletingSite.id));
      await deleteDoc(doc(db, 'weddings', deletingSite.id));
      showToast(`Deleted "${deletingSite.coupleNames || deletingSite.id}" and its RSVPs.`);
      setDeletingSite(null);
    } catch (err: any) {
      console.error('Failed to delete wedding registry:', err);
      handleFirestoreError(err, OperationType.WRITE, `weddings/${deletingSite.id}`);
    } finally {
      setIsDeletingSite(false);
    }
  };

  const handleHardDeleteUser = async (targetUid: string) => {
    const idToken = await auth.currentUser?.getIdToken();
    const response = await fetch('/api/admin/delete-user', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ targetUid }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || 'Failed to delete user');
    }

    showToast('User account and associated data permanently deleted.');
    setUserToDelete(null);
  };

  const handleApprovePurchase = async (purchase: any) => {
    try {
      const userRef = doc(db, 'users', purchase.userId);
      const userSnap = await getDoc(userRef);

      if (userSnap.exists()) {
        const userData = userSnap.data();
        const updateData: any = {};

        if (purchase.type === 'payment') {
          const targetTier = normalizeTier(purchase.plan || 'standard');
          const targetPlan = getPlanLimit(targetTier, plans);
          updateData.role = targetTier;
          updateData.planId = targetTier;
          updateData.maxPax = targetPlan.maxPax;
        } else {
          const currentMax = userData.maxWebsites || 1;
          updateData.maxWebsites = currentMax + 1;
        }
        await updateDoc(userRef, updateData);
      } else {
        const targetTier: ActiveTier =
          purchase.type === 'payment' ? normalizeTier(purchase.plan || 'standard') : 'free';
        const targetPlan = getPlanLimit(targetTier, plans);
        await setDoc(
          userRef,
          {
            uid: purchase.userId,
            email: purchase.userEmail,
            role: targetTier,
            planId: targetTier,
            maxPax: targetPlan.maxPax,
            maxWebsites: purchase.type === 'payment' ? targetPlan.maxWebsites : 2,
            createdAt: new Date().toISOString(),
          },
          { merge: true }
        );
      }

      await updateDoc(
        doc(db, purchase.type === 'payment' ? 'payments' : 'website_purchases', purchase.id),
        { status: 'approved' }
      );
      showToast('Order approved and account updated.');
    } catch (err: any) {
      console.error('Failed to approve purchase:', err);
      showToast(`Failed to approve order: ${err.message || err}`, 'error');
    }
  };

  const handleRejectPurchase = async (purchase: any) => {
    try {
      const collectionName = purchase.type === 'payment' ? 'payments' : 'website_purchases';
      await updateDoc(doc(db, collectionName, purchase.id), { status: 'rejected' });
      showToast('Order marked as rejected.');
    } catch (err: any) {
      console.error('Failed to reject purchase:', err);
      showToast('Failed to reject order.', 'error');
    }
  };

  const handleDeletePurchase = async () => {
    if (!purchaseToDelete) return;
    try {
      const collectionName = purchaseToDelete.type === 'payment' ? 'payments' : 'website_purchases';
      await deleteDoc(doc(db, collectionName, purchaseToDelete.id));
      showToast('Order record deleted.');
      setPurchaseToDelete(null);
    } catch (err) {
      console.error('Failed to delete order:', err);
      showToast('Failed to delete order record.', 'error');
    }
  };

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSavingConfig(true);
    try {
      await setDoc(
        doc(db, 'globals', 'app_config'),
        {
          gcashQrCodeUrl: gcashQrUrl,
          gcashAccountHolder: gcashAccountName,
          weddingPrice: Number(weddingPrice),
          price10Guests: Number(price10Guests),
          price20Guests: Number(price20Guests),
          price50Guests: Number(price50Guests),
          price100Guests: Number(price100Guests),
          cloudinaryCloudName,
          cloudinaryUploadPreset,
          globalMediaLibraryVisible,
          globalMediaLibrary: globalMediaLibraryText
            .split('\n')
            .map((u) => u.trim())
            .filter(Boolean),
          pricingTiers: {
            basic: { price: 0, discount: 0 },
            standard: {
              price: Number(pricingTiers.standard?.price ?? 750),
              discount: Number(pricingTiers.standard?.discount ?? 0),
            },
          },
          validUntil,
          promotions: {
            code: promotions.code.trim().toUpperCase(),
            discount: Math.max(0, Math.min(100, Number(promotions.discount ?? 0))),
            expiry: promotions.expiry || '',
          },
        },
        { merge: true }
      );
      showToast('Settings saved.');
    } catch (err: any) {
      console.error('Failed to save globals:', err);
      showToast(`Failed to save settings: ${err.message || err}`, 'error');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      navigate('/');
    } catch (err) {
      console.error('Error signing out:', err);
    }
  };

  // Derived data & filters
  const activeWebsites = useMemo(
    () => websites.filter((site) => !isSystemTemplateSite(site)),
    [websites]
  );

  const systemTemplates = useMemo(() => {
    const base = websites.filter((site) => isSystemTemplateSite(site) && site.id !== 'template-1');
    const unique = base.filter((v, i, a) => a.findIndex((t) => t.id === v.id) === i);
    if (!unique.some((w) => w.id === 'preview-template-1')) {
      unique.push({
        id: 'preview-template-1',
        coupleNames: 'Essential Modern Demo',
        slug: 'preview-template-1',
        weddingDate: '2026-10-15',
        templateId: 'template-1',
        ownerId: 'system_template',
        heroImage: editorialWeddingHero,
        isPublished: true,
        createdAt: { seconds: 1779912000 } as any,
      });
    }
    return unique;
  }, [websites]);

  const allOrders = useMemo(
    () =>
      [...websitePurchases, ...payments].sort(
        (a, b) => getOrderTimestamp(b) - getOrderTimestamp(a)
      ),
    [websitePurchases, payments]
  );

  const pendingOrdersCount = useMemo(
    () => allOrders.filter((o) => o.status === 'pending').length,
    [allOrders]
  );

  const approvedRevenue = useMemo(
    () =>
      allOrders
        .filter((o) => o.status === 'approved' || o.status === 'success')
        .reduce((sum, o) => sum + computeOrderPricing(o).finalPrice, 0),
    [allOrders, computeOrderPricing]
  );

  const freeUsersCount = useMemo(
    () => users.filter((u) => normalizeTier(u.planId || u.role) === 'free').length,
    [users]
  );

  const standardUsersCount = useMemo(
    () => users.filter((u) => normalizeTier(u.planId || u.role) === 'standard').length,
    [users]
  );

  const legacyPremiumCount = useMemo(
    () => users.filter((u) => u.role === 'premium' || u.planId === 'premium').length,
    [users]
  );

  const customOverrideCount = useMemo(
    () => users.filter((u) => u.maxPax !== undefined || u.maxWebsites !== undefined).length,
    [users]
  );

  const publishedSitesCount = useMemo(
    () => activeWebsites.filter((w) => w.isPublished).length,
    [activeWebsites]
  );

  const templateStats = useMemo(
    () => ({
      template1: activeWebsites.filter((w) => w.templateId !== 'custom').length,
      custom: activeWebsites.filter((w) => w.templateId === 'custom').length,
    }),
    [activeWebsites]
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users
      .filter((u) => {
        if (u.role === 'superadmin' || SUPERADMIN_UIDS.includes(u.uid)) return false;
        const tier = normalizeTier(u.planId || u.role);
        const status = u.status || 'active';
        if (userTierFilter !== 'all' && tier !== userTierFilter) return false;
        if (userStatusFilter !== 'all' && status !== userStatusFilter) return false;
        if (!q) return true;
        return (
          (u.email || '').toLowerCase().includes(q) ||
          (u.displayName || '').toLowerCase().includes(q) ||
          (u.uid || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }, [users, searchQuery, userTierFilter, userStatusFilter]);

  const filteredSitesToRender = useMemo(() => {
    const source = sitesSubTab === 'active' ? activeWebsites : systemTemplates;
    const q = searchQuery.trim().toLowerCase();

    const filtered = source.filter((site) => {
      if (sitesSubTab === 'active' && selectedUserFilter && site.ownerId !== selectedUserFilter.uid) {
        return false;
      }
      if (statusFilter === 'published' && !site.isPublished) return false;
      if (statusFilter === 'draft' && site.isPublished) return false;
      if (!q) return true;
      return (
        site.coupleNames?.toLowerCase().includes(q) ||
        site.id.toLowerCase().includes(q) ||
        site.slug?.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return getSiteTimestamp(a) - getSiteTimestamp(b);
        case 'alphabetical':
          return (a.coupleNames || '').localeCompare(b.coupleNames || '');
        case 'weddingDate':
          return (a.weddingDate || '9999').localeCompare(b.weddingDate || '9999');
        case 'newest':
        default:
          return getSiteTimestamp(b) - getSiteTimestamp(a);
      }
    });
  }, [sitesSubTab, activeWebsites, systemTemplates, selectedUserFilter, statusFilter, searchQuery, sortBy]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allOrders.filter((item) => {
      if (orderStatusFilter !== 'all') {
        const s = (item.status || 'pending').toLowerCase();
        if (orderStatusFilter === 'approved' && s !== 'approved' && s !== 'success') return false;
        if (orderStatusFilter === 'pending' && s !== 'pending') return false;
        if (orderStatusFilter === 'rejected' && s !== 'rejected') return false;
      }
      if (!q) return true;
      return (
        (item.userEmail || '').toLowerCase().includes(q) ||
        (item.userName || '').toLowerCase().includes(q) ||
        (item.userId || '').toLowerCase().includes(q) ||
        (item.refNo || item.referenceCode || item.referenceNo || '').toLowerCase().includes(q)
      );
    });
  }, [allOrders, orderStatusFilter, searchQuery]);

  // Display plans aligned strictly to active model (hide legacy 'premium' plan only if 0 users assigned)
  const visiblePlans = useMemo(() => {
    return plans.filter((pl) => {
      if (pl.id === 'premium') {
        return users.some((u) => u.planId === 'premium');
      }
      return true;
    });
  }, [plans, users]);

  const handleExportUsersCsv = () => {
    const headers = ['UID', 'Name', 'Email', 'Plan', 'Status', 'Max Sites', 'Max Guests', 'Created At'];
    const rows = filteredUsers.map((usr) => [
      usr.uid,
      (usr.displayName || 'Unnamed User').replace(/"/g, '""'),
      (usr.email || '').replace(/"/g, '""'),
      getTierLabel(normalizeTier(usr.planId || usr.role)),
      usr.status || 'active',
      String(getUserMaxWebsites(usr, plans)),
      String(getUserMaxPax(usr, plans)),
      usr.createdAt ? new Date(usr.createdAt).toISOString() : '',
    ]);
    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => `"${cell}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `invitado-users-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredUsers.length} user record(s).`);
  };

  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(() => showToast(`${label} copied.`));
  };

  const effectiveStandardPrice = Math.max(
    0,
    Math.round(
      (Number(pricingTiers.standard?.price) || 0) *
        (1 - (Number(pricingTiers.standard?.discount) || 0) / 100)
    )
  );

  // Loading & auth gates
  if (authValidating) {
    return (
      <div className="h-screen flex flex-col gap-3 items-center justify-center bg-[#F8F6F1] text-[#524C44]">
        <Loader2 className="w-6 h-6 animate-spin text-[#C55221]" />
        <span className="text-sm font-medium text-[#1A1715]">Verifying access...</span>
      </div>
    );
  }

  if (!isSuperAdminState) {
    return (
      <div className="h-screen flex flex-col items-center justify-center p-8 text-center gap-5 bg-[#1A1715] text-[#F8F6F1]">
        <div className="w-12 h-12 rounded-md bg-[#C55221]/15 border border-[#C55221]/40 flex items-center justify-center text-[#C55221]">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-2 max-w-sm">
          <h1 className="font-display-impeccable text-2xl font-bold tracking-tight">Access Restricted</h1>
          <p className="text-[#D6D0C4] text-sm leading-relaxed">
            SuperAdmin privileges are required to view this console.
          </p>
        </div>
        <div className="flex gap-3 pt-1">
          <Button
            onClick={() => navigate('/dashboard')}
            variant="outline"
            className="bg-transparent border-[#D6D0C4]/30 text-[#F8F6F1] hover:bg-white/10 rounded-md text-xs font-medium px-5"
          >
            Dashboard
          </Button>
          <Button
            onClick={handleLogout}
            className="bg-[#C55221] hover:bg-[#9F3E16] text-white rounded-md text-xs font-medium px-5"
          >
            Sign Out
          </Button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="h-screen flex flex-col gap-3 items-center justify-center bg-[#F8F6F1] text-[#524C44]">
        <Loader2 className="w-6 h-6 animate-spin text-[#C55221]" />
        <span className="text-sm font-medium text-[#1A1715]">Loading workspace...</span>
      </div>
    );
  }

  const topNavTitleMap: Record<AdminTab, string> = {
    templates: 'Overview',
    sites: 'Registry Sites',
    users: 'User Accounts',
    plans: 'Plans & Limits',
    purchases: 'Orders',
    settings: 'System Config',
    promos: 'Pricing & Promos',
  };

  return (
    <div className="flex min-h-screen bg-[#F8F6F1] text-[#1A1715] font-sans">
      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.16 }}
            className={`fixed top-5 right-5 px-4 py-3 rounded-md shadow-xl z-[260] flex items-center gap-2.5 max-w-sm text-xs font-medium border ${
              toast.variant === 'error'
                ? 'bg-red-700 text-white border-red-800'
                : 'bg-[#1A1715] text-[#F8F6F1] border-[#1A1715]'
            }`}
          >
            {toast.variant === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Check className="w-4 h-4 text-[#C55221] shrink-0" />
            )}
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <AdminSidebar
        activeTab={activeViewTab}
        setActiveTab={setActiveViewTab}
        onLogout={handleLogout}
        pendingPurchasesCount={pendingOrdersCount}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <AdminTopNav
          userEmail={user?.email}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          title={topNavTitleMap[activeViewTab]}
          websites={websites}
          users={users}
          purchases={allOrders}
          onOpenMobile={() => setMobileNavOpen(true)}
        />

        <main className="px-5 py-6 md:px-8 md:py-8 max-w-[1440px] w-full mx-auto space-y-6">
          {/* OVERVIEW */}
          {activeViewTab === 'templates' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display-impeccable text-2xl md:text-3xl font-bold tracking-tight text-[#1A1715]">
                    Overview
                  </h1>
                  <p className="text-sm text-[#524C44] mt-1">
                    Users, live wedding sites, and order activity across Free and Standard plans.
                  </p>
                </div>
                {pendingOrdersCount > 0 && (
                  <Button
                    onClick={() => {
                      setOrderStatusFilter('pending');
                      setActiveViewTab('purchases');
                    }}
                    className="bg-[#C55221] hover:bg-[#9F3E16] text-white text-xs font-medium rounded-md px-4 h-9 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Review {pendingOrdersCount} Pending {pendingOrdersCount === 1 ? 'Order' : 'Orders'}
                    <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                  </Button>
                )}
              </div>

              {legacyPremiumCount > 0 && (
                <div className="bg-[#EFECE5] border border-[#D6D0C4] rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-[#1A1715]">
                    <span className="font-semibold tabular-nums">{legacyPremiumCount}</span>{' '}
                    legacy account(s) still carry a <span className="font-mono">premium</span> flag in the database. They are displayed as Standard and can be normalized now.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={runMigration}
                    disabled={isMigrating}
                    className="bg-[#FFFEFB] border-[#D6D0C4] text-[#1A1715] hover:bg-white rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isMigrating ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5 mr-1.5" />}
                    Normalize to Standard
                  </Button>
                </div>
              )}

              <AdminStatsOverview
                totalUsers={users.length}
                freeUsers={freeUsersCount}
                standardUsers={standardUsersCount}
                totalWebsites={activeWebsites.length}
                livePublished={publishedSitesCount}
                pendingOrders={pendingOrdersCount}
                approvedRevenue={approvedRevenue}
                onNavigate={(tab) => setActiveViewTab(tab)}
              />

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Recent Users */}
                <div className="lg:col-span-7 bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg overflow-hidden flex flex-col">
                  <div className="px-6 py-4 border-b border-[#D6D0C4] flex items-center justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1A1715]">Recent Registrations</h3>
                      <p className="text-xs text-[#524C44] mt-0.5">Latest 6 member accounts</p>
                    </div>
                    <button
                      onClick={() => setActiveViewTab('users')}
                      className="text-xs font-medium text-[#C55221] hover:text-[#9F3E16] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      View all
                    </button>
                  </div>
                  <div className="overflow-x-auto flex-1">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-[#D6D0C4] bg-[#F8F6F1] text-[11px] font-medium text-[#524C44]">
                          <th className="px-6 py-2.5">Account</th>
                          <th className="px-4 py-2.5">Plan</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-6 py-2.5 text-right">Joined</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6D0C4] text-sm">
                        {users.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-6 py-10 text-center text-xs text-[#524C44]">
                              No user accounts yet.
                            </td>
                          </tr>
                        ) : (
                          [...users]
                            .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
                            .slice(0, 6)
                            .map((u) => {
                              const tier = normalizeTier(u.planId || u.role);
                              return (
                                <tr
                                  key={u.uid}
                                  onClick={() => {
                                    setSearchQuery(u.email || u.uid);
                                    setActiveViewTab('users');
                                  }}
                                  className="hover:bg-[#F8F6F1] transition-colors cursor-pointer"
                                >
                                  <td className="px-6 py-3">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <div className="w-8 h-8 rounded-md bg-[#EFECE5] flex items-center justify-center text-[#1A1715] font-mono text-xs font-semibold shrink-0">
                                        {u.displayName?.charAt(0).toUpperCase() || u.email?.charAt(0).toUpperCase() || 'U'}
                                      </div>
                                      <div className="min-w-0">
                                        <p className="text-xs font-semibold text-[#1A1715] truncate">
                                          {u.displayName || 'Unnamed User'}
                                        </p>
                                        <p className="text-xs text-[#524C44] truncate">{u.email}</p>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                                    <span className={tier === 'standard' ? 'text-[#C55221]' : 'text-[#524C44]'}>
                                      {getTierLabel(tier)}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-xs whitespace-nowrap">
                                    <span className={u.status === 'suspended' ? 'text-red-700 font-medium' : 'text-emerald-700 font-medium'}>
                                      {u.status === 'suspended' ? 'Suspended' : 'Active'}
                                    </span>
                                  </td>
                                  <td className="px-6 py-3 text-right font-mono text-xs text-[#524C44] tabular-nums whitespace-nowrap">
                                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                                  </td>
                                </tr>
                              );
                            })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Tier & Template panel */}
                <div className="lg:col-span-5">
                  <TierAndTemplatePanel
                    totalUsers={users.length}
                    freeUsers={freeUsersCount}
                    standardUsers={standardUsersCount}
                    totalWebsites={activeWebsites.length}
                    templateStats={templateStats}
                  />
                </div>
              </div>
            </div>
          )}

          {/* USER ACCOUNTS */}
          {activeViewTab === 'users' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display-impeccable text-2xl md:text-3xl font-bold tracking-tight text-[#1A1715]">
                    User Accounts
                  </h1>
                  <p className="text-sm text-[#524C44] mt-1">
                    Manage Free and Standard access, quotas, and account status.
                  </p>
                </div>
                <Button
                  variant="outline"
                  onClick={handleExportUsersCsv}
                  className="bg-[#FFFEFB] border-[#D6D0C4] hover:bg-[#EFECE5] text-[#1A1715] rounded-md text-xs font-medium px-4 h-9 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" />
                  Export CSV
                </Button>
              </div>

              {/* Filters Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4]">
                    {([
                      { id: 'all', label: `All (${users.length})` },
                      { id: 'free', label: `Free (${freeUsersCount})` },
                      { id: 'standard', label: `Standard (${standardUsersCount})` },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => setUserTierFilter(opt.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                          userTierFilter === opt.id
                            ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                            : 'text-[#524C44] hover:text-[#1A1715]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4]">
                    {([
                      { id: 'all', label: 'Any Status' },
                      { id: 'active', label: 'Active' },
                      { id: 'suspended', label: 'Suspended' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => setUserStatusFilter(opt.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                          userStatusFilter === opt.id
                            ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                            : 'text-[#524C44] hover:text-[#1A1715]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <span className="text-xs text-[#524C44] font-mono tabular-nums">
                  {filteredUsers.length} result{filteredUsers.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-[#F8F6F1] border-b border-[#D6D0C4] text-[11px] font-medium text-[#524C44]">
                        <th className="px-6 py-3">Account</th>
                        <th className="px-4 py-3">Plan</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Sites</th>
                        <th className="px-4 py-3">Guests</th>
                        <th className="px-4 py-3">Joined</th>
                        <th className="px-6 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D6D0C4]">
                      {filteredUsers.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-6 py-14 text-center text-sm text-[#524C44]">
                            No accounts match your current filters.
                          </td>
                        </tr>
                      ) : (
                        filteredUsers.map((usr) => {
                          const tier = normalizeTier(usr.planId || usr.role);
                          const userSitesCount = activeWebsites.filter((w) => w.ownerId === usr.uid).length;
                          const userSitesLimit = getUserMaxWebsites(usr, plans);
                          const userGuestLimit = getUserMaxPax(usr, plans);
                          const userRsvpsCount = rsvps.filter((r) =>
                            activeWebsites.some((w) => w.id === r.weddingId && w.ownerId === usr.uid)
                          ).length;

                          return (
                            <tr key={usr.uid} className="hover:bg-[#F8F6F1] transition-colors">
                              <td className="px-6 py-3.5">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-md bg-[#EFECE5] flex items-center justify-center text-[#1A1715] font-mono font-semibold text-xs shrink-0">
                                    {usr.displayName?.charAt(0).toUpperCase() || usr.email?.charAt(0).toUpperCase() || 'U'}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-[#1A1715] truncate">
                                      {usr.displayName || 'Unnamed User'}
                                    </p>
                                    <div className="flex items-center gap-1.5 text-xs text-[#524C44]">
                                      <span className="truncate">{usr.email}</span>
                                      <button
                                        onClick={() => handleCopyText(usr.uid, 'User ID')}
                                        className="text-[#524C44]/70 hover:text-[#1A1715] cursor-pointer shrink-0"
                                        title={`Copy UID: ${usr.uid}`}
                                      >
                                        <Copy className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </td>

                              <td className="px-4 py-3.5 whitespace-nowrap">
                                <button
                                  onClick={() => handleToggleUserRole(usr.uid, usr.planId || usr.role)}
                                  title="Switch between Free and Standard"
                                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                                    tier === 'standard'
                                      ? 'bg-[#C55221] text-white border-[#C55221] hover:bg-[#9F3E16]'
                                      : 'bg-[#FFFEFB] text-[#1A1715] border-[#D6D0C4] hover:border-[#1A1715]'
                                  }`}
                                >
                                  {getTierLabel(tier)}
                                </button>
                              </td>

                              <td className="px-4 py-3.5 whitespace-nowrap">
                                <button
                                  onClick={() => handleToggleUserStatus(usr.uid, usr.status)}
                                  title="Toggle Active / Suspended"
                                  className={`text-xs font-medium hover:underline cursor-pointer ${
                                    usr.status === 'suspended' ? 'text-red-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {usr.status === 'suspended' ? 'Suspended' : 'Active'}
                                </button>
                              </td>

                              <td className="px-4 py-3.5 whitespace-nowrap">
                                {editingMaxWebsitesUserId === usr.uid ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min="1"
                                      max="100"
                                      autoFocus
                                      value={editingMaxWebsitesValue}
                                      onChange={(e) => setEditingMaxWebsitesValue(parseInt(e.target.value, 10) || 1)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          handleSaveMaxWebsites(usr.uid, editingMaxWebsitesValue);
                                          setEditingMaxWebsitesUserId(null);
                                        } else if (e.key === 'Escape') {
                                          setEditingMaxWebsitesUserId(null);
                                        }
                                      }}
                                      className="w-16 px-2 py-1 text-xs border border-[#1A1715] rounded-sm bg-[#FFFEFB] font-mono tabular-nums focus:outline-none"
                                    />
                                    <button
                                      onClick={() => {
                                        handleSaveMaxWebsites(usr.uid, editingMaxWebsitesValue);
                                        setEditingMaxWebsitesUserId(null);
                                      }}
                                      className="p-1 text-emerald-700 hover:bg-emerald-50 rounded-sm cursor-pointer"
                                      title="Save"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={() => setEditingMaxWebsitesUserId(null)}
                                      className="p-1 text-[#524C44] hover:bg-[#EFECE5] rounded-sm cursor-pointer"
                                      title="Cancel"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs text-[#1A1715] tabular-nums">
                                      {userSitesCount} / {userSitesLimit}
                                    </span>
                                    <button
                                      onClick={() => {
                                        setEditingMaxWebsitesUserId(usr.uid);
                                        setEditingMaxWebsitesValue(userSitesLimit);
                                      }}
                                      className="p-1 text-[#524C44] hover:text-[#1A1715] hover:bg-[#EFECE5] rounded-sm cursor-pointer"
                                      title="Edit site quota"
                                    >
                                      <Edit2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                )}
                              </td>

                              <td className="px-4 py-3.5 whitespace-nowrap">
                                {editingPaxUserId === usr.uid ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min="1"
                                      max="50000"
                                      autoFocus
                                      value={editingPaxValue}
                                      onChange={(e) => setEditingPaxValue(parseInt(e.target.value, 10) || 30)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          handleSaveMaxPax(usr.uid, editingPaxValue);
                                          setEditingPaxUserId(null);
                                        } else if (e.key === 'Escape') {
                                          setEditingPaxUserId(null);
                                        }
                                      }}
                                      className="w-20 px-2 py-1 text-xs border border-[#1A1715] rounded-sm bg-[#FFFEFB] font-mono tabular-nums focus:outline-none"
                                    />
                                    <button
                                      onClick={() => {
                                        handleSaveMaxPax(usr.uid, editingPaxValue);
                                        setEditingPaxUserId(null);
                                      }}
                                      className="p-1 text-emerald-700 hover:bg-emerald-50 rounded-sm cursor-pointer"
                                      title="Save"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={() => setEditingPaxUserId(null)}
                                      className="p-1 text-[#524C44] hover:bg-[#EFECE5] rounded-sm cursor-pointer"
                                      title="Cancel"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs text-[#1A1715] tabular-nums">
                                      {userRsvpsCount} / {userGuestLimit.toLocaleString()}
                                    </span>
                                    <button
                                      onClick={() => {
                                        setEditingPaxUserId(usr.uid);
                                        setEditingPaxValue(userGuestLimit);
                                      }}
                                      className="p-1 text-[#524C44] hover:text-[#1A1715] hover:bg-[#EFECE5] rounded-sm cursor-pointer"
                                      title="Edit guest limit"
                                    >
                                      <Edit2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                )}
                              </td>

                              <td className="px-4 py-3.5 font-mono text-xs text-[#524C44] tabular-nums whitespace-nowrap">
                                {usr.createdAt ? new Date(usr.createdAt).toLocaleDateString() : '—'}
                              </td>

                              <td className="px-6 py-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    onClick={() => {
                                      setSelectedUserFilter(usr);
                                      setSitesSubTab('active');
                                      setSearchQuery('');
                                      setActiveViewTab('sites');
                                    }}
                                    className="px-2.5 py-1.5 text-xs font-medium text-[#1A1715] hover:bg-[#EFECE5] rounded-md transition-colors cursor-pointer"
                                  >
                                    Sites
                                  </button>
                                  <button
                                    onClick={() => setUserToDelete(usr)}
                                    className="p-1.5 text-[#524C44] hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                    title="Delete user"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* REGISTRY SITES */}
          {activeViewTab === 'sites' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display-impeccable text-2xl md:text-3xl font-bold tracking-tight text-[#1A1715]">
                    Registry Sites
                  </h1>
                  <p className="text-sm text-[#524C44] mt-1">
                    Manage customer wedding sites and reusable starter templates.
                  </p>
                </div>

                <div className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4] w-fit shrink-0">
                  <button
                    onClick={() => setSitesSubTab('active')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      sitesSubTab === 'active'
                        ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                        : 'text-[#524C44] hover:text-[#1A1715]'
                    }`}
                  >
                    Active ({activeWebsites.length})
                  </button>
                  <button
                    onClick={() => setSitesSubTab('templates')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      sitesSubTab === 'templates'
                        ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                        : 'text-[#524C44] hover:text-[#1A1715]'
                    }`}
                  >
                    Templates ({systemTemplates.length})
                  </button>
                </div>
              </div>

              {selectedUserFilter && sitesSubTab === 'active' && (
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#EFECE5] border border-[#D6D0C4] rounded-md text-xs">
                  <span className="text-[#524C44]">
                    Showing sites owned by{' '}
                    <span className="font-semibold text-[#1A1715]">
                      {selectedUserFilter.displayName || selectedUserFilter.email}
                    </span>
                  </span>
                  <button
                    onClick={() => setSelectedUserFilter(null)}
                    className="font-medium text-[#C55221] hover:text-[#9F3E16] cursor-pointer whitespace-nowrap"
                  >
                    Clear filter
                  </button>
                </div>
              )}

              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4]">
                    {([
                      { id: 'all', label: 'All' },
                      { id: 'published', label: 'Live' },
                      { id: 'draft', label: 'Draft' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        onClick={() => setStatusFilter(opt.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                          statusFilter === opt.id
                            ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                            : 'text-[#524C44] hover:text-[#1A1715]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as any)}
                    aria-label="Sort sites"
                    className="h-9 px-3 rounded-md border border-[#D6D0C4] bg-[#FFFEFB] text-xs font-medium text-[#1A1715] focus:outline-none focus:border-[#1A1715] cursor-pointer"
                  >
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                    <option value="alphabetical">Name A–Z</option>
                    <option value="weddingDate">Wedding date</option>
                  </select>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#524C44] font-mono tabular-nums">
                    {filteredSitesToRender.length} site{filteredSitesToRender.length === 1 ? '' : 's'}
                  </span>
                  <div className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4]">
                    <button
                      onClick={() => setViewMode('grid')}
                      className={`p-1.5 rounded-sm transition-colors cursor-pointer ${
                        viewMode === 'grid' ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs' : 'text-[#524C44] hover:text-[#1A1715]'
                      }`}
                      title="Grid view"
                    >
                      <Grid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setViewMode('list')}
                      className={`p-1.5 rounded-sm transition-colors cursor-pointer ${
                        viewMode === 'list' ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs' : 'text-[#524C44] hover:text-[#1A1715]'
                      }`}
                      title="List view"
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {filteredSitesToRender.length === 0 ? (
                <div className="text-center py-16 bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg flex flex-col items-center gap-2.5">
                  <Globe className="w-7 h-7 text-[#D6D0C4]" />
                  <h3 className="text-base font-semibold text-[#1A1715]">No matching sites</h3>
                  <p className="text-xs text-[#524C44] max-w-xs">
                    Try adjusting your search query or status filter.
                  </p>
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                  {filteredSitesToRender.map((site) => {
                    const ownerProfile = users.find((u) => u.uid === site.ownerId);
                    const resolvedMaxPax = ownerProfile
                      ? getUserMaxPax(ownerProfile, plans)
                      : (site as any).maxPax ?? 30;
                    return (
                      <WeddingCard
                        key={site.id}
                        site={site}
                        rsvps={rsvps}
                        featuredSiteIds={featuredSiteIds}
                        onFeature={handleSetFeatured}
                        onPublish={handleTogglePublish}
                        onDelete={setDeletingSite}
                        onDuplicate={handleInitiateDuplicate}
                        navigate={navigate}
                        resolvedMaxPax={resolvedMaxPax}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="bg-[#F8F6F1] border-b border-[#D6D0C4] text-[11px] font-medium text-[#524C44]">
                          <th className="px-6 py-3">Site</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Wedding Date</th>
                          <th className="px-4 py-3">Layout</th>
                          <th className="px-4 py-3">RSVPs</th>
                          <th className="px-6 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6D0C4]">
                        {filteredSitesToRender.map((site) => {
                          const siteRsvps = rsvps.filter((r) => r.weddingId === site.id);
                          const ownerProfile = users.find((u) => u.uid === site.ownerId);
                          const maxPax = ownerProfile ? getUserMaxPax(ownerProfile, plans) : (site as any).maxPax ?? 30;
                          const isFeatured = featuredSiteIds.includes(site.id);

                          return (
                            <tr key={site.id} className="hover:bg-[#F8F6F1] transition-colors">
                              <td className="px-6 py-3.5">
                                <div className="flex items-center gap-3">
                                  <ThumbnailImageSync site={site} />
                                  <div className="min-w-0 max-w-[240px]">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-sm font-medium text-[#1A1715] truncate">
                                        {site.coupleNames || 'Untitled Wedding'}
                                      </span>
                                      {isFeatured && (
                                        <Star className="w-3.5 h-3.5 text-[#CC8800] fill-[#CC8800] shrink-0" />
                                      )}
                                    </div>
                                    <span className="font-mono text-xs text-[#524C44] truncate block">
                                      /site/{site.slug || site.id}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3.5 text-xs font-medium whitespace-nowrap">
                                <button
                                  onClick={() => handleTogglePublish(site.id, site.isPublished)}
                                  className={`cursor-pointer hover:underline ${
                                    site.isPublished ? 'text-emerald-700' : 'text-[#524C44]'
                                  }`}
                                >
                                  {site.isPublished ? 'Live' : 'Draft'}
                                </button>
                              </td>
                              <td className="px-4 py-3.5 font-mono text-xs text-[#524C44] tabular-nums whitespace-nowrap">
                                {site.weddingDate || '—'}
                              </td>
                              <td className="px-4 py-3.5 text-xs text-[#524C44] whitespace-nowrap">
                                {site.templateId === 'custom' ? 'Custom Canvas' : 'Essential Modern'}
                              </td>
                              <td className="px-4 py-3.5 font-mono text-xs text-[#1A1715] tabular-nums whitespace-nowrap">
                                {siteRsvps.length} / {maxPax}
                              </td>
                              <td className="px-6 py-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    onClick={() =>
                                      window.open(
                                        getPublicSiteUrl(
                                          `/site/${site.id === 'preview-template-1' ? 'johnlucy/home' : site.id.startsWith('preview-') ? site.id : site.slug || site.id}`
                                        ),
                                        '_blank'
                                      )
                                    }
                                    className="p-1.5 text-[#524C44] hover:text-[#1A1715] hover:bg-[#EFECE5] rounded-md cursor-pointer"
                                    title="Open live site"
                                  >
                                    <ExternalLink className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => navigate(`/admin/${site.id}`)}
                                    className="p-1.5 text-[#524C44] hover:text-[#C55221] hover:bg-[#EFECE5] rounded-md cursor-pointer"
                                    title="Edit site"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleSetFeatured(site.id)}
                                    className="p-1.5 text-[#524C44] hover:text-[#8A5800] hover:bg-[#EFECE5] rounded-md cursor-pointer"
                                    title={isFeatured ? 'Unfeature' : 'Feature'}
                                  >
                                    <Star className={`w-4 h-4 ${isFeatured ? 'fill-[#CC8800] text-[#CC8800]' : ''}`} />
                                  </button>
                                  {isSystemTemplateSite(site) && (
                                    <button
                                      onClick={() => handleInitiateDuplicate(site)}
                                      className="p-1.5 text-[#524C44] hover:text-[#C55221] hover:bg-[#EFECE5] rounded-md cursor-pointer"
                                      title="Duplicate template"
                                    >
                                      <Sparkles className="w-4 h-4" />
                                    </button>
                                  )}
                                  <button
                                    onClick={() => setDeletingSite(site)}
                                    className="p-1.5 text-[#524C44] hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                                    title="Delete site"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ORDERS */}
          {activeViewTab === 'purchases' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display-impeccable text-2xl md:text-3xl font-bold tracking-tight text-[#1A1715]">
                  Orders
                </h1>
                <p className="text-sm text-[#524C44] mt-1">
                  Review payment proofs and approve Standard upgrades or additional website slots.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5">
                  <span className="text-xs font-medium text-[#524C44]">Total Orders</span>
                  <div className="font-display-impeccable text-2xl font-bold text-[#1A1715] mt-1 tabular-nums">
                    {allOrders.length}
                  </div>
                </div>
                <div className={`bg-[#FFFEFB] border rounded-lg p-5 ${pendingOrdersCount > 0 ? 'border-[#C55221]' : 'border-[#D6D0C4]'}`}>
                  <span className="text-xs font-medium text-[#524C44]">Pending Review</span>
                  <div className="font-display-impeccable text-2xl font-bold text-[#1A1715] mt-1 tabular-nums">
                    {pendingOrdersCount}
                  </div>
                </div>
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5">
                  <span className="text-xs font-medium text-[#524C44]">Approved Revenue</span>
                  <div className="font-display-impeccable text-2xl font-bold text-[#1A1715] mt-1 tabular-nums">
                    ₱{approvedRevenue.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4]">
                {([
                  { id: 'all', label: `All (${allOrders.length})` },
                  { id: 'pending', label: `Pending (${pendingOrdersCount})` },
                  { id: 'approved', label: 'Approved' },
                  { id: 'rejected', label: 'Rejected' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setOrderStatusFilter(opt.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      orderStatusFilter === opt.id
                        ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                        : 'text-[#524C44] hover:text-[#1A1715]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  {purchasesLoading ? (
                    <div className="p-12 text-center">
                      <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#C55221]" />
                    </div>
                  ) : filteredOrders.length === 0 ? (
                    <div className="p-14 text-center text-sm text-[#524C44]">
                      No orders found for this filter.
                    </div>
                  ) : (
                    <table className="w-full text-left">
                      <thead>
                        <tr className="bg-[#F8F6F1] border-b border-[#D6D0C4] text-[11px] font-medium text-[#524C44]">
                          <th className="px-6 py-3">Customer</th>
                          <th className="px-4 py-3">Item</th>
                          <th className="px-4 py-3">Amount</th>
                          <th className="px-4 py-3">Reference</th>
                          <th className="px-4 py-3">Receipt</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-6 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6D0C4] text-xs">
                        {filteredOrders.map((item) => {
                          const isPending = (item.status || 'pending') === 'pending';
                          const isApproved = item.status === 'approved' || item.status === 'success';
                          const receiptUrl =
                            item.screenshotUrl ||
                            item.gcashScreenshot ||
                            item.paymentScreenshot ||
                            item.proofOfPayment ||
                            item.paymentProofUrl;
                          const pricing = computeOrderPricing(item);
                          const itemLabel =
                            item.type === 'payment'
                              ? `${getTierLabel(normalizeTier(item.plan || 'standard'))} Upgrade`
                              : 'Extra Website Slot';

                          return (
                            <tr key={item.id} className="hover:bg-[#F8F6F1] transition-colors">
                              <td className="px-6 py-3.5">
                                <p className="font-medium text-[#1A1715]">
                                  {item.userEmail || item.userName || 'Unknown user'}
                                </p>
                                <p className="text-[11px] text-[#524C44] font-mono truncate max-w-[180px]">
                                  {item.userId || '—'}
                                </p>
                              </td>
                              <td className="px-4 py-3.5 font-medium text-[#1A1715] whitespace-nowrap">
                                {itemLabel}
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap">
                                <div className="font-mono tabular-nums flex items-center gap-1.5">
                                  <span className="font-semibold text-[#1A1715]">
                                    ₱{pricing.finalPrice.toLocaleString()}
                                  </span>
                                  {pricing.isDiscounted && (
                                    <span className="text-[#524C44]/70 line-through text-[11px]">
                                      ₱{pricing.originalPrice.toLocaleString()}
                                    </span>
                                  )}
                                </div>
                                {item.promoCode && (
                                  <span className="text-[11px] text-emerald-700 font-mono">
                                    {item.promoCode.toUpperCase()}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3.5 font-mono text-[#524C44] tabular-nums whitespace-nowrap">
                                {item.refNo || item.referenceCode || item.referenceNo || '—'}
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap">
                                {receiptUrl ? (
                                  <button
                                    onClick={() => setReceiptToPreview(receiptUrl)}
                                    className="text-[#C55221] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    View <ExternalLink className="w-3 h-3" />
                                  </button>
                                ) : (
                                  <span className="text-[#524C44]">None</span>
                                )}
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap font-medium">
                                <span
                                  className={
                                    isApproved
                                      ? 'text-emerald-700'
                                      : isPending
                                      ? 'text-amber-700'
                                      : 'text-red-700'
                                  }
                                >
                                  {isApproved ? 'Approved' : isPending ? 'Pending' : 'Rejected'}
                                </span>
                              </td>
                              <td className="px-6 py-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {isPending && (
                                    <>
                                      <Button
                                        size="sm"
                                        onClick={() => handleApprovePurchase(item)}
                                        className="bg-emerald-700 hover:bg-emerald-800 text-white h-8 px-3 text-xs font-medium rounded-md cursor-pointer"
                                      >
                                        Approve
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleRejectPurchase(item)}
                                        className="border-[#D6D0C4] bg-[#FFFEFB] text-red-700 hover:bg-red-50 h-8 px-3 text-xs font-medium rounded-md cursor-pointer"
                                      >
                                        Reject
                                      </Button>
                                    </>
                                  )}
                                  <button
                                    onClick={() => setPurchaseToDelete(item)}
                                    className="p-1.5 text-[#524C44] hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                                    title="Delete order"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PLANS & LIMITS */}
          {activeViewTab === 'plans' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display-impeccable text-2xl md:text-3xl font-bold tracking-tight text-[#1A1715]">
                    Plans & Limits
                  </h1>
                  <p className="text-sm text-[#524C44] mt-1">
                    Configure default RSVP guest and website quotas for Free and Standard tiers.
                  </p>
                </div>
                <Button
                  onClick={runMigration}
                  disabled={isMigrating}
                  variant="outline"
                  className="bg-[#FFFEFB] border-[#D6D0C4] hover:bg-[#EFECE5] text-[#1A1715] text-xs font-medium rounded-md px-4 h-9 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isMigrating ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  Sync Legacy Accounts
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5">
                  <span className="text-xs font-medium text-[#524C44]">Configured Plans</span>
                  <div className="font-display-impeccable text-2xl font-bold text-[#1A1715] mt-1 tabular-nums">
                    {visiblePlans.length}
                  </div>
                  <p className="text-xs text-[#524C44] mt-1">Free & Standard model</p>
                </div>
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5">
                  <span className="text-xs font-medium text-[#524C44]">Free Users</span>
                  <div className="font-display-impeccable text-2xl font-bold text-[#1A1715] mt-1 tabular-nums">
                    {freeUsersCount}
                  </div>
                  <p className="text-xs text-[#524C44] mt-1 font-mono tabular-nums">
                    {Math.round((freeUsersCount / Math.max(1, users.length)) * 100)}% of total
                  </p>
                </div>
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5">
                  <span className="text-xs font-medium text-[#524C44]">Standard Users</span>
                  <div className="font-display-impeccable text-2xl font-bold text-[#C55221] mt-1 tabular-nums">
                    {standardUsersCount}
                  </div>
                  <p className="text-xs text-[#524C44] mt-1 font-mono tabular-nums">
                    {Math.round((standardUsersCount / Math.max(1, users.length)) * 100)}% of total
                  </p>
                </div>
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5">
                  <span className="text-xs font-medium text-[#524C44]">Custom Overrides</span>
                  <div className="font-display-impeccable text-2xl font-bold text-[#1A1715] mt-1 tabular-nums">
                    {customOverrideCount}
                  </div>
                  <p className="text-xs text-[#524C44] mt-1">Accounts with custom limits</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Active Plans Table */}
                <div className="lg:col-span-8 bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg overflow-hidden">
                  <div className="px-6 py-4 border-b border-[#D6D0C4]">
                    <h2 className="text-sm font-semibold text-[#1A1715]">Active Plans</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="bg-[#F8F6F1] border-b border-[#D6D0C4] text-[11px] font-medium text-[#524C44]">
                          <th className="px-6 py-3">Plan</th>
                          <th className="px-4 py-3">Key</th>
                          <th className="px-4 py-3 text-right">Max Guests</th>
                          <th className="px-4 py-3 text-right">Max Sites</th>
                          <th className="px-4 py-3 text-right">Users</th>
                          <th className="px-6 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6D0C4] text-sm">
                        {visiblePlans.map((pl) => {
                          const isEditing = editingPlanId === pl.id;
                          const assignedCount = users.filter((u) => {
                            if (pl.id === 'standard') return normalizeTier(u.planId || u.role) === 'standard';
                            if (pl.id === 'free') return normalizeTier(u.planId || u.role) === 'free';
                            return u.planId === pl.id;
                          }).length;
                          const isCore = pl.id === 'free' || pl.id === 'standard';

                          return (
                            <tr key={pl.id} className="hover:bg-[#F8F6F1] transition-colors">
                              <td className="px-6 py-3.5">
                                {isEditing ? (
                                  <Input
                                    value={editingPlanName}
                                    onChange={(e) => setEditingPlanName(e.target.value)}
                                    className="h-8 text-xs rounded-sm border-[#D6D0C4] bg-[#FFFEFB]"
                                  />
                                ) : (
                                  <span className="font-semibold text-[#1A1715]">{pl.name}</span>
                                )}
                              </td>
                              <td className="px-4 py-3.5 font-mono text-xs text-[#524C44]">{pl.id}</td>
                              <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums">
                                {isEditing ? (
                                  <Input
                                    type="number"
                                    value={editingPlanMaxPax}
                                    onChange={(e) => setEditingPlanMaxPax(Number(e.target.value) || 0)}
                                    className="h-8 w-24 ml-auto text-right text-xs rounded-sm border-[#D6D0C4] bg-[#FFFEFB] font-mono tabular-nums"
                                  />
                                ) : (
                                  pl.maxPax?.toLocaleString()
                                )}
                              </td>
                              <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums">
                                {isEditing ? (
                                  <Input
                                    type="number"
                                    value={editingPlanMaxWebsites}
                                    onChange={(e) => setEditingPlanMaxWebsites(Number(e.target.value) || 0)}
                                    className="h-8 w-20 ml-auto text-right text-xs rounded-sm border-[#D6D0C4] bg-[#FFFEFB] font-mono tabular-nums"
                                  />
                                ) : (
                                  pl.maxWebsites ?? 1
                                )}
                              </td>
                              <td className="px-4 py-3.5 text-right font-mono text-xs text-[#524C44] tabular-nums">
                                {assignedCount}
                              </td>
                              <td className="px-6 py-3.5 text-right whitespace-nowrap">
                                {isEditing ? (
                                  <div className="inline-flex gap-1.5">
                                    <Button
                                      size="sm"
                                      onClick={handleUpdatePlan}
                                      className="h-7 px-3 text-xs rounded-md bg-[#1A1715] text-white hover:bg-[#C55221] cursor-pointer"
                                    >
                                      Save
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setEditingPlanId(null)}
                                      className="h-7 px-3 text-xs rounded-md border-[#D6D0C4] cursor-pointer"
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                ) : (
                                  <div className="inline-flex gap-1">
                                    <button
                                      onClick={() => {
                                        setEditingPlanId(pl.id);
                                        setEditingPlanName(pl.name);
                                        setEditingPlanMaxPax(pl.maxPax ?? 100);
                                        setEditingPlanMaxWebsites(pl.maxWebsites ?? 1);
                                      }}
                                      className="px-2.5 py-1 text-xs font-medium text-[#1A1715] hover:bg-[#EFECE5] rounded-md cursor-pointer"
                                    >
                                      Edit
                                    </button>
                                    {!isCore && (
                                      <button
                                        onClick={() => setPlanToDelete(pl)}
                                        className="px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Add Custom Plan */}
                <div className="lg:col-span-4 bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-6">
                  <h2 className="text-sm font-semibold text-[#1A1715]">Add Custom Plan</h2>
                  <p className="text-xs text-[#524C44] mt-0.5 mb-5">
                    Create a special quota profile when needed.
                  </p>
                  <form onSubmit={handleCreatePlan} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-[#524C44]">Plan Key</Label>
                      <Input
                        placeholder="e.g. vip_event"
                        value={newPlanId}
                        onChange={(e) => setNewPlanId(e.target.value)}
                        required
                        className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-[#524C44]">Display Name</Label>
                      <Input
                        placeholder="e.g. VIP Event"
                        value={newPlanName}
                        onChange={(e) => setNewPlanName(e.target.value)}
                        required
                        className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-[#524C44]">Max Guests</Label>
                        <Input
                          type="number"
                          min="1"
                          value={newPlanMaxPax}
                          onChange={(e) => setNewPlanMaxPax(Number(e.target.value) || 0)}
                          required
                          className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-[#524C44]">Max Sites</Label>
                        <Input
                          type="number"
                          min="1"
                          value={newPlanMaxWebsites}
                          onChange={(e) => setNewPlanMaxWebsites(Number(e.target.value) || 0)}
                          required
                          className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums text-sm"
                        />
                      </div>
                    </div>
                    <Button
                      type="submit"
                      className="w-full h-9 bg-[#1A1715] hover:bg-[#C55221] text-white text-xs font-medium rounded-md transition-colors cursor-pointer"
                    >
                      Create Plan
                    </Button>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* PRICING & PROMOS */}
          {activeViewTab === 'promos' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display-impeccable text-2xl md:text-3xl font-bold tracking-tight text-[#1A1715]">
                    Pricing & Promos
                  </h1>
                  <p className="text-sm text-[#524C44] mt-1">
                    Set pricing for the Standard plan, extra site slots, guest packs, and promo codes.
                  </p>
                </div>
                <Button
                  onClick={() => handleSaveSettings()}
                  disabled={isSavingConfig}
                  className="bg-[#C55221] hover:bg-[#9F3E16] text-white text-xs font-medium rounded-md px-5 h-9 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSavingConfig ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Check className="w-3.5 h-3.5 mr-1.5" />}
                  Save Changes
                </Button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Pricing Matrix */}
                <div className="lg:col-span-8 bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg divide-y divide-[#D6D0C4]">
                  <div className="p-6 space-y-4">
                    <div>
                      <h2 className="text-sm font-semibold text-[#1A1715]">Plan Pricing</h2>
                      <p className="text-xs text-[#524C44] mt-0.5">
                        Only Free and Standard plans are active across the platform.
                      </p>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="border-b border-[#D6D0C4] text-[11px] font-medium text-[#524C44]">
                            <th className="py-2.5 pr-4">Tier</th>
                            <th className="py-2.5 px-3">Base Price (PHP)</th>
                            <th className="py-2.5 px-3">Discount (%)</th>
                            <th className="py-2.5 pl-3 text-right">Final Price</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D6D0C4] text-sm">
                          <tr>
                            <td className="py-3.5 pr-4 font-semibold text-[#1A1715]">Free</td>
                            <td className="py-3.5 px-3 font-mono text-xs text-[#524C44] tabular-nums">₱0</td>
                            <td className="py-3.5 px-3 font-mono text-xs text-[#524C44] tabular-nums">0%</td>
                            <td className="py-3.5 pl-3 text-right font-mono text-sm font-semibold text-[#1A1715] tabular-nums">
                              ₱0
                            </td>
                          </tr>
                          <tr>
                            <td className="py-3.5 pr-4 font-semibold text-[#C55221]">Standard</td>
                            <td className="py-3.5 px-3">
                              <Input
                                type="number"
                                min="0"
                                value={pricingTiers.standard?.price ?? 750}
                                onChange={(e) =>
                                  setPricingTiers((prev) => ({
                                    ...prev,
                                    standard: { ...prev.standard, price: Number(e.target.value) },
                                  }))
                                }
                                className="h-9 w-28 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums text-sm"
                              />
                            </td>
                            <td className="py-3.5 px-3">
                              <Input
                                type="number"
                                min="0"
                                max="100"
                                value={pricingTiers.standard?.discount ?? 0}
                                onChange={(e) =>
                                  setPricingTiers((prev) => ({
                                    ...prev,
                                    standard: {
                                      ...prev.standard,
                                      discount: Math.max(0, Math.min(100, Number(e.target.value))),
                                    },
                                  }))
                                }
                                className="h-9 w-24 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums text-sm"
                              />
                            </td>
                            <td className="py-3.5 pl-3 text-right font-mono text-sm font-bold text-[#1A1715] tabular-nums">
                              ₱{effectiveStandardPrice.toLocaleString()}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div className="max-w-xs space-y-1.5 pt-2">
                      <Label className="text-xs font-medium text-[#524C44]">Offer Valid Until</Label>
                      <Input
                        type="date"
                        value={validUntil}
                        onChange={(e) => setValidUntil(e.target.value)}
                        className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="p-6 space-y-4">
                    <div>
                      <h2 className="text-sm font-semibold text-[#1A1715]">Add-on Pricing</h2>
                      <p className="text-xs text-[#524C44] mt-0.5">
                        One-time rates for extra wedding site slots and guest capacity packs.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-[#524C44]">Extra Website Slot (₱)</Label>
                        <Input
                          type="number"
                          min="0"
                          value={weddingPrice}
                          onChange={(e) => setWeddingPrice(Number(e.target.value))}
                          className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-[#524C44]">+10 Guests (₱)</Label>
                        <Input
                          type="number"
                          min="0"
                          value={price10Guests}
                          onChange={(e) => setPrice10Guests(Number(e.target.value))}
                          className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-[#524C44]">+20 Guests (₱)</Label>
                        <Input
                          type="number"
                          min="0"
                          value={price20Guests}
                          onChange={(e) => setPrice20Guests(Number(e.target.value))}
                          className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-[#524C44]">+50 Guests (₱)</Label>
                        <Input
                          type="number"
                          min="0"
                          value={price50Guests}
                          onChange={(e) => setPrice50Guests(Number(e.target.value))}
                          className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-[#524C44]">+100 Guests (₱)</Label>
                        <Input
                          type="number"
                          min="0"
                          value={price100Guests}
                          onChange={(e) => setPrice100Guests(Number(e.target.value))}
                          className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums text-sm"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Promo Code Card */}
                <div className="lg:col-span-4 bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-6 space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#1A1715]">Active Promo Code</h2>
                    <p className="text-xs text-[#524C44] mt-0.5">
                      Optional checkout discount code applied on top of Standard pricing.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-[#524C44]">Code</Label>
                    <Input
                      value={promotions.code}
                      onChange={(e) => setPromotions((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                      placeholder="WELCOME20"
                      className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono font-semibold uppercase"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-[#524C44]">Discount (%)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      value={promotions.discount}
                      onChange={(e) =>
                        setPromotions((p) => ({
                          ...p,
                          discount: Math.max(0, Math.min(100, Number(e.target.value))),
                        }))
                      }
                      className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-[#524C44]">Expiry Date</Label>
                    <Input
                      type="date"
                      value={promotions.expiry}
                      onChange={(e) => setPromotions((p) => ({ ...p, expiry: e.target.value }))}
                      className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono text-xs"
                    />
                  </div>

                  {promotions.code && (
                    <div className="pt-3 border-t border-[#D6D0C4] text-xs flex items-center justify-between">
                      <span className="text-[#524C44]">With promo applied</span>
                      <span className="font-mono font-bold text-emerald-700 tabular-nums">
                        ₱{Math.max(0, Math.round(effectiveStandardPrice * (1 - promotions.discount / 100))).toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SYSTEM CONFIG */}
          {activeViewTab === 'settings' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display-impeccable text-2xl md:text-3xl font-bold tracking-tight text-[#1A1715]">
                    System Config
                  </h1>
                  <p className="text-sm text-[#524C44] mt-1">
                    Manage GCash payment details and media upload credentials.
                  </p>
                </div>
                <Button
                  onClick={() => handleSaveSettings()}
                  disabled={isSavingConfig}
                  className="bg-[#C55221] hover:bg-[#9F3E16] text-white text-xs font-medium rounded-md px-5 h-9 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSavingConfig ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Check className="w-3.5 h-3.5 mr-1.5" />}
                  Save Configuration
                </Button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                {/* GCash */}
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-6 space-y-5">
                  <div>
                    <h2 className="text-sm font-semibold text-[#1A1715]">GCash Payment Details</h2>
                    <p className="text-xs text-[#524C44] mt-0.5">
                      Shown to customers during Standard upgrades and extra slot checkout.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-[#524C44]">Account Holder Name</Label>
                    <Input
                      placeholder="Account name"
                      value={gcashAccountName}
                      onChange={(e) => setGcashAccountName(e.target.value)}
                      className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-[#524C44]">QR Code Image URL</Label>
                    <Input
                      placeholder="https://..."
                      value={gcashQrUrl}
                      onChange={(e) => setGcashQrUrl(e.target.value)}
                      className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono text-xs"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-[#524C44]">Upload QR Image</Label>
                    <ImageUploadInput
                      label="GCash QR Code"
                      value={gcashQrUrl}
                      onChange={(url) => setGcashQrUrl(url)}
                      onMediaLibraryUpdate={addToMediaLibrary}
                    />
                  </div>

                  <div className="p-4 bg-[#F8F6F1] border border-[#D6D0C4] rounded-md flex items-center justify-center min-h-[180px]">
                    {gcashQrUrl && !qrLoadError ? (
                      <img
                        src={gcashQrUrl}
                        referrerPolicy="no-referrer"
                        alt="GCash QR Code"
                        onError={() => setQrLoadError(true)}
                        className="h-44 object-contain rounded-sm bg-white border border-[#D6D0C4]"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-[#524C44]">
                        <ImageIcon className="w-6 h-6 text-[#D6D0C4]" />
                        <span className="text-xs">No QR preview available</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Cloudinary */}
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-6 space-y-5">
                  <div>
                    <h2 className="text-sm font-semibold text-[#1A1715]">Media Upload Credentials</h2>
                    <p className="text-xs text-[#524C44] mt-0.5">
                      Cloudinary settings shared across all wedding sites.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-[#524C44]">Cloud Name</Label>
                    <Input
                      placeholder="your-cloud-name"
                      value={cloudinaryCloudName}
                      onChange={(e) => setCloudinaryCloudName(e.target.value)}
                      className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-[#524C44]">Upload Preset</Label>
                    <Input
                      placeholder="upload-preset"
                      value={cloudinaryUploadPreset}
                      onChange={(e) => setCloudinaryUploadPreset(e.target.value)}
                      className="h-9 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Delete User Modal */}
      <DeleteUserModal
        isOpen={!!userToDelete}
        onClose={() => setUserToDelete(null)}
        userToDelete={
          userToDelete
            ? {
                uid: userToDelete.uid,
                email: userToDelete.email || '',
                displayName: userToDelete.displayName || undefined,
              }
            : null
        }
        onConfirm={handleHardDeleteUser}
      />

      {/* Modals */}
      <AnimatePresence>
        {duplicateModalOpen && duplicatingSite && (
          <div className="fixed inset-0 bg-[#1A1715]/50 backdrop-blur-[2px] z-[200] flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.97, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.97, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="bg-[#FFFEFB] rounded-lg border border-[#D6D0C4] shadow-2xl max-w-md w-full p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display-impeccable text-xl font-bold text-[#1A1715]">
                    Duplicate Template
                  </h2>
                  <p className="text-xs text-[#524C44] mt-0.5">
                    Cloning from {duplicatingSite.coupleNames}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setDuplicateModalOpen(false);
                    setDuplicatingSite(null);
                  }}
                  className="p-1.5 rounded-md hover:bg-[#EFECE5] text-[#524C44] hover:text-[#1A1715] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleDuplicateTemplate} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="dupNames" className="text-xs font-medium text-[#524C44]">
                    Display Title
                  </Label>
                  <Input
                    id="dupNames"
                    value={newTemplateNames}
                    onChange={(e) => setNewTemplateNames(e.target.value)}
                    placeholder="e.g. Juliet & Romeo"
                    required
                    className="h-10 rounded-md border-[#D6D0C4] bg-[#F8F6F1]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dupSlug" className="text-xs font-medium text-[#524C44]">
                    URL Slug
                  </Label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3 font-mono text-xs text-[#524C44] pointer-events-none">
                      /site/
                    </span>
                    <Input
                      id="dupSlug"
                      value={newTemplateSlug}
                      onChange={(e) =>
                        setNewTemplateSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, '-'))
                      }
                      required
                      className="h-10 rounded-md border-[#D6D0C4] bg-[#F8F6F1] font-mono pl-14 text-sm"
                    />
                  </div>
                </div>
                <div className="flex gap-2.5 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 rounded-md border-[#D6D0C4] text-xs font-medium cursor-pointer"
                    onClick={() => {
                      setDuplicateModalOpen(false);
                      setDuplicatingSite(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isDuplicating}
                    className="flex-1 rounded-md bg-[#C55221] hover:bg-[#9F3E16] text-white text-xs font-medium cursor-pointer"
                  >
                    {isDuplicating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        Duplicating...
                      </>
                    ) : (
                      'Duplicate'
                    )}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {deletingSite && (
          <div className="fixed inset-0 bg-[#1A1715]/50 backdrop-blur-[2px] z-[200] flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.97, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.97, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="bg-[#FFFEFB] rounded-lg border border-[#D6D0C4] shadow-2xl max-w-sm w-full p-6 text-center space-y-4"
            >
              <div className="mx-auto w-11 h-11 bg-red-50 border border-red-200 rounded-md flex items-center justify-center text-red-700">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display-impeccable text-xl font-bold text-[#1A1715]">Delete Site?</h2>
                <p className="text-sm text-[#524C44]">
                  Permanently remove <span className="font-semibold text-[#1A1715]">{deletingSite.coupleNames}</span> and all associated RSVPs.
                </p>
              </div>
              <div className="flex gap-2.5 pt-2">
                <Button
                  variant="outline"
                  disabled={isDeletingSite}
                  className="flex-1 rounded-md border-[#D6D0C4] text-xs font-medium cursor-pointer"
                  onClick={() => setDeletingSite(null)}
                >
                  Cancel
                </Button>
                <Button
                  disabled={isDeletingSite}
                  className="flex-1 rounded-md bg-red-700 hover:bg-red-800 text-white text-xs font-medium cursor-pointer"
                  onClick={handleDeleteSite}
                >
                  {isDeletingSite ? 'Deleting...' : 'Delete'}
                </Button>
              </div>
            </motion.div>
          </div>
        )}

        {purchaseToDelete && (
          <div className="fixed inset-0 bg-[#1A1715]/50 backdrop-blur-[2px] z-[200] flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.97, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.97, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="bg-[#FFFEFB] rounded-lg border border-[#D6D0C4] shadow-2xl max-w-sm w-full p-6 text-center space-y-4"
            >
              <div className="mx-auto w-11 h-11 bg-red-50 border border-red-200 rounded-md flex items-center justify-center text-red-700">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display-impeccable text-xl font-bold text-[#1A1715]">Delete Order?</h2>
                <p className="text-sm text-[#524C44]">
                  Remove the order record for{' '}
                  <span className="font-semibold text-[#1A1715]">{purchaseToDelete.userEmail}</span>?
                </p>
              </div>
              <div className="flex gap-2.5 pt-2">
                <Button
                  variant="outline"
                  className="flex-1 rounded-md border-[#D6D0C4] text-xs font-medium cursor-pointer"
                  onClick={() => setPurchaseToDelete(null)}
                >
                  Cancel
                </Button>
                <Button
                  className="flex-1 rounded-md bg-red-700 hover:bg-red-800 text-white text-xs font-medium cursor-pointer"
                  onClick={handleDeletePurchase}
                >
                  Delete
                </Button>
              </div>
            </motion.div>
          </div>
        )}

        {planToDelete && (
          <div className="fixed inset-0 bg-[#1A1715]/50 backdrop-blur-[2px] z-[200] flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.97, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.97, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="bg-[#FFFEFB] rounded-lg border border-[#D6D0C4] shadow-2xl max-w-sm w-full p-6 text-center space-y-4"
            >
              <div className="mx-auto w-11 h-11 bg-red-50 border border-red-200 rounded-md flex items-center justify-center text-red-700">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display-impeccable text-xl font-bold text-[#1A1715]">Delete Plan?</h2>
                <p className="text-sm text-[#524C44]">
                  Remove custom plan <span className="font-semibold text-[#1A1715]">{planToDelete.name}</span>?
                </p>
              </div>
              <div className="flex gap-2.5 pt-2">
                <Button
                  variant="outline"
                  className="flex-1 rounded-md border-[#D6D0C4] text-xs font-medium cursor-pointer"
                  onClick={() => setPlanToDelete(null)}
                >
                  Cancel
                </Button>
                <Button
                  className="flex-1 rounded-md bg-red-700 hover:bg-red-800 text-white text-xs font-medium cursor-pointer"
                  onClick={handleConfirmDeletePlan}
                >
                  Delete
                </Button>
              </div>
            </motion.div>
          </div>
        )}

        {receiptToPreview && (
          <div className="fixed inset-0 bg-[#1A1715]/90 backdrop-blur-sm z-[300] flex items-center justify-center p-4 md:p-8">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="max-w-3xl w-full h-[82vh] flex flex-col gap-3"
            >
              <div className="flex items-center justify-between text-[#F8F6F1]">
                <span className="text-sm font-medium">Payment Receipt</span>
                <div className="flex items-center gap-2">
                  <a
                    href={receiptToPreview}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-white/10 hover:bg-white/20 text-[#F8F6F1] px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    Open original <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    onClick={() => setReceiptToPreview(null)}
                    className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 text-[#F8F6F1] cursor-pointer"
                    aria-label="Close receipt preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 rounded-lg overflow-hidden bg-[#12100E] border border-white/10 flex items-center justify-center p-4">
                <img
                  src={receiptToPreview}
                  referrerPolicy="no-referrer"
                  alt="Payment receipt"
                  className="max-w-full max-h-full object-contain"
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function useSyncedHeroThumbnail(site: any): string | null {
  const [syncedThumbnail, setSyncedThumbnail] = useState<string | null>(
    site.heroImage || site.coverImage || null
  );

  useEffect(() => {
    if (syncedThumbnail || isSystemTemplateSite(site)) return;
    let active = true;

    getDoc(doc(db, 'settings', site.id))
      .then((snap) => {
        if (!active || !snap.exists()) return;
        const s = snap.data();
        let hero = s.heroImage || s.homeSection?.image;
        if (!hero && s.customPages?.length > 0) {
          const homePage = s.customPages.find((p: any) => p.isHome) || s.customPages[0];
          for (const sec of homePage?.customSections || []) {
            if (sec.image) {
              hero = sec.image;
              break;
            }
            for (const b of sec.blocks || []) {
              if (
                (b.type === 'image' || b.type === 'gallery' || b.type === 'carousel') &&
                b.images?.[0]
              ) {
                hero = b.images[0];
                break;
              }
            }
            if (hero) break;
          }
        }
        if (hero) setSyncedThumbnail(hero);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [site, syncedThumbnail]);

  return (
    syncedThumbnail ||
    (isSystemTemplateSite(site)
      ? site.templateId === 'custom' || site.id?.toLowerCase().includes('custom')
        ? '/custom-canvas-thumbnail.png'
        : editorialWeddingHero
      : null)
  );
}

function ThumbnailImageSync({ site }: { site: any }) {
  const resolved = useSyncedHeroThumbnail(site);
  const [failed, setFailed] = useState(false);

  return (
    <div className="w-10 h-10 rounded-md bg-[#EFECE5] overflow-hidden shrink-0 border border-[#D6D0C4] flex items-center justify-center">
      {resolved && !failed ? (
        <img
          src={resolved}
          referrerPolicy="no-referrer"
          alt={site.coupleNames || 'Wedding site'}
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <Heart className="w-4 h-4 text-[#C55221]/60" />
      )}
    </div>
  );
}

interface WeddingCardProps {
  site: any;
  rsvps: any[];
  featuredSiteIds: string[];
  onFeature: (siteId: string) => void;
  onPublish: (siteId: string, currentStatus: boolean | undefined) => void;
  onDelete: (site: WeddingSite) => void;
  onDuplicate: (site: any) => void;
  navigate: ReturnType<typeof useNavigate>;
  resolvedMaxPax: number;
}

function WeddingCard({
  site,
  rsvps,
  featuredSiteIds,
  onFeature,
  onPublish,
  onDelete,
  onDuplicate,
  navigate,
  resolvedMaxPax,
}: WeddingCardProps) {
  const isFeatured = featuredSiteIds.includes(site.id);
  const siteRsvps = rsvps.filter((r) => r.weddingId === site.id);
  const attending = siteRsvps.filter(
    (r) =>
      r.status === 'yes' ||
      r.attending === true ||
      r.status === 'attending' ||
      r.status === 'confirmed' ||
      r.attendance === 'yes'
  ).length;
  const resolved = useSyncedHeroThumbnail(site);
  const [imgFailed, setImgFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const isTemplate = isSystemTemplateSite(site);
  const livePath = `/site/${
    site.id === 'preview-template-1'
      ? 'johnlucy/home'
      : site.id.startsWith('preview-')
      ? site.id
      : site.slug || site.id
  }`;

  return (
    <div
      className={`bg-[#FFFEFB] border rounded-lg transition-colors flex flex-col ${
        isFeatured ? 'border-[#CC8800]' : 'border-[#D6D0C4] hover:border-[#1A1715]'
      }`}
    >
      <div className="aspect-[16/10] bg-[#EFECE5] relative overflow-hidden rounded-t-lg border-b border-[#D6D0C4] group">
        {resolved && !imgFailed ? (
          <img
            src={resolved}
            referrerPolicy="no-referrer"
            alt={site.coupleNames || 'Wedding site preview'}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Heart className="w-8 h-8 text-[#C55221]/40" />
          </div>
        )}

        <div className="absolute inset-0 bg-[#1A1715]/50 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center gap-2">
          <Button
            size="sm"
            className="bg-[#FFFEFB] text-[#1A1715] hover:bg-white rounded-md text-xs font-medium h-8 px-3 cursor-pointer"
            onClick={() => window.open(getPublicSiteUrl(livePath), '_blank')}
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
            Visit
          </Button>
          {isTemplate && (
            <Button
              size="sm"
              className="bg-[#C55221] text-white hover:bg-[#9F3E16] rounded-md text-xs font-medium h-8 px-3 cursor-pointer"
              onClick={() => onDuplicate(site)}
            >
              Duplicate
            </Button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#1A1715] truncate">
              {site.coupleNames || 'Untitled Wedding'}
            </h3>
            <p className="text-xs text-[#524C44] mt-0.5 flex items-center gap-1.5 truncate">
              <span className={site.isPublished ? 'text-emerald-700 font-medium' : ''}>
                {site.isPublished ? 'Live' : 'Draft'}
              </span>
              {isFeatured && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#8A5800] font-medium">Featured</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono truncate">/{site.slug || site.id}</span>
            </p>
          </div>

          <div className="relative shrink-0">
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className="p-1.5 hover:bg-[#EFECE5] rounded-md text-[#524C44] hover:text-[#1A1715] cursor-pointer"
              aria-label="Site actions"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 mt-1 w-44 bg-[#FFFEFB] border border-[#D6D0C4] rounded-md shadow-xl py-1 z-50 text-xs">
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      navigate(`/admin/${site.id}`);
                    }}
                    className="w-full text-left px-3 py-2 font-medium text-[#1A1715] hover:bg-[#EFECE5] flex items-center gap-2 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Manage site
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onFeature(site.id);
                    }}
                    className="w-full text-left px-3 py-2 font-medium text-[#1A1715] hover:bg-[#EFECE5] flex items-center gap-2 cursor-pointer"
                  >
                    <Star className={`w-3.5 h-3.5 ${isFeatured ? 'fill-[#CC8800] text-[#CC8800]' : ''}`} />
                    {isFeatured ? 'Unfeature' : 'Feature'}
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onPublish(site.id, site.isPublished);
                    }}
                    className="w-full text-left px-3 py-2 font-medium text-[#1A1715] hover:bg-[#EFECE5] flex items-center gap-2 cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {site.isPublished ? 'Set as draft' : 'Publish'}
                  </button>
                  {isTemplate && (
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        onDuplicate(site);
                      }}
                      className="w-full text-left px-3 py-2 font-medium text-[#1A1715] hover:bg-[#EFECE5] flex items-center gap-2 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Duplicate
                    </button>
                  )}
                  <div className="border-t border-[#D6D0C4] my-1" />
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onDelete(site);
                    }}
                    className="w-full text-left px-3 py-2 font-medium text-red-700 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="pt-2.5 border-t border-[#D6D0C4] flex items-center justify-between text-xs text-[#524C44] font-mono tabular-nums">
          <span>
            {siteRsvps.length} RSVPs ({attending} yes)
          </span>
          <span>Limit {resolvedMaxPax}</span>
        </div>
      </div>
    </div>
  );
}

export default SuperAdmin;
