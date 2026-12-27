import { PALETTES } from './settings';

export interface ResolvedSiteTheme {
  palette: string[];
  /** Primary card background (usually light, e.g. palette[0]) */
  cardBg: string;
  /** Subtle tinted page background derived from palette[1] */
  pageBg: string;
  /** Subtle inner surface tint derived from palette[1] */
  softSurface: string;
  /** Subtle hairline border tinted from palette */
  borderSubtle: string;
  /** Raw accent color (palette[2]) */
  accent: string;
  /** Raw deep/secondary color (palette[3]) */
  deep: string;
  /** Darkest ink color (palette[4]) */
  ink: string;
  /** High-contrast dark brand header background */
  headerBg: string;
  /** Readable text color on headerBg */
  headerText: string;
  /** Primary button / badge fill color */
  primaryBg: string;
  /** Readable text color on primaryBg */
  primaryText: string;
  /** Accent text color guaranteed readable on light surfaces */
  accentOnLight: string;
  /** Accent fill for decorative top bars and highlight strips */
  accentBar: string;
}

function normalizeHex(hex?: string, fallback = '#000000'): string {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.trim().replace('#', '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean}`;
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const full = normalizeHex(hex).replace('#', '');
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    r1 * (1 - w) + r2 * w,
    g1 * (1 - w) + g2 * w,
    b1 * (1 - w) + b2 * w
  );
}

export function getLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getLuminance(hexA);
  const l2 = getLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getContrastText(bgHex: string, darkInk = '#18181b', lightInk = '#ffffff'): string {
  return getContrastRatio(bgHex, lightInk) >= getContrastRatio(bgHex, darkInk)
    ? lightInk
    : darkInk;
}

function getSaturation(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const l = (max + min) / 2;
  const d = max - min;
  return l > 0.5 ? d / (2 - max - min) : d / (max + min);
}

export function resolveSiteTheme(settings?: any): ResolvedSiteTheme {
  const rawPalette: string[] =
    settings?.siteStyles?.palette?.length >= 3
      ? settings.siteStyles.palette
      : settings?.theme?.palette?.length >= 3
      ? settings.theme.palette
      : PALETTES[0].colors;

  const p0 = normalizeHex(rawPalette[0], '#FFFFFF');
  const p1 = normalizeHex(rawPalette[1], '#E0E0DB');
  const p2 = normalizeHex(rawPalette[2], '#253551');
  const p3 = normalizeHex(rawPalette[3], '#2A2829');
  const p4 = normalizeHex(rawPalette[4], '#000000');

  const cardBg = getLuminance(p0) > 0.65 ? p0 : '#FFFFFF';
  const pageBg = mixHex('#f8f9fa', p1, 0.48);
  const softSurface = mixHex('#ffffff', p1, 0.35);
  const borderSubtle = mixHex('#e2e8f0', p3, 0.12);

  // Header background: pick rich/dark palette tone with strong contrast for white text
  let headerBg = p4;
  if (getLuminance(p2) < 0.18) {
    headerBg = p2;
  } else if (getLuminance(p3) < 0.22) {
    headerBg = p3;
  } else if (getLuminance(p4) < 0.25) {
    headerBg = p4;
  } else {
    headerBg = '#18181b';
  }
  const headerText = getContrastText(headerBg, '#18181b', '#ffffff');

  // Primary button/badge fill: prefer accent (p2) if vibrant/dark, else deep (p3) or ink (p4)
  let primaryBg = p2;
  const p2Lum = getLuminance(p2);
  const p2Sat = getSaturation(p2);
  if (p2Lum > 0.45 && p2Sat < 0.35) {
    // Pale neutral accent like Minimal Mono (#DCDCDC) or Neutral Taupe (#E1CCBE)
    primaryBg = getLuminance(p3) < 0.35 ? p3 : p4;
  } else if (p2Lum > 0.6 && getLuminance(p3) < 0.22 && getSaturation(p3) > 0.25) {
    // Light sky blue (#8EB6DC) paired with deep sky blue (#1470AF)
    primaryBg = p3;
  } else if (p2Lum > 0.6 && getLuminance(p4) < 0.15 && getSaturation(p4) > 0.25) {
    // Light olive (#DFE777) paired with deep olive (#2E3105)
    primaryBg = p4;
  }
  const primaryText = getContrastText(primaryBg, '#18181b', '#ffffff');

  // Readable accent color on white/light card backgrounds (WCAG >= ~4.2:1)
  let accentOnLight = p2;
  if (getContrastRatio(p2, '#ffffff') < 4.0) {
    if (p2Sat > 0.35 && p2Lum < 0.75) {
      // Darken vivid light colors (e.g. Golden Sun #FFC700) into rich readable gold
      accentOnLight = mixHex(p2, '#1a1500', 0.42);
    } else if (getContrastRatio(p3, '#ffffff') >= 4.2) {
      accentOnLight = p3;
    } else {
      accentOnLight = p4;
    }
  }

  // Accent bar: keep true accent hue unless nearly invisible against white
  const accentBar = getLuminance(p2) > 0.85 ? primaryBg : p2;

  return {
    palette: [p0, p1, p2, p3, p4],
    cardBg,
    pageBg,
    softSurface,
    borderSubtle,
    accent: p2,
    deep: p3,
    ink: p4,
    headerBg,
    headerText,
    primaryBg,
    primaryText,
    accentOnLight,
    accentBar,
  };
}
