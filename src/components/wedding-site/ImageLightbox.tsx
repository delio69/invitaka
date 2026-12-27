import React, { useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X } from 'lucide-react';
import { useSettings, PALETTES } from '@/lib/settings';

interface LightboxItem {
  url: string;
  name?: string;
  role?: string;
  description?: string;
  category?: string;
}

interface ImageLightboxProps {
  images: (string | LightboxItem)[];
  index: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSelect: (index: number) => void;
}

const variants = {
  enter: (dir: number) => ({
    x: dir > 0 ? 70 : dir < 0 ? -70 : 0,
    opacity: 0,
    scale: 0.96,
  }),
  center: {
    zIndex: 1,
    x: 0,
    opacity: 1,
    scale: 1,
  },
  exit: (dir: number) => ({
    zIndex: 0,
    x: dir > 0 ? -70 : dir < 0 ? 70 : 0,
    opacity: 0,
    scale: 0.96,
  })
};

export function ImageLightbox({ images, index, onClose, onPrev, onNext, onSelect }: ImageLightboxProps) {
  const prevIndexRef = useRef(index);
  const directionRef = useRef(0);
  const justDraggedRef = useRef(false);
  const { settings } = useSettings();
  
  const palette = settings?.siteStyles?.palette || ['#FFFFFF', '#F4F4F3', '#FFC700', '#383838', '#000000'];
  const paletteMatch = PALETTES.find(p => JSON.stringify(p.colors) === JSON.stringify(palette));
  const paletteName = paletteMatch?.name || '';

  if (index !== prevIndexRef.current) {
    let d = index > prevIndexRef.current ? 1 : -1;
    if (prevIndexRef.current === images.length - 1 && index === 0) d = 1;
    if (prevIndexRef.current === 0 && index === images.length - 1) d = -1;
    directionRef.current = d;
    prevIndexRef.current = index;
  }
  const direction = directionRef.current;

  const getStyle = (type: 'role' | 'name' | 'description' | 'close') => {
    const colors = palette;
    if (type === 'close') return { color: colors[0] };

    switch (paletteName) {
      case 'Classic Navy':
      case 'Golden Sun':
        if (type === 'role') return { color: colors[2] };
        if (type === 'name') return { color: colors[0] };
        return { color: 'rgba(255, 255, 255, 0.8)' };
      case 'Rustic Red':
      case 'Neutral Taupe':
      case 'Minimal Mono':
      case 'Rose Red':
      case 'Blue Sky':
        if (type === 'role') return { color: colors[3] };
        if (type === 'name') return { color: colors[0] };
        return { color: 'rgba(255, 255, 255, 0.8)' };
      case 'Olive Grove':
        if (type === 'role') return { color: colors[4] };
        if (type === 'name' || type === 'description') return { color: colors[0] };
        return { color: 'rgba(255, 255, 255, 0.8)' };
      default:
        // Default values if no palette match or other palettes
        if (type === 'role') return { color: 'rgba(255, 255, 255, 0.6)' };
        if (type === 'name') return { color: colors[0] };
        return { color: 'rgba(255, 255, 255, 0.8)' };
    }
  };

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'ArrowLeft') onPrev();
    if (e.key === 'ArrowRight') onNext();
  }, [onClose, onPrev, onNext]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'auto';
    };
  }, [handleKeyDown]);

  if (!images || images.length === 0) return null;

  const currentItem = images[index];
  const isObject = typeof currentItem === 'object';
  const url = isObject ? (currentItem as LightboxItem).url : (currentItem as string);
  const name = isObject ? (currentItem as LightboxItem).name : '';
  const role = isObject ? (currentItem as LightboxItem).role : '';
  const description = isObject ? (currentItem as LightboxItem).description : '';

  const canNavigate = images.length > 1;

  return (
    <AnimatePresence>
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/60 backdrop-blur-xl z-[99999] flex flex-col items-center justify-center p-4 md:p-8 overflow-hidden touch-none"
        onClick={onClose}
      >
        <button 
          type="button"
          onClick={onClose}
          className="absolute top-6 right-6 opacity-50 hover:opacity-100 transition-opacity z-[1005] p-2 cursor-pointer"
          style={getStyle('close')}
          aria-label="Close"
        >
          <X size={32} />
        </button>

        <div 
          className="relative w-full h-full flex items-center justify-center max-w-7xl mx-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Main Content Area */}
          <div className="relative group/content w-full h-full flex items-center justify-center min-h-0">
             <AnimatePresence initial={false} mode="popLayout" custom={direction}>
              <motion.div
                key={index}
                custom={direction}
                variants={variants}
                initial="enter"
                animate="center"
                exit="exit"
                drag={canNavigate ? 'x' : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.25}
                onDragEnd={(_, info) => {
                  if (!canNavigate) return;
                  if (Math.abs(info.offset.x) > 10) {
                    justDraggedRef.current = true;
                    setTimeout(() => {
                      justDraggedRef.current = false;
                    }, 80);
                  }
                  if (info.offset.x < -45 || info.velocity.x < -300) {
                    onNext();
                  } else if (info.offset.x > 45 || info.velocity.x > 300) {
                    onPrev();
                  }
                }}
                transition={{
                  x: { type: "spring", stiffness: 320, damping: 32 },
                  scale: { type: "spring", stiffness: 300, damping: 30 },
                  opacity: { duration: 0.25 }
                }}
                className="relative h-full w-full flex items-center justify-center touch-pan-y"
              >
                {/* Invisible Left & Right Tap Zones for Previous / Next */}
                {canNavigate && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (justDraggedRef.current) return;
                        onPrev();
                      }}
                      className="absolute left-0 top-0 bottom-0 w-1/2 z-[1000] opacity-0 bg-transparent border-0 p-0 m-0 cursor-pointer focus:outline-none"
                      aria-label="Previous image"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (justDraggedRef.current) return;
                        onNext();
                      }}
                      className="absolute right-0 top-0 bottom-0 w-1/2 z-[1000] opacity-0 bg-transparent border-0 p-0 m-0 cursor-pointer focus:outline-none"
                      aria-label="Next image"
                    />
                  </>
                )}

                {/* Image & Info Container */}
                <div className="relative group/info-container flex items-center justify-center max-h-full max-w-full overflow-hidden">
                  <motion.img 
                    src={url} 
                    className={`max-w-full max-h-[85vh] object-contain shadow-2xl select-none ${canNavigate ? 'cursor-pointer' : ''}`}
                    referrerPolicy="no-referrer"
                    draggable={false}
                  />

                  {/* Overlapped Info Overlay */}
                  {isObject && (name || role || description) && (
                    <motion.div 
                      className="absolute inset-x-0 bottom-0 p-8 flex flex-col justify-end bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none z-[1001]"
                    >
                      <div className="space-y-3 pointer-events-auto max-w-2xl">
                        <div className="space-y-1">
                          {role && (
                            <p 
                              className="text-[10px] uppercase tracking-[0.3em] font-black font-sans"
                              style={getStyle('role')}
                            >
                              {role}
                            </p>
                          )}
                          {name && (
                            <h2 
                              className="text-2xl md:text-4xl font-serif tracking-tight leading-tight"
                              style={getStyle('name')}
                            >
                              {name}
                            </h2>
                          )}
                        </div>
                        
                        {description && (
                          <div
                            className="max-h-0 opacity-0 translate-y-4 group-hover/content:max-h-96 group-hover/content:opacity-100 group-hover/content:translate-y-0 transition-all duration-700 ease-out overflow-hidden"
                          >
                            <div className="h-px w-12 bg-white/20 my-4" />
                            <p 
                              className="text-sm md:text-base leading-relaxed font-light italic"
                              style={getStyle('description')}
                            >
                              "{description}"
                            </p>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
        
        {/* Thumbnails/Dots at bottom */}
        {images.length > 1 && (
          <div className="absolute bottom-6 left-0 right-0 flex flex-col items-center gap-3 z-[1005] px-4 pointer-events-none">
            <div className="text-white/40 text-[10px] uppercase tracking-widest font-bold font-sans">
              {index + 1} / {images.length}
            </div>
            <div className="flex justify-center gap-2 max-w-full overflow-x-auto py-2 pointer-events-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {images.map((_, i) => (
                <button 
                  key={i}
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onSelect(i); }}
                  className={`w-1.5 h-1.5 rounded-full transition-all shrink-0 ${i === index ? 'bg-white scale-[1.75]' : 'bg-white/20 hover:bg-white/40'}`}
                  aria-label={`Go to image ${i + 1}`}
                />
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
