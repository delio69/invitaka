import React from 'react';
import { FONT_PACKS, PALETTES } from '@/lib/settings';
import { ThemePaletteEditor } from './ThemePaletteEditor';

interface SiteStylesEditorProps {
  settings: any;
  setSettings: any;
  isFreeAccount?: boolean;
  onUpgradeClick?: () => void;
}

export function SiteStylesEditor({ settings, setSettings, isFreeAccount = false, onUpgradeClick }: SiteStylesEditorProps) {
  const siteStyles = settings.siteStyles || {
    palette: PALETTES[0].colors,
    fontPack: { heading: FONT_PACKS[0].heading, body: FONT_PACKS[0].body }
  };

  const updatePalette = (palette: string[]) => {
    // Try to find if this matches a preset to reset the index
    const p = PALETTES.find(p => JSON.stringify(p.colors) === JSON.stringify(palette));
    
    setSettings((prev: any) => {
      let activeColorIndex = prev.navActiveColorIndex ?? 2;
      
      if (p) {
          const colorIndexMap: Record<string, number> = {
              "Classic Navy": 2,
              "Golden Sun": 2,
              "Rustic Red": 3,
              "Neutral Taupe": 2,
              "Minimal Mono": 1,
              "Rose Red": 2,
              "Blue Sky": 4,
              "Olive Grove": 4
          };
          activeColorIndex = colorIndexMap[p.name] ?? 2;
      }
      
      const newActiveColor = palette[activeColorIndex] || palette[2];

      return {
        ...prev,
        navActiveColor: newActiveColor,
        navActiveColorIndex: activeColorIndex,
        siteStyles: { ...(prev.siteStyles || {}), palette }
      };
    });
  };

  const updateFontPack = (fontPack: { heading: string; body: string }) => {
    setSettings((prev: any) => ({
      ...prev,
      siteStyles: { ...siteStyles, fontPack }
    }));
  };

  return (
    <div className="space-y-16" id="site-styles-editor-container">
      {/* Theme Palette Custom Component */}
      <ThemePaletteEditor 
        palette={siteStyles.palette || PALETTES[0].colors} 
        onChange={updatePalette} 
        isFreeAccount={isFreeAccount}
        onUpgradeClick={onUpgradeClick}
      />

      {/* SECTION: FONT PACKS */}
      <section className="space-y-8" id="typography-font-packs-section">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-[0.2em] text-slate-900 mb-1">Typography</h3>
          <p className="text-xs text-slate-400">Pairings that define the aesthetic of your wedding.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {FONT_PACKS.map((f) => (
            <button
              id={`fontpack-btn-${f.name.replace(/\s+/g, '-').toLowerCase()}`}
              key={f.name}
              onClick={() => updateFontPack({ heading: f.heading, body: f.body })}
              className={`p-8 bg-white border text-left transition-all rounded-none ${
                siteStyles.fontPack.heading === f.heading && siteStyles.fontPack.body === f.body
                  ? 'border-slate-900 shadow-xl ring-1 ring-slate-900 -translate-y-1' 
                  : 'border-slate-100 hover:border-slate-300 hover:-translate-y-1'
              }`}
            >
              <div className="space-y-3 mb-8">
                <span className="text-4xl block leading-tight" style={{ fontFamily: f.heading }}>The Wedding Day</span>
                <p className="text-sm opacity-80 leading-relaxed" style={{ fontFamily: f.body }}>
                  We invite you to celebrate with us as we embark on this beautiful journey together.
                </p>
              </div>
              <div className="pt-6 border-t border-slate-50 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-900">{f.name}: {f.heading} + {f.body}</span>
                  <div className="flex gap-2 mt-1">
                    <span className="text-[9px] text-slate-400 font-medium">{f.heading}</span>
                    <span className="text-[9px] text-slate-200">•</span>
                    <span className="text-[9px] text-slate-400 font-medium">{f.body}</span>
                  </div>
                </div>
                {siteStyles.fontPack.heading === f.heading && <div className="w-2 h-2 rounded-full bg-slate-900" />}
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
