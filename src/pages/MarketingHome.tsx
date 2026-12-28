import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Globe, Settings, ClipboardList, ArrowRight, Check,
  Smartphone, ShieldCheck, Mail, ChevronLeft, ChevronRight, X, ChevronDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, db } from '@/lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, collection, query, where, onSnapshot, getDoc, getDocs } from 'firebase/firestore';
import { isSuperAdmin } from '@/lib/userProfile';
import { PLAN_FEATURES } from '@/lib/limits';
import { WEEKLY_HEADLINES } from '@/lib/weeklyHeadlines';
import { getTemplate1DefaultPages } from '@/lib/templates/template1';
import editorialHeroImg from '@/assets/images/editorial_wedding_hero_1797870973707.jpg';
import editorialStationeryImg from '@/assets/images/editorial_wedding_stationery_1797870973210.jpg';

export function MarketingHome() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [scrollY, setScrollY] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [featuredSampleId, setFeaturedSampleId] = useState('preview-template-1');
  const [featuredSampleIds, setFeaturedSampleIds] = useState<string[]>(['preview-template-1']);
  const [featuredSites, setFeaturedSites] = useState<any[]>([]);
  const [heroActiveIndex, setHeroActiveIndex] = useState(0);
  const [pricingData, setPricingData] = useState<any>(null);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const [headlineIndex, setHeadlineIndex] = useState(0);
  const currentHeroCopy = WEEKLY_HEADLINES[headlineIndex];

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setHeadlineIndex((prev) => (prev + 1) % WEEKLY_HEADLINES.length);
    }, 11000);
    return () => window.clearInterval(intervalId);
  }, []);

  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);

  const handleLogoClick = (e: React.MouseEvent) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const formatWeddingDate = (dateVal: any) => {
    if (!dateVal) return 'June 26, 2026';
    try {
      if (typeof dateVal === 'object') {
        if (typeof dateVal.toDate === 'function') return dateVal.toDate().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
        if (dateVal.seconds) return new Date(dateVal.seconds * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
      }
      const parsed = new Date(dateVal);
      if (!isNaN(parsed.getTime())) return parsed.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
      return String(dateVal);
    } catch { return String(dateVal); }
  };

  const getSiteThumbnail = (site: any) => {
    if (!site) return editorialHeroImg;

    if (site.customPages && site.customPages.length > 0) {
      const homePage = site.customPages.find((p: any) => p.isHome) || site.customPages[0];
      if (homePage?.customSections) {
        for (const section of homePage.customSections) {
          if (section.image?.trim()) return section.image;
        }
      }
    }

    if (site.heroImage?.trim()) return site.heroImage;
    if (site.coverImage?.trim()) return site.coverImage;
    if (site.homeSection?.image?.trim()) return site.homeSection.image;

    if (site.templateId === 'template-1' || !site.templateId) {
      try {
        const defaultPages = getTemplate1DefaultPages(site || {});
        const homePage = defaultPages.find((p: any) => p.isHome) || defaultPages[0];
        if (homePage?.customSections) {
          for (const section of homePage.customSections) {
            if (section.image?.trim()) return section.image;
          }
        }
      } catch (e) {
        console.warn('Error fetching default pages for site thumbnail:', e);
      }
    }

    return editorialHeroImg;
  };

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'globals', 'app_config'), (snap) => {
      if (snap.exists()) setPricingData(snap.data());
    }, (e) => console.error(e));
    return unsub;
  }, []);

  useEffect(() => {
    document.title = 'invitado — Kayo sa "I Do," Kami sa RSVP';
    const handleScroll = () => {
      setScrollY(window.scrollY);
      setHeaderScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return unsub;
  }, [navigate]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('showTerms') === 'true') {
      setShowTermsModal(true);
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (params.get('showPrivacy') === 'true') {
      setShowPrivacyModal(true);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchConfig = async () => {
      try {
        const snap = await getDoc(doc(db, 'globals', 'app_config'));
        if (!cancelled) {
          if (snap.exists()) {
            const data = snap.data();
            setFeaturedSampleId(data?.featuredSampleSiteId || 'preview-template-1');
            if (Array.isArray(data?.featuredSampleSiteIds) && data.featuredSampleSiteIds.length > 0) {
              setFeaturedSampleIds(data.featuredSampleSiteIds);
            } else if (data?.featuredSampleSiteId) {
              setFeaturedSampleIds([data.featuredSampleSiteId]);
            } else {
              setFeaturedSampleIds(['preview-template-1']);
            }
          } else {
            setFeaturedSampleId('preview-template-1');
            setFeaturedSampleIds(['preview-template-1']);
          }
        }
      } catch (err: any) {
        console.warn('[MarketingHome]', err?.message);
      }
    };
    fetchConfig();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchFeatured = async () => {
      try {
        const snaps = await Promise.all(featuredSampleIds.map(id => getDoc(doc(db, 'settings', id))));
        const sitesMap = new Map<string, any>();

        snaps.forEach((snap, idx) => {
          const reqId = featuredSampleIds[idx];
          if (snap.exists()) {
            sitesMap.set(snap.id, { id: snap.id, ...snap.data() });
          } else if (reqId === 'preview-template-1' || reqId === 'preview-demo' || reqId === 'demo') {
            sitesMap.set('preview-template-1', {
              id: 'preview-template-1',
              coupleNames: 'John & Lucy',
              slug: 'johnlucy',
              weddingDate: 'June 26, 2026',
              templateId: 'template-1',
              ownerId: 'system_template',
              heroImage: editorialHeroImg,
              isPublished: true,
              siteStyles: {
                palette: ['#FFFFFF', '#EEEDEB', '#E1CCBE', '#757263', '#000000'],
                fontPack: { heading: 'Forum', body: 'Forum' }
              }
            });
          }
        });

        try {
          const q = query(collection(db, 'settings'), where('isFeatured', '==', true));
          const featuredSnap = await getDocs(q);
          featuredSnap.docs.forEach(d => {
            if (!sitesMap.has(d.id)) {
              sitesMap.set(d.id, { id: d.id, ...d.data() });
            }
          });
        } catch (e) {
          console.warn('[MarketingHome] Failed to query isFeatured sites:', e);
        }

        if (!cancelled) {
          const finalSites = Array.from(sitesMap.values()).filter(site => site.id !== 'preview-demo' && site.coupleNames !== 'Sarah & Thomas');
          setFeaturedSites(finalSites);
        }
      } catch (e) {
        console.error(e);
      }
    };
    fetchFeatured();
    return () => { cancelled = true; };
  }, [featuredSampleIds]);

  useEffect(() => {
    if (featuredSites.length <= 1) return;
    const interval = setInterval(() => {
      setHeroActiveIndex((prev) => (prev + 1) % featuredSites.length);
    }, 6000);
    return () => clearInterval(interval);
  }, [featuredSites, heroActiveIndex]);

  const getFeaturedLink = (idOrSlug: string) => {
    if (!idOrSlug) return '/site/preview-template-1/home';
    if (idOrSlug === 'preview-deliojoy') return '/site/featured/deliojoy/home';
    if (idOrSlug.startsWith('preview-') || idOrSlug.startsWith('template-') || idOrSlug.startsWith('sample-')) {
      return `/site/${idOrSlug}/home`;
    }
    return `/site/preview-${idOrSlug}/home`;
  };

  const progress = Math.min(1, scrollY / 400);
  const tilt = 6 * (1 - progress);
  const scale = 0.98 + (0.02 * progress);

  const templates = [
    { name: 'Rose Red', style: 'Romantic', desc: 'Soft warm tones and editorial serif typography for floral-inspired weddings.', colors: ['#FFFFFF', '#F8DFDB', '#FC221C', '#40140F', '#1A1715'], palette: 'Rose · Blush · Ivory' },
    { name: 'Classic Navy', style: 'Traditional', desc: 'Refined navy palette with crisp contrast for timeless ceremonies.', colors: ['#FFFFFF', '#E0E0DB', '#253551', '#2A2829', '#1A1715'], palette: 'Navy · Silver · White' },
    { name: 'Golden Sun', style: 'Vibrant', desc: 'Warm amber tones paired with charcoal ink for bright celebrations.', colors: ['#FFFFFF', '#F4F4F3', '#FFC700', '#383838', '#1A1715'], palette: 'Gold · Charcoal · Cream' },
    { name: 'Rustic Red', style: 'Bohemian', desc: 'Earthy terracotta with sage green for outdoor courtyard weddings.', colors: ['#F5F5F5', '#EAE6E1', '#A74D4A', '#818B7E', '#1A1715'], palette: 'Terracotta · Sage · Sand' },
    { name: 'Minimal Mono', style: 'Modern', desc: 'Clean, high-contrast monochrome composition for minimalist couples.', colors: ['#FAFAFA', '#FFFFFF', '#DCDCDC', '#1C1C1C', '#1A1715'], palette: 'Ink · White · Stone' },
    { name: 'Neutral Taupe', style: 'Minimalist', desc: 'Warm earthy neutrals for a calm, refined architectural feel.', colors: ['#FFFFFF', '#EEEDEB', '#E1CCBE', '#757263', '#1A1715'], palette: 'Taupe · Beige · Stone' },
    { name: 'Blue Sky', style: 'Serene', desc: 'Cool coastal blues and soft slate for seaside celebrations.', colors: ['#FFFFFF', '#EAEAEE', '#8EB6DC', '#1470AF', '#1A1715'], palette: 'Sky · Ocean · Pearl' },
    { name: 'Olive Grove', style: 'Organic', desc: 'Botanical olive greens and warm cream for garden and vineyard venues.', colors: ['#FEFFE9', '#FFFDC1', '#DFE777', '#B8BC7F', '#2E3105'], palette: 'Olive · Moss · Gold' },
  ];

  const scrollRef = React.useRef<HTMLDivElement>(null);
  const scroll = (dir: 'left' | 'right') => {
    if (scrollRef.current) {
      const { scrollLeft, clientWidth } = scrollRef.current;
      const offset = dir === 'left' ? -(clientWidth * 0.8) : (clientWidth * 0.8);
      scrollRef.current.scrollTo({ left: scrollLeft + offset, behavior: 'smooth' });
    }
  };

  const steps = [
    {
      n: '01',
      icon: <Globe className="w-4 h-4" />,
      title: 'Choose Your Palette & Typography',
      desc: 'Start with 12 curated color palettes or build custom sections. Switch palettes, Google Fonts, and navigation styles in real time.'
    },
    {
      n: '02',
      icon: <Settings className="w-4 h-4" />,
      title: 'Compose Details & Guest List',
      desc: 'Add ceremony maps, wedding party roles, FAQs, gift registries, and import your guest spreadsheet with party groupings.'
    },
    {
      n: '03',
      icon: <ClipboardList className="w-4 h-4" />,
      title: 'Collect RSVPs & Seat Guests',
      desc: 'Share your custom invitation link. Track live guest confirmations, assign banquet tables, and check guests in at the venue.'
    },
  ];

  const currentHeroSite = featuredSites[heroActiveIndex] || (featuredSites.length > 0 ? featuredSites[0] : {
    id: 'preview-template-1',
    coupleNames: 'John & Lucy',
    slug: 'johnlucy',
    weddingDate: 'June 26, 2026',
    heroImage: editorialHeroImg,
    siteStyles: {
      palette: ['#FFFFFF', '#EEEDEB', '#E1CCBE', '#757263', '#000000'],
      fontPack: { heading: 'Forum', body: 'Forum' }
    }
  });

  const standardPrice = pricingData?.pricingTiers?.standard
    ? Math.round(pricingData.pricingTiers.standard.price * (1 - pricingData.pricingTiers.standard.discount / 100))
    : 750;

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#1A1715] flex flex-col font-sans relative overflow-x-hidden">
      <style>{`html { scroll-behavior: smooth !important; }`}</style>

      {/* Top Navigation — Clean 3-Zone Contract */}
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-200 ${
          headerScrolled
            ? 'bg-[#F8F6F1]/95 backdrop-blur-md border-b border-[#D6D0C4]'
            : 'bg-[#F8F6F1]/80 backdrop-blur-sm border-b border-transparent'
        }`}
      >
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            onClick={handleLogoClick}
            className="font-display-impeccable text-xl font-bold tracking-tight text-[#1A1715] lowercase whitespace-nowrap shrink-0 hover:opacity-80 transition-opacity"
          >
            invitado
          </Link>

          <nav className="hidden lg:flex items-center gap-7 text-[13px] font-medium text-[#524C44]">
            <a href="#how-it-works" className="hover:text-[#C55221] transition-colors whitespace-nowrap shrink-0">How It Works</a>
            <a href="#templates" className="hover:text-[#C55221] transition-colors whitespace-nowrap shrink-0">Templates</a>
            <a href="#pricing" className="hover:text-[#C55221] transition-colors whitespace-nowrap shrink-0">Pricing</a>
            <a href="#faq" className="hover:text-[#C55221] transition-colors whitespace-nowrap shrink-0">FAQs</a>
            <a href="#contact" className="hover:text-[#C55221] transition-colors whitespace-nowrap shrink-0">Contact</a>
          </nav>

          <div className="hidden lg:flex items-center gap-4 shrink-0">
            <Link
              to={user ? (isSuperAdmin(user?.email, user?.uid) ? '/superadmin' : '/dashboard') : '/login'}
              className="bg-[#C55221] hover:bg-[#9F3E16] text-white font-mono text-xs uppercase tracking-wider font-semibold px-4 py-2 rounded-sm transition-colors whitespace-nowrap shrink-0"
            >
              {user ? (isSuperAdmin(user?.email, user?.uid) ? 'Control Panel' : 'Dashboard') : 'Get Started'}
            </Link>
          </div>

          <button
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            className="lg:hidden p-2 rounded-sm border border-[#D6D0C4] bg-[#FFFEFB] text-[#1A1715] cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 12h16" /><path d="M4 18h16" /><path d="M4 6h16" />
            </svg>
          </button>
        </div>
      </header>

      {/* Mobile Menu Drawer */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-[#F8F6F1] flex flex-col p-6"
          >
            <div className="flex justify-between items-center pb-5 border-b border-[#D6D0C4]">
              <span className="font-display-impeccable text-xl font-bold tracking-tight text-[#1A1715] lowercase">
                invitado
              </span>
              <button
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="p-2 rounded-sm border border-[#D6D0C4] bg-[#FFFEFB] text-[#1A1715] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex flex-col divide-y divide-[#D6D0C4] mt-4">
              {[
                ['#how-it-works', 'How It Works'],
                ['#templates', 'Templates'],
                ['#pricing', 'Pricing'],
                ['#faq', 'FAQs'],
                ['#contact', 'Contact']
              ].map(([href, label]) => (
                <a
                  key={href}
                  href={href}
                  onClick={() => setMenuOpen(false)}
                  className="py-4 font-display-impeccable text-2xl font-bold text-[#1A1715] hover:text-[#C55221] transition-colors"
                >
                  {label}
                </a>
              ))}
            </nav>
            <div className="mt-auto flex flex-col gap-3 pt-6 border-t border-[#D6D0C4]">
              {user ? (
                <Link
                  to={isSuperAdmin(user?.email, user?.uid) ? '/superadmin' : '/dashboard'}
                  onClick={() => setMenuOpen(false)}
                  className="text-center bg-[#C55221] text-white rounded-sm py-3 text-xs font-mono uppercase tracking-wider font-semibold"
                >
                  {isSuperAdmin(user?.email, user?.uid) ? 'Control Panel' : 'Go to Dashboard'}
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                    className="text-center border border-[#D6D0C4] bg-[#FFFEFB] rounded-sm py-3 text-xs font-mono uppercase tracking-wider font-semibold text-[#1A1715]"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                    className="text-center bg-[#C55221] text-white rounded-sm py-3 text-xs font-mono uppercase tracking-wider font-semibold"
                  >
                    Create Your Invitation
                  </Link>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hero Section — Screen 1 */}
      <section className="relative min-h-[100svh] flex flex-col justify-between pt-16 editorial-grid-bg border-b border-[#D6D0C4]">
        <div className="flex-1 flex items-center justify-center px-6 py-8 md:py-12">
          <div className="max-w-6xl mx-auto w-full">
            <div className="max-w-5xl mx-auto text-center">
              <div className="min-h-[250px] sm:min-h-[280px] md:min-h-[330px] flex flex-col justify-center mb-6">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={headlineIndex}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 1.6, ease: 'easeInOut' }}
                  >
                    <p className="font-mono text-xs md:text-sm uppercase tracking-[0.22em] text-[#C55221] font-semibold mb-5">
                      {currentHeroCopy.eyebrow}
                    </p>
                    <h1
                      className="font-display-impeccable font-bold text-[#1A1715] leading-[0.98] tracking-tight mb-6 mx-auto"
                      style={{ fontSize: 'clamp(2.85rem, 6.2vw, 5.75rem)' }}
                    >
                      {currentHeroCopy.headline}
                    </h1>
                    <p className="text-lg sm:text-xl md:text-2xl text-[#524C44] max-w-3xl mx-auto leading-relaxed">
                      {currentHeroCopy.description}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-8">
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center gap-2.5 bg-[#C55221] hover:bg-[#9F3E16] text-white font-mono text-xs sm:text-sm uppercase tracking-wider font-semibold px-9 py-4 rounded-sm transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Start Free Invitation</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to={getFeaturedLink(currentHeroSite?.slug || currentHeroSite?.id || featuredSampleId)}
                  className="inline-flex items-center justify-center gap-2.5 bg-[#FFFEFB] hover:bg-[#EFECE5] text-[#1A1715] border border-[#D6D0C4] font-mono text-xs sm:text-sm uppercase tracking-wider font-semibold px-8 py-4 rounded-sm transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Preview Live Demo</span>
                </Link>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs sm:text-sm font-mono text-[#524C44]">
                <span>No credit card required</span>
                <span aria-hidden="true">·</span>
                <span>Free plan included</span>
                <span aria-hidden="true">·</span>
                <span>12 curated palettes</span>
              </div>
            </div>
          </div>
        </div>

        {/* Capability Strip docked to bottom of Hero screen */}
        <div className="w-full py-6 md:py-7 px-6 bg-[#EFECE5] border-t border-[#D6D0C4]">
          <div className="max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 md:gap-6">
            {[
              'Real-Time RSVPs',
              '12 Curated Palettes',
              'Seating Planner',
              'Photo Galleries',
              'Gift Registry',
              'Excel & Word Export'
            ].map((feature, idx) => (
              <div key={feature} className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-[#C55221] tabular-nums">
                  0{idx + 1}
                </span>
                <span className="text-xs sm:text-[13px] font-semibold text-[#1A1715] tracking-tight">{feature}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live Demo Showcase — Screen 2 */}
      <section id="live-demo" className="min-h-[100svh] flex flex-col justify-center py-16 px-6 scroll-mt-16 bg-[#F8F6F1] border-b border-[#D6D0C4]">
        <div className="max-w-5xl mx-auto w-full">
          {/* Live Featured Site Browser Frame */}
          <div
            className="relative w-full mx-auto"
            style={{ transform: `perspective(1200px) rotateX(${tilt}deg) scale(${scale})` }}
          >
            <div className="rounded-sm overflow-hidden border border-[#D6D0C4] shadow-xl bg-[#1A1715]">
              {/* Crisp Browser Chrome */}
              <div className="bg-[#EFECE5] border-b border-[#D6D0C4] px-4 py-2.5 flex items-center justify-between gap-4 select-none">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C55221]/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#CC8800]/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#524C44]/40" />
                </div>
                <div className="flex-1 max-w-md mx-auto bg-[#FFFEFB] rounded-sm px-3 py-1 text-[11px] text-[#524C44] font-mono border border-[#D6D0C4] truncate text-center">
                  invitado.app/site/{currentHeroSite?.slug || currentHeroSite?.id || 'johnlucy'}
                </div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#524C44] hidden sm:inline">
                  Live Demo
                </span>
              </div>

              {/* Preview Viewport */}
              <div className="relative w-full aspect-[16/9] min-h-[340px] md:min-h-[480px] overflow-hidden group/browser flex flex-col justify-between">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentHeroSite?.id || 'demo'}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.5 }}
                    className="absolute inset-0 w-full h-full"
                  >
                    <img
                      src={getSiteThumbnail(currentHeroSite)}
                      alt={currentHeroSite?.coupleNames || 'Wedding invitation preview'}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background: 'linear-gradient(180deg, rgba(26,23,21,0.22) 0%, rgba(26,23,21,0.38) 50%, rgba(26,23,21,0.88) 100%)'
                      }}
                    />
                  </motion.div>
                </AnimatePresence>

                <div className="relative z-10 p-5 flex justify-between items-center">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-[#F8F6F1]/90 bg-[#1A1715]/70 px-3 py-1 rounded-sm border border-[#F8F6F1]/20">
                    Interactive Guest View
                  </span>

                  {featuredSites.length > 1 && (
                    <div className="bg-[#1A1715]/70 border border-[#F8F6F1]/20 px-2.5 py-1.5 rounded-sm flex items-center gap-1.5">
                      {featuredSites.map((_, idx) => (
                        <button
                          key={idx}
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setHeroActiveIndex(idx); }}
                          aria-label={`View featured site ${idx + 1}`}
                          className={`h-1.5 rounded-sm transition-all cursor-pointer ${heroActiveIndex === idx ? 'w-5 bg-[#F8F6F1]' : 'w-2 bg-[#F8F6F1]/40 hover:bg-[#F8F6F1]/75'}`}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {featuredSites.length > 1 && (
                  <>
                    <button
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setHeroActiveIndex((prev) => (prev - 1 + featuredSites.length) % featuredSites.length); }}
                      className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-sm bg-[#1A1715]/70 hover:bg-[#C55221] text-white flex items-center justify-center transition-colors border border-[#F8F6F1]/20 z-20 cursor-pointer"
                      aria-label="Previous Featured Site"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setHeroActiveIndex((prev) => (prev + 1) % featuredSites.length); }}
                      className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-sm bg-[#1A1715]/70 hover:bg-[#C55221] text-white flex items-center justify-center transition-colors border border-[#F8F6F1]/20 z-20 cursor-pointer"
                      aria-label="Next Featured Site"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}

                <div className="relative z-10 p-6 md:p-10 text-left flex flex-col md:flex-row md:items-end justify-between gap-6">
                  <div className="space-y-2 max-w-xl">
                    <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F8F6F1]/75">
                      {formatWeddingDate(currentHeroSite?.weddingDate)}
                    </p>
                    <h2
                      className="text-3xl md:text-5xl font-normal tracking-wide text-[#F8F6F1] capitalize font-serif"
                      style={{ fontFamily: currentHeroSite?.siteStyles?.fontPack?.heading || 'inherit' }}
                    >
                      {currentHeroSite?.coupleNames || 'John & Lucy'}
                    </h2>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[#F8F6F1]/70">Palette</span>
                      <div className="flex gap-1">
                        {(currentHeroSite?.siteStyles?.palette || ['#FFFFFF', '#EEEDEB', '#E1CCBE', '#757263']).slice(0, 4).map((c: string, idx: number) => (
                          <span key={idx} className="w-3 h-3 rounded-sm border border-white/30" style={{ backgroundColor: c }} />
                        ))}
                      </div>
                    </div>
                  </div>

                  <Link
                    to={getFeaturedLink(currentHeroSite?.slug || currentHeroSite?.id)}
                    className="inline-flex items-center gap-2 bg-[#FFFEFB] text-[#1A1715] hover:bg-[#EFECE5] px-5 py-2.5 rounded-sm font-mono text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap self-start md:self-auto"
                  >
                    <span>Open Invitation</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="min-h-[100svh] flex flex-col justify-center py-20 px-6 scroll-mt-16 border-b border-[#D6D0C4]">
        <div className="max-w-6xl mx-auto w-full">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-end mb-14">
            <div className="lg:col-span-7">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C55221] font-semibold mb-3">
                01 · Workflow
              </p>
              <h2 className="font-display-impeccable text-3xl md:text-5xl font-bold text-[#1A1715] leading-[1.08] tracking-tight">
                From blank slate to live invitation in minutes.
              </h2>
            </div>
            <div className="lg:col-span-5">
              <p className="text-[#524C44] text-sm md:text-base leading-relaxed">
                Every control—theme palettes, custom page blocks, RSVP questions, and banquet table assignments—lives in one structured studio.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 border border-[#D6D0C4] bg-[#FFFEFB] divide-y md:divide-y-0 md:divide-x divide-[#D6D0C4] rounded-sm">
            {steps.map((step) => (
              <div key={step.n} className="p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#D6D0C4]">
                    <span className="font-mono text-2xl font-bold text-[#C55221] tabular-nums">{step.n}</span>
                    <div className="w-8 h-8 rounded-sm bg-[#EFECE5] text-[#1A1715] flex items-center justify-center border border-[#D6D0C4]">
                      {step.icon}
                    </div>
                  </div>
                  <h3 className="font-display-impeccable font-bold text-[#1A1715] text-lg mb-3">{step.title}</h3>
                  <p className="text-[#524C44] text-sm leading-relaxed">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Templates & Editorial Showcase */}
      <section id="templates" className="min-h-[100svh] flex flex-col justify-center py-20 px-6 scroll-mt-16 bg-[#EFECE5]/60 border-b border-[#D6D0C4]">
        <div className="max-w-6xl mx-auto w-full">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch mb-14">
            <div className="lg:col-span-7 flex flex-col justify-between bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm p-8 md:p-10">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C55221] font-semibold mb-3">
                  02 · Signature Palettes
                </p>
                <h2 className="font-display-impeccable text-3xl md:text-5xl font-bold text-[#1A1715] leading-[1.08] tracking-tight mb-4">
                  Twelve curated wedding palettes.
                </h2>
                <p className="text-[#524C44] text-sm md:text-base leading-relaxed max-w-xl mb-8">
                  Switch color palettes and serif or neo-grotesque typography pairings at any time without losing content, custom blocks, or RSVP records.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[#D6D0C4]">
                <Link
                  to={getFeaturedLink(currentHeroSite?.slug || currentHeroSite?.id || featuredSampleId)}
                  className="inline-flex items-center gap-2 bg-[#C55221] hover:bg-[#9F3E16] text-white font-mono text-xs uppercase tracking-wider font-semibold px-5 py-2.5 rounded-sm transition-colors"
                >
                  <span>Launch Interactive Demo</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    onClick={() => scroll('left')}
                    aria-label="Scroll templates left"
                    className="w-9 h-9 rounded-sm bg-[#FFFEFB] border border-[#D6D0C4] hover:border-[#C55221] text-[#1A1715] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => scroll('right')}
                    aria-label="Scroll templates right"
                    className="w-9 h-9 rounded-sm bg-[#FFFEFB] border border-[#D6D0C4] hover:border-[#C55221] text-[#1A1715] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 border border-[#D6D0C4] rounded-sm overflow-hidden bg-[#FFFEFB]">
              <img
                src={editorialStationeryImg}
                alt="Fine-art wedding stationery suite"
                referrerPolicy="no-referrer"
                className="w-full h-full max-h-[360px] lg:max-h-full object-cover"
              />
            </div>
          </div>

          <div
            ref={scrollRef}
            className="flex gap-5 overflow-x-auto pb-4 snap-x snap-mandatory scroll-smooth"
            style={{ msOverflowStyle: 'none', scrollbarWidth: 'none' }}
          >
            {templates.map((tpl, i) => (
              <div
                key={tpl.name}
                className="flex-none w-[82%] sm:w-[46%] lg:w-[23.5%] snap-start bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm overflow-hidden flex flex-col hover:border-[#C55221] transition-colors"
              >
                <div className="h-2.5 flex border-b border-[#D6D0C4]">
                  {tpl.colors.map((c, idx) => (
                    <div key={idx} className="flex-1" style={{ backgroundColor: c }} />
                  ))}
                </div>
                <div className="p-6 flex flex-col flex-1">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#524C44] mb-3">
                    <span>{tpl.style}</span>
                    <span className="tabular-nums">0{i + 1}</span>
                  </div>
                  <h3 className="font-display-impeccable font-bold text-[#1A1715] text-base mb-2">{tpl.name}</h3>
                  <p className="text-[#524C44] text-xs leading-relaxed flex-1">{tpl.desc}</p>
                  <div className="mt-5 pt-3 border-t border-[#D6D0C4]">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-[#524C44]">{tpl.palette}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="min-h-[100svh] flex flex-col justify-center py-20 px-6 scroll-mt-16 border-b border-[#D6D0C4]">
        <div className="max-w-5xl mx-auto w-full">
          <div className="text-center mb-14">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C55221] font-semibold mb-3">
              03 · Transparent Pricing
            </p>
            <h2 className="font-display-impeccable text-3xl md:text-5xl font-bold text-[#1A1715] leading-tight mb-3">
              One-time payment. Yours for the whole celebration.
            </h2>
            <p className="text-[#524C44] text-sm md:text-base max-w-lg mx-auto">
              Start on the free plan with no credit card. Upgrade once when you need up to 100 guests, all palettes, and unlimited pages.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch max-w-4xl mx-auto">
            {/* Free Tier */}
            <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm p-8 flex flex-col">
              <div className="mb-8 pb-6 border-b border-[#D6D0C4]">
                <p className="font-mono text-[11px] uppercase tracking-widest font-semibold text-[#524C44] mb-3">
                  For intimate weddings · Free
                </p>
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="font-display-impeccable text-5xl font-bold text-[#1A1715] tabular-nums">₱0</span>
                  <span className="font-mono text-xs text-[#524C44]">forever free</span>
                </div>
                <p className="text-[#524C44] text-sm">{PLAN_FEATURES.free.summary}</p>
              </div>
              <ul className="space-y-3 flex-1 mb-8">
                {PLAN_FEATURES.free.features.map(f => (
                  <li key={f} className="flex items-center gap-3 text-sm text-[#1A1715]">
                    <Check className="w-4 h-4 text-[#524C44] shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Link
                to="/login"
                className="block text-center border border-[#D6D0C4] hover:border-[#C55221] hover:text-[#C55221] bg-[#F8F6F1] text-[#1A1715] font-mono text-xs uppercase tracking-wider font-semibold py-3.5 rounded-sm transition-colors"
              >
                Get Started Free
              </Link>
            </div>

            {/* Standard Tier */}
            <div className="bg-[#1A1715] text-[#F8F6F1] border border-[#1A1715] rounded-sm p-8 flex flex-col relative">
              <div className="mb-8 pb-6 border-b border-[#F8F6F1]/15">
                <div className="flex items-center justify-between mb-3">
                  <p className="font-mono text-[11px] uppercase tracking-widest font-semibold text-[#CC8800]">
                    For full-scale weddings · Standard
                  </p>
                  <span className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#F8F6F1] bg-[#C55221] px-2.5 py-0.5 rounded-sm">
                    Popular
                  </span>
                </div>
                {pricingData?.pricingTiers?.standard ? (
                  <div>
                    <div className="flex items-baseline gap-3 mb-1">
                      <span className="font-display-impeccable text-5xl font-bold text-[#F8F6F1] tabular-nums">
                        ₱{standardPrice}
                      </span>
                      {pricingData.pricingTiers.standard.discount > 0 && (
                        <>
                          <span className="text-[#F8F6F1]/40 line-through text-base font-mono tabular-nums">
                            ₱{pricingData.pricingTiers.standard.price}
                          </span>
                          <span className="text-[#CC8800] text-xs font-mono font-bold tabular-nums">
                            -{pricingData.pricingTiers.standard.discount}%
                          </span>
                        </>
                      )}
                    </div>
                    {pricingData.validUntil && (
                      <p className="text-[#F8F6F1]/60 font-mono text-xs">
                        Offer ends {new Date(pricingData.validUntil).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex items-baseline gap-2 mb-2">
                    <span className="font-display-impeccable text-5xl font-bold text-[#F8F6F1] tabular-nums">₱750</span>
                    <span className="font-mono text-xs text-[#F8F6F1]/60">one-time payment</span>
                  </div>
                )}
                <p className="text-[#F8F6F1]/70 text-sm mt-2">{PLAN_FEATURES.standard.summary}</p>
              </div>
              <ul className="space-y-3 flex-1 mb-8">
                {PLAN_FEATURES.standard.features.map(f => (
                  <li key={f} className="flex items-center gap-3 text-sm text-[#F8F6F1]/90">
                    <Check className="w-4 h-4 text-[#CC8800] shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Link
                to="/login"
                className="block text-center bg-[#C55221] hover:bg-[#9F3E16] text-white font-mono text-xs uppercase tracking-wider font-semibold py-3.5 rounded-sm transition-colors"
              >
                Buy Standard Plan
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* FAQs */}
      <section id="faq" className="min-h-[100svh] flex flex-col justify-center py-20 px-6 scroll-mt-16 bg-[#EFECE5]/40 border-b border-[#D6D0C4]">
        <div className="max-w-4xl mx-auto w-full">
          <div className="mb-12">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C55221] font-semibold mb-3">
              04 · Questions
            </p>
            <h2 className="font-display-impeccable text-3xl md:text-5xl font-bold text-[#1A1715] leading-tight">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="border border-[#D6D0C4] bg-[#FFFEFB] divide-y divide-[#D6D0C4] rounded-sm">
            {[
              {
                q: 'How do guests RSVP?',
                a: 'Guests open your custom invitation URL on any phone or desktop, search for their name, confirm attendance for themselves and companions, and answer any custom questions. Responses appear immediately in your Guest List.'
              },
              {
                q: 'Can I customize colors, images, and fonts?',
                a: 'Yes. Switch between 12 curated color palettes (3 included on Free, all 12 plus custom colors on Standard) and typography pairings, upload custom logos and photos on Standard, configure background music, and rearrange pages like Story, Entourage, Attire, Gift Registry, and FAQs.'
              },
              {
                q: 'Is there a free plan?',
                a: 'Yes. The Free plan includes 1 wedding website, up to 30 guest RSVPs, 3 curated color palettes, and up to 7 custom pages, sections, and blocks so you can build and test everything before upgrading.'
              },
              {
                q: 'Can I export my guest list and seating plan?',
                a: 'Yes. You can export the RSVP guest list as an Excel (.xlsx) spreadsheet and download formatted banquet table seating charts as a Word (.docx) document for venue coordinators and caterers.'
              },
              {
                q: 'How long does my wedding website stay online?',
                a: 'Both Free and Standard websites stay online for at least one full year after your wedding date with no recurring monthly subscription.'
              }
            ].map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={idx}>
                  <button
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full text-left px-6 py-5 flex items-center justify-between gap-4 font-semibold text-[#1A1715] hover:bg-[#F8F6F1] transition-colors cursor-pointer"
                  >
                    <span className="text-sm md:text-base font-semibold">{item.q}</span>
                    <ChevronDown className={`w-4 h-4 text-[#524C44] shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-[#C55221]' : ''}`} />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        style={{ overflow: 'hidden' }}
                      >
                        <div className="px-6 pb-5 text-sm text-[#524C44] leading-relaxed">
                          {item.a}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Contact & Concierge */}
      <section id="contact" className="min-h-[100svh] flex flex-col justify-center gap-12 py-20 px-6 scroll-mt-16 border-b border-[#D6D0C4]">
        <div className="max-w-5xl mx-auto w-full grid grid-cols-1 md:grid-cols-12 gap-10 items-center bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm p-8 md:p-12">
          <div className="md:col-span-7 space-y-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C55221] font-semibold">
              05 · Concierge Support
            </p>
            <h2 className="font-display-impeccable text-3xl md:text-4xl font-bold text-[#1A1715] leading-tight">
              Need help setting up your guest list or custom layout?
            </h2>
            <p className="text-[#524C44] text-sm leading-relaxed">
              Reach our support desk directly on Messenger or by email. Available Monday through Sunday, 9:00 AM – 9:00 PM GMT.
            </p>
          </div>

          <div className="md:col-span-5 flex flex-col gap-3 md:items-end">
            <a
              href="https://m.me/977746092094010"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-3 bg-[#0084FF] hover:bg-[#0070DB] text-white px-6 py-3.5 rounded-sm font-mono text-xs uppercase tracking-wider font-semibold transition-colors w-full md:w-auto"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" className="shrink-0">
                <path d="M12 2C6.477 2 2 6.145 2 11.258c0 2.91 1.453 5.502 3.735 7.263.194.15.316.38.307.625l-.033 2.112c-.013.784.821 1.282 1.487.865l2.456-1.536c.214-.134.47-.168.71-.093 1.063.33 2.213.513 3.414.513 5.522 0 10-4.145 10-9.258S17.522 2 12 2zm1.09 12.33l-2.45-2.617-4.78 2.617 5.257-5.58 2.45 2.617 4.78-2.617-5.257 5.58z" />
              </svg>
              <span>Message on Messenger</span>
            </a>
            <a
              href="mailto:support@invitado.com"
              className="font-mono text-xs text-[#524C44] hover:text-[#C55221] transition-colors"
            >
              support@invitado.com
            </a>
          </div>
        </div>

        {/* Trust Strip */}
        <div className="max-w-5xl mx-auto w-full grid grid-cols-1 sm:grid-cols-3 gap-8 pt-6 border-t border-[#D6D0C4]">
          {[
            { icon: <ShieldCheck className="w-5 h-5" />, title: 'Privacy Protected', desc: 'Guest lists and RSVP details stay isolated inside your project security rules.' },
            { icon: <Smartphone className="w-5 h-5" />, title: 'Responsive Across Devices', desc: 'Guests can confirm attendance and find seats smoothly on phones or desktops.' },
            { icon: <Mail className="w-5 h-5" />, title: 'Digital & Paperless', desc: 'Share a single link with real-time updates whenever schedules or venues change.' }
          ].map(b => (
            <div key={b.title} className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-sm bg-[#FFFEFB] border border-[#D6D0C4] text-[#C55221] flex items-center justify-center shrink-0">
                {b.icon}
              </div>
              <div>
                <h4 className="font-display-impeccable font-bold text-[#1A1715] text-sm mb-1">{b.title}</h4>
                <p className="text-[#524C44] text-xs leading-relaxed">{b.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#F8F6F1] px-6 py-10">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div onClick={handleLogoClick} className="flex items-center gap-3 select-none cursor-pointer">
            <span className="font-display-impeccable text-lg font-bold tracking-tight text-[#1A1715] lowercase">
              invitado
            </span>
            <span className="font-mono text-xs text-[#524C44] tabular-nums">© 2026</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#524C44]">
            <button onClick={() => setShowPrivacyModal(true)} className="hover:text-[#C55221] transition-colors cursor-pointer">
              Privacy Policy
            </button>
            <button onClick={() => setShowTermsModal(true)} className="hover:text-[#C55221] transition-colors cursor-pointer">
              Terms of Service
            </button>
            <a href="#contact" className="hover:text-[#C55221] transition-colors">Contact</a>
            {!user && (
              <Link to="/login" className="hover:text-[#C55221] transition-colors">Sign In</Link>
            )}
          </div>
        </div>
      </footer>

      {/* Privacy Policy Modal */}
      <AnimatePresence>
        {showPrivacyModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowPrivacyModal(false)}
              className="absolute inset-0 bg-[#1A1715]/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 8 }}
              className="relative bg-[#FFFEFB] border border-[#D6D0C4] w-full max-w-2xl rounded-sm overflow-hidden shadow-2xl z-10 max-h-[85vh] flex flex-col"
            >
              <button
                onClick={() => setShowPrivacyModal(false)}
                className="absolute top-5 right-5 p-2 rounded-sm bg-[#EFECE5] hover:bg-[#D6D0C4] text-[#1A1715] z-10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="p-8 overflow-y-auto flex-1">
                <div className="mb-6 pb-4 border-b border-[#D6D0C4]">
                  <p className="font-mono text-[10px] uppercase font-semibold tracking-widest text-[#C55221] mb-1">Legal Policy</p>
                  <h2 className="font-display-impeccable text-2xl md:text-3xl font-bold text-[#1A1715]">Privacy Policy</h2>
                  <p className="text-[#524C44] font-mono text-xs mt-1">Last updated: June 7, 2026</p>
                </div>
                <div className="text-[#524C44] text-sm leading-relaxed space-y-4">
                  <p>At invitado, we respect your privacy and are committed to protecting the personal data of both you and your wedding guests.</p>
                  <h3 className="font-semibold text-[#1A1715] text-base pt-2">1. Information We Collect</h3>
                  <p><strong>Creator Accounts:</strong> Name, email address, and optional billing records secured via Firebase Authentication.</p>
                  <p><strong>Wedding Details:</strong> Couple names, wedding dates, venues, images, and schedules you provide.</p>
                  <p><strong>Guest Data:</strong> Names, attendance confirmations, guest counts, and custom RSVP answers submitted on your wedding URL.</p>
                  <h3 className="font-semibold text-[#1A1715] text-base pt-2">2. How We Use Information</h3>
                  <p>We process information solely to render your wedding websites, coordinate RSVP records, and enable Excel and Word exports. We never sell or share guest data with advertisers.</p>
                  <h3 className="font-semibold text-[#1A1715] text-base pt-2">3. Contact Information</h3>
                  <p>Reach us at <a href="mailto:privacy@invitado.com" className="text-[#C55221] underline">privacy@invitado.com</a>.</p>
                </div>
              </div>
              <div className="bg-[#EFECE5] border-t border-[#D6D0C4] px-8 py-4 flex justify-end">
                <button
                  onClick={() => setShowPrivacyModal(false)}
                  className="bg-[#C55221] hover:bg-[#9F3E16] text-white font-mono font-semibold text-xs uppercase tracking-wider px-5 py-2.5 rounded-sm transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Terms of Service Modal */}
      <AnimatePresence>
        {showTermsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowTermsModal(false)}
              className="absolute inset-0 bg-[#1A1715]/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 8 }}
              className="relative bg-[#FFFEFB] border border-[#D6D0C4] w-full max-w-2xl rounded-sm overflow-hidden shadow-2xl z-10 max-h-[85vh] flex flex-col"
            >
              <button
                onClick={() => setShowTermsModal(false)}
                className="absolute top-5 right-5 p-2 rounded-sm bg-[#EFECE5] hover:bg-[#D6D0C4] text-[#1A1715] z-10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="p-8 overflow-y-auto flex-1">
                <div className="mb-6 pb-4 border-b border-[#D6D0C4]">
                  <p className="font-mono text-[10px] uppercase font-semibold tracking-widest text-[#C55221] mb-1">Legal Terms</p>
                  <h2 className="font-display-impeccable text-2xl md:text-3xl font-bold text-[#1A1715]">Terms of Service</h2>
                  <p className="text-[#524C44] font-mono text-xs mt-1">Last updated: June 7, 2026</p>
                </div>
                <div className="text-[#524C44] text-sm leading-relaxed space-y-4">
                  <p>By accessing invitado and using our wedding invitation tools, you agree to comply with these Terms of Service.</p>
                  <h3 className="font-semibold text-[#1A1715] text-base pt-2">1. Account and Website Use</h3>
                  <p>You are responsible for maintaining password confidentiality and managing the content published on your wedding link.</p>
                  <h3 className="font-semibold text-[#1A1715] text-base pt-2">2. One-Time Payments</h3>
                  <p>Standard plan upgrades are one-time payments covering active hosting for at least one year after your event date without recurring fees.</p>
                  <h3 className="font-semibold text-[#1A1715] text-base pt-2">3. Limitation of Liability</h3>
                  <p>invitado is delivered on an as-is and as-available basis. Keep backup Excel exports of your guest list ahead of your event.</p>
                </div>
              </div>
              <div className="bg-[#EFECE5] border-t border-[#D6D0C4] px-8 py-4 flex justify-end">
                <button
                  onClick={() => setShowTermsModal(false)}
                  className="bg-[#C55221] hover:bg-[#9F3E16] text-white font-mono font-semibold text-xs uppercase tracking-wider px-5 py-2.5 rounded-sm transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}