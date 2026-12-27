import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { LoadingFallback } from '@/App';
import { getPublicSiteUrl } from '@/lib/urls';
import { auth, db } from '@/lib/firebase';

import {
  collection,
  query,
  where,
  onSnapshot,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  getDocs,
  writeBatch
} from 'firebase/firestore';

import { onAuthStateChanged, User, signOut, updateProfile, deleteUser } from 'firebase/auth';

import { ImageUploadInput } from '@/components/ImageUploadInput';
import { Button } from '@/components/ui/button';

import {
  Globe,
  Heart,
  Layout,
  MoreHorizontal,
  LogOut,
  Plus,
  Trash,
  Loader2,
  X,
  Palette,
  Type,
  ChevronRight,
  Sparkles,
  CreditCard,
  Gift,
  AlertCircle,
  TrendingUp,
  User as UserIcon,
  Users,
  UserCheck,
  Clock,
  Mail,
  Shield,
  Settings as SettingsIcon,
  ArrowLeft,
  Check,
  ShoppingCart,
  MessageSquare,
} from 'lucide-react';

import { motion, AnimatePresence } from 'motion/react';
import { Footer } from '@/components/Footer';
import { FloatingMessengerButton } from '@/components/FloatingMessengerButton';
import { TEMPLATE_1_IMAGES } from '@/lib/templates/template1';

import { WeddingSite } from '@/types';
import { syncUserProfile, UserProfile } from '@/lib/userProfile';
import { getUserMaxPax, getUserMaxWebsites } from '@/lib/limits';

/**
 * COLOR + FONT OPTIONS (for step 2)
 */
const COLOR_PALETTES = [
  { name: 'Neutral', colors: ['#fff', '#f5f5f5', '#e5e5e5'] },
  { name: 'Gold', colors: ['#fff', '#fff7e6', '#d4af37'] },
];

const FONT_PACKS = [
  { name: 'Classic', heading: 'Playfair Display', body: 'Inter' },
  { name: 'Modern', heading: 'Inter', body: 'Inter' },
];

/**
 * SITE CARD COMPONENT
 * Handles individual site display and hero image syncing if missing
 */
