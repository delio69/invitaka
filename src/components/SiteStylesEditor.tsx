import React, { useEffect, useMemo, useState } from 'react';
import {
  Palette,
  Type,
  SlidersHorizontal,
  Monitor,
  Smartphone,
  Check,
  RotateCcw,
  Loader2,
  Heart,
} from 'lucide-react';
import { FONT_PACKS, PALETTES, SiteStyles } from '@/lib/settings';
import { getContrastRatio, getContrastText } from '@/lib/siteTheme';
import { ThemePaletteEditor } from './ThemePaletteEditor';
import { Button } from '@/components/ui/button';

const ALL_FONT_OPTIONS = Array.from(
  new Set([
    ...FONT_PACKS.map((f) => f.heading),
    ...FONT_PACKS.map((f) => f.body),
    'Plus Jakarta Sans',
    'DM Sans',
    'Source Sans 3',
    'Cormorant Garamond',
    'Fraunces',
    'Cinzel',
    'Lora',
    'Source Serif 4',
  ])
).sort();

const GOOGLE_FONT_SKIP = new Set(['Brandon Grotesque', 'Inter']);
const SANS_FONTS = new Set(['Brandon Grotesque', 'Inter', 'Plus Jakarta Sans', 'DM Sans', 'Source Sans 3', 'Montserrat', 'Space Grotesk']);
const fontFallback = (font: string) => (SANS_FONTS.has(font) ? 'sans-serif' : 'serif');

function usePreviewGoogleFonts() {
  useEffect(() => {
    const families = ALL_FONT_OPTIONS.filter((f) => !GOOGLE_FONT_SKIP.has(f));
    const query = families
      .map((f) => `family=${encodeURIComponent(f)}:wght@300;400;500;600;700`)
      .join('&');
    const href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
    const id = 'gf-site-styles-studio';
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    if (link.href !== href) link.href = href;
  }, []);
}

const FONT_MOODS: Record<string, string> = {
  'Brandon Grotesque': 'Clean geometric',
  'Pacific Classic': 'Geom. sans + classic serif',
  'Pacific Editorial': 'Geom. sans + editorial serif',
  Default: 'Modern neutral',
  'Classic Serif': 'High-contrast serif',
  'PT Serif': 'Classic book serif',
  'Elegant Serif': 'Refined editorial',
  Technical: 'Minimal monospace',
  Forum: 'Architectural roman',
  'Editorial Modern': 'Serif + clean sans',
  'Fine Art': 'Calligraphic pairing',
  Heritage: 'Classic + airy sans',
  'Soft Romance': 'Warm display serif',
  'Timeless Press': 'Engraved formal',
};

interface SiteStylesEditorProps {
  settings: any;
  setSettings: any;
  isFreeAccount?: boolean;
  onUpgradeClick?: () => void;
  onSave?: (nextSettings: any) => void;
  isSaving?: boolean;
}

