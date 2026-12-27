import React, { useMemo, useState } from 'react';
import { Check, Lock, RotateCcw, Copy, AlertTriangle, Sparkles } from 'lucide-react';
import { PALETTES } from '@/lib/settings';
import { getContrastRatio, getContrastText, mixHex } from '@/lib/siteTheme';

const FREE_PALETTES = new Set(['Classic Navy', 'Golden Sun', 'Rustic Red']);

const PALETTE_CATEGORIES: Record<string, 'warm' | 'cool' | 'editorial'> = {
  'Classic Navy': 'cool',
  'Golden Sun': 'warm',
  'Rustic Red': 'warm',
  'Neutral Taupe': 'editorial',
  'Minimal Mono': 'editorial',
  'Rose Red': 'warm',
  'Blue Sky': 'cool',
  'Olive Grove': 'warm',
  'Terracotta Clay': 'warm',
  'Sage & Linen': 'cool',
  'Midnight Gold': 'editorial',
  'Dusty Mauve': 'editorial',
};

const PALETTE_MOODS: Record<string, string> = {
  'Classic Navy': 'Formal & crisp',
  'Golden Sun': 'Bright & joyful',
  'Rustic Red': 'Warm & earthy',
  'Neutral Taupe': 'Soft minimalist',
  'Minimal Mono': 'High-contrast modern',
  'Rose Red': 'Bold romantic',
  'Blue Sky': 'Airy coastal',
  'Olive Grove': 'Botanical garden',
  'Terracotta Clay': 'Editorial warm',
  'Sage & Linen': 'Calm organic',
  'Midnight Gold': 'Evening black-tie',
  'Dusty Mauve': 'Muted vintage',
};

const COLOR_ROLES = [
  { index: 0, label: 'Background', hint: 'Main canvas' },
  { index: 1, label: 'Surface', hint: 'Soft sections' },
  { index: 2, label: 'Accent', hint: 'Highlights & CTAs' },
  { index: 3, label: 'Secondary', hint: 'Nav & subtext' },
  { index: 4, label: 'Ink', hint: 'Headings & text' },
];

interface ThemePaletteEditorProps {
  palette: string[];
  onChange: (palette: string[]) => void;
  navActiveColorIndex?: number;
  onNavActiveColorChange?: (index: number) => void;
  isFreeAccount?: boolean;
  onUpgradeClick?: () => void;
}

