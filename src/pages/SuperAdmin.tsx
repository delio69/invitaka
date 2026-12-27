import React, { useEffect, useState, useCallback } from 'react';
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
  addDoc,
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
  LogOut,
  Search,
  Grid,
  List,
  Calendar,
  User as UserIcon,
  Unlock,
  Lock,
  Sparkles,
  BarChart2,
  Activity,
  Heart,
  FileText,
  Check,
  ChevronRight,
  SlidersHorizontal,
  X,
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  MoreVertical,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { WeddingSite } from '@/types';
import { isSuperAdmin, isSuperAdminOrOwner, UserProfile, SUPERADMIN_UIDS } from '@/lib/userProfile';
import { ImageUploadInput } from '@/components/ImageUploadInput';
import { getUserMaxPax, getUserMaxWebsites, getPlanLimit, Plan, bootstrapPlans } from '@/lib/limits';

// Redesigned Components
import { AdminSidebar } from '@/components/admin/AdminSidebar';
import { AdminTopNav } from '@/components/admin/AdminTopNav';
import { AdminStatsOverview } from '@/components/admin/AdminStats';
import { DeleteUserModal } from '@/components/admin/DeleteUserModal';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import editorialWeddingHero from '@/assets/images/editorial_wedding_hero_1797870973707.jpg';