export function SiteStylesEditor({
  settings,
  setSettings,
  isFreeAccount = false,
  onUpgradeClick,
  onSave,
  isSaving = false,
}: SiteStylesEditorProps) {
  usePreviewGoogleFonts();

  const [studioTab, setStudioTab] = useState<'colors' | 'typography' | 'shape'>('colors');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [heroFailed, setHeroFailed] = useState(false);

  const siteStyles: SiteStyles = settings.siteStyles || {
    palette: PALETTES[0].colors,
    fontPack: { heading: FONT_PACKS[0].heading, body: FONT_PACKS[0].body },
  };

  const palette = useMemo(() => {
    const raw = siteStyles.palette || PALETTES[0].colors;
    return [0, 1, 2, 3, 4].map((i) => raw[i] || PALETTES[0].colors[i]);
  }, [siteStyles.palette]);

  const headingFont = siteStyles.fontPack?.heading || FONT_PACKS[0].heading;
  const bodyFont = siteStyles.fontPack?.body || FONT_PACKS[0].body;
  const headingWeight = siteStyles.headingWeight || 'normal';
  const headingCase = siteStyles.headingCase || 'normal';
  const typeScale = siteStyles.typeScale || 'balanced';
  const cornerStyle = siteStyles.cornerStyle || 'sharp';
  const buttonStyle = siteStyles.buttonStyle || 'solid';
  const navActiveColorIndex =
    typeof settings.navActiveColorIndex === 'number' ? settings.navActiveColorIndex : 2;

  useEffect(() => {
    setHeroFailed(false);
  }, [settings.heroImage]);

  const matchedPaletteName = useMemo(
    () =>
      PALETTES.find((p) =>
        p.colors.every((c, i) => c.toLowerCase() === (palette[i] || '').toLowerCase())
      )?.name || 'Custom Palette',
    [palette]
  );

  const updateSiteStyles = (patch: Partial<SiteStyles>) => {
    setSettings((prev: any) => ({
      ...prev,
      siteStyles: {
        ...(prev.siteStyles || {}),
        palette,
        fontPack: { heading: headingFont, body: bodyFont },
        ...patch,
      },
    }));
  };

  const updatePalette = (nextPalette: string[]) => {
    const preset = PALETTES.find(
      (p) => JSON.stringify(p.colors) === JSON.stringify(nextPalette)
    );
    setSettings((prev: any) => {
      let activeIdx = prev.navActiveColorIndex ?? 2;
      if (preset) {
        const colorIndexMap: Record<string, number> = {
          'Classic Navy': 2,
          'Golden Sun': 2,
          'Rustic Red': 3,
          'Neutral Taupe': 2,
          'Minimal Mono': 1,
          'Rose Red': 2,
          'Blue Sky': 4,
          'Olive Grove': 4,
          'Terracotta Clay': 2,
          'Sage & Linen': 2,
          'Midnight Gold': 2,
          'Dusty Mauve': 2,
        };
        activeIdx = colorIndexMap[preset.name] ?? 2;
      }
      const nextActiveColor = nextPalette[activeIdx] || nextPalette[2];
      return {
        ...prev,
        navActiveColor: nextActiveColor,
        navActiveColorIndex: activeIdx,
        siteStyles: {
          ...(prev.siteStyles || {}),
          palette: nextPalette,
        },
      };
    });
  };

  const updateNavActiveIndex = (idx: number) => {
    setSettings((prev: any) => ({
      ...prev,
      navActiveColorIndex: idx,
      navActiveColor: palette[idx] || palette[2],
    }));
  };

  const handleRestoreDefaults = () => {
    updatePalette(PALETTES[0].colors);
    updateSiteStyles({
      palette: PALETTES[0].colors,
      fontPack: { heading: FONT_PACKS[0].heading, body: FONT_PACKS[0].body },
      headingWeight: 'normal',
      headingCase: 'normal',
      typeScale: 'balanced',
      cornerStyle: 'sharp',
      buttonStyle: 'solid',
    });
  };

  const previewRadius = cornerStyle === 'rounded' ? '14px' : cornerStyle === 'soft' ? '6px' : '0px';
  const previewWeight = headingWeight === 'light' ? 300 : headingWeight === 'semibold' ? 600 : 400;
  const previewScale = typeScale === 'compact' ? 0.92 : typeScale === 'editorial' ? 1.08 : 1;
  const coupleDisplay = settings.coupleNames?.trim() || 'Claire & Daniel';
  const weddingDateDisplay = settings.weddingDate?.trim() || 'October 18, 2026';
  const heroSrc = settings.heroImage || settings.homeSection?.image || '';
  const navBg = palette[3];
  const navText = getContrastText(navBg, '#1A1715', '#FFFFFF');
  const navActive = palette[navActiveColorIndex] || palette[2];
  const btnBg = buttonStyle === 'solid' ? palette[2] : 'transparent';
  const btnText =
    buttonStyle === 'solid'
      ? getContrastText(palette[2], '#1A1715', '#FFFFFF')
      : getContrastText(palette[0], '#1A1715', '#FFFFFF');
  const btnBorder = buttonStyle === 'solid' ? palette[2] : palette[4];
  const textContrast = getContrastRatio(palette[0], palette[4]);

  return (
    <div className="space-y-6" id="site-styles-editor-container">
      {/* Studio Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#D6D0C4] pb-5">
        <div>
          <h2 className="font-display-impeccable font-bold text-2xl md:text-3xl text-[#1A1715] tracking-tight">
            Site Styles
          </h2>
          <p className="text-sm text-[#524C44] mt-1">
            Shape your colors, typography, and feel with a live preview of your wedding site.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={handleRestoreDefaults}
            className="h-9 px-3.5 text-xs font-medium rounded-md border-[#D6D0C4] bg-[#FFFEFB] text-[#524C44] hover:text-[#1A1715] hover:bg-[#EFECE5] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Reset
          </Button>
          {onSave && (
            <Button
              type="button"
              disabled={isSaving}
              onClick={() => onSave(settings)}
              className="h-9 px-4 text-xs font-medium rounded-md bg-[#C55221] hover:bg-[#9F3E16] text-white cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 mr-1.5" />
                  Save Styles
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Split Studio Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Controls */}
        <div className="xl:col-span-7 space-y-5 min-w-0">
          {/* Sub-navigation Tabs */}
          <div className="inline-flex items-center p-1 bg-[#EFECE5] border border-[#D6D0C4] rounded-md">
            {([
              { id: 'colors', label: 'Colors', icon: <Palette className="w-3.5 h-3.5" /> },
              { id: 'typography', label: 'Typography', icon: <Type className="w-3.5 h-3.5" /> },
              { id: 'shape', label: 'Shape & Feel', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStudioTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                  studioTab === tab.id
                    ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                    : 'text-[#524C44] hover:text-[#1A1715]'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          {/* COLORS TAB */}
          {studioTab === 'colors' && (
            <ThemePaletteEditor
              palette={palette}
              onChange={updatePalette}
              navActiveColorIndex={navActiveColorIndex}
              onNavActiveColorChange={updateNavActiveIndex}
              isFreeAccount={isFreeAccount}
              onUpgradeClick={onUpgradeClick}
            />
          )}

          {/* TYPOGRAPHY TAB */}
          {studioTab === 'typography' && (
            <div className="space-y-6" id="typography-font-packs-section">
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#1A1715]">Font Pairings</h3>
                  <p className="text-xs text-[#524C44] mt-0.5">
                    Every specimen previews live with your chosen couple names.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {FONT_PACKS.map((f) => {
                    const isActive = headingFont === f.heading && bodyFont === f.body;
                    return (
                      <button
                        type="button"
                        id={`fontpack-btn-${f.name.replace(/\s+/g, '-').toLowerCase()}`}
                        key={f.name}
                        onClick={() =>
                          updateSiteStyles({ fontPack: { heading: f.heading, body: f.body } })
                        }
                        className={`p-5 bg-[#FFFEFB] border rounded-lg text-left transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
                          isActive
                            ? 'border-[#1A1715] ring-1 ring-[#1A1715]'
                            : 'border-[#D6D0C4] hover:border-[#1A1715]/60'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <span
                            className="text-2xl leading-tight block text-[#1A1715] truncate"
                            style={{ fontFamily: `"${f.heading}", ${fontFallback(f.heading)}`, fontWeight: previewWeight }}
                          >
                            {coupleDisplay}
                          </span>
                          <p
                            className="text-xs text-[#524C44] leading-relaxed line-clamp-2"
                            style={{ fontFamily: `"${f.body}", ${fontFallback(f.body)}` }}
                          >
                            Together with their families, invite you to celebrate their wedding day.
                          </p>
                        </div>

                        <div className="pt-3 border-t border-[#D6D0C4] flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-[#1A1715] block truncate">
                              {f.name}
                            </span>
                            <span className="text-[11px] text-[#524C44] block truncate">
                              {f.heading === f.body
                                ? `${f.heading} · ${FONT_MOODS[f.name] || 'Balanced'}`
                                : `${f.heading} + ${f.body}`}
                            </span>
                          </div>
                          {isActive && (
                            <span className="w-5 h-5 rounded-full bg-[#1A1715] text-[#F8F6F1] flex items-center justify-center shrink-0">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mix & Match Custom Pairing */}
              <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5 space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-[#1A1715]">Custom Pairing & Scale</h3>
                  <p className="text-xs text-[#524C44] mt-0.5">
                    Mix any heading and body typeface, then tune weight, casing, and size.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#524C44]">Heading Font</label>
                    <select
                      value={headingFont}
                      onChange={(e) =>
                        updateSiteStyles({
                          fontPack: { heading: e.target.value, body: bodyFont },
                        })
                      }
                      className="w-full h-9 px-3 rounded-md border border-[#D6D0C4] bg-[#F8F6F1] text-xs font-medium text-[#1A1715] focus:outline-none focus:border-[#1A1715] cursor-pointer"
                    >
                      {ALL_FONT_OPTIONS.map((font) => (
                        <option key={font} value={font}>
                          {font}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#524C44]">Body Font</label>
                    <select
                      value={bodyFont}
                      onChange={(e) =>
                        updateSiteStyles({
                          fontPack: { heading: headingFont, body: e.target.value },
                        })
                      }
                      className="w-full h-9 px-3 rounded-md border border-[#D6D0C4] bg-[#F8F6F1] text-xs font-medium text-[#1A1715] focus:outline-none focus:border-[#1A1715] cursor-pointer"
                    >
                      {ALL_FONT_OPTIONS.map((font) => (
                        <option key={font} value={font}>
                          {font}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#D6D0C4]">
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-[#524C44] block">Heading Weight</span>
                    <div className="grid grid-cols-3 p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4]">
                      {([
                        { id: 'light', label: 'Light' },
                        { id: 'normal', label: 'Regular' },
                        { id: 'semibold', label: 'Bold' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateSiteStyles({ headingWeight: opt.id })}
                          className={`py-1.5 text-[11px] font-medium rounded-sm cursor-pointer transition-colors ${
                            headingWeight === opt.id
                              ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                              : 'text-[#524C44] hover:text-[#1A1715]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-[#524C44] block">Heading Case</span>
                    <div className="grid grid-cols-2 p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4]">
                      {([
                        { id: 'normal', label: 'Normal' },
                        { id: 'uppercase', label: 'Caps' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateSiteStyles({ headingCase: opt.id })}
                          className={`py-1.5 text-[11px] font-medium rounded-sm cursor-pointer transition-colors ${
                            headingCase === opt.id
                              ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                              : 'text-[#524C44] hover:text-[#1A1715]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-[#524C44] block">Type Scale</span>
                    <div className="grid grid-cols-3 p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4]">
                      {([
                        { id: 'compact', label: 'Sm' },
                        { id: 'balanced', label: 'Md' },
                        { id: 'editorial', label: 'Lg' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateSiteStyles({ typeScale: opt.id })}
                          className={`py-1.5 text-[11px] font-medium rounded-sm cursor-pointer transition-colors ${
                            typeScale === opt.id
                              ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                              : 'text-[#524C44] hover:text-[#1A1715]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SHAPE & FEEL TAB */}
          {studioTab === 'shape' && (
            <div className="space-y-5">
              <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5 space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-[#1A1715]">Corner Geometry</h3>
                  <p className="text-xs text-[#524C44] mt-0.5">
                    Controls the shape of buttons, form inputs, and interactive controls.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3.5">
                  {([
                    { id: 'sharp', label: 'Sharp', radius: '0px', desc: 'Crisp editorial' },
                    { id: 'soft', label: 'Soft', radius: '6px', desc: 'Modern balanced' },
                    { id: 'rounded', label: 'Rounded', radius: '14px', desc: 'Gentle & warm' },
                  ] as const).map((opt) => {
                    const isActive = cornerStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSiteStyles({ cornerStyle: opt.id })}
                        className={`p-4 border rounded-lg text-left transition-colors cursor-pointer space-y-3 ${
                          isActive
                            ? 'border-[#1A1715] bg-[#F8F6F1] ring-1 ring-[#1A1715]'
                            : 'border-[#D6D0C4] bg-[#FFFEFB] hover:border-[#1A1715]/60'
                        }`}
                      >
                        <div
                          className="h-9 w-full border-2 border-[#1A1715]"
                          style={{ borderRadius: opt.radius, backgroundColor: palette[1] }}
                        />
                        <div>
                          <span className="text-xs font-semibold text-[#1A1715] block">
                            {opt.label}
                          </span>
                          <span className="text-[11px] text-[#524C44] block">{opt.desc}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5 space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-[#1A1715]">Button Appearance</h3>
                  <p className="text-xs text-[#524C44] mt-0.5">
                    Choose filled accent buttons or restrained outlined actions.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  {([
                    { id: 'solid', label: 'Solid Fill', desc: 'Bold call-to-action' },
                    { id: 'outline', label: 'Outline', desc: 'Refined minimal line' },
                  ] as const).map((opt) => {
                    const isActive = buttonStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSiteStyles({ buttonStyle: opt.id })}
                        className={`p-4 border rounded-lg text-left transition-colors cursor-pointer space-y-3 ${
                          isActive
                            ? 'border-[#1A1715] bg-[#F8F6F1] ring-1 ring-[#1A1715]'
                            : 'border-[#D6D0C4] bg-[#FFFEFB] hover:border-[#1A1715]/60'
                        }`}
                      >
                        <div className="flex items-center justify-center py-2">
                          <span
                            className="px-5 py-2 text-xs font-semibold tracking-wide transition-all"
                            style={{
                              borderRadius: previewRadius,
                              backgroundColor: opt.id === 'solid' ? palette[2] : 'transparent',
                              color:
                                opt.id === 'solid'
                                  ? getContrastText(palette[2], '#1A1715', '#FFFFFF')
                                  : '#1A1715',
                              border: `1.5px solid ${opt.id === 'solid' ? palette[2] : '#1A1715'}`,
                            }}
                          >
                            RSVP Now
                          </span>
                        </div>
                        <div>
                          <span className="text-xs font-semibold text-[#1A1715] block">
                            {opt.label}
                          </span>
                          <span className="text-[11px] text-[#524C44] block">{opt.desc}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#1A1715]">Active Style Summary</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
                  <div>
                    <span className="text-[#524C44] block">Palette</span>
                    <span className="font-semibold text-[#1A1715]">{matchedPaletteName}</span>
                  </div>
                  <div>
                    <span className="text-[#524C44] block">Heading</span>
                    <span className="font-semibold text-[#1A1715]">{headingFont}</span>
                  </div>
                  <div>
                    <span className="text-[#524C44] block">Body</span>
                    <span className="font-semibold text-[#1A1715]">{bodyFont}</span>
                  </div>
                  <div>
                    <span className="text-[#524C44] block">Contrast</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        textContrast >= 4.5 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {textContrast.toFixed(1)}:1
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: Sticky Live Preview */}
        <div className="xl:col-span-5 xl:sticky xl:top-8 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1A1715]">Live Preview</span>
            <div className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4]">
              <button
                type="button"
                onClick={() => setPreviewDevice('desktop')}
                className={`p-1.5 rounded-sm transition-colors cursor-pointer ${
                  previewDevice === 'desktop'
                    ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                    : 'text-[#524C44] hover:text-[#1A1715]'
                }`}
                title="Desktop preview"
              >
                <Monitor className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                className={`p-1.5 rounded-sm transition-colors cursor-pointer ${
                  previewDevice === 'mobile'
                    ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                    : 'text-[#524C44] hover:text-[#1A1715]'
                }`}
                title="Mobile preview"
              >
                <Smartphone className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div
            className={`mx-auto transition-all duration-200 border border-[#D6D0C4] rounded-lg overflow-hidden shadow-lg ${
              previewDevice === 'mobile' ? 'max-w-[300px]' : 'w-full'
            }`}
            style={{ backgroundColor: palette[0], color: palette[4] }}
          >
            {/* Mini Browser / Nav Header */}
            <div
              className="px-4 py-3 flex items-center justify-between gap-3"
              style={{ backgroundColor: navBg, color: navText }}
            >
              <span
                className="text-xs font-semibold truncate"
                style={{ fontFamily: `"${headingFont}", serif` }}
              >
                {coupleDisplay}
              </span>
              <div
                className="flex items-center gap-3 text-[10px] shrink-0"
                style={{ fontFamily: `"${bodyFont}", sans-serif` }}
              >
                <span
                  className="font-semibold pb-0.5"
                  style={{ color: navActive, borderBottom: `1.5px solid ${navActive}` }}
                >
                  Home
                </span>
                {previewDevice === 'desktop' && <span className="opacity-75">Story</span>}
                <span className="opacity-75">RSVP</span>
              </div>
            </div>

            {/* Hero Preview */}
            <div className="relative h-44 flex flex-col items-center justify-center text-center p-5 overflow-hidden">
              {heroSrc && !heroFailed ? (
                <>
                  <img
                    src={heroSrc}
                    referrerPolicy="no-referrer"
                    alt="Wedding hero preview"
                    onError={() => setHeroFailed(true)}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/40 to-black/30" />
                </>
              ) : (
                <div
                  className="absolute inset-0 flex items-center justify-center"
                  style={{ backgroundColor: palette[1] }}
                >
                  <Heart className="w-16 h-16 opacity-[0.08]" style={{ color: palette[4] }} />
                </div>
              )}

              <div
                className="relative z-10 space-y-1.5"
                style={{ color: heroSrc && !heroFailed ? '#FFFFFF' : palette[4] }}
              >
                <span
                  className="text-[10px] tracking-[0.18em] uppercase block opacity-85"
                  style={{ fontFamily: `"${bodyFont}", ${fontFallback(bodyFont)}` }}
                >
                  {weddingDateDisplay}
                </span>
                <h4
                  className="leading-tight"
                  style={{
                    fontFamily: `"${headingFont}", ${fontFallback(headingFont)}`,
                    fontWeight: previewWeight,
                    textTransform: headingCase === 'uppercase' ? 'uppercase' : 'none',
                    letterSpacing: headingCase === 'uppercase' ? '0.08em' : '-0.01em',
                    fontSize: `${(previewDevice === 'mobile' ? 1.55 : 1.9) * previewScale}rem`,
                  }}
                >
                  {coupleDisplay}
                </h4>
              </div>
            </div>

            {/* Body Preview Section */}
            <div
              className="p-5 text-center space-y-3.5"
              style={{ backgroundColor: palette[0], color: palette[4] }}
            >
              <p
                className="leading-relaxed max-w-[34ch] mx-auto"
                style={{
                  fontFamily: `"${bodyFont}", ${fontFallback(bodyFont)}`,
                  fontSize: `${0.75 * previewScale}rem`,
                  color: palette[3],
                }}
              >
                We are thrilled to share this special celebration with our closest family and friends.
              </p>

              <div className="flex items-center justify-center gap-2.5 pt-1">
                <span
                  className="px-4 py-2 text-[11px] font-semibold tracking-wide inline-block"
                  style={{
                    fontFamily: `"${bodyFont}", sans-serif`,
                    backgroundColor: btnBg,
                    color: btnText,
                    border: `1.5px solid ${btnBorder}`,
                    borderRadius: previewRadius,
                  }}
                >
                  RSVP Now
                </span>
                <span
                  className="px-4 py-2 text-[11px] font-medium inline-block"
                  style={{
                    fontFamily: `"${bodyFont}", sans-serif`,
                    color: palette[4],
                    border: `1px solid ${palette[1]}`,
                    backgroundColor: palette[1],
                    borderRadius: previewRadius,
                  }}
                >
                  View Details
                </span>
              </div>
            </div>

            {/* Soft Surface Band */}
            <div
              className="px-5 py-4 flex items-center justify-between gap-3 border-t"
              style={{ backgroundColor: palette[1], borderColor: `${palette[3]}22` }}
            >
              <div className="space-y-0.5 text-left">
                <span
                  className="text-xs font-semibold block"
                  style={{ fontFamily: `"${headingFont}", serif`, color: palette[4] }}
                >
                  Ceremony & Reception
                </span>
                <span
                  className="text-[11px] block"
                  style={{ fontFamily: `"${bodyFont}", sans-serif`, color: palette[3] }}
                >
                  Schedule, attire & travel guide
                </span>
              </div>
              <span
                className="w-3 h-3 shrink-0"
                style={{ backgroundColor: palette[2], borderRadius: previewRadius }}
              />
            </div>

            {/* Dark Footer Band */}
            <div
              className="px-5 py-3 flex items-center justify-between text-[10px]"
              style={{
                backgroundColor: palette[4],
                color: getContrastText(palette[4], '#1A1715', '#F8F6F1'),
                fontFamily: `"${bodyFont}", sans-serif`,
              }}
            >
              <span className="opacity-85">See you soon</span>
              <span className="font-mono opacity-65">{matchedPaletteName}</span>
            </div>
          </div>

          {/* Quiet metadata strip under preview */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#524C44]">
            <span>
              {headingFont === bodyFont ? headingFont : `${headingFont} + ${bodyFont}`}
            </span>
            <span className="font-mono tabular-nums">
              Contrast {textContrast.toFixed(1)}:1
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
