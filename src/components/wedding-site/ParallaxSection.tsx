import React, { ReactNode, useRef, useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Button } from '../ui/button';

interface ParallaxSectionProps {
  key?: React.Key;
  image: string;
  imageSize?: 'full' | 'medium' | 'half';
  title?: string;
  subtitle?: string;
  children?: ReactNode;
  height?: string;
  overlay?: boolean;
  disableParallax?: boolean;
  ctaText?: string;
  onCtaClick?: () => void;
  titleAlignment?: 'left' | 'center' | 'right';
  alignment?: 'left' | 'center' | 'right' | 'justify';
  isFirst?: boolean;
}

export function ParallaxSection({
  image,
  imageSize = 'full',
  title,
  subtitle,
  children,
  height = '500px',
  overlay = true,
  disableParallax = false,
  ctaText,
  onCtaClick,
  titleAlignment = 'center',
  alignment = 'center',
  isFirst = false,
}: ParallaxSectionProps) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const imgRef     = useRef<HTMLDivElement>(null);

  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const img = new Image();
    img.src = image;
    if (img.complete) {
      setIsLoaded(true);
    } else {
      img.onload = () => setIsLoaded(true);
    }
  }, [image]);

  const heightMap = {
    full:   height,
    medium: height.includes('vh') || height.includes('dvh')
              ? height.replace(/(\d+)/, (m) => String(Math.round(parseInt(m) * 0.70)))
              : '70dvh',
    half:   height.includes('vh') || height.includes('dvh')
              ? height.replace(/(\d+)/, (m) => String(Math.round(parseInt(m) * 0.5)))
              : '50dvh',
  };
  const sectionHeight = heightMap[imageSize as keyof typeof heightMap] || height;

  return (
    <section
      ref={sectionRef}
      className={`relative w-full text-white bg-[var(--bg-color)] touch-pan-y ${!isLoaded ? 'animate-pulse' : ''}`}
      style={{ height: sectionHeight, opacity: isLoaded ? 1 : 0.5 }}
    >
      {/* ── UNIFIED PARALLAX ──────────────────────────────────────────
          Pure CSS parallax using clip-path: inset(0) and position: fixed
          for BOTH mobile and desktop views. This resolves the iOS background-attachment
          zoom bug and scrolling choppiness, delivering a silky-smooth, native
          and consistent parallax experience across all devices.
      ───────────────────────────────────────────────────────────────── */}
      {disableParallax ? (
        <div
          ref={imgRef}
          style={{
            position:             'absolute',
            inset:                0,
            zIndex:               0,
            backgroundImage:      `url("${image}")`,
            backgroundSize:       'cover',
            backgroundPosition:   'center center',
            backgroundRepeat:     'no-repeat',
          }}
        />
      ) : (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: 'inset(0px)',
            pointerEvents: 'none',
            zIndex: 0,
          }}
        >
          <div
            ref={imgRef}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              backgroundImage: `url("${image}")`,
              backgroundSize: 'cover',
              backgroundPosition: 'center center',
              backgroundRepeat: 'no-repeat',
              pointerEvents: 'none',
              transform: 'translate3d(0, 0, 0)',
              backfaceVisibility: 'hidden',
            }}
          />
        </div>
      )}

      {overlay && (
        <div
          className="absolute inset-0 z-10 transition-colors duration-500"
          style={{ backgroundColor: 'rgba(var(--palette-3-rgb), 0.2)' }}
        />
      )}

      <div
        className={`relative z-20 w-full h-full flex flex-col justify-center px-6 ${
          isFirst ? 'pt-36 sm:pt-40 md:pt-44 pb-20' : 'py-20'
        }`}
      >
        {title && (
          <div className="header-inner w-full">
            <div className="container mx-auto">
              <div className={`header-inner-content flex w-full ${
                titleAlignment === 'left'  ? 'justify-start text-left'  :
                titleAlignment === 'right' ? 'justify-end text-right'   :
                                             'justify-center text-center'
              }`}>
                <motion.h1
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.8 }}
                  className={`h1 font-serif font-bold text-3xl sm:text-4xl md:text-6xl lg:text-7xl !text-white tracking-[0.15em] leading-[1.1] mb-4 w-full max-w-4xl normal-case capitalize ${
                    titleAlignment === 'left'  ? 'text-left'  :
                    titleAlignment === 'right' ? 'text-right' :
                                                 'text-center'
                  }`}
                >
                  {title}
                </motion.h1>
              </div>
            </div>
          </div>
        )}

        {subtitle && (
          <div className="header-inner w-full">
            <div className="container mx-auto">
              <div className={`header-inner-content flex w-full ${
                alignment === 'left'  ? 'justify-start text-left'  :
                alignment === 'right' ? 'justify-end text-right'   :
                                       'justify-center text-center'
              }`}>
                <motion.div
                  initial={{ opacity: 0 }}
                  whileInView={{ opacity: 1 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ delay: 0.3 }}
                  className={`!text-white text-xl md:text-2xl font-normal leading-relaxed max-w-4xl mb-8 prose-custom w-full ${
                    alignment === 'left'    ? 'text-left'    :
                    alignment === 'right'   ? 'text-right'   :
                    alignment === 'justify' ? 'text-justify' :
                                             'text-center'
                  }`}
                  dangerouslySetInnerHTML={{ __html: subtitle }}
                />
              </div>
            </div>
          </div>
        )}

        <div>
          {children}
          {ctaText && onCtaClick && (
            <Button
              onClick={onCtaClick}
              className="mt-8 bg-white/20 hover:bg-white/30 text-white border border-white/50 rounded-none px-12 py-6 text-xs uppercase tracking-widest font-bold backdrop-blur-md transition-all shadow-xl"
            >
              {ctaText}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}