function SiteCard({ 
  site, 
  onShare, 
  onDelete, 
  activeMenu, 
  setActiveMenu,
  siteRsvpsCount = 0,
  totalRsvpsCount = 0,
  maxPaxLimit = 100,
  isLimitReached = false,
  onIncreaseCapacity
}: any) {
  const navigate = useNavigate();
  const [resolvedImage, setResolvedImage] = useState<string | null>(site.heroImage || site.coverImage || null);
  const [isSyncing, setIsSyncing] = useState(false);

  // Sync image if missing from weddings document but exists in settings
  useEffect(() => {
    if (resolvedImage || isSyncing) return;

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
            setResolvedImage(hero);
            // Sync back to weddings collection for future loads
            await updateDoc(doc(db, 'weddings', site.id), { heroImage: hero });
          }
        }
      } catch (e) {
        console.warn("Failed to sync hero image:", e);
      } finally {
        setIsSyncing(false);
      }
    };

    syncMetadata();
  }, [site.id, resolvedImage]);

  return (
    <div className="border border-[#D6D0C4] rounded-sm hover:border-[#C55221] transition-colors duration-200 flex flex-col lg:flex-row lg:min-h-[232px] relative bg-[#FFFEFB] overflow-hidden pb-4 lg:pb-0">
      {/* THUMBNAIL */}
      <div className="w-full lg:w-[320px] lg:h-full aspect-[16/9] lg:aspect-auto shrink-0 bg-[#EFECE5] relative overflow-hidden group border-b lg:border-b-0 lg:border-r border-[#D6D0C4]">
        {resolvedImage ? (
          <img
            src={resolvedImage}
            className="w-full h-full object-cover block transition-transform duration-500 group-hover:scale-105"
            alt="Wedding Hero"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2">
            <Layout className="text-[#524C44]/40 w-8 h-8" />
            <span className="font-mono text-[10px] uppercase font-semibold text-[#524C44] tracking-[0.2em]">No Preview</span>
          </div>
        )}
        {isSyncing && (
          <div className="absolute inset-0 bg-[#FFFEFB]/70 flex items-center justify-center">
            <div className="w-4 h-4 border-2 border-[#C55221] border-t-transparent rounded-full animate-spin" />
          </div>
        )}
      </div>

      {/* INFO */}
      <div className="flex-1 p-6 md:p-8">
        <div className="flex flex-col h-full justify-between gap-6">
          <div>
            <h2 className="font-display-impeccable text-2xl md:text-3xl lg:text-2xl text-[#1A1715] mb-2 line-clamp-1 font-bold tracking-tight">
              {site.coupleNames || site.slug || "Untitled Wedding"}
            </h2>
            <p className="font-mono text-[11px] font-medium text-[#524C44] tracking-wider flex items-center gap-2">
              <Globe className="w-3.5 h-3.5 text-[#C55221]" />
              {site.slug || site.id}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-wrap gap-2.5 pt-2">
            <motion.button
              whileTap={{ scale: 0.98 }}
              onClick={() => navigate(`/site/${site.slug || site.id}/home`)}
              className="w-full sm:w-auto bg-[#C55221] text-white px-5 py-2.5 rounded-sm font-mono text-[11px] uppercase font-semibold tracking-wider hover:bg-[#9F3E16] transition-colors text-center whitespace-nowrap shrink-0 cursor-pointer"
            >
              View Site
            </motion.button>

            <motion.div whileTap={{ scale: 0.98 }} className="w-full sm:w-auto">
              <Link
                to={`/admin/${site.id}/settings`}
                className="w-full flex justify-center border border-[#D6D0C4] bg-[#F8F6F1] text-[#1A1715] hover:border-[#C55221] hover:text-[#C55221] px-5 py-2.5 rounded-sm font-mono text-[11px] uppercase font-semibold tracking-wider transition-colors items-center whitespace-nowrap"
              >
                Edit Content
              </Link>
            </motion.div>

            <motion.button
              whileTap={{ scale: 0.98 }}
              onClick={() => onShare(site)}
              className="w-full sm:w-auto border border-[#D6D0C4] bg-[#F8F6F1] text-[#1A1715] hover:border-[#C55221] hover:text-[#C55221] px-5 py-2.5 rounded-sm font-mono text-[11px] uppercase font-semibold tracking-wider transition-colors text-center whitespace-nowrap shrink-0 cursor-pointer"
            >
              Copy Link
            </motion.button>
          </div>
        </div>
      </div>

      {/* NESTED ANALYTICS */}
      <div className="w-full lg:w-[300px] p-6 md:p-8 border-t lg:border-t-0 lg:border-l border-[#D6D0C4] flex flex-col justify-between bg-[#EFECE5]/60 shrink-0">
        <div className="space-y-6">
          <div>
            <p className="font-mono text-[10px] uppercase font-semibold tracking-widest text-[#524C44] mb-2">RSVP Received</p>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-sm bg-[#C55221]/10 border border-[#C55221]/20 text-[#C55221] flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <span className="font-display-impeccable text-xl md:text-2xl text-[#1A1715] font-bold tabular-nums">
                {typeof siteRsvpsCount === 'object' && siteRsvpsCount !== null ? (
                  `${siteRsvpsCount.submitted || 0} / ${siteRsvpsCount.total || 0}`
                ) : (
                  `0 / ${siteRsvpsCount || 0}`
                )}
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <p className="font-mono text-[10px] uppercase font-semibold tracking-widest text-[#524C44]">Account Capacity</p>
              <span className={`font-mono text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-sm border ${isLimitReached ? 'bg-[#C55221]/10 text-[#C55221] border-[#C55221]/25' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                {isLimitReached ? 'Limit Reached' : 'Active'}
              </span>
            </div>
            <div className="flex items-end justify-between mb-2">
              <span className="font-display-impeccable text-xl font-bold text-[#1A1715] tabular-nums">
                {totalRsvpsCount} <span className="font-mono text-xs text-[#524C44] font-normal">/ {maxPaxLimit} Guests</span>
              </span>
            </div>

            <div className="h-2 w-full bg-[#D6D0C4]/50 rounded-sm overflow-hidden border border-[#D6D0C4]">
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, (totalRsvpsCount / maxPaxLimit) * 100)}%` }}
                transition={{ duration: 0.9, ease: "easeOut" }}
                className="h-full bg-[#C55221]"
              />
            </div>
          </div>
        </div>

        <button 
          id={`increase-capacity-${site.id}`}
          onClick={onIncreaseCapacity}
          className="mt-4 font-mono text-[10px] uppercase font-semibold tracking-wider text-[#C55221] hover:text-[#9F3E16] flex items-center gap-1 cursor-pointer bg-transparent border-none text-left p-0 w-fit transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Increase Capacity
        </button>
      </div>

      {/* MENU */}
      <div className="absolute top-5 right-5">
        <button
          onClick={() => setActiveMenu(activeMenu === site.id ? null : site.id)}
          className="p-2 hover:bg-[#EFECE5] rounded-sm transition-colors text-[#524C44] hover:text-[#1A1715] cursor-pointer"
        >
          <MoreHorizontal className="w-5 h-5" />
        </button>

        <AnimatePresence>
          {activeMenu === site.id && (
            <>
              <div 
                className="fixed inset-0 z-10" 
                onClick={() => setActiveMenu(null)} 
              />
              <motion.div 
                initial={{ opacity: 0, y: -8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                className="absolute right-0 mt-2 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm shadow-xl w-48 z-20 overflow-hidden"
              >
                <button
                  onClick={() => {
                    onDelete(site);
                    setActiveMenu(null);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3.5 text-[#C55221] text-[10px] uppercase font-bold tracking-widest hover:bg-red-50 transition-colors text-left cursor-pointer"
                >
                  <Trash className="w-4 h-4" />
                  Delete Website
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function Dashboard() {
  const navigate = useNavigate();

  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [websites, setWebsites] = useState<WeddingSite[]>([]);
  const [websitesLoaded, setWebsitesLoaded] = useState(false);
  const [paymentHistory, setPaymentHistory] = useState<any[]>([]);
  const [totalRsvps, setTotalRsvps] = useState(0);
  const [rsvpLogs, setRsvpLogs] = useState<any[]>([]);
  const [giftLogs, setGiftLogs] = useState<any[]>([]);
  const [checkInLogs, setCheckInLogs] = useState<any[]>([]);
  const [activityTab, setActivityTab] = useState<'rsvps' | 'gifts' | 'checkins'>('rsvps');
  const [activeTab, setActiveTab] = useState<'projects' | 'account'>(() => {
    const saved = localStorage.getItem('dashboard_active_tab');
    return (saved as any) || 'projects';
  });

  useEffect(() => {
    localStorage.setItem('dashboard_active_tab', activeTab);
  }, [activeTab]);

  // Account Settings States
  const [editName, setEditName] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isDeleteAccountModalOpen, setIsDeleteAccountModalOpen] = useState(false);

  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isCartModalOpen, setIsCartModalOpen] = useState(false);

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [siteToDelete, setSiteToDelete] = useState<WeddingSite | null>(null);

  const [showRejectedModal, setShowRejectedModal] = useState(false);
  const [rejectedPayment, setRejectedPayment] = useState<any>(null);

  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const userMenuRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, []);

  // TEMPLATE MODAL
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<string | null>(null);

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

  // UPGRADE / CHECKOUT MODAL
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [highlightedPlan, setHighlightedPlan] = useState<'standard' | 'premium' | null>(null);
  const [promoCode, setPromoCode] = useState('');
  const [promoError, setPromoError] = useState('');
  const [promoDiscount, setPromoDiscount] = useState(0);
  const [finalPrice, setFinalPrice] = useState(25); // Default premium price is $29

  // Debounced promo code validation
  useEffect(() => {
    const timer = setTimeout(() => {
      if (promoCode.trim()) {
        handleApplyPromo();
      } else {
        setPromoDiscount(0);
        setPromoError('');
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [promoCode]);

  const [checkoutPlan, setCheckoutPlan] = useState<'standard' | 'premium' | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<'options' | 'gcash' | 'free_confirm' | null>(null);
  const [checkoutProofUrl, setCheckoutProofUrl] = useState<string>('');
  const [checkoutRefNo, setCheckoutRefNo] = useState<string>('');
  const [isSubmittingCheckout, setIsSubmittingCheckout] = useState<boolean>(false);

  /**
   * AUTH
   */
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!u) {
        navigate('/');
        return;
      }

      try {
        const profile = await syncUserProfile(u);
        if (profile.status === 'suspended') {
          await signOut(auth);
          navigate('/login');
          return;
        }

        if (profile.role === 'superadmin') {
          navigate('/superadmin');
          return;
        }

        setUser(u);
        setUserProfile(profile);
        setEditName(profile.displayName || u.displayName || '');
      } catch (err) {
        console.error("Dashboard check error:", err);
        setUser(u);
      } finally {
        setLoading(false);
      }
    });

    return () => unsub();
  }, [navigate]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'plans'), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setPlans(data);
    });
    return () => unsub();
  }, []);

  // Listen to real-time changes to the user's document to keep userProfile synced
  useEffect(() => {
    if (user?.uid) {
      const unsub = onSnapshot(doc(db, 'users', user.uid), (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        }
      });
      return () => unsub();
    }
  }, [user]);

  /**
   * ACCOUNT SAVING
   */
  const handleSaveAccount = async () => {
    if (!user || savingAccount) return;
    setSavingAccount(true);
    try {
      await updateProfile(user, { displayName: editName });
      await updateDoc(doc(db, 'users', user.uid), { displayName: editName });
      if (userProfile) {
        setUserProfile({ ...userProfile, displayName: editName });
      }
      alert('Profile updated successfully.');
    } catch (err) {
      console.error("Failed to update profile:", err);
      alert('Failed to update profile.');
    } finally {
      setSavingAccount(false);
    }
  };

  /**
   * DELETE ACCOUNT
   */
  const handleDeleteAccount = async () => {
  if (!user || isDeletingAccount) return;

  if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
    alert("Please type DELETE to confirm account removal.");
    return;
  }

  setIsDeletingAccount(true);
  try {
    // 1. Fetch all user weddings
    const weddingsSnap = await getDocs(
      query(collection(db, 'weddings'), where('ownerId', '==', user.uid))
    );
    const userWeddings = weddingsSnap.docs.map(d => ({ id: d.id }));

    // 2. Fetch purchases, payments, upgrades
    const [purchasesSnap, paymentsSnap, upgradesSnap] = await Promise.all([
      getDocs(query(collection(db, 'website_purchases'), where('userId', '==', user.uid))),
      getDocs(query(collection(db, 'payments'), where('userId', '==', user.uid))),
      getDocs(query(collection(db, 'zero_amount_upgrades'), where('userId', '==', user.uid))),
    ]);

    // 3. Collect all RSVP refs BEFORE deleting wedding docs
    //    (rules use isWeddingOwner which checks the wedding doc — must still exist)
    const rsvpRefs: any[] = [];
    for (const site of userWeddings) {
      const rsvpSnap = await getDocs(
        query(collection(db, 'rsvps'), where('weddingId', '==', site.id))
      );
      rsvpSnap.forEach(d => rsvpRefs.push(d.ref));
    }

    // 4. Build ordered deletion list
    const allDocs = [
      // Purchases & payments — no cross-doc dependency
      ...purchasesSnap.docs.map(d => d.ref),
      ...paymentsSnap.docs.map(d => d.ref),
      ...upgradesSnap.docs.map(d => d.ref),
      doc(db, 'developer_settings', user.uid),

      // RSVPs — delete BEFORE wedding docs (rules check wedding ownership)
      ...rsvpRefs,

      // Settings sub-docs (no ownerId field, covered by rules fix)
      ...userWeddings.map(s => doc(db, 'settings', `guests_${s.id}`)),
      ...userWeddings.map(s => doc(db, 'settings', `media_${s.id}`)),
      doc(db, 'settings', `media_global_${user.uid}`),

      // Main settings & wedding docs
      ...userWeddings.map(s => doc(db, 'settings', s.id)),
      ...userWeddings.map(s => doc(db, 'weddings', s.id)),

      // User profile last
      doc(db, 'users', user.uid),
    ];

    // 5. Commit in chunks of 15 (Firestore batch limit is 500 but keep chunks small)
    const CHUNK_SIZE = 15;
    for (let i = 0; i < allDocs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      allDocs.slice(i, i + CHUNK_SIZE).forEach(ref => batch.delete(ref));
      await batch.commit();
    }

    // 6. Delete Firebase Auth user last
    try {
      await deleteUser(user);
    } catch (authErr: any) {
      if (authErr.code === 'auth/requires-recent-login') {
        alert("For security, please re-login and try again.");
        await signOut(auth);
        navigate('/login');
        return;
      }
      await signOut(auth);
    }

    setDeleteConfirmText('');
    setIsDeleteAccountModalOpen(false);
    navigate('/');
  } catch (err: any) {
    console.error("Account cleanup failed:", err);
    alert(`Account deletion failed: ${err.message}. Please try again later.`);
    await signOut(auth);
    navigate('/');
  } finally {
    setIsDeletingAccount(false);
  }
};

  /**
   * FIRESTORE (ONLY weddings collection)
   */
  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'weddings'),
      where('ownerId', '==', user.uid)
    );

    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as WeddingSite[];

      setWebsites(data);
      setWebsitesLoaded(true);
    });

    return () => unsub();
  }, [user]);

  /**
   * FETCH PAYMENT HISTORY
   */
  useEffect(() => {
    if (!user) return;
    const qPurchases = query(collection(db, 'website_purchases'), where('userId', '==', user.uid));
    const qPayments = query(collection(db, 'payments'), where('userId', '==', user.uid));
    
    const unsubPurchases = onSnapshot(qPurchases, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data(), type: 'extra_site' }));
      setPaymentHistory(prev => [...prev.filter(p => !p.type || p.type !== 'extra_site'), ...data]);
    });
    
    const unsubPayments = onSnapshot(qPayments, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data(), type: 'plan_upgrade' }));
      setPaymentHistory(prev => [...prev.filter(p => !p.type || p.type !== 'plan_upgrade'), ...data]);
    });
    
    return () => { unsubPurchases(); unsubPayments(); };
  }, [user]);

  /**
   * GLOBAL RSVP COUNTER
   */
  const [siteStats, setSiteStats] = useState<Record<string, { submitted: number; total: number }>>({});
  
  useEffect(() => {
    if (!user || websites.length === 0) {
      setSiteStats({});
      return;
    }

    const unsubscribes = websites.map(site => {
      const q = query(collection(db, 'rsvps'), where('weddingId', '==', site.id));
      return onSnapshot(q, (snap) => {
        const docs = snap.docs.map(doc => doc.data());
        const submitted = docs.filter(d => d.attendance === 'yes' || d.attendance === 'no').length;
        const total = docs.length;
        setSiteStats(prev => ({ 
          ...prev, 
          [site.id]: { submitted, total } 
        }));
      }, (err) => {
        console.error(`Error listening to RSVPs for ${site.id}:`, err);
      });
    });

    return () => unsubscribes.forEach(un => un());
  }, [user, websites]);

  /**
   * RSVP LOGS (Newest to Oldest)
   */
  useEffect(() => {
    if (!user || websites.length === 0) {
      setRsvpLogs([]);
      return;
    }

    const unsubscribes = websites.map(site => {
      const q = query(collection(db, 'rsvps'), where('weddingId', '==', site.id));
      return onSnapshot(q, (snap) => {
        const logs = snap.docs.map(doc => ({
          id: doc.id,
          weddingId: site.id,
          weddingName: site.coupleNames || site.slug || 'Untitled Wedding',
          ...doc.data()
        }));
        setRsvpLogs(prev => {
          // Remove old logs for this site and add new ones
          const otherSitesLogs = prev.filter(p => p.weddingId !== site.id);
          const combined = [...otherSitesLogs, ...logs].sort((a, b) => {
            const getMs = (val: any) => {
              if (!val) return Date.now(); // If null/undefined (pending write), put it at the very top.
              if (val.toMillis && typeof val.toMillis === 'function') return val.toMillis();
              if (typeof val.toDate === 'function') return val.toDate().getTime();
              if (val.seconds !== undefined) return val.seconds * 1000;
              if (val instanceof Date) return val.getTime();
              const parsed = new Date(val).getTime();
              return isNaN(parsed) ? 0 : parsed;
            };
            const bTime = b.updatedAt || b.createdAt;
            const aTime = a.updatedAt || a.createdAt;
            return getMs(bTime) - getMs(aTime);
          });
          return combined;
        });
      }, (err) => {
        console.error(`Error listening to RSVP logs for ${site.id}:`, err);
      });
    });

    return () => unsubscribes.forEach(un => un());
  }, [user, websites]);

  /**
   * GIFT LOGS (Newest to Oldest)
   */
  useEffect(() => {
    if (!user || websites.length === 0) {
      setGiftLogs([]);
      return;
    }

    const unsubscribes = websites.map(site => {
      const q = query(collection(db, 'gift_claims'), where('weddingId', '==', site.id));
      return onSnapshot(q, (snap) => {
        const logs = snap.docs.map(doc => ({
          id: doc.id,
          weddingId: site.id,
          weddingName: site.coupleNames || site.slug || 'Untitled Wedding',
          ...doc.data()
        }));
        setGiftLogs(prev => {
          // Remove old logs for this site and add new ones
          const otherSitesLogs = prev.filter(p => p.weddingId !== site.id);
          const combined = [...otherSitesLogs, ...logs].sort((a, b) => {
            const getMs = (val: any) => {
              if (!val) return Date.now();
              if (val.toMillis && typeof val.toMillis === 'function') return val.toMillis();
              if (typeof val.toDate === 'function') return val.toDate().getTime();
              if (val.seconds !== undefined) return val.seconds * 1000;
              if (val instanceof Date) return val.getTime();
              const parsed = new Date(val).getTime();
              return isNaN(parsed) ? 0 : parsed;
            };
            const bTime = b.createdAt;
            const aTime = a.createdAt;
            return getMs(bTime) - getMs(aTime);
          });
          return combined;
        });
      }, (err) => {
        console.error(`Error listening to gift logs for ${site.id}:`, err);
      });
    });

    return () => unsubscribes.forEach(un => un());
  }, [user, websites]);

  /**
   * CHECK-IN LOGS (Newest to Oldest)
   */
  useEffect(() => {
    if (!user || websites.length === 0) {
      setCheckInLogs([]);
      return;
    }

    const unsubscribes = websites.map(site => {
      const q = query(collection(db, 'rsvps'), where('weddingId', '==', site.id));
      return onSnapshot(q, (snap) => {
        const logs = snap.docs
          .filter(doc => doc.data().isCheckIn)
          .map(doc => ({
            id: doc.id,
            weddingId: site.id,
            weddingName: site.coupleNames || site.slug || 'Untitled Wedding',
            ...doc.data()
          }));
        setCheckInLogs(prev => {
          const otherSitesLogs = prev.filter(p => p.weddingId !== site.id);
          const combined = [...otherSitesLogs, ...logs].sort((a, b) => {
            const getMs = (val: any) => {
              if (!val) return Date.now();
              if (val.toMillis && typeof val.toMillis === 'function') return val.toMillis();
              if (typeof val.toDate === 'function') return val.toDate().getTime();
              if (val.seconds !== undefined) return val.seconds * 1000;
              if (val instanceof Date) return val.getTime();
              const parsed = new Date(val).getTime();
              return isNaN(parsed) ? 0 : parsed;
            };
            const bTime = b.checkInTime || b.updatedAt || b.createdAt;
            const aTime = a.checkInTime || a.updatedAt || a.createdAt;
            return getMs(bTime) - getMs(aTime);
          });
          return combined;
        });
      }, (err) => {
        console.error(`Error listening to check-in logs for ${site.id}:`, err);
      });
    });

    return () => unsubscribes.forEach(un => un());
  }, [user, websites]);

  const totalRsvpsCount = (Object.values(siteStats) as { submitted: number; total: number }[]).reduce((a, b) => a + (b.total || 0), 0);
  const maxPaxLimit = getUserMaxPax(userProfile, plans);
  
  const maxWebsitesLimit = getUserMaxWebsites(userProfile, plans);
  const isLimitReached = totalRsvpsCount >= maxPaxLimit;
  const isWebsiteLimitReached = websites.length >= maxWebsitesLimit;

  // PURCHASE LIMIT MODAL STATE
  const [isPurchaseLimitModalOpen, setIsPurchaseLimitModalOpen] = useState(false);
  const [selectedLimitPackage, setSelectedLimitPackage] = useState<{ guests: number, price: number } | null>(null);

  // PURCHASE WEBSITE MODAL STATE
  const [isPurchaseWebsiteModalOpen, setIsPurchaseWebsiteModalOpen] = useState(false);
  const [selectedWebsitePackage, setSelectedWebsitePackage] = useState<number>(1);
  const [purchaseStep, setPurchaseStep] = useState<'options' | 'gcash'>('options');
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [paymentReferenceNo, setPaymentReferenceNo] = useState('');
  const [isSubmittingPurchase, setIsSubmittingPurchase] = useState(false);

  // Dynamic GCash QR Settings loaded from globals/app_config
  const [gcashQrUrl, setGcashQrUrl] = useState<string>('https://res.cloudinary.com/dmiv8rshm/image/upload/v1717088000/gcash_qr_dummy.png');
  const [gcashAccountName, setGcashAccountName] = useState<string>('WEDDING MANAGER SUPPORT');
  const [weddingPrice, setWeddingPrice] = useState<number>(750);
  const [price10Guests, setPrice10Guests] = useState<number>(50);
  const [price20Guests, setPrice20Guests] = useState<number>(100);
  const [price50Guests, setPrice50Guests] = useState<number>(150);
  const [price100Guests, setPrice100Guests] = useState<number>(250);
  const [pricingData, setPricingData] = useState<any>(null);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'globals', 'app_config'), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setPricingData(data);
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
        
        // Auto-apply promotion if configured
        if (data.promotions?.autoApply && data.promotions?.code && data.promotions?.discount) {
          setPromoCode(data.promotions.code);
          setPromoDiscount(Number(data.promotions.discount) || 0);
        }
      }
    });
    return () => unsub();
  }, []);

  const handlePurchaseWebsite = async (method: 'gcash' | 'messenger') => {
    if (!user) return;

    if (method === 'messenger') {
      const message = `Hello Admin, I would like to pay for an Additional Wedding Website Slot (1 Website) for ₱${weddingPrice} PHP.\n\nItem: 1 Additional Wedding Website Slot\nAmount: ₱${weddingPrice} PHP\nEmail: ${user?.email || 'N/A'}\nUser ID: ${user?.uid || 'N/A'}`;
      window.open(`https://m.me/977746092094010?text=${encodeURIComponent(message)}`, '_blank');
      return;
    }

    if (!paymentProofUrl) {
      alert('Please upload your payment proof screenshot.');
      return;
    }

    if (!paymentReferenceNo.trim()) {
      alert('Please enter your GCash payment reference number.');
      return;
    }

    setIsSubmittingPurchase(true);
    try {
      await addDoc(collection(db, 'website_purchases'), {
        userId: user.uid,
        userEmail: user.email,
        amount: weddingPrice,
        paymentMethod: 'gcash',
        paymentProofUrl: paymentProofUrl,
        referenceNo: paymentReferenceNo.trim(),
        status: 'pending',
        createdAt: new Date().toISOString()
      });
      
      alert('Your request has been submitted! Our admin will review and approve it shortly.');
      setIsPurchaseWebsiteModalOpen(false);
      setPurchaseStep('options');
      setPaymentProofUrl('');
      setPaymentReferenceNo('');
    } catch (err) {
      console.error('Failed to submit purchase request:', err);
      alert('Failed to submit request. Please try again.');
    } finally {
      setIsSubmittingPurchase(false);
    }
  };

  const LIMIT_PACKAGES = [
    { guests: 10, price: price10Guests },
    { guests: 20, price: price20Guests },
    { guests: 50, price: price50Guests },
    { guests: 100, price: price100Guests },
  ];

  const handleMessageSuperAdmin = () => {
    if (!selectedLimitPackage) return;
    const message = `Hello Admin, I would like to pay for an Additional Guest Capacity Limit (+${selectedLimitPackage.guests} guests) for ₱${selectedLimitPackage.price} PHP.\n\nItem: Guest Limit Add-On (+${selectedLimitPackage.guests} Guests)\nAmount: ₱${selectedLimitPackage.price} PHP\nEmail: ${user?.email || 'N/A'}\nUser ID: ${user?.uid || 'N/A'}`;
    // Using the asset_id (977746092094010) from the provided link for the public m.me URL
    const messengerUrl = `https://m.me/977746092094010?text=${encodeURIComponent(message)}`;
    window.open(messengerUrl, '_blank');
  };

  const [isLoggingOut, setIsLoggingOut] = useState(false);

  /**
   * LOGOUT
   */
  const handleLogout = async () => {
    setIsLoggingOut(true);
    await signOut(auth);
    navigate('/');
  };

  /**
   * PREMIUM BILLING / PROMO
   */
  const handleApplyPromo = async () => {
    setPromoError('');
    if (!promoCode.trim()) return;
    try {
      // 1. Validate against Super Admin promotions configured in app_config
      const queryCode = promoCode.toUpperCase().trim().replace(/\s+/g, ' ');
      if (pricingData?.promotions && pricingData.promotions.code && pricingData.promotions.code.toUpperCase().trim().replace(/\s+/g, ' ') === queryCode) {
        const pData = pricingData.promotions;
        const nowStr = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
        
        let expiry = pData.expiry;
        if (expiry && expiry.includes('/')) {
          const [d, m, y] = expiry.split('/');
          expiry = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
        }

        if (expiry && nowStr > expiry) {
          setPromoError('This promo code has expired.');
          setPromoDiscount(0);
        } else {
          const discount = Number(pData.discount) || 0;
          setPromoDiscount(discount);
          setPromoError('');
          alert(`Promo code Applied! Enjoy your ${discount}% discount on standard & premium plans.`);
        }
        return;
      }

      // 2. Fallback to checking the dedicated promos collection
      const pDoc = await getDoc(doc(db, 'promos', queryCode));
      if (pDoc.exists() && pDoc.data().enabled) {
        const pData = pDoc.data();
        const nowStr = new Date().toISOString();
        if (pData.expiryDate && nowStr > pData.expiryDate) {
          setPromoError('This promo code has expired.');
          setPromoDiscount(0);
        } else {
          const discount = pData.discount || 0;
          setPromoDiscount(discount);
          setPromoError('');
          alert(`Promo code Applied! Enjoy your ${discount}% discount on standard & premium plans.`);
        }
      } else {
        setPromoError('Invalid coupon / promo code.');
        setPromoDiscount(0);
      }
    } catch (err) {
      console.error('Promo validation error:', err);
      setPromoError('Invalid coupon / promo code.');
      setPromoDiscount(0);
    }
  };

  const getBasePrice = (plan: 'standard' | 'premium') => {
    return pricingData?.pricingTiers?.[plan]?.price || (plan === 'standard' ? 750 : 1299);
  };

  const getTierDiscount = (plan: 'standard' | 'premium') => {
    return pricingData?.pricingTiers?.[plan]?.discount || 0;
  };

  const handleUpgradeToPlan = (planSelected: 'standard' | 'premium') => {
    const basePrice = getBasePrice(planSelected);
    const tierDisc = getTierDiscount(planSelected);
    const finalPrice = Math.max(0, Math.round(basePrice * (1 - tierDisc / 100) * (1 - promoDiscount / 100)));

    setCheckoutPlan(planSelected);
    setCheckoutProofUrl('');
    setCheckoutRefNo('');
    
    if (finalPrice === 0) {
      setCheckoutStep('free_confirm');
    } else {
      setCheckoutStep('options');
    }
  };

  const handleCompleteCheckout = async (method: 'messenger' | 'gcash' | 'free_confirm') => {
    if (!user || !checkoutPlan) return;

    const basePrice = getBasePrice(checkoutPlan);
    const tierDisc = getTierDiscount(checkoutPlan);
    const finalPrice = Math.max(0, Math.round(basePrice * (1 - tierDisc / 100) * (1 - promoDiscount / 100)));

    if (method === 'free_confirm') {
      setIsSubmittingCheckout(true);
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/payments/zero-amount', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`
          },
          body: JSON.stringify({
            planSelected: checkoutPlan,
            promoCode: promoCode
          })
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to complete zero-amount promotional upgrade.');
        }

        alert(`Congratulations! Your promotional license upgrade to ${checkoutPlan.toUpperCase()} was successful.`);
        
        // Dynamic state update for immediate availability of features in UI
        if (userProfile) {
          setUserProfile({
            ...userProfile,
            role: checkoutPlan,
            planId: checkoutPlan,
            maxPax: checkoutPlan === 'standard' ? 100 : (checkoutPlan === 'premium' ? 5000 : 30)
          });
        }

        setCheckoutPlan(null);
        setCheckoutStep(null);
        setCheckoutProofUrl('');
        setCheckoutRefNo('');
        setIsUpgradeModalOpen(false);
      } catch (err: any) {
        console.error('Promotional upgrade failed:', err);
        alert(err.message || 'Verification failed. Please try again or check your promo code.');
      } finally {
        setIsSubmittingCheckout(false);
      }
      return;
    }

    if (method === 'messenger') {
      const currentPlan = (userProfile?.planId || userProfile?.role || 'basic').toString().toUpperCase();
      const targetPlan = checkoutPlan.toUpperCase();
      const message = `Hello Admin, I would like to pay for a Subscription Plan Upgrade from ${currentPlan} to ${targetPlan} for ₱${finalPrice} PHP${promoCode ? ` (Promo Code: ${promoCode.toUpperCase()})` : ''}.\n\nItem: ${targetPlan} Plan Upgrade\nAmount: ₱${finalPrice} PHP\nEmail: ${user.email || 'N/A'}\nUser ID: ${user.uid}`;
      window.open(`https://m.me/977746092094010?text=${encodeURIComponent(message)}`, '_blank');
      setCheckoutPlan(null);
      setCheckoutStep(null);
      return;
    }

    if (method === 'gcash') {
      if (!checkoutProofUrl) {
        alert('Please upload your payment proof screenshot.');
        return;
      }
      if (!checkoutRefNo.trim()) {
        alert('Please enter your GCash reference number.');
        return;
      }

      setIsSubmittingCheckout(true);
      try {
        await addDoc(collection(db, 'payments'), {
          userId: user.uid,
          userEmail: user.email,
          userName: user.displayName || `${checkoutPlan.charAt(0).toUpperCase() + checkoutPlan.slice(1)} User`,
          amount: finalPrice,
          plan: checkoutPlan,
          status: 'pending',
          paymentMethod: 'gcash',
          referenceNo: checkoutRefNo.trim(),
          paymentProofUrl: checkoutProofUrl,
          promoCode: promoCode || null,
          createdAt: new Date().toISOString()
        });

        alert('Your upgrade payment request has been submitted! Our admin will review and approve it shortly.');
        setCheckoutPlan(null);
        setCheckoutStep(null);
        setCheckoutProofUrl('');
        setCheckoutRefNo('');
        setIsUpgradeModalOpen(false);
      } catch (err) {
        console.error('Failed to submit upgrade payment reference:', err);
        alert('Failed to submit. Please try again.');
      } finally {
        setIsSubmittingCheckout(false);
      }
    }
  };

  const handleUpgradeToPremium = () => handleUpgradeToPlan('premium');

  const handleCancelOrder = async (p: any) => {
    if (!window.confirm("Cancel this order?")) return;
    try {
      await deleteDoc(doc(db, p.type === 'plan_upgrade' ? 'payments' : 'website_purchases', p.id));
      alert("Order cancelled.");
    } catch(err) {
      console.error(err);
      alert("Failed to cancel order.");
    }
  };

  useEffect(() => {
    if (!user) return;
    
    // Check for rejected payments that haven't been seen by the user yet
    const q = query(
      collection(db, 'payments'), 
      where('userId', '==', user.uid), 
      where('status', '==', 'rejected')
    );
    
    const unsubscribe = onSnapshot(q, (snap) => {
      const rejectedOnes = snap.docs
        .map(d => ({ id: d.id, ...d.data() } as any))
        .filter(p => !p.rejectedSeen); // Only show if user hasn't seen/dismissed it yet
        
      if (rejectedOnes.length > 0) {
        setRejectedPayment(rejectedOnes[0]);
        setShowRejectedModal(true);
      }
    });
    
    return () => unsubscribe();
  }, [user]);

  const handleDismissRejection = useCallback(async () => {
    if (!rejectedPayment) return;
    const pId = rejectedPayment.id;
    
    // UI update first for immediate response
    setShowRejectedModal(false);
    setRejectedPayment(null);

    try {
      await updateDoc(doc(db, 'payments', pId), {
        rejectedSeen: true
      });
    } catch (err) {
      console.error("Failed to dismiss rejection in Firestore:", err);
    }
  }, [rejectedPayment]);

  // Auto-close rejection modal after 10 seconds
  useEffect(() => {
    let timer: any;
    if (showRejectedModal && rejectedPayment) {
      timer = setTimeout(() => {
        handleDismissRejection();
      }, 10000);
    }
    return () => clearTimeout(timer);
  }, [showRejectedModal, rejectedPayment, handleDismissRejection]);

  /**
   * SHARE
   */
  const handleShare = async (site: WeddingSite) => {
    const url = getPublicSiteUrl(`/site/${site.slug || site.id}/home`);

    await navigator.clipboard.writeText(url);
    alert('Link copied to clipboard!');
  };

  /**
   * DELETE
   */
  const confirmDelete = async () => {
    if (!siteToDelete) return;

    const targetId = siteToDelete.id;

    // Snappy UX: Close and update state immediately
    setIsDeleteModalOpen(false);
    setWebsites((prev) => prev.filter((s) => s.id !== targetId));
    setSiteToDelete(null);

    try {
      // 1. Delete associated RSVPs from Firestore
      const rsvpSnap = await getDocs(query(collection(db, 'rsvps'), where('weddingId', '==', targetId)));
      if (!rsvpSnap.empty) {
        await Promise.all(rsvpSnap.docs.map(d => deleteDoc(d.ref)));
      }

      // 2. Delete Settings Extensions in parallel
      await Promise.all([
        deleteDoc(doc(db, 'settings', `media_${targetId}`)),
        deleteDoc(doc(db, 'settings', `guests_${targetId}`))
      ]);

      // 3. Delete Main Settings document in Firestore
      await deleteDoc(doc(db, 'settings', targetId));

      // 4. Finally delete the main wedding document
      await deleteDoc(doc(db, 'weddings', targetId));
    } catch (err) {
      console.error("Failed to delete wedding and associated records:", err);
      // Re-fetch or re-add if needed, but keeping it simple for now
    }
  };

  /**
   * TEMPLATE HANDLING
   */
  const handleSelectTemplate = (templateId: string) => {
    setIsTemplateModalOpen(false);

    if (templateId === 'custom') {
      navigate('/create?template=custom');
      return;
    }

    // Default palette and font pack for preview-template-1
    const palette = encodeURIComponent(
      JSON.stringify(COLOR_PALETTES[0].colors)
    );

    const fonts = encodeURIComponent(
      JSON.stringify(FONT_PACKS[0])
    );

    navigate(
      `/create?template=${templateId}&palette=${palette}&fonts=${fonts}`
    );
  };

  const openPreview = (templateId: string) => {
    setPreviewTemplate(templateId);
    setIsPreviewOpen(true);
  };

  /**
   * LOADING
   */
  if (loading || (user && !websitesLoaded)) {
    return <LoadingFallback />;
  }

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#1A1715] flex flex-col">
      {isLoggingOut && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#F8F6F1]/85 backdrop-blur-sm">
          <Loader2 className="w-8 h-8 animate-spin text-[#C55221]" />
        </div>
      )}

      {/* HEADER */}
      <nav className="h-16 md:h-18 border-b border-[#D6D0C4] flex items-center justify-between px-4 md:px-10 bg-[#FFFEFB] sticky top-0 z-20 shrink-0">

        <div className="flex items-center gap-3">
          <Link to="/" className="font-display-impeccable text-xl md:text-2xl font-bold tracking-tight text-[#1A1715] lowercase leading-none">
            invitado
          </Link>
          <div className="hidden sm:flex items-center gap-2">
            {userProfile?.role === 'premium' ? (
              <span className="bg-[#C55221] text-white font-mono text-[10px] uppercase font-semibold tracking-wider px-2.5 py-0.5 rounded-sm flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5 fill-current" />
                Premium
              </span>
            ) : userProfile?.role === 'standard' ? (
              <span className="bg-[#C55221]/10 text-[#C55221] border border-[#C55221]/25 font-mono text-[10px] uppercase font-semibold tracking-wider px-2.5 py-0.5 rounded-sm">
                Standard
              </span>
            ) : (
              <span className="bg-[#EFECE5] text-[#524C44] font-mono text-[10px] uppercase font-semibold tracking-wider px-2.5 py-0.5 border border-[#D6D0C4] rounded-sm">
                Free
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsCartModalOpen(true)}
            className="p-2 text-[#524C44] hover:text-[#C55221] hover:bg-[#EFECE5] transition-colors rounded-sm relative cursor-pointer"
          >
            <ShoppingCart className="w-5 h-5" />
            {paymentHistory.filter(p => !p.status || p.status === 'pending').length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-[#C55221] rounded-sm font-mono text-[9px] flex items-center justify-center text-white font-bold tabular-nums">
                {paymentHistory.filter(p => !p.status || p.status === 'pending').length}
              </span>
            )}
          </button>
          
          {/* USER */}
          <div ref={userMenuRef} className="relative">
            <button
              onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
              className="w-9 h-9 rounded-sm bg-[#EFECE5] text-[#1A1715] font-mono text-xs font-bold border border-[#D6D0C4] hover:border-[#C55221] transition-colors flex items-center justify-center overflow-hidden uppercase cursor-pointer"
            >
              {user?.photoURL ? (
                <img src={user.photoURL} alt="User" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                user?.email?.charAt(0)
              )}
            </button>

            <AnimatePresence>
              {isUserMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.98 }}
                  className="absolute right-0 mt-2 w-64 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm shadow-xl p-2 z-50"
                >
                  <div className="p-3 border-b border-[#D6D0C4] mb-1.5 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-sm bg-[#EFECE5] flex items-center justify-center overflow-hidden border border-[#D6D0C4]">
                      {user?.photoURL ? (
                        <img src={user.photoURL} alt="Profile" className="w-full h-full object-cover" />
                      ) : (
                        <UserIcon className="w-4 h-4 text-[#524C44]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] text-[#524C44] uppercase font-semibold tracking-wider">Account</p>
                      <p className="text-xs text-[#1A1715] truncate font-medium max-w-[150px]">
                        {user?.email}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setActiveTab('projects');
                      setIsUserMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 font-mono text-[11px] uppercase font-semibold tracking-wider transition-colors text-left rounded-sm cursor-pointer ${
                      activeTab === 'projects'
                        ? 'text-[#C55221] bg-[#EFECE5]'
                        : 'text-[#1A1715] hover:bg-[#F8F6F1]'
                    }`}
                  >
                    <Layout className="w-4 h-4" />
                    My Projects
                  </button>

                  <button
                    onClick={() => {
                      setActiveTab('account');
                      setIsUserMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 font-mono text-[11px] uppercase font-semibold tracking-wider transition-colors text-left border-b border-[#D6D0C4] rounded-sm cursor-pointer ${
                      activeTab === 'account'
                        ? 'text-[#C55221] bg-[#EFECE5]'
                        : 'text-[#1A1715] hover:bg-[#F8F6F1]'
                    }`}
                  >
                    <SettingsIcon className="w-4 h-4" />
                    Account Settings
                  </button>

                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-3 px-3 py-2.5 mt-1 text-[#C55221] font-mono text-[11px] uppercase font-semibold tracking-wider hover:bg-[#C55221]/10 transition-colors rounded-sm cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </nav>

      {/* MAIN */}
      <main className="max-w-6xl mx-auto px-4 md:px-8 py-8 md:py-14 flex-1 w-full">
        {/* TABS */}
        <div className="flex items-center justify-between gap-6 mb-8 md:mb-10 border-b border-[#D6D0C4]">
          <div className="flex items-center gap-6 overflow-x-auto no-scrollbar scroll-smooth">
            <button
              onClick={() => setActiveTab('projects')}
              className={`pb-4 font-display-impeccable text-sm uppercase font-bold tracking-wider transition-colors relative whitespace-nowrap cursor-pointer ${
                activeTab === 'projects' ? 'text-[#1A1715]' : 'text-[#524C44] hover:text-[#1A1715]'
              }`}
            >
              My Projects
              {activeTab === 'projects' && (
                <motion.div layoutId="tab-underline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#C55221]" />
              )}
            </button>
          </div>

          {activeTab === 'projects' && (!isWebsiteLimitReached || userProfile?.role === 'free') && (
            <div className="pb-3">
              <Button
                onClick={() => {
                  if (userProfile?.role === 'free' && isWebsiteLimitReached) {
                    setHighlightedPlan('standard');
                    setIsUpgradeModalOpen(true);
                  } else {
                    setIsTemplateModalOpen(true);
                  }
                }}
                className="rounded-sm bg-[#C55221] hover:bg-[#9F3E16] text-white font-mono text-xs uppercase font-semibold tracking-wider px-5 py-3 h-auto transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isWebsiteLimitReached ? (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" />
                    Upgrade {getTierDiscount('standard') > 0 && `(-${getTierDiscount('standard')}%)`}
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 mr-2" />
                    Create Website
                  </>
                )}
              </Button>
            </div>
          )}
        </div>

        {activeTab === 'projects' ? (
          <>

            {/* EMPTY */}
            {websites.length === 0 && (
              <div className="text-center py-28 bg-[#FFFEFB] border border-dashed border-[#D6D0C4] rounded-sm mb-14">
                <Globe className="mx-auto w-10 h-10 text-[#524C44]/40 mb-5" />
                <p className="text-[#1A1715] font-display-impeccable text-xl font-bold mb-6">
                  You haven&apos;t created any wedding websites yet.
                </p>
                <Button
                  onClick={() => setIsTemplateModalOpen(true)}
                  variant="outline"
                  className="rounded-sm border-[#C55221] text-[#C55221] hover:bg-[#C55221] hover:text-white font-mono font-semibold uppercase text-xs tracking-wider px-7 py-3 h-auto transition-colors cursor-pointer"
                >
                  Create Your First Site
                </Button>
              </div>
            )}

            {/* PROJECTS LIST WITH NESTED ANALYTICS */}
            <div className="grid grid-cols-1 gap-6 mb-14">
              {websites.map((site) => (
                <SiteCard 
                  key={site.id} 
                  site={{ ...site, userRole: userProfile?.role || 'free' }} 
                  onShare={handleShare} 
                  onDelete={(site) => {
                    setSiteToDelete(site);
                    setIsDeleteModalOpen(true);
                  }}
                  activeMenu={activeMenu}
                  setActiveMenu={setActiveMenu}
                  siteRsvpsCount={siteStats[site.id] || { submitted: 0, total: 0 }}
                  totalRsvpsCount={totalRsvpsCount}
                  maxPaxLimit={maxPaxLimit}
                  isLimitReached={isLimitReached}
                  onIncreaseCapacity={() => setIsPurchaseLimitModalOpen(true)}
                />
              ))}
            </div>


            {/* ACTIVITIES SECTION */}
            <div className="mt-14">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
                <div>
                  <p className="font-mono text-[11px] uppercase font-semibold tracking-[0.2em] text-[#C55221] mb-1">
                    Live Audit Stream
                  </p>
                  <h2 className="font-display-impeccable text-3xl font-bold text-[#1A1715]">
                    Activities
                  </h2>
                </div>

                {/* TABS NAVIGATION */}
                <div className="flex items-center p-1 bg-[#EFECE5] border border-[#D6D0C4] rounded-sm gap-1 text-xs font-semibold flex-wrap">
                  <button
                    onClick={() => setActivityTab('rsvps')}
                    className={`px-3.5 py-2 rounded-sm transition-colors cursor-pointer border-none flex items-center gap-2 whitespace-nowrap ${
                      activityTab === 'rsvps' 
                        ? 'bg-[#C55221] text-white font-semibold' 
                        : 'text-[#524C44] hover:text-[#1A1715] bg-transparent'
                    }`}
                  >
                    <Mail size={14} className={activityTab === 'rsvps' ? 'text-white' : ''} />
                    <span>Recent RSVP Logs</span>
                    <span className={`ml-1 px-1.5 py-0.5 rounded-sm text-[10px] font-mono tabular-nums ${
                      activityTab === 'rsvps' ? 'bg-white/20 text-white' : 'bg-[#FFFEFB] text-[#1A1715] border border-[#D6D0C4]'
                    }`}>
                      {rsvpLogs.filter(l => l.attendance && l.attendance !== 'N/A').length}
                    </span>
                  </button>

                  <button
                    onClick={() => setActivityTab('gifts')}
                    className={`px-3.5 py-2 rounded-sm transition-colors cursor-pointer border-none flex items-center gap-2 whitespace-nowrap ${
                      activityTab === 'gifts' 
                        ? 'bg-[#C55221] text-white font-semibold' 
                        : 'text-[#524C44] hover:text-[#1A1715] bg-transparent'
                    }`}
                  >
                    <Gift size={14} className={activityTab === 'gifts' ? 'text-white' : ''} />
                    <span>Recent Gift Logs</span>
                    <span className={`ml-1 px-1.5 py-0.5 rounded-sm text-[10px] font-mono tabular-nums ${
                      activityTab === 'gifts' ? 'bg-white/20 text-white' : 'bg-[#FFFEFB] text-[#1A1715] border border-[#D6D0C4]'
                    }`}>
                      {giftLogs.length}
                    </span>
                  </button>

                  <button
                    onClick={() => setActivityTab('checkins')}
                    className={`px-3.5 py-2 rounded-sm transition-colors cursor-pointer border-none flex items-center gap-2 whitespace-nowrap ${
                      activityTab === 'checkins' 
                        ? 'bg-[#C55221] text-white font-semibold' 
                        : 'text-[#524C44] hover:text-[#1A1715] bg-transparent'
                    }`}
                  >
                    <UserCheck size={14} className={activityTab === 'checkins' ? 'text-white' : ''} />
                    <span>Recent Check-In Logs</span>
                    <span className={`ml-1 px-1.5 py-0.5 rounded-sm text-[10px] font-mono font-bold tabular-nums ${
                      activityTab === 'checkins' ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}>
                      {checkInLogs.length}
                    </span>
                  </button>
                </div>
              </div>

              {/* TAB CONTENT: RSVP LOGS */}
              {activityTab === 'rsvps' && (
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm overflow-hidden">
                  <div className="px-6 py-3.5 border-b border-[#D6D0C4] bg-[#EFECE5] flex items-center justify-between text-xs text-[#524C44]">
                    <span>Showing recent guest responses across all websites</span>
                    <span className="font-mono text-[11px] font-semibold text-[#1A1715] tabular-nums">
                      {rsvpLogs.length > 0 ? `${Math.min(50, rsvpLogs.filter(log => log.attendance && log.attendance !== 'N/A').length)} records` : '0 records'}
                    </span>
                  </div>

                  <div className="overflow-x-auto max-h-[500px] [scrollbar-width:thin]">
                    <table className="w-full text-left border-collapse font-sans">
                      <thead className="sticky top-0 z-10 bg-[#F8F6F1] border-b border-[#D6D0C4] text-[#524C44] font-mono text-[10px] uppercase font-semibold tracking-widest">
                        <tr>
                          <th className="px-6 py-3.5">Guest Name</th>
                          <th className="px-6 py-3.5">Status</th>
                          <th className="px-6 py-3.5">Wedding Project</th>
                          <th className="px-6 py-3.5">Date Submitted</th>
                          <th className="px-6 py-3.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6D0C4]/60 text-xs">
                        {rsvpLogs.length > 0 ? (
                          rsvpLogs
                            .filter(log => log.attendance && log.attendance !== 'N/A')
                            .slice(0, 50)
                            .map((log) => (
                            <tr 
                              key={log.id} 
                              onClick={() => navigate(`/admin/${log.weddingId}/settings?tab=rsvps&rsvpTab=list`)}
                              className="hover:bg-[#F8F6F1] transition-colors cursor-pointer group"
                            >
                              <td className="px-6 py-4 font-semibold text-[#1A1715]">
                                {log.name || 'Anonymous'}
                              </td>
                              <td className="px-6 py-4">
                                <span className={`text-[9px] uppercase font-extrabold tracking-widest px-2.5 py-1 rounded-full border ${
                                  log.attendance === 'yes' 
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                                    : 'bg-red-50 text-[#C55221] border-red-200'
                                }`}>
                                  {log.attendance === 'yes' ? 'Attending' : 'Declined'}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-[#1A1715] font-serif">
                                {log.weddingName}
                              </td>
                              <td className="px-6 py-4 text-[#524C44] font-mono text-[11px] tabular-nums">
                                {log.createdAt 
                                  ? (typeof log.createdAt.toDate === 'function' ? log.createdAt.toDate() : new Date(log.createdAt)).toLocaleString(undefined, {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })
                                  : 'Just now'
                                }
                              </td>
                              <td className="px-6 py-4 text-right">
                                <span className="text-[#1A1715] group-hover:text-[#C55221] transition-colors flex items-center gap-1 justify-end font-semibold text-[11px]">
                                  View List <ChevronRight size={12} />
                                </span>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="px-6 py-12 text-center text-[#524C44]/75">
                              <Mail size={28} className="mx-auto mb-2 text-neutral-300" />
                              <p className="text-xs font-semibold text-[#1A1715]">No RSVP submissions yet</p>
                              <p className="text-[11px] mt-0.5">Guest responses will appear here in real time as they arrive.</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB CONTENT: GIFT LOGS */}
              {activityTab === 'gifts' && (
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm overflow-hidden">
                  <div className="p-4 border-b border-[#D6D0C4] bg-[#F8F6F1] flex items-center justify-between text-xs text-[#1A1715]">
                    <span>Showing physical gift claims across all registry blocks</span>
                    <span className="font-mono text-[11px] font-semibold text-[#524C44] tabular-nums">
                      {giftLogs.length} records
                    </span>
                  </div>

                  <div className="overflow-x-auto max-h-[500px] [scrollbar-width:thin]">
                    <table className="w-full text-left border-collapse font-sans">
                      <thead className="sticky top-0 z-10 bg-[#F8F6F1] border-b border-[#D6D0C4] text-[#524C44] text-[10px] uppercase font-bold tracking-widest">
                        <tr>
                          <th className="px-6 py-3.5">Purchaser Name</th>
                          <th className="px-6 py-3.5">Status</th>
                          <th className="px-6 py-3.5">Gift Item</th>
                          <th className="px-6 py-3.5">Date Claimed</th>
                          <th className="px-6 py-3.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6D0C4]/60 text-xs">
                        {giftLogs.length > 0 ? (
                          giftLogs
                            .slice(0, 50)
                            .map((log) => (
                            <tr 
                              key={log.id} 
                              onClick={() => navigate(`/admin/${log.weddingId}/settings?tab=gift-tracker`)}
                              className="hover:bg-[#F8F6F1] transition-colors cursor-pointer group"
                            >
                              <td className="px-6 py-4 font-semibold text-[#1A1715]">
                                {log.purchaserName || 'Anonymous'}
                              </td>
                              <td className="px-6 py-4">
                                <span className="text-[9px] uppercase font-extrabold tracking-widest px-2.5 py-1 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
                                  Gift Claimed
                                </span>
                              </td>
                              <td className="px-6 py-4 text-[#1A1715] font-serif">
                                {log.itemName || 'Registry Item'}
                              </td>
                              <td className="px-6 py-4 text-[#524C44] font-mono text-[11px] tabular-nums">
                                {log.createdAt 
                                  ? (typeof log.createdAt.toDate === 'function' ? log.createdAt.toDate() : new Date(log.createdAt)).toLocaleString(undefined, {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })
                                  : 'Just now'
                                }
                              </td>
                              <td className="px-6 py-4 text-right">
                                <span className="text-[#1A1715] group-hover:text-[#C55221] transition-colors flex items-center gap-1 justify-end font-semibold text-[11px]">
                                  View Registry <ChevronRight size={12} />
                                </span>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="px-6 py-12 text-center text-[#524C44]/75">
                              <Gift size={28} className="mx-auto mb-2 text-neutral-300" />
                              <p className="text-xs font-semibold text-[#1A1715]">No gift claims yet</p>
                              <p className="text-[11px] mt-0.5">Claims from your physical gift registries will log here.</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB CONTENT: CHECK-IN LOGS */}
              {activityTab === 'checkins' && (
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm overflow-hidden">
                  <div className="p-4 border-b border-[#D6D0C4] bg-[#F8F6F1] flex items-center justify-between text-xs text-[#1A1715]">
                    <span>Live check-in audit stream recorded by event coordinators</span>
                    <span className="font-mono text-[11px] font-semibold text-[#524C44] tabular-nums">
                      {checkInLogs.length} checked-in guests
                    </span>
                  </div>

                  <div className="overflow-x-auto max-h-[500px] [scrollbar-width:thin]">
                    <table className="w-full text-left border-collapse font-sans">
                      <thead className="sticky top-0 z-10 bg-[#F8F6F1] border-b border-[#D6D0C4] text-[#524C44] text-[10px] uppercase font-bold tracking-widest">
                        <tr>
                          <th className="px-6 py-3.5">Guest Name</th>
                          <th className="px-6 py-3.5">Check-In Status</th>
                          <th className="px-6 py-3.5">Wedding Project</th>
                          <th className="px-6 py-3.5">Check-In Time</th>
                          <th className="px-6 py-3.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6D0C4]/60 text-xs">
                        {checkInLogs.length > 0 ? (
                          checkInLogs
                            .slice(0, 50)
                            .map((log) => (
                            <tr 
                              key={log.id} 
                              onClick={() => navigate(`/admin/${log.weddingId}/settings?tab=attendance`)}
                              className="hover:bg-[#F8F6F1] transition-colors cursor-pointer group"
                            >
                              <td className="px-6 py-4 font-semibold text-[#1A1715]">
                                <div className="flex items-center gap-2">
                                  <span>{log.name || 'Anonymous Guest'}</span>
                                  {log.isVip && (
                                    <span className="bg-[#C55221] text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded-full">
                                      VIP
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <span className="text-[9px] uppercase font-extrabold tracking-widest px-2.5 py-1 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200 inline-flex items-center gap-1">
                                  <UserCheck size={10} /> Checked In
                                </span>
                              </td>
                              <td className="px-6 py-4 text-[#1A1715] font-serif">
                                {log.weddingName}
                              </td>
                              <td className="px-6 py-4 text-[#524C44] font-mono text-[11px] tabular-nums">
                                {log.checkInTime 
                                  ? (typeof log.checkInTime.toDate === 'function' ? log.checkInTime.toDate() : new Date(log.checkInTime)).toLocaleString(undefined, {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })
                                  : 'Checked In'
                                }
                              </td>
                              <td className="px-6 py-4 text-right">
                                <span className="text-[#1A1715] group-hover:text-[#C55221] transition-colors flex items-center gap-1 justify-end font-semibold text-[11px]">
                                  View Attendance <ChevronRight size={12} />
                                </span>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="px-6 py-12 text-center text-[#524C44]/75">
                              <UserCheck size={28} className="mx-auto mb-2 text-neutral-300" />
                              <p className="text-xs font-semibold text-[#1A1715]">No guest check-in logs yet</p>
                              <p className="text-[11px] mt-0.5">When coordinators check guests in at the event, records will show here immediately.</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="max-w-3xl mx-auto">
            <button
              onClick={() => setActiveTab('projects')}
              className="flex items-center gap-2 text-[10px] uppercase font-bold tracking-widest text-[#1A1715] hover:text-[#C55221] transition-colors mb-6 cursor-pointer bg-transparent border-none"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Projects
            </button>
            <div className="mb-12">
              <p className="text-xs uppercase font-bold tracking-[0.3em] text-[#C55221] mb-2">User Dashboard</p>
              <h1 className="font-display-impeccable font-bold text-4xl md:text-5xl text-[#1A1715]">Account Settings</h1>
            </div>

            <div className="space-y-10">
              {/* PROFILE SECTION */}
              <section className="bg-[#FFFEFB] border border-[#D6D0C4] p-8 md:p-10 rounded-sm space-y-8">
                <div className="flex items-center gap-6 pb-8 border-b border-[#D6D0C4]/60">
                  <div className="w-20 h-20 rounded-full bg-[#EFECE5] border border-[#D6D0C4] flex items-center justify-center overflow-hidden">
                    {user?.photoURL ? (
                      <img src={user.photoURL} alt="Profile" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      <UserIcon className="w-8 h-8 text-[#524C44]/75" />
                    )}
                  </div>
                  <div className="flex-1 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        {userProfile?.role === 'premium' ? (
                          <span className="bg-[#C55221] text-white text-[9px] uppercase font-bold tracking-widest px-2.5 py-1 rounded-full flex items-center gap-1">
                            <Sparkles className="w-2.5 h-2.5 fill-current" />
                            Premium Account
                          </span>
                        ) : userProfile?.role === 'standard' ? (
                          <span className="bg-[#C55221]/10 text-[#C55221] border border-[#C55221]/20 text-[9px] uppercase font-bold tracking-widest px-2.5 py-1 rounded-full">
                            Standard Account
                          </span>
                        ) : (
                          <span className="bg-[#EFECE5] text-[#1A1715] text-[9px] uppercase font-bold tracking-widest px-2.5 py-1 border border-[#D6D0C4] rounded-full">
                            Free Account
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-[#524C44] font-bold uppercase tracking-widest mt-3">Manage your account settings</p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4">
                  <div className="space-y-2">
                    <label className="text-[10px] uppercase tracking-widest font-bold text-[#1A1715] flex items-center gap-2">
                      <UserIcon className="w-3 h-3" />
                      Full Name
                    </label>
                    <input 
                      type="text"
                      className="w-full border border-[#D6D0C4] p-4 text-sm font-medium focus:border-[#C55221] outline-none transition-colors bg-[#F8F6F1] focus:bg-[#FFFEFB] rounded-sm"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] uppercase tracking-widest font-bold text-[#1A1715] flex items-center gap-2">
                      <Mail className="w-3 h-3" />
                      Email Address
                    </label>
                    <input 
                      type="text"
                      disabled
                      className="w-full border border-[#D6D0C4] p-4 text-sm font-medium bg-[#EFECE5] text-[#524C44] cursor-not-allowed rounded-sm"
                      value={user?.email || ''}
                    />
                  </div>
                </div>

                <div className="pt-4">
                  <div className="flex items-center gap-3 p-4 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm">
                    <Shield className="w-4 h-4 text-[#C55221]" />
                    <p className="text-[11px] text-[#1A1715] font-medium tracking-wide uppercase">
                      Status: {user?.providerData?.[0]?.providerId === 'google.com' ? 'Connected with Google Account' : 'Standard Email Account'}
                    </p>
                  </div>
                </div>

                <div className="flex justify-end pt-4">
                  <Button
                    onClick={handleSaveAccount}
                    disabled={savingAccount}
                    className="rounded-sm bg-[#C55221] text-white text-[10px] uppercase font-bold tracking-widest px-10 py-5 h-auto hover:bg-[#9F3E16] transition-all cursor-pointer"
                  >
                    {savingAccount ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </section>

              {/* PAYMENT HISTORY */}
              <section className="bg-[#FFFEFB] border border-[#D6D0C4] p-8 md:p-10 rounded-sm space-y-6">
                <h3 className="font-display-impeccable font-bold text-xl text-[#1A1715] border-b border-[#D6D0C4]/60 pb-6">Payment History</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse font-sans text-xs">
                    <thead>
                      <tr className="border-b border-[#D6D0C4] text-[#524C44] text-[10px] uppercase tracking-widest font-bold">
                        <th className="py-3">Item</th>
                        <th className="py-3">Amount</th>
                        <th className="py-3">Method</th>
                        <th className="py-3">Ref No</th>
                        <th className="py-3">Status</th>
                        <th className="py-3">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D6D0C4]/60">
                      {paymentHistory.sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map(p => (
                        <tr key={p.id}>
                          <td className="py-4 font-bold text-[#1A1715]">
                            {p.type === 'plan_upgrade' ? `Plan: ${p.plan?.toUpperCase() || 'Upgrade'}` : 'Extra Website'}
                          </td>
                          <td className="py-4 font-mono tabular-nums">₱{p.amount}</td>
                          <td className="py-4 font-bold uppercase text-[#1A1715]">{p.paymentMethod}</td>
                          <td className="py-4 font-mono text-[#524C44] tabular-nums">{p.referenceNo || '-'}</td>
                          <td className="py-4 font-bold">
                            <span className={`px-2 py-1 text-[9px] rounded-full uppercase tracking-wider ${
                              p.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-[#C55221]'
                            }`}>
                              {p.status || 'Pending'}
                            </span>
                          </td>
                          <td className="py-4 text-[#524C44] font-mono tabular-nums">{p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '-'}</td>
                        </tr>
                      ))}
                      {paymentHistory.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[#524C44]/75">No payment history found.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* SECURITY / DANGER ZONE */}
              <section className="bg-[#FFFEFB] border border-red-200 p-8 md:p-10 rounded-sm">
                <div className="flex items-center gap-3 mb-6">
                  <AlertCircle className="w-5 h-5 text-[#C55221]" />
                  <h3 className="font-display-impeccable font-bold text-xl text-[#1A1715]">Danger Zone</h3>
                </div>
                
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#1A1715] uppercase tracking-widest">Delete My Account</p>
                    <p className="text-xs text-[#1A1715] font-light leading-relaxed">Permanently delete your profile and all associated data.</p>
                  </div>
                  
                  <button
                    onClick={() => setIsDeleteAccountModalOpen(true)}
                    className="border border-[#C55221] text-[#C55221] px-8 py-3 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#C55221] hover:text-white transition-all whitespace-nowrap cursor-pointer"
                  >
                    Delete Account
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* TEMPLATE MODAL */}
      <AnimatePresence>
        {isTemplateModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsTemplateModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-[#FFFEFB] w-full max-w-4xl relative z-10 overflow-hidden shadow-2xl rounded-sm border border-[#D6D0C4]"
            >
              <div className="border-b border-[#D6D0C4] p-8 flex items-center justify-between bg-[#FFFEFB] sticky top-0 z-10">
                <div>
                  <p className="text-[10px] uppercase font-extrabold tracking-[0.25em] text-[#C55221] mb-1">Create Website</p>
                  <h2 className="font-display-impeccable font-bold text-3xl font-semibold text-[#1A1715] tracking-tight">
                    Choose Your Foundation
                  </h2>
                </div>
                <button
                  onClick={() => setIsTemplateModalOpen(false)}
                  className="p-3 hover:bg-[#EFECE5] rounded-full transition-colors text-[#524C44] hover:text-[#1A1715] cursor-pointer"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="p-8 md:p-12 overflow-y-auto max-h-[70vh]">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="group relative border border-[#D6D0C4] rounded-sm hover:border-[#C55221]/50 transition-all duration-300 overflow-hidden bg-[#FFFEFB] flex flex-col justify-between">
                    <div className="aspect-[16/10] bg-[#EFECE5] overflow-hidden flex items-center justify-center relative">
                       <img src={TEMPLATE_1_IMAGES[0]} alt="Template Preview" className="w-full h-full object-cover" />
                       
                       <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                          <button 
                            onClick={() => openPreview('preview-template-1')}
                            className="bg-[#FFFEFB] text-[#1A1715] px-4 py-2.5 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#EFECE5] transition-colors cursor-pointer"
                          >
                            Preview
                          </button>
                          <button 
                            onClick={() => handleSelectTemplate('preview-template-1')}
                            className="bg-[#C55221] text-white px-4 py-2.5 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#9F3E16] transition-colors cursor-pointer"
                          >
                            Select
                          </button>
                       </div>
                    </div>
                    <div className="p-6">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[10px] uppercase font-extrabold tracking-widest text-[#524C44]/75">Template</span>
                        <span className="text-[10px] uppercase font-extrabold tracking-widest text-[#C55221]">Popular</span>
                      </div>
                      <h3 className="font-display-impeccable font-bold text-xl font-semibold text-[#1A1715] mb-2">Essential Modern</h3>
                      <p className="text-sm text-[#1A1715] font-light leading-relaxed">A curated sequence of Story, Timeline, and RSVP. Perfectly balanced for a timeless experience.</p>
                    </div>
                  </div>

                  <div className="group relative border border-[#D6D0C4] rounded-sm hover:border-[#C55221]/50 transition-all duration-300 overflow-hidden bg-[#FFFEFB] flex flex-col justify-between">
                    <div className="aspect-[16/10] bg-[#EFECE5] overflow-hidden flex items-center justify-center relative">
                       <img src="/custom-canvas-thumbnail.png" alt="Custom Canvas Preview" className="w-full h-full object-cover" />
                       
                       <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <button 
                            onClick={() => handleSelectTemplate('custom')}
                            className="bg-[#FFFEFB] text-[#1A1715] px-6 py-2.5 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#EFECE5] transition-colors cursor-pointer"
                          >
                            Start Building
                          </button>
                       </div>
                    </div>
                    <div className="p-6">
                      <span className="text-[10px] uppercase font-extrabold tracking-widest text-[#524C44]/75 block mb-2 font-sans">Full Control</span>
                      <h3 className="font-display-impeccable font-bold text-xl font-semibold text-[#1A1715] mb-2">Custom Canvas</h3>
                      <p className="text-sm text-[#1A1715] font-light leading-relaxed mb-6">Start from scratch. Every block, every page, every section is yours to shape as you wish.</p>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PURCHASE WEBSITE MODAL */}
      <AnimatePresence>
        {isPurchaseWebsiteModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!isSubmittingPurchase) {
                  setIsPurchaseWebsiteModalOpen(false);
                  setPurchaseStep('options');
                }
              }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#FFFEFB] w-full max-w-md relative z-10 p-8 shadow-2xl rounded-sm overflow-hidden border border-[#D6D0C4]"
            >
              {purchaseStep === 'options' ? (
                <>
                  <div className="text-center mb-8">
                    <div className="w-16 h-16 bg-[#C55221]/10 rounded-full flex items-center justify-center mx-auto mb-6">
                      <Sparkles className="w-8 h-8 text-[#C55221]" />
                    </div>
                    <h3 className="font-display-impeccable font-bold text-2xl text-[#1A1715] mb-2">Build Another Wedding</h3>
                    <p className="text-sm text-[#1A1715] font-light leading-relaxed">
                      You've reached your website limit. Buy a new slot to create another beautiful wedding experience.
                    </p>
                  </div>

                  <div className="space-y-4 mb-8">
                    <div className="p-4 border border-[#D6D0C4] bg-[#F8F6F1] flex items-center justify-between rounded-sm">
                       <div>
                         <p className="text-sm font-medium text-[#1A1715]">1 Wedding Website</p>
                         <p className="text-[10px] text-[#524C44]">Includes 100 Guest RSVPs</p>
                       </div>
                       <div className="text-right">
                         <p className="text-2xl font-serif text-[#1A1715] tabular-nums">{weddingPrice}</p>
                         <p className="text-[9px] uppercase font-bold text-[#524C44] tracking-widest">Fixed Price</p>
                       </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      onClick={() => handlePurchaseWebsite('messenger')}
                      className="w-full bg-[#0084FF] text-white py-4 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#0073e6] transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      Buy via Messenger
                    </button>
                    <button
                      onClick={() => setPurchaseStep('gcash')}
                      className="w-full bg-[#C55221] text-white py-4 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#9F3E16] transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      Buy Direct Via GCASH
                    </button>
                    <button
                      onClick={() => setIsPurchaseWebsiteModalOpen(false)}
                      className="w-full bg-[#FFFEFB] text-[#524C44] py-3 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:text-[#1A1715] hover:bg-[#F8F6F1] transition-all mt-2 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  
                  <p className="mt-6 text-[10px] text-[#524C44] text-center font-light leading-relaxed">
                    Choose your preferred method. Direct GCASH payment requests are handled internally and confirmed by admin.
                  </p>
                </>
              ) : (
                <>
                  <div className="text-center mb-6">
                    <h3 className="font-display-impeccable font-bold text-2xl text-[#1A1715] mb-2">Direct GCASH Payment</h3>
                    <p className="text-xs text-[#1A1715] font-light">Scan the QR code and pay exactly <span className="font-bold text-[#1A1715] tabular-nums">₱{weddingPrice}.00</span></p>
                  </div>

                  <div className="flex flex-col items-center gap-6 mb-6">
                    <div className="w-56 h-56 bg-[#FFFEFB] border border-[#D6D0C4] p-2 overflow-hidden flex items-center justify-center rounded-sm">
                      <img 
                        src={gcashQrUrl} 
                        alt="GCASH QR" 
                        className="w-full h-full object-contain"
                        onError={(e) => {
                          e.currentTarget.src = "https://placehold.co/400x400/000000/white?text=GCASH+QR+CODE";
                        }}
                      />
                    </div>
                    
                    <div className="w-full space-y-4">
                      <div className="p-4 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-center">
                        <p className="text-[10px] uppercase font-bold text-[#C55221] tracking-widest mb-1">Account Holder</p>
                        <p className="text-sm font-bold text-[#1A1715] uppercase font-sans">{gcashAccountName}</p>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[10px] uppercase tracking-widest font-bold text-[#1A1715] block mb-1">Reference Number</label>
                        <input
                           type="text"
                           required
                           placeholder="Enter Reference Number (e.g., 13-digit GCash ref)"
                           className="w-full border border-[#D6D0C4] p-4 text-sm font-medium text-[#1A1715] focus:border-[#C55221] outline-none transition-colors bg-[#F8F6F1] rounded-sm"
                           value={paymentReferenceNo}
                           onChange={(e) => setPaymentReferenceNo(e.target.value)}
                        />
                      </div>

                      <div className="space-y-2">
                        <ImageUploadInput 
                          label="Payment Proof (Screenshot)"
                          value={paymentProofUrl}
                          onChange={(url) => setPaymentProofUrl(url)}
                          onMediaLibraryUpdate={addToMediaLibrary}
                          onlyUpload={true}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      onClick={() => handlePurchaseWebsite('gcash')}
                      disabled={isSubmittingPurchase || !paymentProofUrl || !paymentReferenceNo.trim()}
                      className="w-full bg-[#C55221] text-white py-4 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#9F3E16] transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isSubmittingPurchase ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Submit Payment Request'}
                    </button>
                    <button
                      onClick={() => setPurchaseStep('options')}
                      disabled={isSubmittingPurchase}
                      className="w-full bg-[#FFFEFB] text-[#524C44] py-3 text-[10px] uppercase font-bold tracking-widest hover:text-[#1A1715] transition-all cursor-pointer"
                    >
                      Back to Options
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PREVIEW MODAL */}
      <AnimatePresence>
        {isPreviewOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsPreviewOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#FFFEFB] w-full max-w-6xl h-[90vh] relative z-10 flex flex-col shadow-2xl rounded-sm overflow-hidden border border-[#D6D0C4]"
            >
              <div className="border-b border-[#D6D0C4] h-16 flex items-center justify-between px-8 bg-[#FFFEFB] shrink-0">
                <div className="flex items-center gap-4">
                  <div className="w-8 h-8 rounded-full bg-[#EFECE5] flex items-center justify-center text-[#1A1715]">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold uppercase tracking-widest text-[#1A1715]">Template Preview</h3>
                    <p className="text-[10px] text-[#524C44]">Showing {previewTemplate === 'preview-template-1' || previewTemplate === 'template-1' ? 'Essential Modern' : 'Custom Canvas'}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => {
                      if (previewTemplate) handleSelectTemplate(previewTemplate);
                      setIsPreviewOpen(false);
                    }}
                    className="bg-[#C55221] text-white px-6 py-2 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#9F3E16] transition-colors cursor-pointer"
                  >
                    Use This Template
                  </button>
                  <button
                    onClick={() => setIsPreviewOpen(false)}
                    className="p-2 hover:bg-[#EFECE5] rounded-full transition-colors text-[#524C44] hover:text-[#1A1715] cursor-pointer"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>
              </div>
              <div className="flex-1 bg-[#EFECE5] overflow-hidden relative">
                <iframe 
                  src={`/site/${(previewTemplate === 'template-1' || previewTemplate === 'preview-template-1') ? 'preview-johnlucy' : previewTemplate}/home`}
                  className="w-full h-full border-0"
                  title="Template Preview"
                />
                
                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur shadow-sm px-6 py-3 rounded-full border border-[#D6D0C4]">
                  <p className="text-[10px] uppercase font-bold tracking-widest text-[#1A1715] flex items-center gap-2">
                    <Sparkles className="w-3 h-3 text-[#C55221]" />
                    Interactive Preview Mode
                  </p>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DELETE MODAL */}
      <AnimatePresence>
        {isDeleteModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDeleteModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-[#FFFEFB] p-10 w-full max-w-md relative z-10 shadow-2xl rounded-sm border border-[#D6D0C4]"
            >
              <div className="mb-8">
                <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center mb-6">
                  <Trash className="w-6 h-6 text-[#C55221]" />
                </div>
                <h2 className="font-display-impeccable font-bold text-2xl text-[#1A1715] mb-2">
                  Permanently delete?
                </h2>
                <p className="text-sm text-[#1A1715] font-light leading-relaxed">
                  This website and all its content will be lost forever. This action cannot be undone.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <button
                  onClick={confirmDelete}
                  className="w-full bg-[#C55221] text-white py-4 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#9F3E16] transition-all cursor-pointer"
                >
                  Confirm Deletion
                </button>
                <button
                  onClick={() => setIsDeleteModalOpen(false)}
                  className="w-full border border-[#D6D0C4] text-[#1A1715] py-4 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#F8F6F1] transition-all cursor-pointer"
                >
                  Nevermind
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* UPGRADE PREMIUM MODAL */}
      <AnimatePresence>
        {isUpgradeModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsUpgradeModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-[#FFFEFB] max-w-4xl w-full relative z-10 shadow-2xl overflow-hidden font-sans rounded-sm border border-[#D6D0C4]"
            >
              {/* HEADER */}
              <div className="p-8 border-b border-[#D6D0C4] flex items-center justify-between">
                <div>
                  <p className="text-[10px] uppercase font-bold tracking-widest text-[#C55221] mb-1">Transparent Pricing</p>
                  <h3 className="font-display-impeccable font-bold text-3xl text-[#1A1715]">Upgrade Your License</h3>
                </div>
                <button
                  onClick={() => { setIsUpgradeModalOpen(false); setHighlightedPlan(null); }}
                  className="p-2 hover:bg-[#EFECE5] rounded-full text-[#524C44] hover:text-[#1A1715] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* CONTENT */}
              <div className="p-8 bg-[#F8F6F1]/70 max-w-4xl mx-auto w-full">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-stretch">
                  
                  {/* Basic / Free */}
                  <div className="bg-[#FFFEFB] border border-[#D6D0C4] p-8 flex flex-col justify-between rounded-sm">
                    <div className="space-y-6">
                      <div>
                        <h3 className="text-xs uppercase font-extrabold tracking-widest text-[#524C44]">Basic Plan</h3>
                        <div className="mt-4 flex items-baseline">
                          <span className="text-4xl font-extrabold text-[#1A1715]">Free</span>
                        </div>
                        <p className="mt-3 text-[10px] text-[#1A1715] font-medium leading-relaxed">Perfect for getting started with a beautiful digital invitation.</p>
                      </div>
                      <ul className="space-y-3.5 pt-6 border-t border-[#D6D0C4]/60">
                        {['Standard templates (2 themes)', 'Up to 30 guest RSVPs', 'Basic image gallery', 'Gift registry links'].map(f => (
                          <li key={f} className="flex items-start gap-2.5">
                            <Check className="w-4 h-4 text-[#524C44]/75 mt-0.5 shrink-0" />
                            <span className="text-[11px] text-[#1A1715] font-medium">{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="mt-8">
                       <div className="w-full bg-[#EFECE5] border border-[#D6D0C4] text-[#524C44] py-3 text-[9px] uppercase font-black tracking-widest text-center rounded-lg">
                          Active Account
                       </div>
                    </div>
                  </div>

                  {/* Standard */}
                  <div className={`bg-[#FFFEFB] p-8 flex flex-col justify-between relative shadow-xl z-10 transition-all duration-300 rounded-sm ${highlightedPlan === 'standard' ? 'border-2 border-[#C55221]' : 'border-2 border-[#C55221]/70'}`}>
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#C55221] text-white text-[9px] uppercase tracking-widest font-black px-4 py-1 rounded-full">
                      Most Popular
                    </div>
                    <div className="space-y-6">
                      <div>
                        <h3 className="text-xs uppercase font-extrabold tracking-widest text-[#C55221]">Standard Plan</h3>
                        <div className="mt-4 flex items-baseline flex-wrap gap-2 tabular-nums">
                          {getTierDiscount('standard') > 0 || promoDiscount > 0 ? (
                            <>
                              <span className="text-4xl font-extrabold text-[#1A1715]">₱{Math.round(getBasePrice('standard') * (1 - getTierDiscount('standard') / 100) * (1 - promoDiscount / 100))}</span>
                              <span className="text-sm font-bold text-emerald-600">(-{Math.round(((1 - (1 - getTierDiscount('standard') / 100) * (1 - promoDiscount / 100)) * 100))}%)</span>
                              <span className="text-sm font-medium text-[#524C44]/75 line-through">₱{getBasePrice('standard')}</span>
                            </>
                          ) : (
                            <span className="text-4xl font-extrabold text-[#1A1715]">₱{getBasePrice('standard')}</span>
                          )}
                        </div>
                        <p className="mt-3 text-[10px] text-[#1A1715] font-medium font-sans leading-relaxed">One-time payment for full digital access.</p>
                      </div>
                      <ul className="space-y-3.5 pt-6 border-t border-[#D6D0C4]/60">
                        {['Access to all 8 premium themes', 'Unlimited guest RSVPs', 'Advanced analytics dashboard', 'Photo gallery uploads', 'FAQ & dress code sections'].map(f => (
                          <li key={f} className="flex items-start gap-2.5">
                            <Check className="w-4 h-4 text-[#C55221] mt-0.5 shrink-0" />
                            <span className="text-[11px] text-[#1A1715] font-medium">{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="mt-8 space-y-4">
                      <div className="space-y-2">
                         <div className="flex gap-2">
                           <input
                             type="text"
                             placeholder="PROMOCODE"
                             value={promoCode}
                             onChange={e => setPromoCode(e.target.value)}
                             className="h-12 w-full border border-[#D6D0C4] px-4 text-sm font-bold uppercase tracking-widest outline-none focus:border-[#C55221] transition-colors bg-[#FFFEFB] rounded-lg"
                           />
                         </div>
                         {promoError && (
                           <p className="text-[10px] text-[#C55221] font-bold uppercase tracking-wider mt-1">{promoError}</p>
                         )}
                         {promoDiscount > 0 && !promoError && (
                           <p className="text-[10px] text-emerald-600 font-bold uppercase tracking-wider mt-1">✓ Promo Code Applied (-{promoDiscount}%)</p>
                         )}
                      </div>
                      <button 
                        onClick={() => handleUpgradeToPlan('standard')}
                        className="w-full bg-[#C55221] border-2 border-[#C55221] text-white py-4 text-[10px] uppercase font-black tracking-[0.2em] hover:bg-[#9F3E16] hover:border-[#9F3E16] transition-all flex items-center justify-center gap-2 rounded-lg cursor-pointer"
                      >
                        <CreditCard className="w-4 h-4" />
                        Upgrade Now
                      </button>
                    </div>
                  </div>

                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CHECKOUT POP UP MODAL */}
      <AnimatePresence>
        {checkoutPlan && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!isSubmittingCheckout) {
                  setCheckoutPlan(null);
                  setCheckoutStep(null);
                }
              }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#FFFEFB] w-full max-w-md relative z-[310] p-8 shadow-2xl rounded-sm overflow-hidden font-sans border border-[#D6D0C4]"
            >
              {checkoutStep === 'free_confirm' ? (
                <>
                  <div className="text-center mb-6">
                    <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-6">
                      <Check className="w-8 h-8 text-emerald-600" />
                    </div>
                    <h3 className="font-display-impeccable font-bold text-2xl text-[#1A1715] mb-2">Claim Free Promotion</h3>
                    <p className="text-xs text-[#1A1715] font-light leading-relaxed">
                      You are about to activate your upgraded <span className="font-bold text-[#1A1715]">{checkoutPlan === 'standard' ? 'Standard' : 'Premium'} Tier</span> license for free.
                    </p>
                  </div>

                  <div className="space-y-4 mb-8">
                    <div className="p-4 bg-emerald-50/50 border border-emerald-200 rounded-sm flex items-center justify-between text-xs">
                       <div className="text-left font-sans">
                         <p className="text-[10px] uppercase font-bold tracking-widest text-emerald-600">Applied Promo Code</p>
                         <p className="text-xs font-extrabold text-emerald-950 uppercase tracking-widest font-mono mt-1">{promoCode.trim().toUpperCase()}</p>
                       </div>
                       <div className="text-right font-sans">
                         <p className="text-2xl font-black text-emerald-700 tabular-nums">
                           ₱0.00
                         </p>
                         <p className="text-[9px] uppercase font-bold text-emerald-600 tracking-widest">
                           100% OFF CODE
                         </p>
                       </div>
                    </div>

                    <div className="p-4 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-left border-dashed">
                      <p className="text-[10px] uppercase font-bold text-[#524C44] tracking-widest">Authenticity Guaranteed</p>
                      <p className="text-[10px] text-[#1A1715] font-light leading-relaxed mt-1">
                        Original Price: <span className="line-through">₱{checkoutPlan === 'standard' ? getBasePrice('standard') : getBasePrice('premium')}.00</span>.<br/>
                        A fully active, verified 100% discount promotion will be loaded. GCash screenshots or admin manual approvals are not required.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      onClick={() => handleCompleteCheckout('free_confirm')}
                      disabled={isSubmittingCheckout}
                      className="w-full bg-[#C55221] hover:bg-[#9F3E16] text-white py-4 text-[10px] uppercase font-black tracking-widest transition-all flex items-center justify-center gap-2 rounded-sm cursor-pointer border-none"
                    >
                      {isSubmittingCheckout ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Proceed Upgrade'}
                    </button>
                    <button
                      onClick={() => {
                        setCheckoutPlan(null);
                        setCheckoutStep(null);
                      }}
                      disabled={isSubmittingCheckout}
                      className="w-full bg-[#FFFEFB] text-[#524C44] py-3 text-[10px] uppercase font-extrabold tracking-widest hover:text-[#1A1715] transition-all rounded-sm border-none cursor-pointer font-sans"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              ) : checkoutStep === 'options' ? (
                <>
                  <div className="text-center mb-8">
                    <div className="w-16 h-16 bg-[#C55221]/10 rounded-full flex items-center justify-center mx-auto mb-6">
                      <CreditCard className="w-8 h-8 text-[#C55221]" />
                    </div>
                    <h3 className="font-display-impeccable font-bold text-2xl text-[#1A1715] mb-2">Upgrade to {checkoutPlan === 'standard' ? 'Standard' : 'Premium'}</h3>
                    <p className="text-sm text-[#1A1715] font-light leading-relaxed">
                      Choose your preferred payment method below to activate premium features.
                    </p>
                  </div>

                  <div className="space-y-4 mb-8">
                    <div className="bg-[#F8F6F1] p-6 rounded-sm border border-[#D6D0C4] mb-2 font-sans">
                      <div className="flex justify-between items-center mb-4">
                        <span className="text-xs uppercase font-bold text-[#524C44]">Order Summary</span>
                        <span className="bg-[#C55221] text-white text-[10px] uppercase font-black px-3 py-1 rounded-full">
                          {checkoutPlan === 'standard' ? 'Standard' : 'Premium'}
                        </span>
                      </div>
                      <div className="space-y-3">
                        <div className="flex justify-between text-sm">
                          <span className="text-[#1A1715]">Original Price</span>
                          <span className="text-[#1A1715] font-medium line-through decoration-neutral-400 tabular-nums">₱{getBasePrice(checkoutPlan as any)}</span>
                        </div>
                        {getTierDiscount(checkoutPlan as any) > 0 && (
                          <div className="flex justify-between text-sm text-emerald-700 font-medium bg-emerald-50 px-2 py-1 rounded-md">
                            <span>Tier Discount</span>
                            <span className="tabular-nums">-{getTierDiscount(checkoutPlan as any)}%</span>
                          </div>
                        )}
                        {promoDiscount > 0 && (
                          <div className="flex justify-between text-sm text-emerald-700 font-medium bg-emerald-50 px-2 py-1 rounded-md">
                            <span>Promo Discount</span>
                            <span className="tabular-nums">-{promoDiscount}%</span>
                          </div>
                        )}
                        <div className="flex justify-between items-center pt-4 border-t border-[#D6D0C4]">
                          <span className="text-base font-bold text-[#1A1715]">Total Charged</span>
                          <span className="text-2xl font-black text-[#1A1715] tabular-nums">
                            ₱{Math.max(0, Math.round(getBasePrice(checkoutPlan as any) * (1 - getTierDiscount(checkoutPlan as any) / 100) * (1 - promoDiscount / 100)))}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm flex items-center justify-between text-xs">
                      <span className="font-medium text-[#1A1715] uppercase tracking-wider text-[10px]">Applied Promo Code:</span>
                      {promoDiscount > 0 ? (
                        <span className="font-extrabold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded tracking-widest uppercase font-mono">
                          {promoCode.trim().toUpperCase() || 'PROMO'} (-{promoDiscount}%)
                        </span>
                      ) : (
                        <span className="font-semibold text-[#524C44]/75 uppercase text-[10px]">None</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      onClick={() => handleCompleteCheckout('messenger')}
                      className="w-full bg-[#0084FF] text-white py-4 text-[10px] uppercase font-extrabold tracking-widest hover:bg-[#0073e6] transition-all flex items-center justify-center gap-2 rounded-sm cursor-pointer border-none"
                    >
                      Buy via Messenger
                    </button>
                    <button
                      onClick={() => setCheckoutStep('gcash')}
                      className="w-full bg-[#C55221] text-white py-4 text-[10px] uppercase font-extrabold tracking-widest hover:bg-[#9F3E16] transition-all flex items-center justify-center gap-2 rounded-sm cursor-pointer border-none"
                    >
                      Buy Direct Via Gcash
                    </button>
                    <button
                      onClick={() => {
                        setCheckoutPlan(null);
                        setCheckoutStep(null);
                      }}
                      className="w-full bg-[#FFFEFB] text-[#524C44] py-3 text-[10px] uppercase font-extrabold tracking-widest hover:text-[#1A1715] transition-all mt-2 cursor-pointer border-none"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-center mb-6">
                    <h3 className="font-display-impeccable font-bold text-2xl text-[#1A1715] mb-2">Direct GCASH Payment</h3>
                    <p className="text-xs text-[#1A1715] font-light leading-relaxed">
                      Scan the QR code and pay exactly <span className="font-bold text-[#1A1715] tabular-nums">₱{Math.round(getBasePrice(checkoutPlan as any) * (1 - getTierDiscount(checkoutPlan as any) / 100) * (1 - promoDiscount / 100))}.00</span>
                    </p>
                  </div>

                  <div className="flex flex-col items-center gap-6 mb-6">
                    <div className="w-56 h-56 bg-[#FFFEFB] border border-[#D6D0C4] p-2 overflow-hidden flex items-center justify-center rounded-sm">
                      <img 
                        src={gcashQrUrl} 
                        alt="GCASH QR" 
                        className="w-full h-full object-contain"
                        onError={(e) => {
                          e.currentTarget.src = "https://res.cloudinary.com/dmiv8rshm/image/upload/v1717088000/gcash_qr_dummy.png";
                        }}
                      />
                    </div>
                    
                    <div className="w-full space-y-4 text-left">
                      <div className="p-4 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-center">
                        <p className="text-[10px] uppercase font-bold text-[#C55221] tracking-widest mb-1">Account Holder</p>
                        <p className="text-sm font-bold text-[#1A1715] uppercase font-sans text-center w-full block">{gcashAccountName}</p>
                      </div>

                      {promoDiscount > 0 && (
                        <div className="py-2.5 px-4 bg-emerald-50 border border-emerald-200 rounded-sm text-center flex items-center justify-between text-xs">
                          <span className="font-medium text-[#1A1715] text-[10px] uppercase tracking-wider">Promo Applied:</span>
                          <span className="font-bold text-emerald-700 font-mono tracking-widest uppercase">{promoCode.toUpperCase()} (-{promoDiscount}%)</span>
                        </div>
                      )}

                      <div className="space-y-2">
                        <label className="text-[10px] uppercase tracking-widest font-bold text-[#1A1715] block mb-1">Reference Number</label>
                        <input
                          type="text"
                          required
                          placeholder="Enter 13-digit Reference Number"
                          className="w-full border border-[#D6D0C4] p-3.5 text-sm font-medium text-[#1A1715] focus:border-[#C55221] outline-none transition-colors bg-[#F8F6F1] rounded-sm"
                          value={checkoutRefNo}
                          onChange={(e) => setCheckoutRefNo(e.target.value)}
                        />
                      </div>

                      <div className="space-y-2">
                        <ImageUploadInput 
                          label="Payment Proof (Screenshot)"
                          value={checkoutProofUrl}
                          onChange={(url) => setCheckoutProofUrl(url)}
                          onMediaLibraryUpdate={addToMediaLibrary}
                          onlyUpload={true}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      onClick={() => handleCompleteCheckout('gcash')}
                      disabled={isSubmittingCheckout || !checkoutProofUrl || !checkoutRefNo.trim()}
                      className="w-full bg-[#C55221] text-white py-4 text-[10px] uppercase font-extrabold tracking-widest hover:bg-[#9F3E16] transition-all flex items-center justify-center gap-2 disabled:opacity-50 rounded-sm border-none cursor-pointer"
                    >
                      {isSubmittingCheckout ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Submit Payment Request'}
                    </button>
                    <button
                      onClick={() => setCheckoutStep('options')}
                      disabled={isSubmittingCheckout}
                      className="w-full bg-[#FFFEFB] text-[#524C44] py-3 text-[10px] uppercase font-extrabold tracking-widest hover:text-[#1A1715] transition-all rounded-sm border-none cursor-pointer"
                    >
                      Back
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DELETE ACCOUNT MODAL */}
      <AnimatePresence>
        {isDeleteAccountModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDeleteAccountModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-[#FFFEFB] p-10 w-full max-w-md relative z-10 shadow-2xl rounded-sm border border-[#D6D0C4]"
            >
              <div className="mb-8">
                <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center mb-6">
                  <Trash className="w-6 h-6 text-[#C55221]" />
                </div>
                <h2 className="font-display-impeccable font-bold text-2xl text-[#1A1715] mb-2">
                  Delete your account?
                </h2>
                <p className="text-sm text-[#1A1715] font-light leading-relaxed">
                  This will permanently remove your profile, your wedding websites, and all guest data. This action is irreversible.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <div className="space-y-4 mb-4">
                  <p className="text-[10px] uppercase font-bold tracking-widest text-[#524C44]">Type <span className="text-[#C55221] font-black">DELETE</span> to confirm</p>
                  <input 
                    type="text" 
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="Type DELETE here..."
                    className="w-full border border-[#D6D0C4] p-4 text-xs font-bold tracking-widest focus:border-[#C55221] outline-none transition-colors bg-[#F8F6F1] uppercase rounded-sm"
                  />
                </div>
                <button
                  onClick={handleDeleteAccount}
                  disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                  className="w-full bg-[#C55221] text-white py-4 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#9F3E16] transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {isDeletingAccount ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Deleting...
                    </>
                  ) : 'Permanently Delete Account'}
                </button>
                <button
                  onClick={() => setIsDeleteAccountModalOpen(false)}
                  disabled={isDeletingAccount}
                  className="w-full border border-[#D6D0C4] text-[#1A1715] py-4 rounded-sm text-[10px] uppercase font-bold tracking-widest hover:bg-[#F8F6F1] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PURCHASE LIMIT MODAL */}
      <AnimatePresence>
        {isPurchaseLimitModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsPurchaseLimitModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-[#FFFEFB] max-w-md w-full relative z-10 shadow-2xl overflow-hidden font-sans rounded-sm border border-[#D6D0C4]"
            >
              <div className="p-8 border-b border-[#D6D0C4] flex items-center justify-between">
                <div>
                  <p className="text-[10px] uppercase font-bold tracking-widest text-[#C55221] mb-1">Boost Guest Capacity</p>
                  <h3 className="font-display-impeccable font-bold text-2xl text-[#1A1715]">Increase Guest Limit</h3>
                </div>
                <button
                  onClick={() => setIsPurchaseLimitModalOpen(false)}
                  className="p-2 hover:bg-[#EFECE5] rounded-full text-[#524C44] hover:text-[#1A1715] cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-8 space-y-8">
                <div className="space-y-4">
                  <p className="text-[10px] uppercase tracking-widest text-[#524C44] font-bold mb-4">Choose Package</p>
                  <div className="grid grid-cols-2 gap-4">
                    {LIMIT_PACKAGES.map((pkg) => (
                      <button
                        key={pkg.guests}
                        onClick={() => setSelectedLimitPackage(pkg)}
                        className={`p-4 border rounded-sm transition-all text-left cursor-pointer ${
                          selectedLimitPackage?.guests === pkg.guests 
                            ? 'border-[#C55221] bg-red-50/40 ring-1 ring-[#C55221]' 
                            : 'border-[#D6D0C4] hover:border-[#333333] bg-[#F8F6F1]'
                        }`}
                      >
                        <p className="text-sm font-bold text-[#1A1715] tabular-nums">+{pkg.guests} Guests</p>
                        <p className="text-[10px] text-[#524C44] uppercase tracking-widest font-bold mt-1 tabular-nums">₱{pkg.price} PHP</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <button
                    onClick={handleMessageSuperAdmin}
                    disabled={!selectedLimitPackage}
                    className="w-full bg-[#C55221] hover:bg-[#9F3E16] text-white py-5 rounded-sm text-[10px] uppercase font-extrabold tracking-[0.2em] transition-all flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Message SuperAdmin to Pay
                  </button>
                  <p className="text-[9px] text-[#524C44] text-center font-medium uppercase tracking-widest leading-loose">
                    Payments are handled manually via Messenger.<br />Include your package choice in the message.
                  </p>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CART MODAL */}
      <AnimatePresence>
        {showRejectedModal && rejectedPayment && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              className="bg-[#FFFEFB] rounded-sm p-8 max-w-sm w-full shadow-2xl border border-[#D6D0C4] overflow-hidden relative"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-red-100">
                <motion.div 
                  initial={{ width: "100%" }}
                  animate={{ width: "0%" }}
                  transition={{ duration: 10, ease: "linear" }}
                  className="h-full bg-[#C55221]"
                />
              </div>

              <div className="flex flex-col items-center text-center space-y-6">
                <div className="w-20 h-20 bg-red-50 rounded-full flex items-center justify-center">
                  <AlertCircle className="w-10 h-10 text-[#C55221]" />
                </div>
                
                <div className="space-y-2">
                  <h2 className="text-2xl font-black text-[#1A1715] tracking-tight leading-tight">
                    Transaction <br /> Declined
                  </h2>
                  <p className="text-sm text-[#1A1715] font-medium leading-relaxed px-4">
                    Your reference code <span className="font-bold text-[#1A1715]">#{rejectedPayment.referenceNo || rejectedPayment.referenceCode || 'REF-ID'}</span> was rejected by the admin. Please verify and resubmit.
                  </p>
                </div>

                <div className="grid grid-cols-1 w-full gap-3 pt-4">
                  <Button 
                    onClick={handleDismissRejection}
                    className="bg-[#C55221] hover:bg-[#9F3E16] text-white font-bold text-xs uppercase tracking-widest px-8 py-6 rounded-sm transition-all w-full cursor-pointer"
                  >
                    Ok, Got it
                  </Button>
                  <a 
                    href="https://m.me/invitado" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center h-12 bg-[#F8F6F1] hover:bg-[#EFECE5] text-[#1A1715] font-bold text-[10px] uppercase tracking-widest rounded-sm transition-all w-full border border-[#D6D0C4]"
                  >
                    <MessageSquare className="w-3.5 h-3.5 mr-2 font-mono" /> Message Admin
                  </a>
                </div>
                
                <p className="text-[10px] text-[#524C44]/75 font-bold uppercase tracking-widest">Closing in 10 seconds...</p>
              </div>
            </motion.div>
          </div>
        )}

        {isCartModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsCartModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-[#FFFEFB] p-8 max-w-lg w-full relative z-[110] rounded-sm shadow-xl border border-[#D6D0C4]"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="font-display-impeccable font-bold text-xl text-[#1A1715]">Your Payments</h3>
                <button
                  onClick={() => setIsCartModalOpen(false)}
                  className="p-1 text-[#524C44]/75 hover:text-[#1A1715] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4 max-h-[60vh] overflow-y-auto">
                {paymentHistory.sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map(p => (
                  <div key={p.id} className="p-4 border border-[#D6D0C4] rounded-sm flex items-center justify-between">
                    <div>
                      <p className="text-sm font-bold text-[#1A1715]">{p.type === 'plan_upgrade' ? `Plan: ${p.plan?.toUpperCase() || 'Upgrade'}` : 'Extra Website'}</p>
                      <p className="text-[10px] text-[#524C44] font-bold uppercase tracking-widest mt-1 tabular-nums">₱{p.amount}</p>
                    </div>
                    <span className={`px-2 py-1 text-[9px] rounded-full uppercase tracking-wider font-bold ${
                      p.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-[#C55221]'
                    }`}>
                      {p.status || 'Pending'}
                    </span>
                    {(!p.status || p.status === 'pending') && (
                      <button 
                        onClick={() => handleCancelOrder(p)}
                        className="ml-3 text-[10px] text-[#C55221] font-bold hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                ))}
                {paymentHistory.length === 0 && (
                  <p className="text-center text-[#524C44]/75 text-xs py-10">No payments found.</p>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <Footer />
      <FloatingMessengerButton />
    </div>
  );
}