import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { CalendarCheck } from 'lucide-react';
import { useSettings, PALETTES } from '../../lib/settings';

export function FloatingRSVP() {
  const { weddingId } = useParams();
  const { settings, loading } = useSettings(weddingId);
  const location = useLocation();
  const navigate = useNavigate();
  const [isVisible, setIsVisible] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const isDemo =
    weddingId === 'preview-template-1' ||
    weddingId?.startsWith('preview-') ||
    weddingId?.includes('sample') ||
    weddingId?.includes('template') ||
    location.pathname.includes('/site/featured/');

  // Find active RSVP block and containing custom page dynamically
  let activeRsvpBlock: any = null;
  let rsvpSlug = 'rsvp';
  let hasRsvpBlock = false;

  const pages = settings?.customPages || [];
  for (const p of pages) {
    if (p.enabled === false) continue;
    const customSections = p.customSections || [];
    for (const sec of customSections) {
      if (sec.enabled === false) continue;
      const blocks = sec.blocks || [];
      const found = blocks.find((b: any) => b.type === 'rsvpForm');
      if (found) {
        activeRsvpBlock = found;
        rsvpSlug = p.slug || 'rsvp';
        hasRsvpBlock = true;
        break;
      }
    }
    if (activeRsvpBlock) break;
  }

  const effectiveRsvpDeadline =
    activeRsvpBlock?.rsvpDeadline !== undefined
      ? activeRsvpBlock.rsvpDeadline
      : settings?.rsvpDeadline;

  const [isPastDeadline, setIsPastDeadline] = useState(false);

  useEffect(() => {
    if (effectiveRsvpDeadline) {
      const target = new Date(`${effectiveRsvpDeadline}T23:59:59`).getTime();
      const now = new Date().getTime();
      setIsPastDeadline(!isNaN(target) && target - now <= 0);
    } else {
      setIsPastDeadline(false);
    }
  }, [effectiveRsvpDeadline]);

  let isFloatingEnabled =
    (activeRsvpBlock
      ? activeRsvpBlock.floatingRsvpEnabled !== false
      : settings?.floatingRsvpEnabled !== false) &&
    (!isPastDeadline || isDemo);

  const isSinglePage = Boolean(settings?.singlePageMode);

  useEffect(() => {
    const isWeddingSite = location.pathname.includes('/site/');
    if (!isWeddingSite) {
      setIsVisible(false);
      return;
    }

    if (isSinglePage) {
      let rafId = 0;
      const updateSinglePageVisibility = () => {
        rafId = 0;
        const pastHero = window.scrollY > window.innerHeight * 0.55;
        const rsvpEl = document.getElementById(`page-${rsvpSlug}`);
        const isViewingRsvp = rsvpEl
          ? (() => {
              const rect = rsvpEl.getBoundingClientRect();
              return rect.top < window.innerHeight * 0.7 && rect.bottom > 120;
            })()
          : false;
        const next = pastHero && !isViewingRsvp;
        setIsVisible((prev) => (prev === next ? prev : next));
      };
      const scheduleUpdate = () => {
        if (rafId !== 0) return;
        rafId = window.requestAnimationFrame(updateSinglePageVisibility);
      };
      updateSinglePageVisibility();
      window.addEventListener('scroll', scheduleUpdate, { passive: true });
      return () => {
        if (rafId !== 0) window.cancelAnimationFrame(rafId);
        window.removeEventListener('scroll', scheduleUpdate);
      };
    }

    const pathParts = location.pathname.split('/').filter(Boolean);
    const lastPart = pathParts[pathParts.length - 1] || '';
    
    // Always hide Floating RSVP when actually on the RSVP page itself
    const isRsvpPage = lastPart === rsvpSlug;

    // Check if current page is tagged as Home or acts as the landing home view
    let isCurrentPageHome = false;
    if (lastPart === 'home') {
      isCurrentPageHome = true;
    } else {
      const currentPageObj = pages.find((p: any) => p.slug === lastPart && p.enabled !== false);
      if (currentPageObj?.isHome) {
        isCurrentPageHome = true;
      } else if (!lastPart || lastPart === weddingId || (settings?.slug && lastPart === settings.slug)) {
        isCurrentPageHome = true;
      }
    }

    if (!isRsvpPage && !isCurrentPageHome) {
      setIsVisible(true);
    } else {
      setIsVisible(false);
    }
  }, [location.pathname, rsvpSlug, pages, weddingId, settings?.slug, isSinglePage]);

  if (loading || !isVisible || !isFloatingEnabled) return null;

  const handleClick = () => {
    if (isDemo) {
      if (isSinglePage) {
        const el = document.getElementById(`page-${rsvpSlug}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
      }
      const base = location.pathname.includes('/site/featured/')
        ? `/site/featured/${weddingId}`
        : `/site/${weddingId}`;
      navigate(`${base}/${rsvpSlug}`, { state: { openTab: true } });
      return;
    }
    const isEnabled = activeRsvpBlock 
      ? Boolean(activeRsvpBlock.enableRsvpQrCode)
      : (Boolean(settings?.showCustomQr) || Boolean(settings?.enableRsvpQrCode));
      
    const qrDestinationUrl = (settings?.qrDestinationUrl || '')?.trim();
    const rsvpQrCodeLink = activeRsvpBlock 
      ? (activeRsvpBlock.rsvpQrCodeLink || '')?.trim()
      : (settings?.rsvpQrCodeLink || '')?.trim();

    if (qrDestinationUrl || (isEnabled && rsvpQrCodeLink)) {
      let finalLink = qrDestinationUrl || rsvpQrCodeLink;
      if (!/^https?:\/\//i.test(finalLink)) {
        finalLink = `https://${finalLink}`;
      }
      window.open(finalLink, '_blank');
    } else if (isSinglePage) {
      const el = document.getElementById(`page-${rsvpSlug}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } else {
      // ✅ Dynamic route matching whichever page houses the RSVP Registry block
      navigate(`/site/${weddingId}/${rsvpSlug}`, { state: { openTab: true } });
    }
  };

  const sitePalette = settings?.siteStyles?.palette;
  const currentPalette = PALETTES.find(p => JSON.stringify(p.colors) === JSON.stringify(sitePalette));

  const getLuminance = (hex: string) => {
    if (!hex) return 1;
    const cleanHex = hex.replace('#', '');
    const r = parseInt(cleanHex.substring(0, 2), 16) || 0;
    const g = parseInt(cleanHex.substring(2, 4), 16) || 0;
    const b = parseInt(cleanHex.substring(4, 6), 16) || 0;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  };

  const isDarkBg = sitePalette && sitePalette[0] ? (getLuminance(sitePalette[0]) < 0.5) : false;

  let bg = isDarkBg ? (sitePalette?.[1] || sitePalette?.[0] || '#ffffff') : (sitePalette?.[4] || '#000000');
  let text = isDarkBg ? (sitePalette?.[4] || '#000000') : (sitePalette?.[0] || '#ffffff');
  let hoverText = text;

  if (currentPalette) {
    const p = currentPalette.colors;
    switch (currentPalette.name) {
      case 'Blue Sky':
      case 'Rose Red':
      case 'Neutral Taupe':
        bg = p[3]; text = p[2]; hoverText = p[0];
        break;
      case 'Golden Sun':
      case 'Olive Grove':
        bg = p[4]; text = p[2]; hoverText = p[0];
        break;
      case 'Minimal Mono':
        bg = p[3]; text = p[2]; hoverText = p[1];
        break;
      case 'Classic Navy':
      case 'Rustic Red':
        bg = p[2]; text = p[0]; hoverText = p[1];
        break;
    }
  }

  const border = bg;

  return (
    <AnimatePresence>
      <motion.button
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        whileHover={{ scale: 1.05, y: -4 }}
        whileTap={{ scale: 0.95 }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onClick={handleClick}
        style={{
          backgroundColor: bg,
          color: isHovered ? hoverText : text,
          borderColor: border,
        }}
        className="fixed bottom-6 left-6 md:bottom-8 md:left-8 z-[9999] p-4 md:px-6 md:py-4 rounded-full md:rounded-none text-xs uppercase tracking-[0.2em] font-bold border transition-all duration-300 flex items-center justify-center gap-2 shadow-lg"
        title="RSVP Now"
      >
        <CalendarCheck className="w-4 h-4" />
        <span className="hidden md:inline">RSVP Now</span>
      </motion.button>
    </AnimatePresence>
  );
}