export function SuperAdmin() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [websites, setWebsites] = useState<WeddingSite[]>([]);
  const [featuredSiteId, setFeaturedSiteId] = useState<string | null>(null);
  const [featuredSiteIds, setFeaturedSiteIds] = useState<string[]>([]);
  const [isSuperAdminState, setIsSuperAdminState] = useState(false);
  const [authValidating, setAuthValidating] = useState(true);

  // GCash Dynamic QR settings upload states
  const [gcashQrUrl, setGcashQrUrl] = useState<string>('https://res.cloudinary.com/dmiv8rshm/image/upload/v1717088000/gcash_qr_dummy.png');
  const [gcashAccountName, setGcashAccountName] = useState<string>('WEDDING MANAGER SUPPORT');

  // Global Developer Settings / Cloudinary config
  const [cloudinaryCloudName, setCloudinaryCloudName] = useState<string>('');
  const [cloudinaryUploadPreset, setCloudinaryUploadPreset] = useState<string>('');
  const [globalMediaLibraryVisible, setGlobalMediaLibraryVisible] = useState<boolean>(false);
  const [globalMediaLibraryText, setGlobalMediaLibraryText] = useState<string>('');

  // Dynamic pricing settings controlled in SuperAdmin
  const [weddingPrice, setWeddingPrice] = useState<number>(750);
  const [price10Guests, setPrice10Guests] = useState<number>(50);
  const [price20Guests, setPrice20Guests] = useState<number>(100);
  const [price50Guests, setPrice50Guests] = useState<number>(150);
  const [price100Guests, setPrice100Guests] = useState<number>(250);
  
  // Custom pricing tiers
  const [pricingTiers, setPricingTiers] = useState<any>({
      basic: { price: 0, discount: 0 },
      standard: { price: 800, discount: 60 },
      premium: { price: 1800, discount: 60 },
      costPerWebsite: { price: 800, discount: 60 }
  });
  const [promotions, setPromotions] = useState<any>({ code: '', discount: 0, expiry: '' });
  const [validUntil, setValidUntil] = useState<string>('');

  // User Management state
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [rsvps, setRsvps] = useState<any[]>([]);
  const [editingPaxUserId, setEditingPaxUserId] = useState<string | null>(null);
  const [editingPaxValue, setEditingPaxValue] = useState<number>(30);
  const [editingMaxWebsitesUserId, setEditingMaxWebsitesUserId] = useState<string | null>(null);
  const [editingMaxWebsitesValue, setEditingMaxWebsitesValue] = useState<number>(1);
  const [usersLoading, setUsersLoading] = useState(true);
  const [selectedUserFilter, setSelectedUserFilter] = useState<UserProfile | null>(null);
  const [activeViewTab, setActiveViewTab] = useState<'sites' | 'users' | 'purchases' | 'templates' | 'settings' | 'promos' | 'plans'>(() => {
    const saved = localStorage.getItem('superadmin_active_tab');
    return (saved as any) || 'templates';
  });

  useEffect(() => {
    localStorage.setItem('superadmin_active_tab', activeViewTab);
  }, [activeViewTab]);
  const [newPlanId, setNewPlanId] = useState('');
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanMaxPax, setNewPlanMaxPax] = useState<number>(100);
  const [newPlanMaxWebsites, setNewPlanMaxWebsites] = useState<number>(3);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editingPlanName, setEditingPlanName] = useState('');
  const [editingPlanMaxPax, setEditingPlanMaxPax] = useState<number>(100);
  const [editingPlanMaxWebsites, setEditingPlanMaxWebsites] = useState<number>(3);
  const [isMigrating, setIsMigrating] = useState(false);
  const [websitePurchases, setWebsitePurchases] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [zeroUpgrades, setZeroUpgrades] = useState<any[]>([]);
  const [purchasesLoading, setPurchasesLoading] = useState(true);
  const [discounts, setDiscounts] = useState<any[]>([]);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'alphabetical' | 'weddingDate'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sitesSubTab, setSitesSubTab] = useState<'active' | 'templates'>('active');

  // Interactive Action states
  const [deletingSite, setDeletingSite] = useState<WeddingSite | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  // Full Deletion States
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // Template Duplication States
  const [duplicatingSite, setDuplicatingSite] = useState<any>(null);
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [newTemplateNames, setNewTemplateNames] = useState('');
  const [newTemplateSlug, setNewTemplateSlug] = useState('');
  const [isDuplicating, setIsDuplicating] = useState(false);

  // Order Fulfillment Action States
  const [purchaseToDelete, setPurchaseToDelete] = useState<any>(null);
  const [receiptToPreview, setReceiptToPreview] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const addToMediaLibrary = useCallback((url: string) => {
    if (!url || !user?.uid) return;
    const globalMediaRef = doc(db, 'settings', `media_global_${user.uid}`);
    getDoc(globalMediaRef).then(snap => {
      const existing = snap.exists() ? (snap.data().urls || []) : [];
      if (!existing.includes(url)) {
        setDoc(globalMediaRef, {
          urls: [...existing, url],
          ownerId: user.uid,
          updatedAt: new Date()
        }, { merge: true });
      }
    }).catch(err => console.warn("Failed to sync global media:", err));
  }, [user]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!u) {
        navigate('/');
        return;
      }
      
      setUser(u);
      
      // OPTIMISTIC CHECK: If UID is in whitelist, set state immediately to prevent "Access Restricted" flicker
      if (isSuperAdminOrOwner(null, u.uid)) {
        setIsSuperAdminState(true);
        // We don't set authValidating to false yet because we want to wait for the doc check for full verification
      }
      
      try {
        const userDocRef = doc(db, 'users', u.uid);
        const userDocSnap = await getDoc(userDocRef);
        
        if (userDocSnap.exists()) {
          const profile = userDocSnap.data() as UserProfile;
          if (profile.role === 'superadmin' || isSuperAdminOrOwner(null, u.uid)) {
            setIsSuperAdminState(true);
            setAuthValidating(false);
            return;
          }
        } else {
          // If profile doc doesn't exist yet, check the UID whitelist
          if (isSuperAdminOrOwner(null, u.uid)) {
            setIsSuperAdminState(true);
            setAuthValidating(false);
            return;
          }
        }
        
        console.log("Logged in user is NOT authorized:", u.email);
        setIsSuperAdminState(false);
        setAuthValidating(false);
      } catch (err) {
        console.error("Error verifying authorization state:", err);
        // Fallback to static UID list
        if (isSuperAdminOrOwner(null, u.uid)) {
          setIsSuperAdminState(true);
        } else {
          setIsSuperAdminState(false);
        }
        setAuthValidating(false);
      }
    });

    return () => unsub();
  }, [navigate]);

  useEffect(() => {
    if (!user || !isSuperAdminState) return;

    // Fetch all weddings
    const q = query(collection(db, 'weddings'));
    const unsubWeddings = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as WeddingSite[];
      setWebsites(data);
      setLoading(false);
    }, (error) => {
      console.error("SuperAdmin weddings snapshot error:", error);
      handleFirestoreError(error, OperationType.LIST, 'weddings');
      setLoading(false);
    });

    // Fetch app globals
    const unsubGlobals = onSnapshot(doc(db, 'globals', 'app_config'), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setFeaturedSiteId(data.featuredSampleSiteId);
        if (Array.isArray(data.featuredSampleSiteIds)) {
          setFeaturedSiteIds(data.featuredSampleSiteIds);
        } else if (data.featuredSampleSiteId) {
          setFeaturedSiteIds([data.featuredSampleSiteId]);
        } else {
          setFeaturedSiteIds([]);
        }
        if (data.gcashQrCodeUrl) {
          setGcashQrUrl(data.gcashQrCodeUrl);
        }
        if (data.gcashAccountHolder) {
          setGcashAccountName(data.gcashAccountHolder);
        }
        if (data.weddingPrice !== undefined) {
          setWeddingPrice(Number(data.weddingPrice));
        }
        if (data.price10Guests !== undefined) {
          setPrice10Guests(Number(data.price10Guests));
        }
        if (data.price20Guests !== undefined) {
          setPrice20Guests(Number(data.price20Guests));
        }
        if (data.price50Guests !== undefined) {
          setPrice50Guests(Number(data.price50Guests));
        }
        if (data.price100Guests !== undefined) {
          setPrice100Guests(Number(data.price100Guests));
        }
        if (data.pricingTiers) {
          setPricingTiers(data.pricingTiers);
        }
        if (data.promotions) {
          setPromotions(data.promotions);
        }
        if (data.validUntil) {
          setValidUntil(data.validUntil);
        }
        if (data.cloudinaryCloudName) {
          setCloudinaryCloudName(data.cloudinaryCloudName);
        }
        if (data.cloudinaryUploadPreset) {
          setCloudinaryUploadPreset(data.cloudinaryUploadPreset);
        }
        if (data.globalMediaLibraryVisible !== undefined) {
          setGlobalMediaLibraryVisible(data.globalMediaLibraryVisible);
        }
        if (Array.isArray(data.globalMediaLibrary)) {
          setGlobalMediaLibraryText(data.globalMediaLibrary.join('\n'));
        }
      }
    }, (error) => {
      console.error("SuperAdmin app_config snapshot error:", error);
      handleFirestoreError(error, OperationType.GET, 'globals/app_config');
    });

    // Fetch all users
    const usersQ = query(collection(db, 'users'));
    const unsubUsers = onSnapshot(usersQ, (snap) => {
      const data = snap.docs.map((d) => ({
        uid: d.id,
        ...d.data(),
      })) as UserProfile[];
      // Exclude superadmins / platform admins from normal users list
      const nonAdminUsers = data.filter(u => u.role !== 'superadmin' && !SUPERADMIN_UIDS.includes(u.uid));
      setUsers(nonAdminUsers);
      setUsersLoading(false);
    }, (error) => {
      console.error("SuperAdmin users snapshot error:", error);
      handleFirestoreError(error, OperationType.LIST, 'users');
      setUsersLoading(false);
    });

    // Fetch and bootstrap plans
    bootstrapPlans().catch(err => console.error("Error bootstrapping plans:", err));
    const plansQ = query(collection(db, 'plans'));
    const unsubPlans = onSnapshot(plansQ, (snap) => {
      const data = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Plan[];
      setPlans(data);
    }, (error) => {
      console.error("SuperAdmin plans snapshot error:", error);
    });

    // Fetch all RSVPs so we can count guests for user registry projects
    const rsvpsQ = query(collection(db, 'rsvps'));
    const unsubRsvps = onSnapshot(rsvpsQ, (snap) => {
      const data = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
      setRsvps(data);
    }, (error) => {
      console.error("SuperAdmin rsvps snapshot error:", error);
    });

    // Fetch Website Purchases
    const purchasesQ = query(collection(db, 'website_purchases'));
    const unsubPurchases = onSnapshot(purchasesQ, (snap) => {
      const data = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as any[];
      setWebsitePurchases(data.sort((a, b) => {
        const dateA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
        const dateB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
        return dateB - dateA;
      }));
      setPurchasesLoading(false);
    }, (error) => {
      console.error("SuperAdmin purchases snapshot error:", error);
      setPurchasesLoading(false);
    });

    // Fetch Payments
    const paymentsQ = query(collection(db, 'payments'));
    const unsubPayments = onSnapshot(paymentsQ, (snap) => {
      const data = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        type: 'payment' // Distinguish from website_purchase
      }));
      setPayments(data);
    }, (error) => {
      console.error("SuperAdmin payments snapshot error:", error);
    });

    // Fetch Zero Amount Upgrades
    const zeroUpgradesQ = query(collection(db, 'zero_amount_upgrades'));
    const unsubZeroUpgrades = onSnapshot(zeroUpgradesQ, (snap) => {
      const data = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
      setZeroUpgrades(data);
    }, (error) => {
      console.error("SuperAdmin zeroUpgrades snapshot error:", error);
    });

    // Fetch discounts snapshot
    const unsubDiscounts = onSnapshot(collection(db, 'discounts'), (snap) => {
      const data = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
      setDiscounts(data);
    }, (error) => {
      console.error("SuperAdmin discounts snapshot error:", error);
    });

    return () => {
      unsubWeddings();
      unsubGlobals();
      unsubUsers();
      unsubPlans();
      unsubRsvps();
      unsubPurchases();
      unsubPayments();
      unsubZeroUpgrades();
      unsubDiscounts();
    };
  }, [user, isSuperAdminState]);

  // Flash Toast utility
  const showToast = (message: string) => {
    setSuccessToast(message);
    setTimeout(() => {
      setSuccessToast(null);
    }, 4000);
  };

  const handleSetFeatured = async (siteId: string) => {
    try {
      const isCurrentlyFeatured = featuredSiteIds.includes(siteId);
      let updatedIds = [...featuredSiteIds];
      if (isCurrentlyFeatured) {
        updatedIds = updatedIds.filter(id => id !== siteId);
      } else {
        updatedIds.push(siteId);
      }
      
      await setDoc(doc(db, 'globals', 'app_config'), {
        featuredSampleSiteId: updatedIds.length > 0 ? updatedIds[0] : null,
        featuredSampleSiteIds: updatedIds
      }, { merge: true });

      // Also set the isFeatured flag on the site settings document itself
      try {
        await setDoc(doc(db, 'settings', siteId), { 
          isFeatured: !isCurrentlyFeatured 
        }, { merge: true });
      } catch (e) {
        console.warn("Failed to update isFeatured on settings doc:", e);
      }
      
      showToast(isCurrentlyFeatured ? "Removed from featured status." : "Successfully added to featured sites list!");
    } catch (err) {
      console.error("Failed to set featured site:", err);
      handleFirestoreError(err, OperationType.WRITE, 'globals/app_config');
    }
  };

  const handleTogglePublish = async (siteId: string, currentStatus: boolean | undefined) => {
    try {
      await updateDoc(doc(db, 'weddings', siteId), {
        isPublished: !currentStatus
      });
      showToast(`Site status changed to ${!currentStatus ? 'Published' : 'Draft'}`);
    } catch (err) {
      console.error("Failed to toggle publish status:", err);
      handleFirestoreError(err, OperationType.WRITE, `weddings/${siteId}`);
    }
  };

  const handleToggleTemplate = async (siteId: string, currentTemplate: string) => {
    const nextTemplate = currentTemplate === 'template-1' ? 'custom' : 'template-1';
    try {
      await updateDoc(doc(db, 'weddings', siteId), {
        templateId: nextTemplate
      });
      showToast(`Template updated to ${nextTemplate === 'custom' ? 'Custom Canvas' : 'Essential Modern'}`);
    } catch (err) {
      console.error("Failed to toggle template:", err);
      handleFirestoreError(err, OperationType.WRITE, `weddings/${siteId}`);
    }
  };

  const handleInitiateDuplicate = (site: any) => {
    setDuplicatingSite(site);
    setNewTemplateNames(`${site.coupleNames || 'Template'} (Copy)`);
    
    // Auto-calculate elegant unique slug
    let baseSlug = site.slug || site.id || 'template-copy';
    if (baseSlug.endsWith('-1') || baseSlug.endsWith('-2') || baseSlug.endsWith('-3')) {
      const match = baseSlug.match(/^(.*)-(\d+)$/);
      if (match) {
        const base = match[1];
        const num = parseInt(match[2], 10);
        baseSlug = `${base}-${num + 1}`;
      } else {
        baseSlug = `${baseSlug}-copy`;
      }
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
        showToast("Please enter a valid URL slug.");
        setIsDuplicating(false);
        return;
      }

      // Check if duplicate already exists by querying Firestore
      const siteRef = doc(db, 'weddings', cleanedSlug);
      const siteSnap = await getDoc(siteRef);
      if (siteSnap.exists()) {
        showToast("A wedding site or website template with this URL already exists.");
        setIsDuplicating(false);
        return;
      }

      // Fetch original settings document
      let templateDefaults: any = {};
      const sourceSettingsRef = doc(db, 'settings', duplicatingSite.id);
      const templateDoc = await getDoc(sourceSettingsRef);
      if (templateDoc.exists()) {
        templateDefaults = templateDoc.data();
      } else {
        // Fallback: fetch from preview-template-1
        const fallbackRef = doc(db, 'settings', 'preview-template-1');
        const fallbackDoc = await getDoc(fallbackRef);
        if (fallbackDoc.exists()) {
          templateDefaults = fallbackDoc.data();
        }
      }

      // Create the new weddings index document
      const sourceHeroImage = duplicatingSite.heroImage || templateDefaults.heroImage || templateDefaults.homeSection?.image || '';
      const sourceCoverImage = duplicatingSite.coverImage || templateDefaults.coverImage || '';
      const newWeddingDoc = {
        ownerId: user?.uid || 'system_template',
        templateId: duplicatingSite.templateId || 'template-1',
        coupleNames: newTemplateNames || duplicatingSite.coupleNames || 'New Template Copy',
        weddingDate: duplicatingSite.weddingDate || '2026-10-15',
        createdAt: new Date(),
        isPublished: true,
        slug: cleanedSlug,
        isTemplate: true,
        role: 'template',
        heroImage: sourceHeroImage,
        coverImage: sourceCoverImage
      };

      await setDoc(doc(db, 'weddings', cleanedSlug), newWeddingDoc);

      // Create the cloned settings details document
      const { id, ownerId, slug, isPublished, createdAt, updatedAt, ...cleanDefaults } = templateDefaults;
      const newSettingsDoc = {
        ...cleanDefaults,
        coupleNames: newTemplateNames || cleanDefaults.coupleNames || 'New Template Copy',
        weddingDate: duplicatingSite.weddingDate || '2026-10-15',
        templateId: duplicatingSite.templateId || 'template-1',
        ownerId: user?.uid || 'system_template',
        slug: cleanedSlug,
        isPublished: true,
        createdAt: new Date(),
        heroImage: sourceHeroImage,
        coverImage: sourceCoverImage
      };

      await setDoc(doc(db, 'settings', cleanedSlug), newSettingsDoc);

      showToast(`Successfully duplicated template to "/site/${cleanedSlug}"`);
      setDuplicateModalOpen(false);
      setDuplicatingSite(null);
    } catch (err: any) {
      console.error("Duplication failed:", err);
      showToast(`Error duplicating template: ${err.message || err}`);
    } finally {
      setIsDuplicating(false);
    }
  };

  const handleToggleUserRole = async (targetUid: string, currentRole: string) => {
    let nextRole: 'free' | 'standard' | 'premium' = 'free';
    if (currentRole === 'free' || !currentRole) nextRole = 'standard';
    else if (currentRole === 'standard') nextRole = 'premium';
    else nextRole = 'free';

    try {
      await updateDoc(doc(db, 'users', targetUid), {
        role: nextRole,
        planId: nextRole,
        maxPax: nextRole === 'standard' ? 100 : (nextRole === 'premium' ? 5000 : 30)
      });
      showToast(`User membership updated to ${nextRole.toUpperCase()}`);
    } catch (err) {
      console.error("Failed to update user role:", err);
      handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);
    }
  };

  const handleSaveMaxPax = async (targetUid: string, newMaxPax: number) => {
    try {
      await updateDoc(doc(db, 'users', targetUid), {
        maxPax: newMaxPax
      });
      showToast(`User guest limit (maximum pax) updated to ${newMaxPax}`);
    } catch (err) {
      console.error("Failed to update max pax:", err);
      handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);
    }
  };

  const handleSaveMaxWebsites = async (targetUid: string, newMaxWebsites: number) => {
    try {
      await updateDoc(doc(db, 'users', targetUid), {
        maxWebsites: newMaxWebsites
      });
      showToast(`User website creation limit updated to ${newMaxWebsites}`);
    } catch (err) {
      console.error("Failed to update max websites:", err);
      handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlanId || !newPlanName) {
      alert("Plan ID and Name are required");
      return;
    }
    const cleanId = newPlanId.trim().toLowerCase();
    try {
      await setDoc(doc(db, 'plans', cleanId), {
        id: cleanId,
        name: newPlanName.trim(),
        maxPax: Number(newPlanMaxPax),
        maxWebsites: Number(newPlanMaxWebsites),
        createdAt: new Date().toISOString()
      });
      setNewPlanId('');
      setNewPlanName('');
      setNewPlanMaxPax(100);
      setNewPlanMaxWebsites(3);
      showToast(`Plan "${newPlanName}" created successfully!`);
    } catch (err) {
      console.error(err);
      alert("Failed to create plan: " + err.message);
    }
  };

  const handleUpdatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlanId || !editingPlanName) return;
    try {
      await updateDoc(doc(db, 'plans', editingPlanId), {
        name: editingPlanName.trim(),
        maxPax: Number(editingPlanMaxPax),
        maxWebsites: Number(editingPlanMaxWebsites)
      });
      setEditingPlanId(null);
      showToast("Plan limits updated successfully!");
    } catch (err) {
      console.error(err);
      alert("Failed to update plan: " + err.message);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    const assignedUsers = users.filter(u => u.planId === planId);
    if (assignedUsers.length > 0) {
      alert(`Cannot delete plan: ${assignedUsers.length} user(s) are currently assigned to it (e.g., ${assignedUsers[0].email}). Reassign those users first!`);
      return;
    }
    if (!confirm(`Are you sure you want to delete plan "${planId}"?`)) return;
    try {
      await deleteDoc(doc(db, 'plans', planId));
      showToast(`Plan "${planId}" deleted successfully!`);
    } catch (err) {
      console.error(err);
      alert("Failed to delete plan: " + err.message);
    }
  };

  const runMigration = async () => {
    try {
      setIsMigrating(true);
      const batch = writeBatch(db);
      let count = 0;
      for (const usr of users) {
        if (!usr.planId) {
          const defaultPlanId = usr.role || 'free';
          batch.update(doc(db, 'users', usr.uid), { planId: defaultPlanId });
          count++;
        }
      }
      if (count > 0) {
        await batch.commit();
        showToast(`Successfully migrated ${count} users without default plans!`);
      } else {
        showToast("All users already have assigned plan configurations!");
      }
    } catch (err: any) {
      console.error(err);
      alert("Migration failed: " + err.message);
    } finally {
      setIsMigrating(false);
    }
  };

  const handleToggleUserStatus = async (targetUid: string, currentStatus: string | undefined) => {
    const nextStatus = currentStatus === 'suspended' ? 'active' : 'suspended';
    try {
      await updateDoc(doc(db, 'users', targetUid), {
        status: nextStatus
      });
      showToast(`User account status updated to ${nextStatus.toUpperCase()}`);
    } catch (err) {
      console.error("Failed to update user status:", err);
      handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);
    }
  };

  const handleAddDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = e.target as typeof e.target & {
      percentage: { value: string };
      endDate: { value: string };
    };
    
    try {
      await addDoc(collection(db, 'discounts'), {
        percentage: Number(target.percentage.value),
        endDate: target.endDate.value,
        isActive: true,
        createdAt: new Date().toISOString()
      });
      showToast("Discount added successfully!");
      target.percentage.value = '';
      target.endDate.value = '';
    } catch (err) {
      console.error("Failed to add discount:", err);
      showToast("Error adding discount.");
    }
  };

  const handleToggleDiscount = async (discount: any) => {
    try {
      await updateDoc(doc(db, 'discounts', discount.id), {
        isActive: !discount.isActive
      });
      showToast(`Discount ${!discount.isActive ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      console.error("Failed to toggle discount:", err);
    }
  };

  const handleDeleteDiscount = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'discounts', id));
      showToast("Discount deleted.");
    } catch (err) {
      console.error("Failed to delete discount:", err);
    }
  };

  const handleDeleteSite = async () => {
    if (!deletingSite) return;
    setIsDeleting(true);
    try {
      // 1. Delete associated RSVPs from Firestore
      const rsvpSnap = await getDocs(query(collection(db, 'rsvps'), where('weddingId', '==', deletingSite.id)));
      if (!rsvpSnap.empty) {
        await Promise.all(rsvpSnap.docs.map(d => deleteDoc(d.ref)));
      }

      // 2. Delete Settings Extensions in parallel
      await Promise.all([
        deleteDoc(doc(db, 'settings', `media_${deletingSite.id}`)),
        deleteDoc(doc(db, 'settings', `guests_${deletingSite.id}`))
      ]);

      // 3. Delete Main Settings document in Firestore
      await deleteDoc(doc(db, 'settings', deletingSite.id));

      // 4. Finally delete the main wedding document
      await deleteDoc(doc(db, 'weddings', deletingSite.id));
      showToast(`Registry for ${deletingSite.coupleNames} and all associated data have been permanently deleted.`);
      setDeletingSite(null);
    } catch (err: any) {
      console.error("Failed to delete wedding registry:", err);
      handleFirestoreError(err, OperationType.WRITE, `weddings/${deletingSite.id}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleHardDeleteUser = async (targetUid: string) => {
    setIsDeletingUser(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const response = await fetch('/api/admin/delete-user', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ targetUid })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to delete user');
      }

      showToast(`User ${targetUid} and all records deleted permanently.`);
      setUserToDelete(null);
    } catch (err: any) {
      console.error("Hard delete error:", err);
      alert(`Critical Deletion Error: ${err.message}`);
    } finally {
      setIsDeletingUser(false);
    }
  };

  const handleApprovePurchase = async (purchase: any) => {
    try {
      // 1. Get current user profile
      const userRef = doc(db, 'users', purchase.userId);
      const userSnap = await getDoc(userRef);
      
      if (userSnap.exists()) {
        const userData = userSnap.data();
        const updateData: any = {};
        
        if (purchase.type === 'payment') {
          // If product purchase, upgrade role, planId, and maxPax
          if (purchase.plan) {
            updateData.role = purchase.plan;
            updateData.planId = purchase.plan;
            updateData.maxPax = purchase.plan === 'standard' ? 100 : (purchase.plan === 'premium' ? 5000 : 30);
          }
        } else {
          // If extra website purchase, increase limit
          const currentMax = userData.maxWebsites || (userData.role === 'premium' ? 5 : 1);
          updateData.maxWebsites = currentMax + 1;
        }

        await updateDoc(userRef, updateData);
      } else {
        // Just in case user profile doesn't exist, create it
        const userPlan = purchase.type === 'payment' ? purchase.plan : 'free';
        await setDoc(userRef, {
          uid: purchase.userId,
          email: purchase.userEmail,
          role: userPlan,
          planId: userPlan,
          maxPax: userPlan === 'standard' ? 100 : (userPlan === 'premium' ? 5000 : 30),
          maxWebsites: purchase.type === 'payment' ? 1 : 2,
          createdAt: new Date().toISOString()
        }, { merge: true });
      }

      // 3. Mark purchase as approved
      await updateDoc(doc(db, purchase.type === 'payment' ? 'payments' : 'website_purchases', purchase.id), {
        status: 'approved'
      });

      showToast(`Purchase approved. User role/limit updated.`);
    } catch (err) {
      console.error("Failed to approve purchase:", err);
      alert("Failed to approve purchase.");
    }
  };

  const handleRejectPurchase = async (purchase: any) => {
    try {
      const collectionName = purchase.type === 'payment' ? 'payments' : 'website_purchases';
      await updateDoc(doc(db, collectionName, purchase.id), {
        status: 'rejected'
      });
      showToast(`Purchase request rejected.`);
    } catch (err) {
      console.error("Failed to reject purchase:", err);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      navigate('/');
    } catch (err) {
      console.error("Error signing out:", err);
    }
  };

  // Helper to render the amount in Order Fulfillment with proper original and discounted prices
  const renderOrderAmount = (item: any) => {
    let originalPrice = 750;
    let tierDisc = 0;
    
    if (item.type === 'payment') {
      const plan = item.plan || 'standard';
      originalPrice = pricingTiers?.[plan]?.price || (plan === 'standard' ? 800 : 1800);
      tierDisc = Number(pricingTiers?.[plan]?.discount) ?? 60;
    } else {
      originalPrice = weddingPrice ?? 750;
    }

    // Get promo discount percentage
    let promoDiscPercent = 0;
    if (item.promoCode) {
      if (promotions?.code && item.promoCode.toUpperCase().trim() === promotions.code.toUpperCase().trim()) {
        promoDiscPercent = Number(promotions.discount) || 0;
      } else {
        // Fallback or default promo discount
        promoDiscPercent = 30; // common default promo code discount in application
      }
    }

    // If item.amount is already the discounted amount (less than originalPrice), we use it.
    // If item.amount is equal to originalPrice or undefined, but there is a discount, we compute the discounted price.
    let discountedPrice = item.amount ?? originalPrice;
    
    const hasDiscount = tierDisc > 0 || promoDiscPercent > 0;
    
    if (hasDiscount && (item.amount === undefined || item.amount === originalPrice || item.amount === 750)) {
      discountedPrice = Math.max(0, Math.round(originalPrice * (1 - tierDisc / 100) * (1 - promoDiscPercent / 100)));
    }

    // If the saved amount is actually already smaller than original price, that's definitely a discount
    const isShowingDiscount = hasDiscount || (item.amount !== undefined && item.amount < originalPrice);

    return (
      <div className="flex flex-col">
        {isShowingDiscount ? (
          <>
            <div className="font-mono font-bold text-[#1A1715] flex items-center gap-1.5 flex-wrap tabular-nums">
              <span className="text-emerald-700 font-bold">₱{discountedPrice}</span>
              <span className="text-[11px] text-[#524C44]/75 font-normal line-through">₱{originalPrice}</span>
            </div>
            {item.promoCode && (
              <span className="inline-block mt-1 self-start px-1.5 py-0.5 text-[10px] bg-emerald-50 text-emerald-700 font-mono font-semibold uppercase tracking-wider rounded-sm border border-emerald-200">
                {item.promoCode.toUpperCase()}
              </span>
            )}
          </>
        ) : (
          <div className="font-mono font-bold text-[#1A1715] tabular-nums">
            ₱{discountedPrice}
          </div>
        )}
      </div>
    );
  };

  const getSiteCreationMonth = (site: WeddingSite): string => {
    if (!site.createdAt) return 'Unknown';
    try {
      let date: Date;
      if (site.createdAt.toDate && typeof site.createdAt.toDate === 'function') {
        date = site.createdAt.toDate();
      } else if (site.createdAt.seconds) {
        date = new Date(site.createdAt.seconds * 1000);
      } else {
        date = new Date(site.createdAt);
      }
      return date.toLocaleString('default', { month: 'short', year: 'numeric' });
    } catch (e) {
      return 'Unknown';
    }
  };

  const handlePricingTierChange = (tier: string, field: 'price' | 'discount', value: number) => {
    setPricingTiers((prev: any) => ({
      ...prev,
      [tier]: {
        ...prev[tier],
        [field]: value
      }
    }));
  };

  const handlePromotionChange = (field: 'code' | 'discount' | 'expiry', value: any) => {
    setPromotions((prev: any) => ({
      ...prev,
      [field]: value
    }));
  };

  const handleDeletePurchase = async () => {
    if (!purchaseToDelete) return;
    try {
      const collectionName = purchaseToDelete.type === 'payment' ? 'payments' : 'website_purchases';
      await deleteDoc(doc(db, collectionName, purchaseToDelete.id));
      showToast(`Order record deleted.`);
      setPurchaseToDelete(null);
    } catch (err) {
      console.error("Failed to delete order:", err);
      showToast("Error deleting order record.");
    }
  };

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    try {
      await setDoc(doc(db, 'globals', 'app_config'), {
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
        globalMediaLibrary: globalMediaLibraryText.split('\n').map(u => u.trim()).filter(u => u !== ''),
        pricingTiers: {
          basic: { price: Number(pricingTiers.basic?.price ?? 0), discount: Number(pricingTiers.basic?.discount ?? 0) },
          standard: { price: Number(pricingTiers.standard?.price ?? 750), discount: Number(pricingTiers.standard?.discount ?? 60) },
          premium: { price: Number(pricingTiers.premium?.price ?? 1299), discount: Number(pricingTiers.premium?.discount ?? 0) }
        },
        validUntil,
        promotions: {
          code: promotions.code || 'FREECODE',
          discount: Number(promotions.discount ?? 100),
          expiry: promotions.expiry || new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().split('T')[0]
        }
      }, { merge: true });
      showToast("Configuration successfully updated on server!");
    } catch (err) {
      console.error("Failed to save globals:", err);
      showToast("Failed to save changes, please verify console reports.");
    }
  };

  if (authValidating) {
    return (
      <div className="h-screen flex flex-col gap-4 items-center justify-center text-xs uppercase tracking-[0.2em] text-[#524C44] bg-[#F8F6F1] editorial-grid-bg">
        <Loader2 className="w-8 h-8 animate-spin text-[#C55221]" />
        <span className="font-semibold text-[#1A1715] font-mono">Verifying Credentials...</span>
      </div>
    );
  }

  // Define these variables before using them in the derived states
  const allRegisteredAndDerivedUsers = users;
  const activeWebsites = websites.filter(site => 
    site.ownerId !== 'system_template' && 
    !site.id?.toLowerCase().includes('template') &&
    site.id !== 'preview-template-1' &&
    site.isTemplate !== true &&
    site.role !== 'template'
  );
  const totalSites = activeWebsites.length;
  const publishedSites = activeWebsites.filter(w => w.isPublished).length;
  const templateStats = {
      template1: activeWebsites.filter(w => w.templateId === 'template-1').length,
      custom: activeWebsites.filter(w => w.templateId === 'custom').length
  };

  // Derived state for filtering
  const filteredUsers = users.filter(u => {
    if (u.role === 'superadmin' || SUPERADMIN_UIDS.includes(u.uid)) {
      return false;
    }
    const safeSearch = (searchQuery || '').toLowerCase();
    if (!safeSearch) return true;
    
    return (
      (u.email || '').toLowerCase().includes(safeSearch) || 
      (u.displayName || '').toLowerCase().includes(safeSearch) ||
      (u.uid || '').toLowerCase().includes(safeSearch)
    );
  });

  const handleExportUsersCsv = () => {
    const headers = ['UID', 'Name', 'Email', 'Role', 'Status', 'Max Websites', 'Max Guests', 'Created At'];
    const rows = filteredUsers.map((usr) => [
      usr.uid,
      (usr.displayName || 'Unnamed User').replace(/"/g, '""'),
      (usr.email || '').replace(/"/g, '""'),
      usr.role || 'free',
      usr.status || 'active',
      String(getUserMaxWebsites(usr, plans)),
      String(getUserMaxPax(usr, plans)),
      usr.createdAt ? new Date(usr.createdAt).toISOString() : ''
    ]);
    const csvContent = [headers, ...rows]
      .map(row => row.map(cell => `"${cell}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `invitado-users-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredUsers.length} user record(s) to CSV.`);
  };

  const filteredWebsites = websites.filter(site => {
    const matchesUser = !selectedUserFilter || site.ownerId === selectedUserFilter.uid;
    const matchesSearch = site.coupleNames?.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         site.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         site.slug?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'published' ? site.isPublished : !site.isPublished);
    return matchesUser && matchesSearch && matchesStatus;
  });

  if (!isSuperAdminState) {
    return (
      <div className="h-screen flex flex-col items-center justify-center p-10 text-center gap-6 bg-[#1A1715] editorial-grid-bg-dark text-[#F8F6F1]">
        <div className="w-14 h-14 rounded-sm bg-[#C55221]/15 border border-[#C55221]/40 flex items-center justify-center text-[#C55221]">
          <AlertTriangle className="w-7 h-7" />
        </div>
        <h1 className="font-display-impeccable text-3xl md:text-4xl font-bold text-[#F8F6F1] tracking-tight">Access Restricted</h1>
        <p className="text-[#D6D0C4] max-w-sm text-sm leading-relaxed">
          You lack authorized back-office permissions. Logging in with a verified superadmin account is required.
        </p>
        <div className="flex gap-3">
          <button 
            onClick={() => navigate('/dashboard')}
            className="bg-[#26221F] text-[#F8F6F1] border border-[#D6D0C4]/25 px-6 py-2.5 text-xs font-semibold uppercase tracking-wider rounded-sm hover:bg-[#332E2A] transition cursor-pointer"
          >
            Dashboard
          </button>
          <button 
            onClick={handleLogout}
            className="bg-[#C55221] text-white px-6 py-2.5 text-xs font-semibold uppercase tracking-wider rounded-sm hover:bg-[#9F3E16] transition cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="h-screen flex flex-col gap-4 items-center justify-center text-xs uppercase tracking-[0.2em] text-[#524C44] bg-[#F8F6F1] editorial-grid-bg">
        <Loader2 className="w-8 h-8 animate-spin text-[#C55221]" />
        <span className="font-semibold text-[#1A1715] font-mono">Loading Back-Office Workspace...</span>
      </div>
    );
  }

  // User Segment Counts
  const freeUsersCount = allRegisteredAndDerivedUsers.filter(u => u.role === 'free' || !u.role).length;
  const standardUsersCount = allRegisteredAndDerivedUsers.filter(u => u.role === 'standard').length;
  const premiumUsersCount = allRegisteredAndDerivedUsers.filter(u => u.role === 'premium').length;

  const topNavTitleMap: Record<typeof activeViewTab, string> = {
    templates: 'Admin Dashboard',
    sites: 'Registry Sites',
    users: 'User Accounts',
    plans: 'Plans & Limits',
    purchases: 'Order Fulfillment',
    settings: 'System Config',
    promos: 'Pricing & Promos',
  };

  return (
    <div className="flex min-h-screen bg-[#F8F6F1] text-[#1A1715] font-sans">
      {/* Toast Notification */}
      <AnimatePresence>
        {successToast && (
          <motion.div 
            initial={{ opacity: 0, y: -16, x: 16 }}
            animate={{ opacity: 1, y: 0, x: 0 }}
            exit={{ opacity: 0, y: -16, x: 16 }}
            className="fixed top-6 right-6 bg-[#1A1715] text-[#F8F6F1] border border-[#D6D0C4]/25 px-5 py-3.5 rounded-sm shadow-2xl z-[250] flex items-center gap-3 max-w-md"
          >
            <span className="w-5 h-5 rounded-sm bg-[#C55221] text-white flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs tracking-tight font-semibold">{successToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <AdminSidebar 
        activeTab={activeViewTab} 
        setActiveTab={setActiveViewTab} 
        onLogout={handleLogout} 
        pendingPurchasesCount={websitePurchases.filter(p => p.status === 'pending').length}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col bg-[#F8F6F1] min-w-0">
        {/* Top Navigation */}
        <AdminTopNav 
          userEmail={user?.email} 
          searchQuery={searchQuery} 
          setSearchQuery={setSearchQuery}
          title={topNavTitleMap[activeViewTab]}
          websites={websites}
          users={users}
          purchases={[...websitePurchases, ...payments]}
          onOpenMobile={() => setMobileNavOpen(true)}
        />

        <main className="p-6 md:p-8 lg:p-10 space-y-10 max-w-7xl w-full mx-auto">
          {/* Dashboard Overview Section (Only visible on Admin Dashboard tab) */}
          {activeViewTab === 'templates' && (
            <section className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D6D0C4] pb-6">
                <div>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C55221] block mb-1.5">
                    Platform Overview
                  </span>
                  <h1 className="text-3xl md:text-4xl font-bold text-[#1A1715] font-display-impeccable tracking-tight">Admin Dashboard</h1>
                  <p className="text-sm text-[#524C44] mt-1">Real-time platform metrics, license segments, and recent registrations.</p>
                </div>
              </div>

              <AdminStatsOverview 
                totalUsers={allRegisteredAndDerivedUsers.length}
                freeUsers={freeUsersCount}
                standardUsers={standardUsersCount}
                premiumUsers={premiumUsersCount}
                totalWebsites={totalSites}
                livePublished={publishedSites}
                templateStats={templateStats}
              />
              
              <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-[#D6D0C4] bg-[#EFECE5] flex items-center justify-between gap-4">
                  <h3 className="font-display-impeccable text-base font-bold text-[#1A1715]">Latest User Registrations</h3>
                  <button
                    onClick={() => setActiveViewTab('users')}
                    className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#C55221] hover:text-[#9F3E16] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    View All Accounts →
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-[#D6D0C4] bg-[#F8F6F1]">
                        <th className="px-6 py-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Account</th>
                        <th className="px-6 py-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Joined</th>
                        <th className="px-6 py-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Status</th>
                        <th className="px-6 py-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44] text-right">Tier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D6D0C4]">
                      {[...users]
                        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
                        .slice(0, 5)
                        .map(u => (
                          <tr key={u.uid} className="hover:bg-[#F8F6F1] transition-colors">
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-sm bg-[#EFECE5] border border-[#D6D0C4] flex items-center justify-center text-[#1A1715] font-mono font-bold text-xs shrink-0">
                                  {u.displayName?.charAt(0).toUpperCase() || u.email?.charAt(0).toUpperCase() || 'U'}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-[#1A1715] truncate">{u.displayName || u.email}</p>
                                  <p className="text-[11px] text-[#524C44] font-mono truncate">{u.uid}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4 font-mono text-xs text-[#524C44] tabular-nums whitespace-nowrap">
                              {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : 'N/A'}
                            </td>
                            <td className="px-6 py-4">
                              <span className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${u.status === 'suspended' ? 'text-red-700' : 'text-emerald-700'}`}>
                                {u.status || 'active'}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <span className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${u.role === 'premium' ? 'text-[#C55221]' : 'text-[#1A1715]'}`}>
                                {u.role || 'free'}
                              </span>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* User Management Tab */}
          {activeViewTab === 'users' && (
            <section className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D6D0C4] pb-6">
                <div>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C55221] block mb-1.5">
                    Account Administration
                  </span>
                  <h1 className="text-3xl md:text-4xl font-bold text-[#1A1715] font-display-impeccable tracking-tight">User Accounts</h1>
                  <p className="text-sm text-[#524C44] mt-1">Manage member tiers, site quotas, guest capacities, and account access.</p>
                </div>
                <Button
                  variant="outline"
                  onClick={handleExportUsersCsv}
                  className="rounded-sm border-[#D6D0C4] bg-[#FFFEFB] hover:bg-[#EFECE5] text-[#1A1715] font-semibold text-xs px-4 py-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Export CSV
                </Button>
              </div>

              <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-[#D6D0C4] bg-[#EFECE5] flex items-center justify-between">
                  <h2 className="font-display-impeccable text-base font-bold text-[#1A1715]">
                    User Registry <span className="font-mono text-xs text-[#524C44] font-normal ml-2 tabular-nums">({filteredUsers.length})</span>
                  </h2>
                </div>
                 <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-[#F8F6F1] border-b border-[#D6D0C4]">
                        <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Account</th>
                        <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Created</th>
                        <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">License Tier</th>
                        <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Status</th>
                        <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Sites Quota</th>
                        <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Guest Limit</th>
                        <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44] text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D6D0C4]">
                      {filteredUsers.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-6 py-12 text-center text-sm text-[#524C44]">
                            {users.length === 0 ? 'No non-admin users found in the registry.' : 'No users match your search.'}
                          </td>
                        </tr>
                      ) : (
                        filteredUsers.map((usr) => {
                          const userSitesCount = websites.filter(w => w.ownerId === usr.uid && w.id !== 'preview-template-1' && w.ownerId !== 'system_template').length;
                          const userSitesLimit = getUserMaxWebsites(usr, plans);
                          const userGuestLimit = getUserMaxPax(usr, plans);
                          const userRsvpsCount = rsvps.filter(r => websites.some(w => w.id === r.weddingId && w.ownerId === usr.uid && w.ownerId !== 'system_template')).length;

                          return (
                            <tr key={usr.uid} className="hover:bg-[#F8F6F1] transition-colors group">
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-3">
                                  <div className="w-9 h-9 rounded-sm bg-[#EFECE5] border border-[#D6D0C4] flex items-center justify-center text-[#1A1715] font-mono font-bold text-xs shrink-0">
                                    {usr.displayName?.charAt(0).toUpperCase() || usr.email?.charAt(0).toUpperCase() || 'U'}
                                  </div>
                                  <div className="flex flex-col min-w-0">
                                    <span className="text-sm font-semibold text-[#1A1715] leading-snug truncate">{usr.displayName || 'Unnamed User'}</span>
                                    <span className="text-xs text-[#524C44] truncate">{usr.email}</span>
                                  </div>
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <span className="font-mono text-xs text-[#524C44] tabular-nums whitespace-nowrap">
                                  {usr.createdAt ? new Date(usr.createdAt).toLocaleDateString() : 'N/A'}
                                </span>
                              </td>
                              <td className="px-6 py-4">
                                <button
                                  onClick={() => handleToggleUserRole(usr.uid, usr.role || 'free')}
                                  className={`px-2.5 py-1 rounded-sm font-mono text-[10px] font-semibold uppercase tracking-wider border transition-colors cursor-pointer whitespace-nowrap ${
                                    usr.role === 'premium'
                                      ? 'bg-[#C55221] text-white border-[#C55221]'
                                      : usr.role === 'standard'
                                      ? 'bg-[#EFECE5] text-[#1A1715] border-[#D6D0C4] hover:border-[#C55221]'
                                      : 'bg-[#FFFEFB] text-[#524C44] border-[#D6D0C4] hover:text-[#1A1715]'
                                  }`}
                                  title="Click to cycle role (Free -> Standard -> Premium)"
                                >
                                  {usr.role || 'free'}
                                </button>
                              </td>
                              <td className="px-6 py-4">
                                <button
                                  onClick={() => handleToggleUserStatus(usr.uid, usr.status)}
                                  className="inline-flex items-center gap-2 hover:bg-[#EFECE5] px-2.5 py-1 rounded-sm border border-transparent hover:border-[#D6D0C4] transition-colors text-left cursor-pointer"
                                  title="Click to toggle account suspension"
                                >
                                  <span className={`font-mono text-[11px] font-semibold uppercase tracking-wider ${usr.status === 'suspended' ? 'text-red-700' : 'text-emerald-700'}`}>
                                    {usr.status || 'active'}
                                  </span>
                                </button>
                              </td>
                              <td className="px-6 py-4">
                                {editingMaxWebsitesUserId === usr.uid ? (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min="1"
                                      max="50"
                                      value={editingMaxWebsitesValue}
                                      onChange={(e) => setEditingMaxWebsitesValue(parseInt(e.target.value) || 1)}
                                      className="w-16 px-2 py-1 text-xs border border-[#D6D0C4] rounded-sm bg-[#F8F6F1] font-mono font-semibold text-[#1A1715] focus:outline-none focus:border-[#C55221] tabular-nums"
                                    />
                                    <button
                                      onClick={() => {
                                        handleSaveMaxWebsites(usr.uid, editingMaxWebsitesValue);
                                        setEditingMaxWebsitesUserId(null);
                                      }}
                                      className="p-1.5 bg-emerald-50 text-emerald-700 rounded-sm hover:bg-emerald-100 border border-emerald-200 cursor-pointer"
                                      title="Save"
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                    <button
                                      onClick={() => setEditingMaxWebsitesUserId(null)}
                                      className="p-1.5 bg-[#EFECE5] text-[#524C44] rounded-sm hover:text-[#1A1715] border border-[#D6D0C4] cursor-pointer"
                                      title="Cancel"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <div className="flex flex-col gap-1">
                                      <span className="font-mono text-xs font-semibold text-[#1A1715] tabular-nums">
                                        {userSitesCount} / {userSitesLimit} Sites
                                      </span>
                                      <div className="w-20 h-1.5 bg-[#EFECE5] border border-[#D6D0C4] rounded-sm overflow-hidden">
                                        <div
                                          className="h-full bg-[#C55221] transition-all"
                                          style={{ width: `${Math.min(100, (userSitesCount / userSitesLimit) * 100)}%` }}
                                        />
                                      </div>
                                      {userSitesCount >= userSitesLimit && (
                                        <span className="font-mono text-[10px] text-red-700 font-semibold">Limit Reached</span>
                                      )}
                                    </div>
                                    <button
                                      onClick={() => {
                                        setEditingMaxWebsitesUserId(usr.uid);
                                        setEditingMaxWebsitesValue(userSitesLimit);
                                      }}
                                      className="p-1.5 hover:bg-[#EFECE5] text-[#524C44] hover:text-[#1A1715] rounded-sm transition-colors cursor-pointer"
                                      title="Edit Websites Limit"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </td>
                              <td className="px-6 py-4">
                                {editingPaxUserId === usr.uid ? (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min="1"
                                      max="10000"
                                      value={editingPaxValue}
                                      onChange={(e) => setEditingPaxValue(parseInt(e.target.value) || 30)}
                                      className="w-18 px-2 py-1 text-xs border border-[#D6D0C4] rounded-sm bg-[#F8F6F1] font-mono font-semibold text-[#1A1715] focus:outline-none focus:border-[#C55221] tabular-nums"
                                    />
                                    <button
                                      onClick={() => {
                                        handleSaveMaxPax(usr.uid, editingPaxValue);
                                        setEditingPaxUserId(null);
                                      }}
                                      className="p-1.5 bg-emerald-50 text-emerald-700 rounded-sm hover:bg-emerald-100 border border-emerald-200 cursor-pointer"
                                      title="Save"
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                    <button
                                      onClick={() => setEditingPaxUserId(null)}
                                      className="p-1.5 bg-[#EFECE5] text-[#524C44] rounded-sm hover:text-[#1A1715] border border-[#D6D0C4] cursor-pointer"
                                      title="Cancel"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <div className="flex flex-col">
                                      <span className="font-mono text-xs font-semibold text-[#1A1715] tabular-nums">
                                        {userGuestLimit === 5000 ? 'Unlimited' : `${userGuestLimit.toLocaleString()} Guests`}
                                      </span>
                                      <span className="font-mono text-[10px] text-[#524C44] mt-0.5 tabular-nums">
                                        {userRsvpsCount} RSVP{userRsvpsCount === 1 ? '' : 's'} used
                                      </span>
                                      {userRsvpsCount >= userGuestLimit && (
                                        <span className="font-mono text-[10px] text-red-700 font-semibold mt-0.5">Limit Reached</span>
                                      )}
                                    </div>
                                    <button
                                      onClick={() => {
                                        setEditingPaxUserId(usr.uid);
                                        setEditingPaxValue(userGuestLimit);
                                      }}
                                      className="p-1.5 hover:bg-[#EFECE5] text-[#524C44] hover:text-[#1A1715] rounded-sm transition-colors cursor-pointer"
                                      title="Edit Capacity Limit"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </td>
                              <td className="px-6 py-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    onClick={() => {
                                      setSelectedUserFilter(usr);
                                      setSitesSubTab('active');
                                      setActiveViewTab('sites');
                                    }}
                                    className="p-2 text-[#524C44] hover:text-[#1A1715] hover:bg-[#EFECE5] rounded-sm transition-colors cursor-pointer"
                                    title="View User Projects"
                                  >
                                    <ExternalLink className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => setUserToDelete(usr)}
                                    className="p-2 text-[#524C44] hover:text-red-700 hover:bg-red-50 rounded-sm transition-colors cursor-pointer"
                                    title="Delete User Permanently"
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
            </section>
          )}

          {/* Website Management Tab */}
          {activeViewTab === 'sites' && (
            <div className="space-y-8">
              <div className="border-b border-[#D6D0C4] pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C55221] block mb-1.5">
                    Portal Directory
                  </span>
                  <h1 className="text-3xl md:text-4xl font-bold text-[#1A1715] font-display-impeccable tracking-tight">Registry Sites</h1>
                  <p className="text-sm text-[#524C44] mt-1">Configure user-created active wedding registries or platform templates.</p>

                  {selectedUserFilter && (
                    <div className="mt-4 inline-flex items-center gap-3 px-3.5 py-2 bg-[#EFECE5] border border-[#D6D0C4] rounded-sm text-xs">
                      <span className="text-[#524C44]">
                        Filtering by <span className="font-semibold text-[#1A1715]">{selectedUserFilter.displayName || selectedUserFilter.email}</span>
                      </span>
                      <button
                        onClick={() => setSelectedUserFilter(null)}
                        className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#C55221] hover:text-[#9F3E16] cursor-pointer"
                      >
                        Clear ×
                      </button>
                    </div>
                  )}

                  {/* Internal Sub-tabs */}
                  <div className="flex items-center gap-1 mt-5 bg-[#EFECE5] border border-[#D6D0C4] p-1 rounded-sm w-fit">
                    <button
                      onClick={() => setSitesSubTab('active')}
                      className={`px-4 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                        sitesSubTab === 'active'
                          ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                          : 'text-[#524C44] hover:text-[#1A1715]'
                      }`}
                    >
                      Active Registries (
                      {
                        filteredWebsites.filter(site =>
                          site.ownerId !== 'system_template' &&
                          !site.id.toLowerCase().includes('template') &&
                          site.id !== 'preview-template-1' &&
                          !site.id.toLowerCase().includes('sammitch') &&
                          site.isTemplate !== true &&
                          site.role !== 'template'
                        ).length
                      }
                      )
                    </button>
                    <button
                      onClick={() => setSitesSubTab('templates')}
                      className={`px-4 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                        sitesSubTab === 'templates'
                          ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                          : 'text-[#524C44] hover:text-[#1A1715]'
                      }`}
                    >
                      System Templates (
                      {
                        (() => {
                          const baseTemplates = websites.filter(site =>
                            (site.ownerId === 'system_template' ||
                              site.id.toLowerCase().includes('template') ||
                              site.id === 'preview-template-1' ||
                              site.id.toLowerCase().includes('sammitch') ||
                              site.isTemplate === true ||
                              site.role === 'template') && site.id !== 'template-1'
                          );
                          const templatesToShow = baseTemplates.filter((v, i, a) => a.findIndex(t => t.id === v.id) === i);
                          if (!templatesToShow.some(w => w.id === 'preview-template-1')) {
                            templatesToShow.push({
                              id: 'preview-template-1',
                              coupleNames: 'Essential Modern Demo',
                              slug: 'preview-template-1',
                              weddingDate: '2026-10-15',
                              templateId: 'template-1',
                              ownerId: 'system_template',
                              heroImage: editorialWeddingHero,
                              isPublished: true,
                              createdAt: { seconds: 1779912000 } as any
                            });
                          }
                          return templatesToShow.length;
                        })()
                      }
                      )
                    </button>
                  </div>
                </div>

                {/* Grid & List Toggles */}
                <div className="flex items-center gap-1 bg-[#EFECE5] p-1 rounded-sm border border-[#D6D0C4] h-fit w-fit shrink-0">
                  <button
                    onClick={() => setViewMode('grid')}
                    className={`p-2 rounded-sm transition-colors cursor-pointer ${viewMode === 'grid' ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs' : 'text-[#524C44] hover:text-[#1A1715]'}`}
                    title="Grid View"
                  >
                    <Grid className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setViewMode('list')}
                    className={`p-2 rounded-sm transition-colors cursor-pointer ${viewMode === 'list' ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs' : 'text-[#524C44] hover:text-[#1A1715]'}`}
                    title="List View"
                  >
                    <List className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {(() => {
                const sitesToRender = sitesSubTab === 'active'
                  ? filteredWebsites.filter(site =>
                      site.ownerId !== 'system_template' &&
                      !site.id.toLowerCase().includes('template') &&
                      site.id !== 'preview-template-1' &&
                      !site.id.toLowerCase().includes('sammitch') &&
                      site.isTemplate !== true &&
                      site.role !== 'template'
                    )
                  : (() => {
                      const baseTemplates = websites.filter(site =>
                        (site.ownerId === 'system_template' ||
                          site.id.toLowerCase().includes('template') ||
                          site.id === 'preview-template-1' ||
                          site.id.toLowerCase().includes('sammitch') ||
                          site.isTemplate === true ||
                          site.role === 'template') && site.id !== 'template-1'
                      );
                      const templatesToShow = baseTemplates.filter((v, i, a) => a.findIndex(t => t.id === v.id) === i);
                      if (!templatesToShow.some(w => w.id === 'preview-template-1')) {
                        templatesToShow.push({
                          id: 'preview-template-1',
                          coupleNames: 'Essential Modern Demo',
                          slug: 'preview-template-1',
                          weddingDate: '2026-10-15',
                          templateId: 'template-1',
                          ownerId: 'system_template',
                          heroImage: editorialWeddingHero,
                          isPublished: true,
                          createdAt: { seconds: 1779912000 } as any
                        });
                      }
                      return templatesToShow;
                    })();

                if (sitesToRender.length === 0) {
                  return (
                    <div className="text-center py-20 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm flex flex-col items-center justify-center gap-3">
                      <div className="w-11 h-11 bg-[#EFECE5] border border-[#D6D0C4] rounded-sm flex items-center justify-center text-[#C55221]">
                        <Globe className="w-5 h-5" />
                      </div>
                      <h3 className="font-display-impeccable text-[#1A1715] font-bold text-lg">
                        {sitesSubTab === 'active' ? 'No Matching Registries' : 'No System Templates'}
                      </h3>
                      <p className="text-[#524C44] text-sm max-w-sm">
                        {sitesSubTab === 'active'
                          ? 'Try resetting filters or searching another wedding query.'
                          : 'No pre-defined sample templates found in the system database.'}
                      </p>
                    </div>
                  );
                }

                if (viewMode === 'grid') {
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {sitesToRender.map((site) => {
                        const ownerProfile = users.find((u: any) => u.uid === site.ownerId);
                        const resolvedMaxPax = ownerProfile
                          ? getUserMaxPax(ownerProfile, plans)
                          : (site.maxPax ?? 30);
                        return (
                          <WeddingCard
                            key={site.id}
                            site={site}
                            rsvps={rsvps}
                            users={users}
                            plans={plans}
                            featuredSiteId={featuredSiteId}
                            featuredSiteIds={featuredSiteIds}
                            onFeature={handleSetFeatured}
                            onPublish={handleTogglePublish}
                            onDelete={setDeletingSite}
                            onTemplateChange={handleToggleTemplate}
                            onDuplicate={handleInitiateDuplicate}
                            navigate={navigate}
                            resolvedMaxPax={resolvedMaxPax}
                          />
                        );
                      })}
                    </div>
                  );
                }

                return (
                  <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="bg-[#EFECE5] border-b border-[#D6D0C4]">
                            <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">
                              {sitesSubTab === 'active' ? 'Registry Portal' : 'Template / Preset'}
                            </th>
                            <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Wedding Date</th>
                            <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Design Theme</th>
                            <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Usage & RSVPs</th>
                            <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Owner ID</th>
                            <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44] text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D6D0C4]">
                          {sitesToRender.map((site) => {
                            const siteRsvps = (rsvps || []).filter((r: any) => r.weddingId === site.id);
                            const totalRsvps = siteRsvps.length;
                            const attendingRsvps = siteRsvps.filter((r: any) =>
                              r.status === 'yes' || r.attending === true || r.status === 'attending' || r.status === 'confirmed' || r.attendance === 'yes'
                            ).length;
                            const ownerProfile = (users || []).find((u: any) => u.uid === site.ownerId);
                            const maxPax = ownerProfile ? getUserMaxPax(ownerProfile, plans) : (site.maxPax ?? 30);
                            const isFeatured = featuredSiteIds.includes(site.id);

                            return (
                              <tr key={site.id} className="hover:bg-[#F8F6F1] transition-colors group">
                                <td className="px-6 py-4">
                                  <div className="flex items-center gap-3">
                                    <ThumbnailImageSync site={site} />
                                    <div className="flex flex-col min-w-0 max-w-[220px]">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-sm font-semibold text-[#1A1715] truncate">{site.coupleNames || 'Untitled Wedding'}</span>
                                        {isFeatured && <Star className="w-3.5 h-3.5 text-[#CC8800] fill-[#CC8800] shrink-0" />}
                                      </div>
                                      <span className="font-mono text-[11px] text-[#524C44] truncate">/site/{site.slug || site.id}</span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-6 py-4">
                                  <span className="font-mono text-xs text-[#1A1715] flex items-center gap-1.5 tabular-nums whitespace-nowrap">
                                    <Calendar className="w-3.5 h-3.5 text-[#524C44]" />
                                    {site.weddingDate || '2026-10-15'}
                                  </span>
                                </td>
                                <td className="px-6 py-4">
                                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#524C44]">
                                    {site.templateId === 'custom' ? 'Custom Canvas' : 'Essential Modern'}
                                  </span>
                                </td>
                                <td className="px-6 py-4">
                                  <div className="flex flex-col font-mono tabular-nums">
                                    <span className="text-xs font-semibold text-[#1A1715]">{totalRsvps} RSVPs ({attendingRsvps} Yes)</span>
                                    <span className="text-[11px] text-[#524C44]">{maxPax} Guest Limit</span>
                                  </div>
                                </td>
                                <td className="px-6 py-4 font-mono text-[11px] text-[#524C44] max-w-[130px] truncate select-all">
                                  {site.ownerId || 'system_template'}
                                </td>
                                <td className="px-6 py-4 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="rounded-sm border-[#D6D0C4] bg-[#FFFEFB] hover:bg-[#EFECE5] h-8 px-2.5 text-[#1A1715] cursor-pointer"
                                      onClick={() => navigate(`/site/${site.id === 'preview-template-1' ? 'johnlucy/home' : (site.id.startsWith('preview-') ? site.id : (site.slug || site.id))}`)}
                                      title="Visit Live"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="rounded-sm border-[#D6D0C4] bg-[#FFFEFB] hover:bg-[#EFECE5] h-8 px-2.5 text-[#C55221] cursor-pointer"
                                      onClick={() => navigate(`/admin/${site.id}`)}
                                      title="Manage Portal"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </Button>
                                    {(site.id === 'preview-template-1' || site.ownerId === 'system_template' || site.isTemplate || site.id?.includes('template')) && (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="rounded-sm border-[#D6D0C4] bg-[#EFECE5] hover:bg-[#D6D0C4]/50 h-8 px-2.5 text-[#1A1715] cursor-pointer"
                                        onClick={() => handleInitiateDuplicate(site)}
                                        title="Duplicate Template"
                                      >
                                        <Sparkles className="w-3.5 h-3.5 text-[#C55221]" />
                                      </Button>
                                    )}
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className={`rounded-sm h-8 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer ${
                                        site.isPublished ? 'border-[#D6D0C4] text-[#524C44] bg-[#FFFEFB]' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      }`}
                                      onClick={() => handleTogglePublish(site.id, site.isPublished)}
                                      title={site.isPublished ? "Set as Draft" : "Publish Portal"}
                                    >
                                      {site.isPublished ? 'Draft' : 'Publish'}
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className={`rounded-sm h-8 px-2.5 cursor-pointer ${
                                        isFeatured ? 'bg-[#CC8800]/15 text-[#8A5800] border-[#CC8800]/40' : 'border-[#D6D0C4] text-[#524C44] bg-[#FFFEFB]'
                                      }`}
                                      onClick={() => handleSetFeatured(site.id)}
                                      title={isFeatured ? "Unfeature" : "Feature"}
                                    >
                                      <Star className={`w-3.5 h-3.5 ${isFeatured ? 'fill-[#CC8800] text-[#CC8800]' : ''}`} />
                                    </Button>
                                    <Button
                                      variant="destructive"
                                      size="sm"
                                      className="rounded-sm h-8 px-2.5 bg-red-700 hover:bg-red-800 text-white cursor-pointer"
                                      onClick={() => setDeletingSite(site)}
                                      title="Delete Registry"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Order Fulfillment Tab */}
          {activeViewTab === 'purchases' && (
            <div className="space-y-8">
              <div className="border-b border-[#D6D0C4] pb-6">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C55221] block mb-1.5">
                  Billing & Verification
                </span>
                <h1 className="text-3xl md:text-4xl font-bold text-[#1A1715] font-display-impeccable tracking-tight">Order Fulfillment</h1>
                <p className="text-sm text-[#524C44] mt-1">Accept, review, and authorize licensing and website slot payment requests.</p>
              </div>

              <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-[#D6D0C4] bg-[#EFECE5] flex items-center justify-between">
                  <h2 className="font-display-impeccable text-base font-bold text-[#1A1715]">Pending & Completed Orders</h2>
                  <span className="font-mono text-xs text-[#524C44] tabular-nums">
                    {[...websitePurchases, ...payments].length} total
                  </span>
                </div>
                <div className="overflow-x-auto">
                  {purchasesLoading ? (
                    <div className="p-12 text-center">
                      <Loader2 className="w-8 h-8 animate-spin mx-auto text-[#C55221]" />
                    </div>
                  ) : [...websitePurchases, ...payments].length === 0 ? (
                    <div className="p-12 text-center text-sm text-[#524C44]">
                      No order transactions found.
                    </div>
                  ) : (
                    <table className="w-full text-left">
                      <thead>
                        <tr className="bg-[#F8F6F1] border-b border-[#D6D0C4]">
                          <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">User / Email</th>
                          <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Description</th>
                          <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Amount</th>
                          <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Ref Code</th>
                          <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44] text-center">Receipt</th>
                          <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44] text-center">Status</th>
                          <th className="px-6 py-3.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44] text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6D0C4] text-xs">
                        {[...websitePurchases, ...payments]
                          .sort((a, b) => {
                            const dateA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
                            const dateB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
                            return dateB - dateA;
                          })
                          .map((item) => {
                            const isPending = item.status === 'pending';
                            const receiptUrl = item.screenshotUrl || item.gcashScreenshot || item.paymentScreenshot || item.proofOfPayment || item.paymentProofUrl;

                            return (
                              <tr key={item.id} className="hover:bg-[#F8F6F1] transition-colors">
                                <td className="px-6 py-4">
                                  <div className="flex flex-col">
                                    <span className="font-semibold text-[#1A1715]">{item.userEmail || item.userName || 'system_user'}</span>
                                    <span className="text-[11px] text-[#524C44] font-mono">{item.userId || 'No UID'}</span>
                                  </div>
                                </td>
                                <td className="px-6 py-4">
                                  <span className="font-semibold text-[#1A1715]">
                                    {item.type === 'payment' ? `Upgrade Plan: ${item.plan?.toUpperCase()}` : 'Additional Wedding Website Slot'}
                                  </span>
                                </td>
                                <td className="px-6 py-4">
                                  {renderOrderAmount(item)}
                                </td>
                                <td className="px-6 py-4 font-mono text-xs text-[#524C44] tabular-nums">
                                  {item.refNo || item.referenceCode || item.referenceNo || 'No Reference'}
                                </td>
                                <td className="px-6 py-4 text-center">
                                  {receiptUrl ? (
                                    <button
                                      onClick={() => setReceiptToPreview(receiptUrl)}
                                      className="inline-flex items-center gap-1 text-[#C55221] hover:text-[#9F3E16] hover:underline font-mono font-semibold uppercase tracking-wider text-[10px] cursor-pointer"
                                    >
                                      View Receipt <ExternalLink className="w-3 h-3" />
                                    </button>
                                  ) : (
                                    <span className="text-[#524C44] font-mono text-[10px] uppercase tracking-wider">None</span>
                                  )}
                                </td>
                                <td className="px-6 py-4 text-center">
                                  <span className={`inline-block px-2 py-0.5 rounded-sm font-mono text-[10px] font-semibold uppercase tracking-wider border ${
                                    item.status === 'approved' || item.status === 'success'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : item.status === 'pending'
                                      ? 'bg-[#CC8800]/15 text-[#8A5800] border-[#CC8800]/30'
                                      : 'bg-red-50 text-red-700 border-red-200'
                                  }`}>
                                    {item.status || 'pending'}
                                  </span>
                                </td>
                                <td className="px-6 py-4 text-right">
                                  <div className="flex justify-end gap-1.5 items-center">
                                    {isPending ? (
                                      <>
                                        <Button
                                          size="sm"
                                          onClick={() => handleApprovePurchase(item)}
                                          className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-[10px] uppercase tracking-wider h-8 px-3 rounded-sm cursor-pointer"
                                        >
                                          Approve
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => handleRejectPurchase(item)}
                                          className="text-red-700 border-[#D6D0C4] bg-[#FFFEFB] hover:bg-red-50 font-semibold text-[10px] uppercase tracking-wider h-8 px-3 rounded-sm cursor-pointer"
                                        >
                                          Reject
                                        </Button>
                                      </>
                                    ) : (
                                      <span className="text-[#524C44] font-mono uppercase tracking-wider text-[10px] mr-1">Resolved</span>
                                    )}
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setPurchaseToDelete(item)}
                                      className="text-[#524C44] hover:text-red-700 hover:bg-red-50 h-8 w-8 p-0 rounded-sm flex items-center justify-center transition-colors cursor-pointer"
                                      title="Delete Order"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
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

          {/* System Config Tab */}
          {activeViewTab === 'settings' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D6D0C4] pb-6">
                <div>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C55221] block mb-1.5">
                    Platform Preferences
                  </span>
                  <h1 className="text-3xl md:text-4xl font-bold text-[#1A1715] font-display-impeccable tracking-tight">System Configuration</h1>
                  <p className="text-sm text-[#524C44] mt-1">Configure global GCash payment credentials and Cloudinary upload settings.</p>
                </div>
                <Button
                  onClick={() => handleSaveSettings()}
                  className="bg-[#C55221] hover:bg-[#9F3E16] text-white font-semibold text-xs uppercase tracking-wider px-5 py-2.5 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Check className="w-4 h-4 mr-1.5" /> Save Configuration
                </Button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* GCash settings */}
                <Card className="border-[#D6D0C4] bg-[#FFFEFB] rounded-sm overflow-hidden shadow-none">
                  <CardHeader className="bg-[#EFECE5] border-b border-[#D6D0C4] p-6">
                    <CardTitle className="font-display-impeccable text-base font-bold text-[#1A1715]">GCash QR & Account Settings</CardTitle>
                    <p className="text-xs text-[#524C44] mt-1 leading-relaxed">
                      Configure the GCash payment credentials and QR code shown to users when upgrading or buying additional website slots.
                    </p>
                  </CardHeader>
                  <CardContent className="p-6 space-y-5">
                    <div className="space-y-2">
                      <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">GCash Account Holder Name</Label>
                      <Input
                        placeholder="Rodel Lacaba"
                        value={gcashAccountName}
                        onChange={(e) => setGcashAccountName(e.target.value)}
                        className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] text-[#1A1715] font-medium"
                      />
                      <span className="text-xs text-[#524C44] block">Shown in the Account Holder section of the direct GCash payment modal.</span>
                    </div>

                    <div className="space-y-2">
                      <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">GCash QR Code Image URL</Label>
                      <Input
                        placeholder="https://example.com/qr.png"
                        value={gcashQrUrl}
                        onChange={(e) => setGcashQrUrl(e.target.value)}
                        className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] text-[#1A1715] font-mono text-xs"
                      />
                      <span className="text-xs text-[#524C44] block">Paste a public image URL or upload a new QR image below.</span>
                    </div>

                    <div className="space-y-3 pt-1">
                      <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Upload New QR Code Image</Label>
                      <ImageUploadInput
                        label="GCash QR Screenshot"
                        value={gcashQrUrl}
                        onChange={(url) => setGcashQrUrl(url)}
                        onMediaLibraryUpdate={addToMediaLibrary}
                      />
                      {gcashQrUrl && (
                        <div className="mt-4 p-4 bg-[#EFECE5] rounded-sm border border-[#D6D0C4] flex flex-col items-center">
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44] mb-2">Preview</span>
                          <img src={gcashQrUrl} referrerPolicy="no-referrer" alt="GCash QR Preview" className="h-48 object-contain rounded-sm border border-[#D6D0C4] bg-white" />
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Developer Settings */}
                <Card className="border-[#D6D0C4] bg-[#FFFEFB] rounded-sm overflow-hidden shadow-none h-fit">
                  <CardHeader className="bg-[#EFECE5] border-b border-[#D6D0C4] p-6">
                    <CardTitle className="font-display-impeccable text-base font-bold text-[#1A1715]">Global Media Credentials</CardTitle>
                    <p className="text-xs text-[#524C44] mt-1">Credentials used across all wedding portals for media uploads.</p>
                  </CardHeader>
                  <CardContent className="p-6 grid grid-cols-1 gap-5">
                    <div className="space-y-2">
                      <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Cloudinary Cloud Name</Label>
                      <Input
                        placeholder="dgonynapn"
                        value={cloudinaryCloudName}
                        onChange={(e) => setCloudinaryCloudName(e.target.value)}
                        className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] text-[#1A1715] font-mono text-sm"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Cloudinary Upload Preset</Label>
                      <Input
                        placeholder="rl_presetupload"
                        value={cloudinaryUploadPreset}
                        onChange={(e) => setCloudinaryUploadPreset(e.target.value)}
                        className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] text-[#1A1715] font-mono text-sm"
                      />
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* Promotions / Promo Audit Tab */}
          {activeViewTab === 'promos' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D6D0C4] pb-6">
                <div>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C55221] block mb-1.5">
                    Monetization & Campaigns
                  </span>
                  <h1 className="text-3xl md:text-4xl font-bold text-[#1A1715] font-display-impeccable tracking-tight">Pricing & Promos</h1>
                  <p className="text-sm text-[#524C44] mt-1">Configure promotional codes, guest limit packs, website slot pricing, and tier discounts.</p>
                </div>
                <Button
                  onClick={() => handleSaveSettings()}
                  className="bg-[#C55221] hover:bg-[#9F3E16] text-white font-semibold text-xs uppercase tracking-wider px-5 py-2.5 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Check className="w-4 h-4 mr-1.5" /> Save Configuration
                </Button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Active promotion credentials card */}
                <Card className="border-[#D6D0C4] bg-[#FFFEFB] rounded-sm overflow-hidden shadow-none col-span-1 h-fit">
                  <CardHeader className="bg-[#EFECE5] border-b border-[#D6D0C4] p-6">
                    <CardTitle className="font-display-impeccable text-base font-bold text-[#1A1715]">Active Promo Configuration</CardTitle>
                  </CardHeader>
                  <CardContent className="p-6 space-y-4">
                    <div className="space-y-1.5">
                      <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Promo Code</Label>
                      <Input
                        value={promotions?.code || ''}
                        onChange={(e) => handlePromotionChange('code', e.target.value.toUpperCase())}
                        placeholder="FREECODE"
                        className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono font-bold text-[#1A1715] uppercase"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Discount %</Label>
                      <Input
                        type="number"
                        value={promotions?.discount ?? 100}
                        onChange={(e) => handlePromotionChange('discount', Number(e.target.value))}
                        className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono font-bold text-[#1A1715] tabular-nums"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">Expires</Label>
                      <Input
                        type="date"
                        value={promotions?.expiry || ''}
                        onChange={(e) => handlePromotionChange('expiry', e.target.value)}
                        className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono text-sm text-[#1A1715]"
                      />
                    </div>
                  </CardContent>
                </Card>

                {/* Pricing settings */}
                <Card className="border-[#D6D0C4] bg-[#FFFEFB] rounded-sm overflow-hidden shadow-none col-span-1 lg:col-span-2">
                  <CardHeader className="bg-[#EFECE5] border-b border-[#D6D0C4] p-6">
                    <CardTitle className="font-display-impeccable text-base font-bold text-[#1A1715]">Dynamic Pricing</CardTitle>
                    <p className="text-xs text-[#524C44] mt-0.5">Set rates for extra website slots, guest add-ons, tier pricing, and validity.</p>
                  </CardHeader>
                  <CardContent className="p-6 space-y-6">
                    <div className="space-y-4">
                      <h3 className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C55221]">Guest Limit Add-On Pricing</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44]">+10 Guests (PHP)</Label>
                          <Input type="number" value={price10Guests} onChange={(e) => setPrice10Guests(Number(e.target.value))} className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono font-semibold tabular-nums" />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44]">+20 Guests (PHP)</Label>
                          <Input type="number" value={price20Guests} onChange={(e) => setPrice20Guests(Number(e.target.value))} className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono font-semibold tabular-nums" />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44]">+50 Guests (PHP)</Label>
                          <Input type="number" value={price50Guests} onChange={(e) => setPrice50Guests(Number(e.target.value))} className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono font-semibold tabular-nums" />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44]">+100 Guests (PHP)</Label>
                          <Input type="number" value={price100Guests} onChange={(e) => setPrice100Guests(Number(e.target.value))} className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono font-semibold tabular-nums" />
                        </div>
                      </div>
                    </div>

                    <Separator className="bg-[#D6D0C4]" />

                    <div className="space-y-1.5">
                      <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44]">Additional Website Slot Price (PHP)</Label>
                      <Input type="number" value={weddingPrice} onChange={(e) => setWeddingPrice(Number(e.target.value))} className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono font-semibold tabular-nums" />
                    </div>

                    <Separator className="bg-[#D6D0C4]" />

                    <div className="space-y-4">
                      <h3 className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C55221]">Pricing Tiers & Promotion Valid Until</h3>
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-3 items-center bg-[#EFECE5] px-3 py-2.5 text-xs font-mono rounded-sm border border-[#D6D0C4] tabular-nums">
                          <span className="font-semibold text-[#1A1715]">Basic</span>
                          <span className="text-[#524C44]">₱0 PHP</span>
                          <span className="text-[#524C44]">0% Discount</span>
                        </div>
                        <div className="grid grid-cols-3 gap-3 items-center bg-[#F8F6F1] px-3 py-2 text-xs rounded-sm border border-[#D6D0C4]">
                          <span className="font-mono font-semibold text-[#1A1715]">Standard</span>
                          <Input type="number" value={pricingTiers.standard?.price ?? 750} onChange={(e) => handlePricingTierChange('standard', 'price', Number(e.target.value))} className="rounded-sm h-8 px-2 border-[#D6D0C4] bg-[#FFFEFB] font-mono font-semibold tabular-nums" />
                          <Input type="number" value={pricingTiers.standard?.discount ?? 60} onChange={(e) => handlePricingTierChange('standard', 'discount', Number(e.target.value))} className="rounded-sm h-8 px-2 border-[#D6D0C4] bg-[#FFFEFB] font-mono font-semibold tabular-nums" />
                        </div>
                        <div className="grid grid-cols-3 gap-3 items-center bg-[#F8F6F1] px-3 py-2 text-xs rounded-sm border border-[#D6D0C4]">
                          <span className="font-mono font-semibold text-[#1A1715]">Premium</span>
                          <Input type="number" value={pricingTiers.premium?.price ?? 1299} onChange={(e) => handlePricingTierChange('premium', 'price', Number(e.target.value))} className="rounded-sm h-8 px-2 border-[#D6D0C4] bg-[#FFFEFB] font-mono font-semibold tabular-nums" />
                          <Input type="number" value={pricingTiers.premium?.discount ?? 0} onChange={(e) => handlePricingTierChange('premium', 'discount', Number(e.target.value))} className="rounded-sm h-8 px-2 border-[#D6D0C4] bg-[#FFFEFB] font-mono font-semibold tabular-nums" />
                        </div>
                      </div>
                      <div className="space-y-1.5 pt-2">
                        <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44]">Valid Until</Label>
                        <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono text-sm text-[#1A1715]" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {activeViewTab === 'plans' && (
            <div className="space-y-8 text-[#1A1715]">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D6D0C4] pb-6">
                <div>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C55221] block mb-1.5">
                    Quota Governance
                  </span>
                  <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-[#1A1715] font-display-impeccable">Plans & Limits</h1>
                  <p className="text-sm text-[#524C44] mt-1">Manage core subscription plans, configure guest thresholds, and monitor tier distribution.</p>
                </div>
                <Button
                  onClick={runMigration}
                  disabled={isMigrating}
                  className="bg-[#C55221] hover:bg-[#9F3E16] text-white font-semibold text-xs uppercase tracking-wider px-5 py-2.5 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isMigrating ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-4 h-4 mr-1.5" />
                  )}
                  Migrate Default Plans
                </Button>
              </div>

              {/* Statistics Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                <div className="border border-[#D6D0C4] rounded-sm p-6 bg-[#FFFEFB]">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#524C44] block">Total Plans</span>
                  <span className="font-display-impeccable text-3xl font-bold mt-1.5 text-[#1A1715] block tabular-nums">{plans.length}</span>
                  <span className="text-xs text-[#524C44] mt-1 block">Configured in database</span>
                </div>
                <div className="border border-[#D6D0C4] rounded-sm p-6 bg-[#FFFEFB]">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#524C44] block">Standard Users</span>
                  <span className="font-display-impeccable text-3xl font-bold mt-1.5 text-[#1A1715] block tabular-nums">
                    {users.filter(u => u.planId === 'standard' || (u.role === 'standard' && !u.planId)).length}
                  </span>
                  <span className="font-mono text-xs text-emerald-700 font-semibold mt-1 block tabular-nums">
                    {((users.filter(u => u.planId === 'standard' || (u.role === 'standard' && !u.planId)).length / Math.max(1, users.length)) * 100).toFixed(0)}% of user base
                  </span>
                </div>
                <div className="border border-[#D6D0C4] rounded-sm p-6 bg-[#FFFEFB]">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#524C44] block">Premium Users</span>
                  <span className="font-display-impeccable text-3xl font-bold mt-1.5 text-[#1A1715] block tabular-nums">
                    {users.filter(u => u.planId === 'premium' || (u.role === 'premium' && !u.planId)).length}
                  </span>
                  <span className="font-mono text-xs text-[#C55221] font-semibold mt-1 block tabular-nums">
                    {((users.filter(u => u.planId === 'premium' || (u.role === 'premium' && !u.planId)).length / Math.max(1, users.length)) * 100).toFixed(0)}% of user base
                  </span>
                </div>
                <div className="border border-[#D6D0C4] rounded-sm p-6 bg-[#FFFEFB]">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#524C44] block">Free Tier Users</span>
                  <span className="font-display-impeccable text-3xl font-bold mt-1.5 text-[#1A1715] block tabular-nums">
                    {users.filter(u => u.planId === 'free' || (u.role === 'free' && !u.planId) || (!u.planId && !u.role)).length}
                  </span>
                  <span className="text-xs text-[#524C44] mt-1 block">Default capacity assignment</span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Create Plan Card */}
                <Card className="border-[#D6D0C4] bg-[#FFFEFB] rounded-sm overflow-hidden shadow-none col-span-1 h-fit">
                  <CardHeader className="bg-[#EFECE5] border-b border-[#D6D0C4] p-6">
                    <CardTitle className="font-display-impeccable text-base font-bold text-[#1A1715]">Add Custom Plan</CardTitle>
                  </CardHeader>
                  <CardContent className="p-6">
                    <form onSubmit={handleCreatePlan} className="space-y-4">
                      <div className="space-y-1.5">
                        <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44]">Plan ID / Key</Label>
                        <Input
                          placeholder="e.g. standard_plus"
                          value={newPlanId}
                          onChange={(e) => setNewPlanId(e.target.value)}
                          required
                          className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44]">Plan Display Name</Label>
                        <Input
                          placeholder="e.g. Standard Plus Plan"
                          value={newPlanName}
                          onChange={(e) => setNewPlanName(e.target.value)}
                          required
                          className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1]"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44]">Max RSVPs / Capacity (Pax)</Label>
                        <Input
                          type="number"
                          placeholder="e.g. 250"
                          value={newPlanMaxPax}
                          onChange={(e) => setNewPlanMaxPax(Number(e.target.value) || 0)}
                          required
                          className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44]">Max Websites Allowed</Label>
                        <Input
                          type="number"
                          placeholder="e.g. 2"
                          value={newPlanMaxWebsites}
                          onChange={(e) => setNewPlanMaxWebsites(Number(e.target.value) || 0)}
                          required
                          className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono tabular-nums"
                        />
                      </div>
                      <Button type="submit" className="w-full bg-[#C55221] hover:bg-[#9F3E16] text-white font-semibold text-xs uppercase tracking-wider rounded-sm py-2.5 mt-2 cursor-pointer">
                        Create Plan
                      </Button>
                    </form>
                  </CardContent>
                </Card>

                {/* Plans List Card */}
                <Card className="border-[#D6D0C4] bg-[#FFFEFB] rounded-sm overflow-hidden shadow-none col-span-1 lg:col-span-2">
                  <CardHeader className="bg-[#EFECE5] border-b border-[#D6D0C4] p-6">
                    <CardTitle className="font-display-impeccable text-base font-bold text-[#1A1715]">Active Database Plans</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="bg-[#F8F6F1] border-b border-[#D6D0C4] font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">
                            <th className="p-4">Plan Key</th>
                            <th className="p-4">Display Name</th>
                            <th className="p-4 text-center">RSVP Capacity</th>
                            <th className="p-4 text-center">Websites</th>
                            <th className="p-4 text-center">Assigned</th>
                            <th className="p-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D6D0C4] text-xs">
                          {plans.map((pl) => {
                            const isEditing = editingPlanId === pl.id;
                            const usersWithThisPlan = users.filter(u => u.planId === pl.id).length;

                            return (
                              <tr key={pl.id} className="hover:bg-[#F8F6F1] transition-colors">
                                <td className="p-4">
                                  <span className="font-mono bg-[#EFECE5] border border-[#D6D0C4] text-[#1A1715] px-2 py-0.5 rounded-sm text-[11px] font-semibold">
                                    {pl.id}
                                  </span>
                                </td>
                                <td className="p-4">
                                  {isEditing ? (
                                    <Input
                                      value={editingPlanName}
                                      onChange={(e) => setEditingPlanName(e.target.value)}
                                      className="rounded-sm h-8 px-2 border-[#D6D0C4] bg-[#F8F6F1]"
                                    />
                                  ) : (
                                    <span className="font-semibold text-[#1A1715]">{pl.name}</span>
                                  )}
                                </td>
                                <td className="p-4 text-center font-mono tabular-nums">
                                  {isEditing ? (
                                    <Input
                                      type="number"
                                      value={editingPlanMaxPax}
                                      onChange={(e) => setEditingPlanMaxPax(Number(e.target.value) || 0)}
                                      className="rounded-sm h-8 px-2 border-[#D6D0C4] bg-[#F8F6F1] w-20 mx-auto tabular-nums"
                                    />
                                  ) : (
                                    <span className="font-semibold text-[#1A1715]">
                                      {pl.maxPax?.toLocaleString()} Guests
                                    </span>
                                  )}
                                </td>
                                <td className="p-4 text-center font-mono tabular-nums text-[#1A1715] font-semibold">
                                  {isEditing ? (
                                    <Input
                                      type="number"
                                      value={editingPlanMaxWebsites}
                                      onChange={(e) => setEditingPlanMaxWebsites(Number(e.target.value) || 0)}
                                      className="rounded-sm h-8 px-2 border-[#D6D0C4] bg-[#F8F6F1] w-16 mx-auto tabular-nums"
                                    />
                                  ) : (
                                    <span>{pl.maxWebsites ?? 1} Sites</span>
                                  )}
                                </td>
                                <td className="p-4 text-center font-mono tabular-nums">
                                  <span className="text-xs text-[#524C44] font-semibold">
                                    {usersWithThisPlan} Users
                                  </span>
                                </td>
                                <td className="p-4 text-right">
                                  {isEditing ? (
                                    <div className="flex justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={handleUpdatePlan}
                                        className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider bg-emerald-50 text-emerald-700 rounded-sm border border-emerald-200 hover:bg-emerald-100 transition cursor-pointer"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingPlanId(null)}
                                        className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider bg-[#EFECE5] text-[#524C44] rounded-sm border border-[#D6D0C4] hover:text-[#1A1715] transition cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex justify-end gap-1">
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => {
                                          setEditingPlanId(pl.id);
                                          setEditingPlanName(pl.name);
                                          setEditingPlanMaxPax(pl.maxPax ?? 100);
                                          setEditingPlanMaxWebsites(pl.maxWebsites ?? 1);
                                        }}
                                        className="text-[10px] uppercase tracking-wider h-8 rounded-sm font-semibold text-[#1A1715] hover:bg-[#EFECE5] cursor-pointer"
                                      >
                                        Edit
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleDeletePlan(pl.id)}
                                        className="text-red-700 hover:text-red-800 hover:bg-red-50 text-[10px] uppercase tracking-wider h-8 rounded-sm font-semibold cursor-pointer"
                                        disabled={pl.id === 'free' || pl.id === 'standard' || pl.id === 'premium'}
                                      >
                                        Delete
                                      </Button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

        </main>
      </div>

      {/* Confirmation Modals */}
      <DeleteUserModal 
        isOpen={!!userToDelete}
        onClose={() => setUserToDelete(null)}
        userToDelete={userToDelete ? { uid: userToDelete.uid, email: userToDelete.email!, displayName: userToDelete.displayName } : null}
        onConfirm={handleHardDeleteUser}
      />

      {/* Duplicate Template Modal */}
      <AnimatePresence>
        {duplicateModalOpen && duplicatingSite && (
          <div className="fixed inset-0 bg-[#1A1715]/50 backdrop-blur-xs z-[200] flex items-center justify-center p-6">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="bg-[#FFFEFB] rounded-sm border border-[#D6D0C4] shadow-2xl max-w-lg w-full p-8"
            >
              <div className="flex flex-col space-y-6">
                <div className="flex items-center justify-between border-b border-[#D6D0C4] pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-sm bg-[#EFECE5] border border-[#D6D0C4] flex items-center justify-center text-[#C55221] shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-display-impeccable text-xl font-bold text-[#1A1715] tracking-tight">Duplicate System Template</h2>
                      <p className="text-xs text-[#524C44] mt-0.5">
                        Cloning from <span className="font-semibold text-[#1A1715]">{duplicatingSite.coupleNames}</span>
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => { setDuplicateModalOpen(false); setDuplicatingSite(null); }}
                    className="p-1.5 rounded-sm hover:bg-[#EFECE5] text-[#524C44] hover:text-[#1A1715] transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleDuplicateTemplate} className="space-y-4">
                  <div>
                    <Label htmlFor="coupleNames" className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">
                      Couple Names (Display Title)
                    </Label>
                    <Input
                      id="coupleNames"
                      value={newTemplateNames}
                      onChange={(e) => setNewTemplateNames(e.target.value)}
                      placeholder="e.g. Juliet & Romeo"
                      required
                      className="mt-1.5 rounded-sm border-[#D6D0C4] bg-[#F8F6F1] h-11"
                    />
                  </div>

                  <div>
                    <Label htmlFor="slug" className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">
                      URL Slug / Identifier
                    </Label>
                    <div className="relative mt-1.5 rounded-sm">
                      <span className="absolute inset-y-0 left-0 flex items-center pl-3 font-mono text-xs font-semibold text-[#524C44] pointer-events-none select-none">
                        /site/
                      </span>
                      <Input
                        id="slug"
                        value={newTemplateSlug}
                        onChange={(e) => setNewTemplateSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, '-'))}
                        placeholder="preview-template-x"
                        required
                        className="rounded-sm border-[#D6D0C4] bg-[#F8F6F1] font-mono h-11 pl-14"
                      />
                    </div>
                    <p className="text-xs text-[#524C44] mt-1.5">
                      Must be unique. Used as both the Firestore document ID and public route slug.
                    </p>
                  </div>

                  <div className="flex gap-3 pt-4">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1 rounded-sm border-[#D6D0C4] bg-[#FFFEFB] hover:bg-[#EFECE5] py-5 font-semibold uppercase tracking-wider text-xs cursor-pointer"
                      onClick={() => { setDuplicateModalOpen(false); setDuplicatingSite(null); }}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={isDuplicating}
                      className="flex-1 rounded-sm py-5 font-semibold uppercase tracking-wider text-xs bg-[#C55221] hover:bg-[#9F3E16] text-white flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isDuplicating ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Duplicating...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          Duplicate Template
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Site Modal */}
      <AnimatePresence>
        {deletingSite && (
          <div className="fixed inset-0 bg-[#1A1715]/50 backdrop-blur-xs z-[200] flex items-center justify-center p-6">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="bg-[#FFFEFB] rounded-sm border border-[#D6D0C4] shadow-2xl max-w-md w-full p-8"
            >
              <div className="flex flex-col items-center text-center space-y-4">
                <div className="w-14 h-14 bg-red-50 border border-red-200 rounded-sm flex items-center justify-center text-red-700">
                  <Trash2 className="w-7 h-7" />
                </div>
                <h2 className="font-display-impeccable text-2xl font-bold text-[#1A1715] tracking-tight">Delete Project?</h2>
                <p className="text-[#524C44] text-sm leading-relaxed">
                  You are about to permanently remove the wedding registry for <span className="font-semibold text-[#1A1715]">{deletingSite.coupleNames}</span> and all associated RSVPs.
                </p>

                <div className="flex gap-3 w-full pt-2">
                  <Button
                    variant="outline"
                    className="flex-1 rounded-sm border-[#D6D0C4] bg-[#FFFEFB] hover:bg-[#EFECE5] py-5 font-semibold uppercase tracking-wider text-xs cursor-pointer"
                    onClick={() => setDeletingSite(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1 rounded-sm py-5 font-semibold uppercase tracking-wider text-xs bg-red-700 hover:bg-red-800 text-white cursor-pointer"
                    onClick={handleDeleteSite}
                  >
                    Confirm Delete
                  </Button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {/* Delete Purchase Record Modal */}
        {purchaseToDelete && (
          <div className="fixed inset-0 bg-[#1A1715]/50 backdrop-blur-xs z-[200] flex items-center justify-center p-6">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="bg-[#FFFEFB] rounded-sm border border-[#D6D0C4] shadow-2xl max-w-md w-full p-8"
            >
              <div className="flex flex-col items-center text-center space-y-4">
                <div className="w-14 h-14 bg-red-50 border border-red-200 rounded-sm flex items-center justify-center text-red-700">
                  <Trash2 className="w-7 h-7" />
                </div>

                <div className="space-y-2">
                  <h2 className="font-display-impeccable text-2xl font-bold text-[#1A1715] tracking-tight">Delete Order Record?</h2>
                  <p className="text-sm text-[#524C44] leading-relaxed">
                    Permanently delete the order record for <span className="font-semibold text-[#1A1715]">{purchaseToDelete.userEmail}</span>? This action cannot be reversed.
                  </p>
                </div>

                <div className="grid grid-cols-2 w-full gap-3 pt-2">
                  <Button
                    variant="outline"
                    className="rounded-sm py-5 font-semibold uppercase tracking-wider text-xs border-[#D6D0C4] bg-[#FFFEFB] text-[#1A1715] hover:bg-[#EFECE5] cursor-pointer"
                    onClick={() => setPurchaseToDelete(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    className="rounded-sm py-5 font-semibold uppercase tracking-wider text-xs bg-red-700 hover:bg-red-800 text-white cursor-pointer"
                    onClick={handleDeletePurchase}
                  >
                    Confirm Delete
                  </Button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {/* Receipt Preview Modal */}
        {receiptToPreview && (
          <div className="fixed inset-0 bg-[#1A1715]/90 backdrop-blur-sm z-[300] flex items-center justify-center p-4 md:p-10">
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="relative max-w-4xl w-full h-[85vh] flex flex-col gap-4"
            >
              <div className="flex items-center justify-between text-[#F8F6F1]">
                <span className="font-mono text-xs uppercase tracking-[0.18em] text-[#D6D0C4]">Payment Receipt Attachment</span>
                <div className="flex items-center gap-3">
                  <a
                    href={receiptToPreview}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-[#26221F] border border-[#D6D0C4]/25 text-[#F8F6F1] px-4 py-2 rounded-sm text-xs font-semibold hover:bg-[#C55221] hover:border-[#C55221] transition-colors flex items-center gap-2"
                  >
                    Open Original <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    onClick={() => setReceiptToPreview(null)}
                    className="p-2 rounded-sm bg-[#26221F] border border-[#D6D0C4]/25 text-[#F8F6F1] hover:bg-[#C55221] hover:border-[#C55221] transition-colors cursor-pointer"
                    aria-label="Close receipt preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 rounded-sm overflow-hidden bg-[#12100E] border border-[#D6D0C4]/20 flex items-center justify-center p-4">
                <img
                  src={receiptToPreview}
                  referrerPolicy="no-referrer"
                  alt="Payment Receipt"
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

function ThumbnailImageSync({ site }: { site: any }) {
  const [syncedThumbnail, setSyncedThumbnail] = React.useState<string | null>(site.heroImage || site.coverImage || null);
  const [isSyncing, setIsSyncing] = React.useState(false);

  React.useEffect(() => {
    if (syncedThumbnail || isSyncing) return;
    const isTemplate = (site.ownerId === 'system_template' || site.id?.toLowerCase().includes('template') || site.isTemplate === true || site.role === 'template');
    if (isTemplate) return;

    const syncMetadata = async () => {
      setIsSyncing(true);
      try {
        const settingsSnap = await getDoc(doc(db, 'settings', site.id));
        if (settingsSnap.exists()) {
          const s = settingsSnap.data();
          let hero = s.heroImage || s.homeSection?.image;

          if (!hero && s.customPages?.length > 0) {
            const homePage = s.customPages.find((p: any) => p.isHome) || s.customPages[0];
            if (homePage?.customSections) {
              for (const sec of homePage.customSections) {
                if (sec.image) { hero = sec.image; break; }
                if (sec.blocks) {
                  for (const b of sec.blocks) {
                    if (b.type === 'image' && b.images?.[0]) { hero = b.images[0]; break; }
                    if ((b.type === 'gallery' || b.type === 'carousel') && b.images?.[0]) { hero = b.images[0]; break; }
                  }
                }
                if (hero) break;
              }
            }
          }

          if (hero) {
            setSyncedThumbnail(hero);
          }
        }
      } catch (e) {
      } finally {
        setIsSyncing(false);
      }
    };
    syncMetadata();
  }, [site.id, syncedThumbnail]);

  const resolvedThumbnail = syncedThumbnail || (
    (site.ownerId === 'system_template' ||
     site.id?.toLowerCase().includes('template') ||
     site.isTemplate === true ||
     site.role === 'template')
      ? (site.templateId === 'custom' || site.id?.toLowerCase().includes('custom')
          ? '/custom-canvas-thumbnail.png'
          : editorialWeddingHero)
      : null
  );

  return (
    <div className="w-10 h-10 rounded-sm bg-[#EFECE5] overflow-hidden shrink-0 border border-[#D6D0C4] relative">
      {resolvedThumbnail ? (
        <img src={resolvedThumbnail} referrerPolicy="no-referrer" alt={site.coupleNames || 'Wedding site'} className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-[#524C44]">
          <Heart className="w-4 h-4 text-[#C55221]" />
        </div>
      )}
      {isSyncing && (
        <div className="absolute inset-0 bg-[#F8F6F1]/60 flex items-center justify-center">
          <div className="w-3 h-3 border-2 border-[#C55221] border-t-transparent rounded-full animate-spin" />
        </div>
      )}
    </div>
  );
}

function WeddingCard({
  site,
  rsvps,
  users,
  plans,
  featuredSiteId,
  featuredSiteIds = [],
  onFeature,
  onPublish,
  onDelete,
  onTemplateChange,
  onDuplicate,
  navigate,
  resolvedMaxPax,
}: any) {
  const isFeatured = featuredSiteIds.includes(site.id);
  const siteRsvps = (rsvps || []).filter((r: any) => r.weddingId === site.id);
  const totalRsvps = siteRsvps.length;
  const attendingRsvps = siteRsvps.filter((r: any) =>
    r.status === 'yes' || r.attending === true || r.status === 'attending' || r.status === 'confirmed' || r.attendance === 'yes'
  ).length;

  const maxPax = resolvedMaxPax ?? site.maxPax ?? 30;

  const [menuOpen, setMenuOpen] = React.useState(false);
  const [syncedThumbnail, setSyncedThumbnail] = React.useState<string | null>(site.heroImage || site.coverImage || null);
  const [isSyncing, setIsSyncing] = React.useState(false);

  React.useEffect(() => {
    if (syncedThumbnail || isSyncing) return;
    const isTemplate = (site.ownerId === 'system_template' || site.id?.toLowerCase().includes('template') || site.isTemplate === true || site.role === 'template');
    if (isTemplate) return;

    const syncMetadata = async () => {
      setIsSyncing(true);
      try {
        const settingsSnap = await getDoc(doc(db, 'settings', site.id));
        if (settingsSnap.exists()) {
          const s = settingsSnap.data();
          let hero = s.heroImage || s.homeSection?.image;

          if (!hero && s.customPages?.length > 0) {
            const homePage = s.customPages.find((p: any) => p.isHome) || s.customPages[0];
            if (homePage?.customSections) {
              for (const sec of homePage.customSections) {
                if (sec.image) { hero = sec.image; break; }
                if (sec.blocks) {
                  for (const b of sec.blocks) {
                    if (b.type === 'image' && b.images?.[0]) { hero = b.images[0]; break; }
                    if ((b.type === 'gallery' || b.type === 'carousel') && b.images?.[0]) { hero = b.images[0]; break; }
                  }
                }
                if (hero) break;
              }
            }
          }

          if (hero) {
            setSyncedThumbnail(hero);
          }
        }
      } catch (e) {
        console.warn("Failed to sync hero image:", e);
      } finally {
        setIsSyncing(false);
      }
    };
    syncMetadata();
  }, [site.id, syncedThumbnail]);

  const resolvedThumbnail = syncedThumbnail || (
    (site.ownerId === 'system_template' ||
     site.id?.toLowerCase().includes('template') ||
     site.isTemplate === true ||
     site.role === 'template')
      ? (site.templateId === 'custom' || site.id?.toLowerCase().includes('custom')
          ? '/custom-canvas-thumbnail.png'
          : editorialWeddingHero)
      : null
  );

  return (
    <Card className={`bg-[#FFFEFB] border-[#D6D0C4] hover:border-[#C55221] shadow-none transition-colors duration-200 rounded-sm group/card !overflow-visible ${
      isFeatured ? 'ring-1 ring-[#CC8800] border-[#CC8800]' : ''
    }`}>
      <div className="h-44 bg-[#EFECE5] relative overflow-hidden group/thumb rounded-t-sm border-b border-[#D6D0C4]">
        {resolvedThumbnail ? (
          <img
            src={resolvedThumbnail}
            referrerPolicy="no-referrer"
            alt={site.coupleNames || 'Wedding site preview'}
            className="w-full h-full object-cover group-hover/thumb:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-[#EFECE5]">
            <Heart className="w-10 h-10 text-[#C55221]/50" />
          </div>
        )}

        <div className="absolute inset-0 bg-[#1A1715]/55 opacity-0 group-hover/thumb:opacity-100 transition-opacity duration-200 flex flex-col sm:flex-row gap-2 items-center justify-center z-10">
          <Button
            size="sm"
            className="rounded-sm font-semibold text-[10px] uppercase tracking-wider bg-[#F8F6F1] text-[#1A1715] hover:bg-white px-4 h-9 cursor-pointer"
            onClick={() => window.open(getPublicSiteUrl(`/site/${site.id === 'preview-template-1' ? 'johnlucy/home' : (site.id.startsWith('preview-') ? site.id : (site.slug || site.id))}`), '_blank')}
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
            Visit Live
          </Button>
          {onDuplicate && (site.id === 'preview-template-1' || site.ownerId === 'system_template' || site.isTemplate || site.id?.includes('template')) && (
            <Button
              size="sm"
              className="rounded-sm font-semibold text-[10px] uppercase tracking-wider bg-[#C55221] text-white hover:bg-[#9F3E16] px-4 h-9 cursor-pointer"
              onClick={() => onDuplicate(site)}
            >
              <Sparkles className="w-3.5 h-3.5 mr-1.5" />
              Duplicate
            </Button>
          )}
        </div>

        <div className="absolute top-3 right-3 flex gap-1.5 flex-wrap z-20">
          <span className={`px-2 py-0.5 rounded-sm font-mono text-[10px] font-semibold uppercase tracking-wider border ${
            site.isPublished ? 'bg-emerald-700 text-white border-emerald-800' : 'bg-[#1A1715] text-[#F8F6F1] border-[#1A1715]'
          }`}>
            {site.isPublished ? 'Live' : 'Draft'}
          </span>
          {isFeatured && (
            <span className="px-2 py-0.5 rounded-sm font-mono text-[10px] font-semibold uppercase tracking-wider bg-[#CC8800] text-[#1A1715] flex items-center gap-1 leading-none">
              <Star className="w-3 h-3 fill-current" /> Featured
            </span>
          )}
        </div>
      </div>

      <CardContent className="p-5 space-y-4 !overflow-visible">
        <div className="flex items-start justify-between relative">
          <div className="pr-2 max-w-[82%] min-w-0">
            <h3 className="font-display-impeccable text-lg font-bold text-[#1A1715] tracking-tight leading-snug group-hover/card:text-[#C55221] transition-colors truncate">
              {site.coupleNames || 'Untitled Wedding'}
            </h3>
            <p className="font-mono text-xs text-[#524C44] mt-1 flex items-center gap-1.5 truncate">
              <Globe className="w-3.5 h-3.5 shrink-0" /> /site/{site.slug || site.id}
            </p>
          </div>

          <div className="relative shrink-0">
            <button
              onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }}
              className="p-1.5 hover:bg-[#EFECE5] rounded-sm text-[#524C44] hover:text-[#1A1715] transition-colors cursor-pointer"
              title="More Actions"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 mt-1 w-48 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm shadow-xl py-1.5 z-50">
                  <button
                    onClick={() => { setMenuOpen(false); navigate(`/admin/${site.id}`); }}
                    className="w-full text-left px-4 py-2 text-xs font-semibold text-[#1A1715] hover:bg-[#EFECE5] flex items-center gap-2 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5 text-[#C55221]" />
                    Manage
                  </button>
                  <button
                    onClick={() => { setMenuOpen(false); onFeature(site.id); }}
                    className="w-full text-left px-4 py-2 text-xs font-semibold text-[#1A1715] hover:bg-[#EFECE5] flex items-center gap-2 cursor-pointer"
                  >
                    <Star className={`w-3.5 h-3.5 ${isFeatured ? 'fill-[#CC8800] text-[#CC8800]' : 'text-[#524C44]'}`} />
                    {isFeatured ? 'Unfeature Site' : 'Feature Site'}
                  </button>
                  <button
                    onClick={() => { setMenuOpen(false); onPublish(site.id, site.isPublished); }}
                    className="w-full text-left px-4 py-2 text-xs font-semibold text-[#1A1715] hover:bg-[#EFECE5] flex items-center gap-2 cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5 text-emerald-700" />
                    {site.isPublished ? 'Set as Draft' : 'Publish Site'}
                  </button>
                  {onDuplicate && (site.id === 'preview-template-1' || site.ownerId === 'system_template' || site.isTemplate || site.id?.includes('template')) && (
                    <button
                      onClick={() => { setMenuOpen(false); onDuplicate(site); }}
                      className="w-full text-left px-4 py-2 text-xs font-semibold text-[#1A1715] hover:bg-[#EFECE5] flex items-center gap-2 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#C55221]" />
                      Duplicate Template
                    </button>
                  )}
                  <div className="border-t border-[#D6D0C4] my-1" />
                  <button
                    onClick={() => { setMenuOpen(false); onDelete(site); }}
                    className="w-full text-left px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#D6D0C4]">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44] block">Guests RSVP'd</span>
            <div className="font-mono text-xs font-semibold text-[#1A1715] mt-0.5 tabular-nums">
              <span>{totalRsvps} total</span>
              <span className="text-emerald-700 ml-1">({attendingRsvps} yes)</span>
            </div>
          </div>
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#524C44] block">Pax Capacity</span>
            <div className="font-mono text-xs font-semibold text-[#1A1715] mt-0.5 tabular-nums">
              {maxPax} Pax
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default SuperAdmin;
