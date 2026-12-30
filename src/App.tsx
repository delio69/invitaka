/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useNavigate, useLocation, useParams, Navigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Heart, Menu, X, ArrowLeft } from 'lucide-react';
import { BackToTop } from './components/wedding-site/BackToTop';
import { FloatingRSVP } from './components/wedding-site/FloatingRSVP';
import { SinglePageDotNav } from './components/wedding-site/SinglePageDotNav';
import { WeddingCompletedModal } from './components/wedding-site/WeddingCompletedModal';
import { useSettings } from './lib/settings';

export const LoadingFallback = ({ message = "Preparing your space..." }: { message?: string }) => (
  <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[var(--bg-color,#F8F6F1)] text-[var(--text-color,#1A1715)] z-[999] transition-all duration-300">
    <div className="flex flex-col items-center space-y-5">
      <div className="w-9 h-9 rounded-full border-2 border-[var(--accent-color,#C55221)]/20 border-t-[var(--accent-color,#C55221)] animate-spin" />
      <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[var(--accent-color,#C55221)] font-medium">
        {message}
      </p>
    </div>
  </div>
);

// Import core segments of the application directly for instantaneous, lag-free navigation
const MarketingHome = React.lazy(() => import('./pages/MarketingHome').then(m => ({ default: m.MarketingHome })));
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { CreateWebsite } from './pages/CreateWebsite';
import { SuperAdmin } from './pages/SuperAdmin';
import { WebsiteSettings } from './pages/WebsiteSettings';
import { CustomDynamicPage } from './pages/CustomDynamicPage';
import { SeatFinder } from './components/wedding-site/SeatFinder';
import CoordinatorPortal from './components/wedding-site/CoordinatorPortal';

// ─── Font & Palette constants ─────────────────────────────────────────────────
// Single source of truth. Dashboard.tsx and WebsiteSettings both reference these
// font names — they must match exactly so the Google Fonts URL is correct.

export const FONT_PACKS = [
  { name: 'Brandon Grotesque', heading: 'Brandon Grotesque', body: 'Brandon Grotesque' },
  { name: 'Pacific Classic',   heading: 'Brandon Grotesque', body: 'PT Serif' },
  { name: 'Pacific Editorial', heading: 'Brandon Grotesque', body: 'Source Serif 4' },
  { name: 'Default',           heading: 'Inter',             body: 'Inter' },
  { name: 'Classic Serif',     heading: 'Playfair Display',  body: 'Playfair Display' },
  { name: 'PT Serif',          heading: 'PT Serif',          body: 'PT Serif' },
  { name: 'Elegant Serif',     heading: 'Crimson Pro',       body: 'Crimson Pro' },
  { name: 'Technical',         heading: 'JetBrains Mono',    body: 'JetBrains Mono' },
  { name: 'Forum',             heading: 'Forum',             body: 'Forum' },
  { name: 'Editorial Modern',  heading: 'Playfair Display',  body: 'Plus Jakarta Sans' },
  { name: 'Fine Art',          heading: 'Cormorant Garamond', body: 'DM Sans' },
  { name: 'Heritage',          heading: 'Forum',             body: 'Source Sans 3' },
  { name: 'Soft Romance',      heading: 'Fraunces',          body: 'Plus Jakarta Sans' },
  { name: 'Timeless Press',    heading: 'Cinzel',            body: 'Lora' },
];

export const PALETTES = [
  { name: 'Classic Navy', colors: ['#FFFFFF', '#E0E0DB', '#253551', '#2A2829', '#000000'] },
  { name: 'Golden Sun', colors: ['#FFFFFF', '#F4F4F3', '#FFC700', '#383838', '#000000'] },
  { name: 'Rustic Red', colors: ['#F5F5F5', '#EAE6E1', '#A74D4A', '#818B7E', '#121212'] },
  { name: 'Neutral Taupe', colors: ['#FFFFFF', '#EEEDEB', '#E1CCBE', '#757263', '#000000'] },
  { name: 'Minimal Mono', colors: ['#FAFAFA', '#FFFFFF', '#DCDCDC', '#1C1C1C', '#000000'] },
  { name: 'Rose Red', colors: ['#FFFFFF', '#F8DFDB', '#FC221C', '#40140F', '#000000'] },
  { name: 'Blue Sky', colors: ['#FFFFFF', '#EAEAEE', '#8EB6DC', '#1470AF', '#000000'] },
  { name: 'Olive Grove', colors: ['#FEFFE9', '#FFFDC1', '#DFE777', '#B8BC7F', '#2E3105'] },
  { name: 'Terracotta Clay', colors: ['#FAF7F2', '#EFE6DC', '#C55221', '#4A3F38', '#1A1715'] },
  { name: 'Sage & Linen', colors: ['#FBFBF8', '#ECEFE9', '#6B826A', '#3E4A3D', '#1F261E'] },
  { name: 'Midnight Gold', colors: ['#FAF8F4', '#EAE5DA', '#B8913E', '#1E2430', '#12151C'] },
  { name: 'Dusty Mauve', colors: ['#FDF9F9', '#F0E4E6', '#9B6A74', '#4F3B40', '#231A1D'] },
];

export const SECTION_THEMES = [
  { id: 'default', label: 'Default' },
  { id: 'light',   label: 'Light'   },
  { id: 'dark',    label: 'Dark'    },
  { id: 'accent',  label: 'Accent'  },
];

// ─── Google Fonts loader ──────────────────────────────────────────────────────
// Inserts / updates a single <link> in <head> whenever the font names change.
// Only fonts actually different from the system default need loading.

const SYSTEM_FONTS = new Set(['Inter', 'sans-serif', 'serif', 'monospace', 'inherit', '', 'Brandon Grotesque', 'brandon-grotesque']);

function buildGoogleFontsUrl(families: string[]): string {
  const unique = [...new Set(families.filter(f => f && !SYSTEM_FONTS.has(f)))];
  if (unique.length === 0) return '';
  const familyParams = unique
    .map(f => `family=${encodeURIComponent(f)}:wght@100;200;300;400;500;600;700;800;900`)
    .join('&');
  return `https://fonts.googleapis.com/css2?${familyParams}&display=swap`;
}

function useGoogleFonts(headingFont: string, bodyFont: string) {
  useEffect(() => {
    const url = buildGoogleFontsUrl([headingFont, bodyFont]);

    // Always inject Inter (used heavily for UI chrome / body text)
    const interUrl = 'https://fonts.googleapis.com/css2?family=Inter:wght@100;200;300;400;500;600;700;800;900&display=swap';

    const ensureLink = (href: string, id: string) => {
      if (!href) return;
      let el = document.getElementById(id) as HTMLLinkElement | null;
      if (!el) {
        el = document.createElement('link');
        el.id   = id;
        el.rel  = 'stylesheet';
        document.head.appendChild(el);
      }
      if (el.href !== href) el.href = href;
    };

    ensureLink(interUrl, 'gf-inter');
    if (url) ensureLink(url, 'gf-custom');
  }, [headingFont, bodyFont]);
}

// ─── Metadata Hook ────────────────────────────────────────────────────────────

function useSiteMetadata(settings: any) {
  const location = useLocation();

  useEffect(() => {
    // 1. Dynamic Favicon Logic
    const generateFavicon = () => {
      const palette = settings.siteStyles?.palette || PALETTES[0].colors;
      const paletteName = PALETTES.find(p => JSON.stringify(p.colors) === JSON.stringify(palette))?.name || "";
      
      let bg = "#EF4444"; // Default red
      let textColor = "#FFFFFF";
      let initials = "id";

      if (settings.coupleNames) {
        // Extract initials
        const names = settings.coupleNames.split('&').map((n: string) => n.trim().charAt(0));
        initials = names.length > 1 ? `${names[0]}${names[1]}` : names[0] || "ID";

        // Palette mapping
        if (paletteName === 'Classic Navy') { bg = palette[2]; textColor = palette[0]; }
        else if (paletteName === 'Golden Sun') { bg = palette[3]; textColor = palette[2]; }
        else if (paletteName === 'Rustic Red') { bg = palette[3]; textColor = palette[0]; } 
        else if (paletteName === 'Neutral Taupe') { bg = palette[2]; textColor = palette[0]; }
        else if (paletteName === 'Minimal Mono') { bg = palette[2]; textColor = palette[1]; }
        else if (paletteName === 'Rose Red') { bg = palette[3]; textColor = palette[0]; }
        else if (paletteName === 'Blue Sky') { bg = palette[3]; textColor = palette[0]; }
        else if (paletteName === 'Olive Grove') { bg = palette[4]; textColor = palette[0]; }
        else {
           // Fallback if palette name match fails but we have names
           bg = palette[2] || bg;
           textColor = palette[0] || textColor;
        }
      }

      const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
          <rect width="32" height="32" rx="8" fill="${bg}" />
          <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="${textColor}" font-family="sans-serif" font-weight="bold" font-size="14">${initials}</text>
        </svg>
      `;
      return `data:image/svg+xml;base64,${btoa(svg)}`;
    };

    const faviconUrl = settings.coupleLogo || generateFavicon();

    if (faviconUrl) {
      let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = faviconUrl;
    }

    // 2. Title
    const pathParts = location.pathname.split('/').filter(Boolean);
    const lastPart = pathParts[pathParts.length - 1] || 'home';
    const isHomePath = lastPart === 'v' || lastPart === settings.id || lastPart === 'home';

    // Find the active custom page dynamically without hardcoding any slug names
    const customPage = (settings.customPages || []).find((p: any) => {
      if (isHomePath && p.isHome) return true;
      return p.slug === lastPart;
    }) || (settings.customPages || []).find((p: any) => p.slug === lastPart)
       || (settings.customPages || []).find((p: any) => p.isHome)
       || settings.customPages?.[0];

    const pageTitle = customPage?.title || (lastPart.charAt(0).toUpperCase() + lastPart.slice(1));
    const baseTitle = settings.coupleNames || settings.titleHeader || "invitado";
    document.title = baseTitle ? `${baseTitle} | ${pageTitle}` : pageTitle;
  }, [settings.coupleLogo, settings.coupleNames, settings.customPages, location.pathname, settings.id, settings.showInitials, settings.siteStyles?.palette]);
}

// ─── GlobalStyles ─────────────────────────────────────────────────────────────
// Translates the siteStyles object (palette + fontPack) that is saved in
// Firestore into CSS custom properties consumed by every page component.

function GlobalStyles({ settings }: { settings: any }) {
  const siteStyles  = settings.siteStyles || {};
  const palette     = (siteStyles.palette as string[] | undefined) ?? PALETTES[0].colors;
  const headingFont = (siteStyles.fontPack?.heading as string | undefined) ?? 'Inter';
  const bodyFont    = (siteStyles.fontPack?.body    as string | undefined) ?? 'Inter';
  const headingWeightMap: Record<string, number> = { light: 300, normal: 400, semibold: 600 };
  const headingWeight = siteStyles.headingWeight ? (headingWeightMap[siteStyles.headingWeight] ?? 400) : null;
  const headingCase = siteStyles.headingCase === 'uppercase' ? 'uppercase' : null;
  const typeScaleMap: Record<string, string> = { compact: '0.94', balanced: '1', editorial: '1.08' };
  const typeScale = siteStyles.typeScale ? (typeScaleMap[siteStyles.typeScale] ?? '1') : '1';
  const radiusMap: Record<string, string> = { sharp: '0px', soft: '6px', rounded: '14px' };
  const siteRadius = siteStyles.cornerStyle ? (radiusMap[siteStyles.cornerStyle] ?? '0px') : null;

  // Load chosen fonts from Google
  useGoogleFonts(headingFont, bodyFont);

  // ── helpers ──────────────────────────────────────────────────────────────

  const getLuminance = (hex: string) => {
    if (!hex || hex === 'transparent') return 1;
    const rgb = hex.replace('#', '').match(/.{2}/g)?.map(x => parseInt(x, 16));
    if (!rgb || rgb.length < 3) return 1;
    return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  };

  const getRgb = (hex: string) => {
    if (!hex) return '255,255,255';
    const h = hex.replace('#', '');
    const full = h.length === 3
      ? h.split('').map(c => c + c).join('')
      : h;
    const r = parseInt(full.substring(0, 2), 16) || 255;
    const g = parseInt(full.substring(2, 4), 16) || 255;
    const b = parseInt(full.substring(4, 6), 16) || 255;
    return `${r},${g},${b}`;
  };

  const p = (i: number) => palette[i] ?? palette[palette.length - 1] ?? '#000';

  // Blend factor for the hero tint SVG filter
  const [rV, gV, bV] = getRgb(p(2)).split(',').map(x => parseInt(x, 10) / 255);
  const w  = 0.1;
  const m1 = (1 - w).toFixed(3);

  // Per-section-theme CSS (currently one global set; extend per theme id if needed)
  const sectionThemeCss = SECTION_THEMES.map(theme => `
    [data-section-theme="${theme.id}"] {
      --bg-color:      ${p(0)};
      --text-color:    ${p(5)};
      --subtext-color: ${p(3)};
      --title-color:   ${p(5)};
      --accent-color:  ${p(2)};
      --overlay-color: rgba(${getRgb(p(1))}, 0.5);
    }
    [data-section-theme="${theme.id}"][data-has-image="true"] {
      --title-color:   ${p(5)};
      --text-color:    ${p(5)};
      --subtext-color: ${p(3)};
      --accent-color:  ${p(2)};
      --overlay-color: rgba(${getRgb(p(1))}, 0.65);
    }
  `).join('\n');

  return (
    <>
      <style>{`
        /* ── CSS custom properties ─────────────────────────────── */
        :root {
          ${palette.map((c, i) => `--palette-${i}: ${c};`).join('\n          ')}
          ${palette.map((c, i) => `--palette-${i}-rgb: ${getRgb(c)};`).join('\n          ')}

          --primary:      ${p(4)};
          --accent:       ${p(2)};

          /* Typography — these are the only vars that drive font-family */
          --heading-font: "${headingFont}", ${new Set(['Brandon Grotesque', 'Inter', 'Plus Jakarta Sans', 'DM Sans', 'Source Sans 3', 'Montserrat', 'Space Grotesk']).has(headingFont) ? '"Montserrat", sans-serif' : 'Georgia, serif'};
          --body-font:    "${bodyFont}", ${new Set(['Brandon Grotesque', 'Inter', 'Plus Jakarta Sans', 'DM Sans', 'Source Sans 3', 'Montserrat', 'Space Grotesk']).has(bodyFont) ? 'sans-serif' : 'Georgia, serif'};

          /* Navigation */
          --nav-bg:     ${p(3)};
          --nav-text:   ${p(0)};
          --nav-accent: ${p(0)};
          --nav-active: ${(() => {
            const paletteName = PALETTES.find(p => JSON.stringify(p.colors) === JSON.stringify(palette))?.name;
            if (settings.navActiveColorIndex !== undefined && palette[settings.navActiveColorIndex]) {
              return palette[settings.navActiveColorIndex];
            }
            if (paletteName === 'Classic Navy') return p(2); // 3rd color
            if (paletteName === 'Rustic Red') return p(2); // 3rd color
            return (settings.navActiveColor && settings.navActiveColor !== '#000000') ? settings.navActiveColor : p(0);
          })()};

          /* Optional style fine-tuning */
          --heading-weight: ${headingWeight ?? 400};
          --heading-transform: ${headingCase ?? 'none'};
          --site-type-scale: ${typeScale};
          --site-radius: ${siteRadius ?? '0px'};

          /* Section defaults */
          --bg-color:      ${p(0)};
          --overlay-color: rgba(${getRgb(p(1))}, 0.5);
          --title-color:   ${p(5)};
          --text-color:    ${p(5)};
          --accent-color:  ${p(2)};
          --subtext-color: ${p(3)};
        }

        ${sectionThemeCss}

        /* ── Typography ────────────────────────────────────────── */
        /*
          IMPORTANT: font-family is set here via CSS variables so the
          Google Fonts stylesheet (injected above by useGoogleFonts) is
          already in the DOM by the time these rules are evaluated.
        */

 

        h1.font-bold,
        h2.font-bold,
        .font-bold {
          font-weight: ${headingWeight ?? 300} !important;
        }


        h3.font-bold,
        .font-bold {
          font-weight: ${headingWeight ?? 400} !important;
        }

        h1, h2, h3, h4, h5, h6,
        .font-serif {
          font-family: var(--heading-font) !important;
          color:       var(--title-color);
          transition:  color 0.5s ease;
          ${headingCase ? `text-transform: ${headingCase}; letter-spacing: 0.06em;` : ''}
        }

        h1 span, h2 span, h3 span, h4 span, h5 span, h6 span,
        .font-serif span {
          font-family: var(--heading-font) !important;
        }

        ${typeScale !== '1' ? `
        [data-section-theme] {
          font-size: calc(1rem * ${typeScale});
        }
        ` : ''}

        ${siteRadius ? `
        [data-section-theme] button,
        [data-section-theme] a.btn,
        [data-section-theme] input,
        [data-section-theme] textarea {
          border-radius: ${siteRadius};
        }
        ` : ''}

        html, body {
          overflow-x: clip;
          touch-action: pan-y;
          -webkit-overflow-scrolling: touch;
        }

        body {
          transition: color 0.4s ease, background-color 0.4s ease;
        }

        body,
        div, p, span, b, i, li, a,
        label, dt, dd,
        button, input, textarea,
        .font-sans,
        [data-section-theme] p,
        [data-section-theme] span,
        [data-section-theme] div {
          font-family: var(--body-font) !important;
          color:       var(--text-color);
        }

        button span, a span { color: inherit !important; }

        /* ── Accordion fix ─────────────────────────────────────── */
        [data-slot="accordion-content"]             { display: none;  }
        [data-slot="accordion-content"][data-open]  { display: block; }
        [data-slot="accordion-content"][data-state="open"] { display: block; }

        /* ── Section helpers ───────────────────────────────────── */
        .section-bg    { background-color: var(--bg-color);      }
        .section-text  { color: var(--text-color)  !important;   }
        .section-title { color: var(--title-color) !important;   }
        .section-accent{ color: var(--accent-color);             }

        a              { color: var(--accent-color); transition: opacity 0.3s; }
        a:hover        { opacity: 0.8; }

        [data-section-theme], section {
          background-color: var(--bg-color);
          color:            var(--text-color);
          position:         relative;
        }

        [data-section-theme] h1,
        [data-section-theme] h2,
        [data-section-theme] h3,
        [data-section-theme] h4 { color: var(--title-color); }

        /* ── Image overlay ─────────────────────────────────────── */
        .section-overlay {
          position:         absolute;
          inset:            0;
          background-color: var(--overlay-color);
          background-image: linear-gradient(
            to bottom,
            rgba(0,0,0,0.2) 0%, transparent 20%,
            transparent 80%, rgba(0,0,0,0.3) 100%
          );
          pointer-events: none;
          opacity:        0;
          transition:     opacity 0.5s ease;
        }
        [data-has-image="true"] .section-overlay { opacity: 1; }

        /* ── Navigation states ──────────────────────────────────── */
        .nav-link { position: relative; text-decoration: none !important; transition: color 0.3s ease, opacity 0.3s ease; }
        .nav-link:hover, .nav-link.active { color: var(--nav-active) !important; opacity: 0.8; }

        /* ── Responsive ─────────────────────────────────────────── */
        @media (max-width: 640px) {
          [data-section-theme] h1,
          [data-section-theme] h2 { font-size: 2.5rem !important; }
          .py-24 { padding-top: 4rem !important; padding-bottom: 4rem !important; }
        }

        /* ── Interactive states ─────────────────────────────────── */
        button, a.btn { filter: brightness(1); transition: filter 0.3s ease, transform 0.3s ease; }
        button:hover,  a.btn:hover  { filter: brightness(1.1); }
        button:active, a.btn:active { transform: scale(0.98);  }

        /* ── Remove all drop/box shadows site-wide — DISABLED per user request ── */
        /*
        *, *::before, *::after {
          box-shadow:             none;
          text-shadow:            none;
          --tw-shadow:            none;
          --tw-shadow-colored:    none;
        }
        */
      `}</style>

      {/* SVG tint filter referenced by hero images */}
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }} aria-hidden="true">
        <defs>
          <filter id="hero-tint-filter">
            <feColorMatrix
              type="matrix"
              values={`${m1} 0 0 0 ${(w * rV).toFixed(3)}
                       0 ${m1} 0 0 ${(w * gV).toFixed(3)}
                       0 0 ${m1} 0 ${(w * bV).toFixed(3)}
                       0 0 0 1 0`}
            />
          </filter>
        </defs>
      </svg>
    </>
  );
}

// ─── Router ───────────────────────────────────────────────────────────────────

import { ErrorProvider } from './components/ErrorNotificationProvider';                

export default function App() {
  return (
    <Router>
      <ErrorProvider>
        <React.Suspense fallback={<LoadingFallback />}>
          <Routes>
            {/* Marketing / Auth */}
            <Route path="/"       element={<MarketingHome />} />
            <Route path="/login"  element={<Login />} />

            {/* User space */}
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/create"    element={<CreateWebsite />} />
            <Route path="/superadmin" element={<SuperAdmin />} />

            {/* Admin */}
            <Route path="/admin/:siteId?" element={<WebsiteSettings />} />
            <Route path="/admin"           element={<WebsiteSettings />} />
            <Route path="/admin/:siteId/*" element={<WebsiteSettings />} />

            {/* Public wedding views */}
            <Route path="/site/:weddingId"    element={<WeddingGate />} />
            <Route path="/site/:weddingId/*"  element={<WeddingLayoutSelector />} />
            <Route path="/site/featured/:weddingId"    element={<WeddingGate />} />
            <Route path="/site/featured/:weddingId/*"  element={<WeddingLayoutSelector />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </React.Suspense>
      </ErrorProvider>
    </Router>
  );
}

// ─── WeddingGate ──────────────────────────────────────────────────────────────

function WeddingGate() {
  const { weddingId } = useParams();
  const { settings, isInitialLoading } = useSettings(weddingId);

  if (isInitialLoading) return <LoadingFallback />;

  const homePage =
    (settings.customPages || []).find((p: any) => p.isHome && p.enabled !== false) ??
    (settings.customPages || []).filter((p: any) => p.enabled !== false)[0];

  const isPreview = weddingId?.startsWith('preview-') || weddingId === 'preview-template-1' || weddingId?.includes('sample') || weddingId?.includes('template');
  const targetBase = isPreview ? weddingId : (settings.slug || weddingId);

  if (homePage?.slug) return <Navigate to={`/site/${targetBase}/${homePage.slug}`} replace />;
  return <Navigate to={`/site/${targetBase}/home`} replace />;
}

// ─── WeddingLayoutSelector ───────────────────────────────────────────────────

function WeddingLayoutSelector() {
  const { weddingId } = useParams();
  const { settings, isInitialLoading } = useSettings(weddingId);

  if (isInitialLoading) return <LoadingFallback />;

  const isPreview = weddingId === 'preview-template-1' || weddingId?.startsWith('preview-') || weddingId?.includes('sample') || weddingId?.includes('template');

  const isLive =
    isPreview ||
    (settings.isPublished !== false &&
     settings.maintenanceModeEnabled !== true);

  if (!isLive) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full text-center space-y-4">
          <h2 className="font-serif text-3xl text-slate-900">Under Maintenance</h2>
          <p className="text-slate-500 font-light leading-relaxed">
            {settings.maintenanceMessage ||
              'This wedding website is currently under maintenance. Please check back again later.'}
          </p>
        </div>
      </div>
    );
  }

  return <CustomLayout />;
}

// ─── CustomNavigation ─────────────────────────────────────────────────────────

function CustomNavigation({
  settings,
  weddingId,
  NAV_LINKS,
  logoPath,
}: {
  settings:  any;
  weddingId: string;
  NAV_LINKS: { name: string; path: string; slug?: string }[];
  logoPath:  string;
}) {
  const [isOpen,   setIsOpen]   = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showNav,  setShowNav]  = useState(true);

  const prevScrollPos = React.useRef(0);
  const location      = useLocation();
  const isSinglePage  = Boolean(settings?.singlePageMode);

  const [activeSectionSlug, setActiveSectionSlug] = useState<string>(() => {
    const firstHome =
      (settings?.customPages || []).find((p: any) => p.isHome && p.enabled !== false && !p.deletedAt) ??
      (settings?.customPages || []).find((p: any) => p.enabled !== false && !p.deletedAt);
    return firstHome?.slug || 'home';
  });

  useEffect(() => {
    const handleResize = () => {
      // Close mobile menu if we resize to desktop
      if (window.innerWidth >= 768 && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isOpen]);

  useEffect(() => {
    if (settings.navSticky === false) return;
    let rafId = 0;
    const handleScroll = () => {
      rafId = 0;
      const cur = window.scrollY;
      const nextShow = cur <= prevScrollPos.current || cur <= 100;
      const nextScrolled = cur > 20;
      setShowNav((prev) => (prev === nextShow ? prev : nextShow));
      setScrolled((prev) => (prev === nextScrolled ? prev : nextScrolled));
      prevScrollPos.current = cur;
    };
    const scheduleScroll = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(handleScroll);
    };
    window.addEventListener('scroll', scheduleScroll, { passive: true });
    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleScroll);
    };
  }, [settings.navSticky]);

  useEffect(() => {
    if (!isSinglePage) return;
    let rafId = 0;
    const updateActiveSection = () => {
      rafId = 0;
      const sections = document.querySelectorAll<HTMLElement>('[data-single-page-section]');
      if (sections.length === 0) return;
      const offset = 160;
      let current = sections[0].getAttribute('data-single-page-section') || '';
      for (const sec of sections) {
        const rect = sec.getBoundingClientRect();
        if (rect.top <= offset) {
          current = sec.getAttribute('data-single-page-section') || current;
        }
      }
      if (current) {
        setActiveSectionSlug((prev) => (prev === current ? prev : current));
      }
    };
    const scheduleUpdate = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(updateActiveSection);
    };
    updateActiveSection();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleUpdate);
    };
  }, [isSinglePage, NAV_LINKS.length]);

  const scrollToSectionSlug = (slug?: string) => {
    if (!slug) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(`page-${slug}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveSectionSlug(slug);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Hide nav on pages that opted out
  const { pathname } = useLocation();
  const pathSlug     = pathname.split('/').filter(Boolean)[2];
  const homePageObj  =
    (settings.customPages || []).find((p: any) => p.isHome && p.enabled !== false && !p.deletedAt) ??
    (settings.customPages || []).find((p: any) => p.enabled !== false && !p.deletedAt);
  const currentPage  = isSinglePage
    ? homePageObj
    : ((settings.customPages || []).find((p: any) => p.slug === (pathSlug || 'home')) ??
       (settings.customPages || []).find((p: any) => p.isHome));

  const isRSVP  = !isSinglePage && location.pathname.includes('/rsvp');
  const align   = settings.navAlignment || 'center';

  // Defensive palette derivation to ensure dynamic updates reflect immediately
  const palette = React.useMemo(() => {
    const fromSettings = settings?.siteStyles?.palette;
    if (Array.isArray(fromSettings) && fromSettings.length >= 5) {
      return fromSettings as string[];
    }
    return PALETTES[0].colors;
  }, [settings?.siteStyles?.palette]);

  // Early returns placed strictly AFTER all hook declarations
  if (currentPage?.showInNav === false) return null;
  if (NAV_LINKS.length === 0)          return null;

  const p3 = palette[3] ?? palette[palette.length - 1];
  const p0 = palette[0] ?? palette[0];

  const getLinks = () =>
    NAV_LINKS.map(link => {
      const targetSlug   = link.slug || link.path.split('/').pop();
      const isActive     = isSinglePage ? activeSectionSlug === targetSlug : location.pathname === link.path;
      const targetPage   = (settings.customPages || []).find((p: any) => p.slug === targetSlug);
      const usesRSVPForm = (targetPage?.customSections || []).some((sec: any) =>
        sec.enabled !== false && (sec.blocks || []).some((b: any) => b.type === 'rsvpForm')
      ) || (targetPage?.blocks || []).some((b: any) => b.type === 'rsvpForm');
      
      const isLinkRSVP   = link.name.toLowerCase() === 'rsvp' || link.path.includes('/rsvp') || usesRSVPForm;

      // Only show borderline if NOT centered (as per user request)
      if ((isLinkRSVP || (isRSVP && isActive)) && align !== 'center') {
        // RSVP link colors based on palette name
        const sitePalette = settings?.siteStyles?.palette;
        const currentPalette = PALETTES.find(p => JSON.stringify(p.colors) === JSON.stringify(sitePalette));
        
        let linkStyle = {
          borderColor: 'var(--palette-2)',
          color: 'var(--palette-2)'
        };

        if (currentPalette) {
          switch (currentPalette.name) {
            case 'Classic Navy':
              linkStyle = { borderColor: 'var(--palette-2)', color: 'var(--palette-0)' };
              break;
            case 'Golden Sun':
            case 'Rustic Red':
            case 'Rose Red':
              linkStyle = { ...linkStyle, borderColor: 'var(--palette-2)' };
              break;
            case 'Blue Sky':
              linkStyle = { borderColor: 'var(--palette-3)', color: 'var(--palette-3)' };
              break;
            case 'Olive Grove':
              linkStyle = { borderColor: 'var(--palette-4)', color: 'var(--palette-4)' };
              break;
            case 'Minimal Mono':
              linkStyle = { borderColor: 'var(--palette-0)', color: 'var(--palette-0)' };
              break;
          }
        }

        return (
          <Link
            key={link.path}
            to={isSinglePage ? `#page-${targetSlug}` : link.path}
            onClick={(e) => {
              if (isSinglePage) {
                e.preventDefault();
                scrollToSectionSlug(targetSlug);
              }
            }}
            style={{ 
              borderColor: linkStyle.borderColor, 
              color: linkStyle.color 
            }}
            className="text-[15px] font-normal transition-all duration-300 whitespace-nowrap px-6 py-3 rounded-none flex items-center justify-center border bg-transparent hover:opacity-80"
          >
            {link.name}
          </Link>
        );
      }
      return (
        <Link
          key={link.path}
          to={isSinglePage ? `#page-${targetSlug}` : link.path}
          onClick={(e) => {
            if (isSinglePage) {
              e.preventDefault();
              scrollToSectionSlug(targetSlug);
            }
          }}
          className={`nav-link ${isActive ? 'active' : ''} text-[15px] font-normal transition-all duration-300 whitespace-nowrap !text-[var(--nav-text)]`}
        >
          {link.name}
        </Link>
      );
    });

  const logoEl = (
    <Link
      to={logoPath}
      onClick={(e) => {
        if (isSinglePage) {
          e.preventDefault();
          scrollToSectionSlug(homePageObj?.slug);
        }
      }}
      className={`font-serif text-xl sm:text-2xl font-normal tracking-[0.02em] transition-colors duration-500 shrink-0 !text-[var(--nav-text)] ${
        align === 'left'  ? 'mr-auto'            :
        align === 'right' ? 'ml-auto order-last' :
        'mx-8 text-center'
      }`}
    >
      {(settings.logoType === 'image' && settings.coupleLogo) ? (
        <img src={settings.coupleLogo} alt="Logo" className="max-h-12 w-auto object-contain mx-auto" />
      ) : (
        settings.showInitials && settings.coupleNames
          ? settings.coupleNames.split(' & ').map((n: string) => n[0]).join(' & ')
          : (settings.coupleNames || 'Our Wedding')
      )}
    </Link>
  );

  return (
    <>
      <nav
        className={`
          ${settings.navSticky !== false ? 'fixed transition-[transform,background-color,padding] duration-300' : 'absolute'}
          top-0 left-0 right-0 z-[9999] pt-4 md:pt-6
          ${scrolled ? 'bg-[var(--nav-bg)] !pt-0' : 'bg-transparent border-transparent'}
          ${showNav && !isOpen ? 'translate-y-0' : '-translate-y-full'}
          ${isOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'}
        `}
      >
        <div className="w-full px-6 md:px-16 lg:px-24 xl:px-32 h-18 flex items-center justify-between">
          {align === 'center' && (
            <div className="hidden md:flex flex-1 justify-end gap-10 items-center">
              {getLinks().slice(0, Math.floor(NAV_LINKS.length / 2))}
            </div>
          )}

          {logoEl}

          {align === 'center' ? (
            <div className="hidden md:flex flex-1 justify-start gap-10 items-center">
              {getLinks().slice(Math.floor(NAV_LINKS.length / 2))}
            </div>
          ) : (
            <div className={`hidden md:flex items-center gap-10 ${align === 'left' ? 'ml-8' : 'mr-8'}`}>
              {getLinks()}
            </div>
          )}

          <div className="md:hidden flex items-center">
            <button onClick={() => setIsOpen(true)} className="p-2 -mr-2 bg-transparent border-none">
              <Menu className="w-6 h-6 transition-colors duration-500 !text-[var(--nav-text)]" />
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-[10000] backdrop-blur-md bg-black/30 flex justify-end"
            onClick={() => setIsOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, x: '100%', scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: '100%', scale: 0.96 }}
              transition={{ type: 'spring', damping: 28, stiffness: 240 }}
              className="w-full max-w-md h-full flex flex-col p-8 pb-12 overflow-y-auto shadow-2xl"
              style={{ backgroundColor: p3 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center mb-12 shrink-0">
                <Link 
                  to={logoPath}
                  onClick={(e) => {
                    if (isSinglePage) {
                      e.preventDefault();
                      scrollToSectionSlug(homePageObj?.slug);
                    }
                    setIsOpen(false);
                  }}
                  className="font-serif text-2xl tracking-[0.02em] no-underline"
                  style={{ color: p0 }}
                >
                  {(settings.logoType === 'image' && settings.coupleLogo) ? (
                    <img src={settings.coupleLogo} alt="Logo" className="max-h-10 w-auto object-contain" />
                  ) : (
                    settings.showInitials && settings.coupleNames
                      ? settings.coupleNames.split(' & ').map((n: string) => n[0]).join(' & ')
                      : (settings.coupleNames || 'Our Wedding')
                  )}
                </Link>
                <button 
                  onClick={() => setIsOpen(false)} 
                  className="p-2 -mr-2 opacity-60 hover:opacity-100 bg-transparent border-none cursor-pointer"
                  style={{ color: p0 }}
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
              <nav className="flex flex-col gap-6">
                {NAV_LINKS.map(link => {
                  const targetSlug = link.slug || link.path.split('/').pop();
                  const isLinkActive = isSinglePage ? activeSectionSlug === targetSlug : location.pathname === link.path;
                  return (
                    <Link
                      key={link.path}
                      to={isSinglePage ? `#page-${targetSlug}` : link.path}
                      onClick={(e) => {
                        if (isSinglePage) {
                          e.preventDefault();
                          scrollToSectionSlug(targetSlug);
                        }
                        setIsOpen(false);
                      }}
                      className={`font-serif text-xl sm:text-2xl font-normal no-underline pb-5 border-b`}
                      style={{ 
                        color: p0,
                        borderColor: `${p0}20`
                      }}
                    >
                      <span className={isLinkActive ? 'opacity-60' : ''}>
                        {link.name}
                      </span>
                    </Link>
                  );
                })}
              </nav>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// ─── CustomLayout ─────────────────────────────────────────────────────────────

function CustomLayout() {
  const { weddingId } = useParams();
  const { settings, updateSettingsInMemory }  = useSettings(weddingId);
  const [showPalettePanel, setShowPalettePanel] = useState(false);
  const [activeTab, setActiveTab] = useState<'colors' | 'fonts'>('colors');
  const navigate = useNavigate();
  const location = useLocation();
  const isCoordinatorPage = location.pathname.endsWith('/coordinator');
  const isSpecialPage = location.pathname.endsWith('/seat-finder') || isCoordinatorPage;
  const [isModalOpen, setIsModalOpen] = useState(true);

  // Determine if the wedding date has passed or is done (after 4:01 PM local time of that day)
  const isWeddingPassed = React.useMemo(() => {
    if (!settings?.weddingDate) return false;
    const d = new Date(settings.weddingDate);
    if (isNaN(d.getTime())) return false;
    const weddingTime = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 15, 0, 0).getTime();
    const graceEndTime = weddingTime + (1 * 60 * 60 * 1000) + (1 * 60 * 1000);
    return Date.now() >= graceEndTime;
  }, [settings?.weddingDate]);

  const customizerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      // Don't close if they clicked the toggle button (prevent double toggle)
      if (customizerRef.current && !customizerRef.current.contains(event.target as Node)) {
        setShowPalettePanel(false);
      }
    };
    if (showPalettePanel) {
      // Add small timeout to avoid immediate close from the click that opened it
      setTimeout(() => document.addEventListener('mousedown', handleClickOutside), 10);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showPalettePanel]);

  useSiteMetadata(settings);

  const isFeaturedRoute = location.pathname.startsWith('/site/featured/');
  const basePath = isFeaturedRoute ? `/site/featured/${weddingId}` : `/site/${weddingId}`;

  const NAV_LINKS = (settings.customPages || [])
    .filter((p: any) => p.enabled !== false && !p.deletedAt && p.showInNav !== false)
    .map((p: any) => ({ name: p.title, path: `${basePath}/${p.slug}`, slug: p.slug }));

  const DOT_NAV_ITEMS = React.useMemo(() => {
    const enabledPages = (settings.customPages || []).filter(
      (p: any) => p.enabled !== false && !p.deletedAt
    );
    const homePageObj = enabledPages.find((p: any) => p.isHome) || enabledPages[0];

    if (settings.singlePageMode) {
      const ordered = homePageObj
        ? [homePageObj, ...enabledPages.filter((p: any) => p !== homePageObj)]
        : enabledPages;
      return ordered.map((p: any) => ({
        id: `page-${p.slug}`,
        label: p.title || p.slug || 'Section',
      }));
    }

    const pathParts = location.pathname.split('/').filter(Boolean);
    const lastSlugPart = pathParts[pathParts.length - 1] || '';
    const activePage =
      enabledPages.find((p: any) => p.slug === lastSlugPart) ||
      homePageObj;

    if (!activePage) return [];

    const stripTags = (val: unknown) =>
      String(val ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();

    const enabledSections = (activePage.customSections || []).filter(
      (sec: any) => sec.enabled !== false
    );

    return enabledSections.map((sec: any, idx: number) => {
      const headingBlock = (Array.isArray(sec.blocks) ? sec.blocks : []).find(
        (b: any) => b.type === 'heading' && stripTags(b.text).length > 0
      );
      const titledBlock = (Array.isArray(sec.blocks) ? sec.blocks : []).find(
        (b: any) => typeof b.title === 'string' && stripTags(b.title).length > 0
      );
      const label =
        stripTags(sec.title) ||
        stripTags(headingBlock?.text) ||
        stripTags(titledBlock?.title) ||
        (idx === 0 && activePage.title ? activePage.title : `Section ${idx + 1}`);

      return {
        id: sec.id || `sec-${idx}`,
        label,
      };
    });
  }, [settings.customPages, settings.singlePageMode, location.pathname]);

  const homeSlug = (() => {
    const hp =
      (settings.customPages || []).find((p: any) => p.isHome && p.enabled !== false) ??
      (settings.customPages || []).filter((p: any) => p.enabled !== false)[0];
    return hp?.slug ?? null;
  })();

  const logoPath = homeSlug ? `${basePath}/${homeSlug}` : `${basePath}/home`;

  const isPreview = weddingId === 'preview-template-1' || weddingId?.startsWith('preview-') || weddingId?.includes('sample') || weddingId?.includes('template') || isFeaturedRoute;

  return (
    <div
      className={
        isSpecialPage
          ? "min-h-screen bg-[#f8f9fa] text-slate-900 font-sans flex flex-col w-full overflow-x-clip relative"
          : "min-h-screen bg-[var(--bg-color)] text-[var(--text-color)] font-sans flex flex-col w-full overflow-x-clip transition-colors duration-700 relative"
      }
    >
      {!isSpecialPage && <GlobalStyles settings={settings} />}

      {!isSpecialPage && (
        <WeddingCompletedModal
          isOpen={isWeddingPassed && isModalOpen}
          onClose={() => setIsModalOpen(false)}
          coupleNames={settings?.coupleNames || settings?.titleHeader || 'We'}
          palette={settings?.siteStyles?.palette || PALETTES[0].colors}
        />
      )}

      {!isSpecialPage && (
        <CustomNavigation
          settings={settings}
          weddingId={weddingId!}
          NAV_LINKS={NAV_LINKS}
          logoPath={logoPath}
        />
      )}
      <div className="w-full">
        <React.Suspense fallback={<LoadingFallback />}>
          <Routes>
            <Route path="coordinator" element={<CoordinatorPortal />} />
            <Route path="seat-finder" element={<SeatFinder />} />
            <Route path="home"       element={<CustomDynamicPage />} />
            <Route path=":pageSlug"  element={<CustomDynamicPage />} />
            <Route path="*"          element={<Navigate to={logoPath} replace />} />
          </Routes>
        </React.Suspense>
      </div>
      {!isSpecialPage && <BackToTop />}
      {!isSpecialPage && <FloatingRSVP />}
      {!isSpecialPage && <SinglePageDotNav settings={settings} items={DOT_NAV_ITEMS} />}

      {isPreview && (
        <div ref={customizerRef} className="fixed bottom-32 md:bottom-24 right-6 z-[9999] font-sans flex flex-col items-end gap-3">
          <button
            onClick={() => navigate('/')}
            className="flex items-center justify-center gap-2 bg-[#FFFEFB]/95 backdrop-blur-md border border-[#D6D0C4] text-[#1A1715] hover:bg-[#EFECE5] hover:border-[#1A1715]/40 p-3 md:px-4 md:py-2 rounded-sm text-[11px] uppercase font-mono font-semibold tracking-wider shadow-sm transition-colors cursor-pointer"
            title="Back to Home"
          >
            <ArrowLeft className="w-4 h-4" /> <span className="hidden md:inline">Back to Home</span>
          </button>
          
          {showPalettePanel ? (
            <div className="bg-[#FFFEFB] border border-[#D6D0C4] p-0 rounded-sm w-80 shadow-xl select-none transition-all duration-200 overflow-hidden flex flex-col">
              <div className="flex items-center justify-between px-4 py-3.5 bg-[#EFECE5] border-b border-[#D6D0C4]">
                <span className="font-display-impeccable text-xs font-bold tracking-wider uppercase text-[#1A1715]">Draft Customizer</span>
                <button 
                  onClick={() => setShowPalettePanel(false)}
                  className="p-1 rounded-sm text-[#524C44] hover:text-[#1A1715] hover:bg-[#D6D0C4]/40 transition-colors cursor-pointer"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M18 6 6 18" /><path d="m6 6 12 12" />
                  </svg>
                </button>
              </div>

              <div className="flex px-4 pt-3 gap-5 border-b border-[#D6D0C4] bg-[#F8F6F1]">
                <button 
                  onClick={() => setActiveTab('colors')}
                  className={`pb-2.5 text-[11px] font-mono font-semibold uppercase tracking-wider transition-colors relative cursor-pointer ${activeTab === 'colors' ? 'text-[#C55221]' : 'text-[#524C44] hover:text-[#1A1715]'}`}
                >
                  Palettes
                  {activeTab === 'colors' && <motion.div layoutId="tab-underline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#C55221]" />}
                </button>
                <button 
                  onClick={() => setActiveTab('fonts')}
                  className={`pb-2.5 text-[11px] font-mono font-semibold uppercase tracking-wider transition-colors relative cursor-pointer ${activeTab === 'fonts' ? 'text-[#C55221]' : 'text-[#524C44] hover:text-[#1A1715]'}`}
                >
                  Typography
                  {activeTab === 'fonts' && <motion.div layoutId="tab-underline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#C55221]" />}
                </button>
              </div>

              <div className="p-4 space-y-2 max-h-[320px] overflow-y-auto custom-scrollbar bg-[#FFFEFB]">
                {activeTab === 'colors' ? (
                  PALETTES.map((p) => {
                    const currentPalette = settings.siteStyles?.palette ?? PALETTES[0].colors;
                    const isActive = JSON.stringify(currentPalette) === JSON.stringify(p.colors);
                    
                    return (
                      <button
                        key={p.name}
                        onClick={() => {
                          if (updateSettingsInMemory) {
                            updateSettingsInMemory({
                              siteStyles: {
                                ...settings.siteStyles,
                                palette: p.colors
                              }
                            });
                          }
                        }}
                        className={`w-full flex items-center justify-between p-2.5 rounded-sm border text-left transition-colors cursor-pointer group ${
                          isActive 
                            ? 'border-[#C55221] bg-[#EFECE5]/70' 
                            : 'border-[#D6D0C4] bg-[#FFFEFB] hover:border-[#1A1715]/40 hover:bg-[#F8F6F1]'
                        }`}
                      >
                        <div className="flex flex-col gap-1.5">
                          <span className="text-xs font-semibold text-[#1A1715]">{p.name}</span>
                          <div className="flex gap-1.5">
                            {p.colors.map((c, i) => (
                              <span 
                                key={i} 
                                className="w-3.5 h-3.5 rounded-sm border border-[#D6D0C4]" 
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                        </div>
                        {isActive && (
                          <div className="w-5 h-5 rounded-sm bg-[#C55221] text-white flex items-center justify-center">
                            <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          </div>
                        )}
                      </button>
                    );
                  })
                ) : (
                  FONT_PACKS.map((f) => {
                    const currentFont = (settings.siteStyles?.fontPack as any)?.name ?? 'Default';
                    const isActive = currentFont === f.name;
                    
                    return (
                      <button
                        key={f.name}
                        onClick={() => {
                          if (updateSettingsInMemory) {
                            updateSettingsInMemory({
                              siteStyles: {
                                ...settings.siteStyles,
                                fontPack: f
                              }
                            });
                          }
                        }}
                        className={`w-full flex items-center justify-between p-3 rounded-sm border text-left transition-colors cursor-pointer ${
                          isActive 
                            ? 'border-[#C55221] bg-[#EFECE5]/70' 
                            : 'border-[#D6D0C4] bg-[#FFFEFB] hover:border-[#1A1715]/40 hover:bg-[#F8F6F1]'
                        }`}
                      >
                        <div className="flex flex-col">
                          <span className="text-xs font-semibold text-[#1A1715] mb-1">{f.name}</span>
                          <span className="text-[13px] text-[#524C44]" style={{ fontFamily: f.heading }}>
                            Sample Heading Text
                          </span>
                        </div>
                        {isActive && (
                          <div className="w-5 h-5 rounded-sm bg-[#C55221] text-white flex items-center justify-center">
                            <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
              
              <div className="px-4 py-3 bg-[#F8F6F1] border-t border-[#D6D0C4]">
                <p className="text-[10px] text-[#524C44] font-mono text-center">
                  Changes apply instantly for this preview session.
                </p>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowPalettePanel(true)}
              className="flex items-center justify-center gap-2.5 bg-[#C55221] hover:bg-[#9F3E16] text-white p-3.5 md:px-5 md:py-3 rounded-sm shadow-lg border border-[#9F3E16] active:scale-[0.98] transition-colors cursor-pointer group"
              title="Design Customizer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-white">
                <path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 14.7255 3.09032 17.1962 4.85857 19C5.35857 19.5 5.35857 20 5 20.5L3.5 22H11.5" />
                <circle cx="7.5" cy="10.5" r="1.5" fill="currentColor" />
                <circle cx="11.5" cy="7.5" r="1.5" fill="currentColor" />
                <circle cx="16.5" cy="9.5" r="1.5" fill="currentColor" />
                <circle cx="15.5" cy="14.5" r="1.5" fill="currentColor" />
              </svg>
              <span className="text-[11px] font-mono uppercase tracking-wider font-semibold !text-white hidden md:inline">Design Customizer</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