function isValidHex(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

function formatContrastBadge(ratio: number): { label: string; ok: boolean } {
  if (ratio >= 7) return { label: `AAA · ${ratio.toFixed(1)}:1`, ok: true };
  if (ratio >= 4.5) return { label: `AA · ${ratio.toFixed(1)}:1`, ok: true };
  if (ratio >= 3) return { label: `Large · ${ratio.toFixed(1)}:1`, ok: false };
  return { label: `Low · ${ratio.toFixed(1)}:1`, ok: false };
}

export function ThemePaletteEditor({
  palette,
  onChange,
  navActiveColorIndex = 2,
  onNavActiveColorChange,
  isFreeAccount = false,
  onUpgradeClick,
}: ThemePaletteEditorProps) {
  const [category, setCategory] = useState<'all' | 'warm' | 'cool' | 'editorial'>('all');
  const [hexDrafts, setHexDrafts] = useState<Record<number, string>>({});
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  // Always work with the 5 semantic slots
  const slots = useMemo(() => {
    const fallback = PALETTES[0].colors;
    return [0, 1, 2, 3, 4].map((i) => palette[i] || fallback[i]);
  }, [palette]);

  const matchedPreset = useMemo(
    () =>
      PALETTES.find(
        (p) =>
          p.colors.length === 5 &&
          p.colors.every((c, i) => c.toLowerCase() === (slots[i] || '').toLowerCase())
      ),
    [slots]
  );

  const visiblePalettes = useMemo(() => {
    if (category === 'all') return PALETTES;
    return PALETTES.filter((p) => (PALETTE_CATEGORIES[p.name] || 'editorial') === category);
  }, [category]);

  const textContrast = useMemo(() => getContrastRatio(slots[0], slots[4]), [slots]);
  const accentTextColor = useMemo(() => getContrastText(slots[2], '#18181b', '#ffffff'), [slots]);
  const buttonContrast = useMemo(() => getContrastRatio(slots[2], accentTextColor), [slots, accentTextColor]);
  const textGrade = formatContrastBadge(textContrast);
  const buttonGrade = formatContrastBadge(buttonContrast);
  const needsContrastFix = textContrast < 4.5;

  const updateSlot = (index: number, value: string) => {
    if (isFreeAccount) {
      onUpgradeClick?.();
      return;
    }
    const next = [...slots];
    next[index] = value.toUpperCase();
    onChange(next);
  };

  const handleHexInput = (index: number, raw: string) => {
    const cleaned = raw.startsWith('#') ? raw : `#${raw}`;
    setHexDrafts((prev) => ({ ...prev, [index]: cleaned }));
    if (isValidHex(cleaned)) {
      updateSlot(index, cleaned);
    }
  };

  const handleHexBlur = (index: number) => {
    setHexDrafts((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
  };

  const handleCopyHex = (index: number, hex: string) => {
    navigator.clipboard?.writeText(hex);
    setCopiedIndex(index);
    window.setTimeout(() => setCopiedIndex((prev) => (prev === index ? null : prev)), 1500);
  };

  const handleAutoFixContrast = () => {
    if (isFreeAccount) {
      onUpgradeClick?.();
      return;
    }
    const bg = slots[0];
    const isLightBg = getContrastRatio(bg, '#111111') >= getContrastRatio(bg, '#FFFFFF');
    const fixedInk = isLightBg ? mixHex(slots[4], '#111111', 0.72) : mixHex(slots[4], '#FFFFFF', 0.85);
    const next = [...slots];
    next[4] = fixedInk.toUpperCase();
    onChange(next);
  };

  return (
    <div className="space-y-6" id="theme-palette-section">
      {/* Preset Browser */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1A1715]">Color Palettes</h3>
            <p className="text-xs text-[#524C44] mt-0.5">
              Choose a curated wedding palette.
              {isFreeAccount && ' Standard unlocks all 12 palettes and custom colors.'}
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-[#EFECE5] rounded-md border border-[#D6D0C4] w-fit shrink-0">
            {([
              { id: 'all', label: 'All' },
              { id: 'warm', label: 'Warm' },
              { id: 'cool', label: 'Cool' },
              { id: 'editorial', label: 'Editorial' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                  category === tab.id
                    ? 'bg-[#FFFEFB] text-[#1A1715] shadow-2xs'
                    : 'text-[#524C44] hover:text-[#1A1715]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visiblePalettes.map((p) => {
            const isLocked = isFreeAccount && !FREE_PALETTES.has(p.name);
            const isActive = matchedPreset?.name === p.name;

            return (
              <button
                type="button"
                id={`palette-btn-${p.name.replace(/\s+/g, '-').toLowerCase()}`}
                key={p.name}
                onClick={() => {
                  if (isLocked) {
                    onUpgradeClick?.();
                    return;
                  }
                  onChange(p.colors);
                }}
                className={`p-3.5 bg-[#FFFEFB] border rounded-lg text-left transition-colors cursor-pointer flex flex-col gap-3 ${
                  isActive
                    ? 'border-[#1A1715] ring-1 ring-[#1A1715]'
                    : 'border-[#D6D0C4] hover:border-[#1A1715]/60'
                } ${isLocked ? 'opacity-75' : ''}`}
              >
                <div className="flex h-8 rounded-sm overflow-hidden border border-black/10">
                  {p.colors.map((c, i) => (
                    <div key={i} className="flex-1" style={{ backgroundColor: c }} />
                  ))}
                </div>

                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-[#1A1715] block truncate">
                      {p.name}
                    </span>
                    <span className="text-[11px] text-[#524C44] block mt-0.5 truncate">
                      {PALETTE_MOODS[p.name] || 'Curated'}
                    </span>
                  </div>
                  {isLocked ? (
                    <Lock className="w-3.5 h-3.5 text-[#524C44] shrink-0 mt-0.5" />
                  ) : isActive ? (
                    <span className="w-5 h-5 rounded-full bg-[#1A1715] text-[#F8F6F1] flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3" />
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Semantic 5-Slot Custom Editor */}
      <div className="bg-[#FFFEFB] border border-[#D6D0C4] rounded-lg p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-[#1A1715]">Custom Color Roles</h3>
              {isFreeAccount && (
                <button
                  type="button"
                  onClick={onUpgradeClick}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C55221] hover:underline cursor-pointer"
                >
                  <Lock className="w-3 h-3" /> Standard plan
                </button>
              )}
            </div>
            <p className="text-xs text-[#524C44] mt-0.5">
              Fine-tune each role individually to match your wedding stationery.
            </p>
          </div>

          {!matchedPreset && !isFreeAccount && (
            <button
              type="button"
              onClick={() => onChange(PALETTES[0].colors)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#524C44] hover:text-[#1A1715] cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset preset
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {COLOR_ROLES.map((role) => {
            const hex = (slots[role.index] || '#000000').toUpperCase();
            const draftVal = hexDrafts[role.index] ?? hex;

            return (
              <div
                key={role.label}
                className="flex flex-col gap-2 p-3 rounded-md bg-[#F8F6F1] border border-[#D6D0C4]"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`color-picker-input-${role.index}`}
                    className="relative w-8 h-8 rounded-sm border border-black/15 cursor-pointer shrink-0 overflow-hidden block"
                    style={{ backgroundColor: hex }}
                    title={`Pick ${role.label} color`}
                  >
                    <input
                      id={`color-picker-input-${role.index}`}
                      type="color"
                      value={isValidHex(hex) ? hex : '#000000'}
                      onClick={(e) => {
                        if (isFreeAccount) {
                          e.preventDefault();
                          onUpgradeClick?.();
                        }
                      }}
                      onChange={(e) => updateSlot(role.index, e.target.value)}
                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => handleCopyHex(role.index, hex)}
                    className="p-1 text-[#524C44] hover:text-[#1A1715] rounded-sm cursor-pointer"
                    title="Copy hex code"
                  >
                    {copiedIndex === role.index ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                <div>
                  <span className="text-xs font-semibold text-[#1A1715] block">{role.label}</span>
                  <span className="text-[11px] text-[#524C44] block">{role.hint}</span>
                </div>

                <input
                  type="text"
                  value={draftVal}
                  maxLength={7}
                  readOnly={isFreeAccount}
                  onClick={() => {
                    if (isFreeAccount) onUpgradeClick?.();
                  }}
                  onChange={(e) => handleHexInput(role.index, e.target.value)}
                  onBlur={() => handleHexBlur(role.index)}
                  className="w-full h-7 px-2 rounded-sm border border-[#D6D0C4] bg-[#FFFEFB] font-mono text-[11px] text-[#1A1715] uppercase focus:outline-none focus:border-[#1A1715]"
                />
              </div>
            );
          })}
        </div>

        {/* Nav Highlight Selector */}
        {onNavActiveColorChange && (
          <div className="pt-4 border-t border-[#D6D0C4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold text-[#1A1715] block">Active Link Accent</span>
              <span className="text-[11px] text-[#524C44]">
                Which palette color highlights the current navigation item.
              </span>
            </div>
            <div className="flex items-center gap-2">
              {slots.map((c, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onNavActiveColorChange(idx)}
                  title={`Use ${COLOR_ROLES[idx]?.label || `Color ${idx + 1}`} (${c})`}
                  className={`w-7 h-7 rounded-md border transition-transform cursor-pointer flex items-center justify-center ${
                    navActiveColorIndex === idx
                      ? 'border-[#1A1715] ring-2 ring-[#1A1715]/25 scale-110'
                      : 'border-black/15 hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                >
                  {navActiveColorIndex === idx && (
                    <Check
                      className="w-3.5 h-3.5"
                      style={{ color: getContrastText(c, '#1A1715', '#FFFFFF') }}
                    />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Accessibility Contrast Readout */}
        <div className="pt-4 border-t border-[#D6D0C4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
            <span className="flex items-center gap-1.5 text-[#524C44]">
              <span>Body readability:</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  textGrade.ok ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {textGrade.label}
              </span>
            </span>
            <span className="flex items-center gap-1.5 text-[#524C44]">
              <span>Button text:</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  buttonGrade.ok ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {buttonGrade.label}
              </span>
            </span>
          </div>

          {needsContrastFix && !isFreeAccount && (
            <button
              type="button"
              onClick={handleAutoFixContrast}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C55221] hover:text-[#9F3E16] cursor-pointer whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Auto-fix contrast
            </button>
          )}
          {!needsContrastFix && (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-medium whitespace-nowrap">
              <Sparkles className="w-3.5 h-3.5" /> Accessible contrast
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
