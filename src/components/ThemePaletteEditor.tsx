import React from 'react';
import { Plus } from 'lucide-react';
import { PALETTES } from '@/lib/settings';

interface ThemePaletteEditorProps {
  palette: string[];
  onChange: (palette: string[]) => void;
  isFreeAccount?: boolean;
  onUpgradeClick?: () => void;
}

export function ThemePaletteEditor({ palette, onChange, isFreeAccount = false, onUpgradeClick }: ThemePaletteEditorProps) {
  return (
    <section className="space-y-8" id="theme-palette-section">
      <div className="flex justify-between items-end">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-[0.2em] text-slate-900 mb-1">Theme Palette {isFreeAccount ? '🔒' : ''}</h3>
          <p className="text-xs text-slate-400">Select a theme palette for your entire website. {isFreeAccount ? '(Premium & Standard keys)' : ''}</p>
        </div>
      </div>
      
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {PALETTES.map((p) => (
          <button
            id={`palette-btn-${p.name.replace(/\s+/g, '-').toLowerCase()}`}
            key={p.name}
            onClick={() => {
              if (isFreeAccount && !['Classic Navy', 'Golden Sun', 'Rustic Red'].includes(p.name)) {
                onUpgradeClick?.();
                return;
              }
              onChange(p.colors);
            }}
            className={`p-6 bg-white border text-left transition-all group rounded-none ${
              JSON.stringify(palette) === JSON.stringify(p.colors) 
                ? 'border-slate-900 shadow-xl ring-1 ring-slate-900 -translate-y-1' 
                : 'border-slate-100 hover:border-slate-300 hover:-translate-y-1'
            }`}
          >
            <div className="flex gap-1 mb-4 h-8">
               {p.colors.map((c, i) => (
                <div key={i} className="flex-1 rounded-sm shadow-sm" style={{ backgroundColor: c }} />
              ))}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-900">{p.name} {isFreeAccount && !['Classic Navy', 'Golden Sun', 'Rustic Red'].includes(p.name) ? '🔒' : ''}</span>
              {JSON.stringify(palette) === JSON.stringify(p.colors) && <div className="w-2 h-2 rounded-full bg-slate-900" />}
            </div>
          </button>
        ))}
      </div>

      <div className="bg-slate-50 p-8 flex flex-col md:flex-row items-center justify-between gap-8 rounded-sm relative">
        <div className="space-y-1">
          <h4 className="text-[10px] uppercase font-bold tracking-[0.2em] text-slate-900">Custom Theme Colors {isFreeAccount ? '🔒' : ''}</h4>
          <p className="text-[11px] text-slate-400">Tweak individual colors in your selected theme. {isFreeAccount ? '(Locked - Upgrade required)' : ''}</p>
        </div>
        <div className="flex flex-wrap gap-4 items-center">
          {palette.map((color: string, i: number) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <div className="relative group">
                <input
                  id={`color-picker-input-${i}`}
                  type="color"
                  value={color || "#000000"}
                  onClick={(e) => {
                    if (isFreeAccount) {
                      e.preventDefault();
                      onUpgradeClick?.();
                    }
                  }}
                  onChange={(e) => {
                    if (isFreeAccount) {
                      return;
                    }
                    const next = [...palette];
                    next[i] = e.target.value;
                    onChange(next);
                  }}
                  className="w-12 h-12 rounded-full border-2 border-white shadow-lg cursor-pointer p-0 overflow-hidden"
                />
                <div className="absolute inset-0 rounded-full border border-black/5 pointer-events-none" />
              </div>
              <span className="text-[8px] font-mono text-slate-400 uppercase">{color}</span>
            </div>
          ))}
          <div className="h-10 w-px bg-slate-200 mx-2 hidden md:block" />
          <button 
            id="add-custom-color-btn"
            onClick={() => {
              if (isFreeAccount) {
                onUpgradeClick?.();
                return;
              }
              onChange([...palette, '#cccccc']);
            }}
            className="w-12 h-12 rounded-full border-2 border-dashed border-slate-200 flex items-center justify-center text-slate-400 hover:border-slate-400 hover:text-slate-600 transition-all bg-white"
            title="Add Color"
          >
            <Plus size={20} />
          </button>
        </div>
      </div>
    </section>
  );
}
