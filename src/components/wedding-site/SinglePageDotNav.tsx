import React, { useEffect, useState, useCallback } from 'react';
import { useLocation } from 'react-router-dom';

export interface DotNavItem {
  id: string;
  label: string;
}

interface SinglePageDotNavProps {
  settings: any;
  items: DotNavItem[];
}

function parseRgbLuminance(colorStr: string): number | null {
  const match = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
  if (!match) return null;
  const alpha = match[4] !== undefined ? parseFloat(match[4]) : 1;
  if (alpha === 0) return null;
  const r = parseInt(match[1], 10);
  const g = parseInt(match[2], 10);
  const b = parseInt(match[3], 10);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function SinglePageDotNav({ settings, items }: SinglePageDotNavProps) {
  const location = useLocation();

  const isEnabled =
    settings?.singlePageDotNav !== false &&
    items.length > 1;

  const [activeId, setActiveId] = useState<string>(items[0]?.id || '');
  const [isOverDark, setIsOverDark] = useState<boolean>(true);

  useEffect(() => {
    if (items.length > 0 && !items.some((item) => item.id === activeId)) {
      setActiveId(items[0].id);
    }
  }, [items, activeId]);

  const updateContrast = useCallback(() => {
    const midY = window.innerHeight / 2;
    const probeX = Math.max(0, window.innerWidth - 32);
    const stack = document.elementsFromPoint(probeX, midY);
    let darkDetected: boolean | null = null;

    for (const el of stack) {
      if (el.closest('[data-single-page-dot-nav="true"]')) continue;

      const sectionEl = el.closest('section');
      if (sectionEl && sectionEl.classList.contains('text-white')) {
        darkDetected = true;
        break;
      }

      const themedEl = el.closest<HTMLElement>('[data-section-theme]');
      if (themedEl) {
        const lum = parseRgbLuminance(window.getComputedStyle(themedEl).backgroundColor);
        if (lum !== null) {
          darkDetected = lum < 0.52;
          break;
        }
      }
    }

    if (darkDetected !== null) {
      setIsOverDark(darkDetected);
    }
  }, []);

  useEffect(() => {
    if (!isEnabled) return;

    const handleScrollOrResize = () => {
      const midY = window.innerHeight / 2;
      let current = items[0]?.id || '';

      for (const item of items) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= midY) {
          current = item.id;
        }
      }

      if (current) setActiveId(current);
      updateContrast();
    };

    handleScrollOrResize();
    const timer = window.setTimeout(handleScrollOrResize, 80);
    window.addEventListener('scroll', handleScrollOrResize, { passive: true });
    window.addEventListener('resize', handleScrollOrResize, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isEnabled, items, location.pathname, updateContrast]);

  if (!isEnabled) return null;

  const handleJump = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveId(id);
    }
  };

  return (
    <nav
      aria-label="Section navigation"
      data-single-page-dot-nav="true"
      className="fixed right-5 lg:right-8 top-1/2 -translate-y-1/2 z-[9998] hidden md:flex flex-col items-end gap-2.5 select-none"
    >
      {items.map((item) => {
        const isActive = activeId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleJump(item.id)}
            aria-label={`Scroll to ${item.label}`}
            aria-current={isActive ? 'true' : undefined}
            style={{ color: isOverDark ? '#FFFFFF' : '#1A1715' }}
            className="group relative flex items-center justify-end gap-3.5 py-1 pl-4 pr-0.5 bg-transparent border-none cursor-pointer focus:outline-none"
          >
            <span
              style={{
                textShadow: isOverDark ? '0 1px 4px rgba(0,0,0,0.45)' : 'none',
              }}
              className="font-sans text-[11px] font-semibold uppercase tracking-[0.22em] whitespace-nowrap transition-all duration-200 pointer-events-none opacity-0 translate-x-1.5 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0"
            >
              {item.label}
            </span>

            <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
              {isActive ? (
                <span
                  style={{
                    borderColor: isOverDark ? '#FFFFFF' : '#1A1715',
                    boxShadow: isOverDark ? '0 1px 4px rgba(0,0,0,0.4)' : 'none',
                  }}
                  className="w-2.5 h-2.5 rounded-full border-[2px] bg-transparent transition-all duration-200 scale-105"
                />
              ) : (
                <span
                  style={{
                    backgroundColor: isOverDark ? '#FFFFFF' : '#1A1715',
                    boxShadow: isOverDark ? '0 1px 4px rgba(0,0,0,0.35)' : 'none',
                  }}
                  className="w-2 h-2 rounded-full opacity-85 group-hover:opacity-100 group-hover:scale-125 transition-all duration-200"
                />
              )}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
