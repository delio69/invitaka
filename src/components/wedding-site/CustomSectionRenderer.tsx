import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { ParallaxSection } from './ParallaxSection';
import { LocationCard } from './LocationCard';
import { CountdownTimer } from './CountdownTimer';
import { Maximize2, Heart, Video, Calendar, Clock, Gift, Landmark, Phone, Bell, Car, Sparkles, MapPin, ExternalLink } from 'lucide-react';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";
import { RSVPForm } from './RSVPForm';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { FAQSection } from './FAQSection';
import { WearSection } from './WearSection';
import QRCode from 'react-qr-code';
import { PALETTES } from '@/lib/settings';
import { resolveSiteTheme } from '@/lib/siteTheme';
import { collection, query, where, onSnapshot, addDoc, serverTimestamp, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';

export function WeddingVideoPlayer({ videoUrl }: { videoUrl: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const handleMediaPlay = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail?.type === 'music') {
        if (videoRef.current && !videoRef.current.paused) {
          videoRef.current.pause();
        }
      }
    };
    window.addEventListener('wedding-media-play', handleMediaPlay);
    return () => {
      window.removeEventListener('wedding-media-play', handleMediaPlay);
    };
  }, []);

  return (
    <video
      ref={videoRef}
      src={videoUrl}
      controls
      playsInline
      className="w-full h-full object-contain"
      onPlay={() => {
        // Pause background music when this video is playing
        window.dispatchEvent(new CustomEvent('wedding-media-play', { detail: { type: 'video' } }));
      }}
    />
  );
}

export function BalancedGallery({
  rawImages,
  cols,
  windowWidth,
  blockSpacing,
  openLightbox,
}: {
  rawImages: any[];
  cols: number;
  windowWidth: number;
  blockSpacing: string;
  openLightbox: any;
  key?: any;
}) {
  const [ratios, setRatios] = useState<Record<string, number>>(() => {
    try {
      const cached = localStorage.getItem('wedding_gallery_ratios');
      return cached ? JSON.parse(cached) : {};
    } catch {
      return {};
    }
  });
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const updateRatio = (url: string, ratio: number) => {
    setRatios(prev => {
      if (prev[url] === ratio) return prev;
      const updated = { ...prev, [url]: ratio };
      try {
        localStorage.setItem('wedding_gallery_ratios', JSON.stringify(updated));
      } catch (e) {
        // Safe catch for storage limits or sandboxed environments
      }
      return updated;
    });
  };

  // Filter out empty and broken images
  const galleryImages = React.useMemo(() => {
    return rawImages.filter((img: any) => {
      const imgUrl = typeof img === 'string' ? img : img?.image || img?.url || "";
      if (!imgUrl || typeof imgUrl !== 'string' || imgUrl.trim().length === 0) {
        return false;
      }
      return !brokenImages[imgUrl];
    });
  }, [rawImages, brokenImages]);

  // Determine columns based on block setting, default to 4 (or 3)
  const actualCols = React.useMemo(() => {
    if (windowWidth < 640) {
      return Math.min(cols, 2);
    } else if (windowWidth < 1024) {
      return Math.min(cols, 3);
    }
    return cols;
  }, [cols, windowWidth]);

  const gridClass = React.useMemo(() => {
    if (actualCols === 1) return "grid-cols-1";
    if (actualCols === 2) return "grid-cols-2";
    if (actualCols === 3) return "grid-cols-2 md:grid-cols-3";
    return "grid-cols-2 md:grid-cols-4";
  }, [actualCols]);

  // Create a stable key representing the exact list of image URLs
  const imageUrlsString = React.useMemo(() => {
    const urls = galleryImages.map((img: any) => {
      return typeof img === 'string' ? img : img.image || img.url || "";
    });
    return JSON.stringify(urls);
  }, [galleryImages]);

  // Proactive background pre-loading to measure image dimensions immediately
  useEffect(() => {
    let active = true;
    let urls: string[] = [];
    try {
      urls = JSON.parse(imageUrlsString);
    } catch (e) {
      return;
    }

    urls.forEach((url) => {
      if (!url || ratios[url] !== undefined) return;

      const tempImage = new Image();
      tempImage.onload = () => {
        if (!active) return;
        const w = tempImage.naturalWidth || tempImage.width || 0;
        const h = tempImage.naturalHeight || tempImage.height || 0;
        if (w > 0 && h > 0) {
          updateRatio(url, h / w);
        }
      };
      tempImage.src = url;
    });

    return () => {
      active = false;
    };
  }, [imageUrlsString]);

  // Distribute images into columns by sorting them by aspect ratio and filling columns sequentially
  const columnsData = React.useMemo(() => {
    const colsData: { img: any; originalIndex: number }[][] = Array.from({ length: actualCols }, () => []);
    const columnHeights = Array(actualCols).fill(0);

    // gap-4 represents 16px of vertical spacing.
    // Calculate gap size relative to the column width.
    const gapRatio = 16 / (Math.max(windowWidth, 320) / actualCols);

    // Map images with their calculated ratio and original index
    const mappedImages = galleryImages.map((img: any, idx: number) => {
      const imgUrl = typeof img === 'string' ? img : img.image || img.url || "";
      const ratio = ratios[imgUrl] || 1.0;
      return { img, originalIndex: idx, ratio };
    });

    // Fill columns sequentially by placing each image into the column that has the current shortest height,
    // preserving the live settings chronological/original order of the images.
    mappedImages.forEach(({ img, originalIndex, ratio }) => {
      // Find shortest column
      let shortestColIdx = 0;
      let minHeight = columnHeights[0];
      for (let c = 1; c < actualCols; c++) {
        if (columnHeights[c] < minHeight) {
          minHeight = columnHeights[c];
          shortestColIdx = c;
        }
      }

      colsData[shortestColIdx].push({ img, originalIndex });
      
      const currentColLength = colsData[shortestColIdx].length;
      const heightContribution = ratio + (currentColLength > 1 ? gapRatio : 0);
      columnHeights[shortestColIdx] += heightContribution;
    });

    return colsData;
  }, [galleryImages, actualCols, ratios, windowWidth]);

  return (
    <div className={`max-w-7xl mx-auto px-4 md:px-12 w-full grid ${gridClass} gap-4 items-start pt-8 ${blockSpacing}`}>
      {columnsData.map((colItems, colIdx) => (
        <div key={colIdx} className="grid gap-4 h-fit">
          {colItems.map(({ img, originalIndex }) => {
            const imgUrl = typeof img === 'string' ? img : img.image || img.url || "";
            return (
              <div key={originalIndex} className="overflow-hidden bg-[var(--text-color)]/5 group relative transition-all duration-700 rounded-2xl border border-slate-200/20 shadow-xs h-fit">
                <img
                  src={imgUrl}
                  alt={`Gallery image ${originalIndex}`}
                  className="w-full h-auto object-cover transition-all duration-1000 md:group-hover:scale-105 block cursor-pointer"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onClick={() => openLightbox(galleryImages, originalIndex)}
                  onError={() => {
                    setBrokenImages(prev => ({ ...prev, [imgUrl]: true }));
                  }}
                  onLoad={(e) => {
                    const w = e.currentTarget.naturalWidth || e.currentTarget.width || 0;
                    const h = e.currentTarget.naturalHeight || e.currentTarget.height || 0;
                    if (w > 0 && h > 0) {
                      updateRatio(imgUrl, h / w);
                    }
                  }}
                />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer duration-500" onClick={() => openLightbox(galleryImages, originalIndex)}>
                  <div className="w-12 h-12 rounded-full border border-white flex items-center justify-center text-white bg-white/20 backdrop-blur-md transition-transform duration-500 scale-50 group-hover:scale-100">
                    <Maximize2 size={20} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function CustomSectionRenderer({ customSec, openLightbox, isHome, isFirst, digitalInvitationUrl, onDigitalInvite, nextPageUrl, showDigitalInvite, settings, weddingId, pageParagraphFontSize }: { 
  customSec: any, 
  openLightbox: (images: (string | { url: string, name?: string, role?: string, description?: string, category?: string })[], index: number) => void,
  isHome?: boolean,
  isFirst?: boolean,
  digitalInvitationUrl?: string,
  onDigitalInvite?: () => void,
  nextPageUrl?: string,
  showDigitalInvite?: boolean,
  settings?: any,
  weddingId?: string,
  pageParagraphFontSize?: string
}) {
  const navigate = useNavigate();
  const [activeTappedItem, setActiveTappedItem] = React.useState<string | null>(null);
  const [hoveredCashKey, setHoveredCashKey] = useState<string | null>(null);
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1200);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const blocks = Array.isArray(customSec?.blocks) ? customSec.blocks : [];

  if (customSec?.enabled === false) return null;

  const getHeadingColor = () => {
    if (!settings?.siteStyles?.palette) return 'var(--title-color)';
    const currentPalette = settings.siteStyles.palette;
    const paletteMatch = PALETTES.find(p => JSON.stringify(p.colors) === JSON.stringify(currentPalette));
    
    if (!paletteMatch) return 'var(--title-color)';

    switch (paletteMatch.name) {
      case 'Rose Red': return currentPalette[2]; // 3rd color
      case 'Rustic Red': return currentPalette[2]; // 3rd color
      case 'Classic Navy': return currentPalette[4]; // 5th color
      case 'Golden Sun': return currentPalette[3]; // 4th color
      case 'Neutral Taupe': return currentPalette[4]; // 5th color
      case 'Minimal Mono': return currentPalette[4]; // 5th color
      case 'Blue Sky': return currentPalette[4]; // 5th color
      case 'Olive Grove': return currentPalette[4]; // 5th color
      default: return 'var(--title-color)';
    }
  };

  const getEntourageColor = () => {
    if (!settings?.siteStyles?.palette) return 'var(--accent-color)';
    const currentPalette = settings.siteStyles.palette;
    const paletteMatch = PALETTES.find(p => JSON.stringify(p.colors) === JSON.stringify(currentPalette));
    
    if (!paletteMatch) return 'var(--accent-color)';

    switch (paletteMatch.name) {
      case 'Classic Navy': return currentPalette[2]; // 3rd color palette
      case 'Golden Sun': return currentPalette[2];   // 3rd color palette
      case 'Rustic Red': return currentPalette[3];   // 4th color palette
      case 'Neutral Taupe': return currentPalette[3]; // 4th color palette
      case 'Minimal Mono': return currentPalette[3]; // 4th color palette
      case 'Rose Red': return currentPalette[3];     // 4th color palette
      case 'Blue Sky': return currentPalette[3];     // 4th color palette
      case 'Olive Grove': return currentPalette[4];  // 5th color palette
      default: return 'var(--accent-color)';
    }
  };

  const getInvitationStyles = (type: 'view' | 'digital') => {
    if (!settings?.siteStyles?.palette) {
      return type === 'view' 
        ? { backgroundColor: "rgb(255, 255, 255)", color: "rgb(0, 0, 0)", borderColor: "rgb(244, 244, 243)" }
        : { backgroundColor: "transparent", color: "rgb(255, 255, 255)", borderColor: "rgb(255, 255, 255)" };
    }
    
    const currentPalette = settings.siteStyles.palette;
    const paletteMatch = PALETTES.find(p => JSON.stringify(p.colors) === JSON.stringify(currentPalette));
    const name = paletteMatch?.name || '';
    const colors = currentPalette;

    const preferredButtonStyle = settings?.siteStyles?.buttonStyle;

    if (type === 'view') {
      let colorIdx = 3; // default 4th color
      if (name === 'Classic Navy' || name === 'Golden Sun' || name === 'Rose Red') colorIdx = 2; // 3rd
      else if (name === 'Olive Grove') colorIdx = 4; // 5th

      const isSolid = preferredButtonStyle === 'solid';
      return {
        backgroundColor: isSolid ? colors[colorIdx] : 'transparent',
        color: colors[0], // 1st color for font
        borderColor: colors[colorIdx],
        borderWidth: '1px'
      };
    } else {
      let colorIdx = 2; // default 3rd color
      if (name === 'Rustic Red' || name === 'Neutral Taupe' || name === 'Minimal Mono' || name === 'Blue Sky') colorIdx = 3; // 4th
      else if (name === 'Olive Grove') colorIdx = 4; // 5th

      const isOutline = preferredButtonStyle === 'outline';
      return {
        backgroundColor: isOutline ? 'transparent' : colors[colorIdx],
        color: colors[0], // 1st color for font
        borderColor: colors[colorIdx],
        borderWidth: '1px'
      };
    }
  };

  const handleViewInvitation = () => {
    if (isHome && nextPageUrl) {
      if (nextPageUrl.startsWith('#')) {
        const target = document.getElementById(nextPageUrl.slice(1));
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
      }
      // Use local navigation if possible
      const path = nextPageUrl.startsWith('/') ? nextPageUrl : `/site/${nextPageUrl}`;
      if (path.startsWith('/site/')) {
        navigate(path);
      } else {
        window.location.href = path; // Fallback to location for non-app links
      }
      return;
    }
    if (digitalInvitationUrl) {
      window.open(digitalInvitationUrl, '_blank');
    }
  };

  // Render a single block — used for both inline and full-width modes
  function renderBlock(block: any, i: number) {
    const blockSpacing = "mb-20 last:mb-0";

    if (block.type === 'heading') {
      const headingColor = getHeadingColor();
      const align = block.alignment || customSec.titleAlignment || 'center';
      return (
        <div key={i} className={`w-full ${blockSpacing}`}>
          <div className="header-inner w-full">
            <div className="container mx-auto">
              <div className={`header-inner-content flex w-full ${
                align === 'left' ? 'justify-start text-left' :
                align === 'right' ? 'justify-end text-right' :
                'justify-center text-center'
              }`}>
                <h3 
                  className={`font-serif font-bold text-3xl sm:text-4xl md:text-5xl tracking-[0.05em] max-w-4xl w-full normal-case capitalize ${
                    align === 'left' ? 'text-left' :
                    align === 'right' ? 'text-right' :
                    'text-center'
                  }`} 
                  style={{ color: headingColor }}
                >
                  {block.text}
                </h3>
              </div>
            </div>
          </div>
        </div>
      );
    }
    if (block.type === 'paragraph') {
      const align = block.alignment || customSec.titleAlignment || 'left';
      
      const sizeOpt = block.fontSize || 'base';
      const sizeClass = sizeOpt === 'lg' ? 'text-lg' : sizeOpt === 'xl' ? 'text-xl md:text-2xl' : sizeOpt === '2xl' ? 'text-2xl md:text-3xl' : 'text-base';
      const maxWClass = 'max-w-4xl';

      return (
        <div key={i} className={`w-full ${blockSpacing}`}>
          <div className="header-inner w-full">
            <div className="container mx-auto">
              <div className={`header-inner-content flex w-full ${
                align === 'left' ? 'justify-start text-left' :
                align === 'right' ? 'justify-end text-right' :
                'justify-center text-center'
              }`}>
                <div 
                  className={`font-sans font-normal leading-relaxed ${maxWClass} text-[var(--text-color)] prose-custom w-full ${
                    align === 'left' ? 'text-left' :
                    align === 'right' ? 'text-right' :
                    align === 'justify' ? 'text-justify' :
                    'text-center'
                  } ${sizeClass} opacity-80`}
                  dangerouslySetInnerHTML={{ __html: block.text || "" }}
                />
              </div>
            </div>
          </div>
        </div>
      );
    }
    if (block.type === 'gallery') {
      const rawImages = (block.items && block.items.length > 0) ? block.items : (block.images || []);
      const cols = block.columns || 4;
      return (
        <BalancedGallery
          key={i}
          rawImages={rawImages}
          cols={cols}
          windowWidth={windowWidth}
          blockSpacing={blockSpacing}
          openLightbox={openLightbox}
        />
      );
    }

    if (block.type === 'threeImages') {
      const img1 = block.image1;
      const img2 = block.image2;
      const img3 = block.image3;
      const heightClass = block.height || "h-[320px]";

      const lightboxImages = [
        img1 && { url: img1, name: "Edge to Edge Image 1" },
        img2 && { url: img2, name: "Edge to Edge Edge 2" },
        img3 && { url: img3, name: "Edge to Edge Image 3" }
      ].filter((item): item is { url: string; name: string } => !!item);

      return (
        <div key={i} className="w-full p-0 m-0 overflow-hidden bg-transparent relative z-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-0 p-0 m-0 w-full overflow-hidden">
            {[img1, img2, img3].map((imgUrl, idx) => {
              const displayUrl = imgUrl || "";
              return (
                <div key={idx} className={`w-full overflow-hidden relative group/threeimg ${heightClass} bg-[var(--text-color)]/5 border-0 rounded-none`}>
                  {displayUrl ? (
                    <img 
                      src={displayUrl} 
                      alt={`Edge to edge image ${idx + 1}`} 
                      className="w-full h-full object-cover transition-transform duration-1000 md:group-hover/threeimg:scale-105 cursor-pointer block"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onClick={() => {
                        const activeIndex = lightboxImages.findIndex(item => item.url === displayUrl);
                        if (activeIndex !== -1) {
                          openLightbox(lightboxImages, activeIndex);
                        }
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 border border-dashed border-slate-700/40 text-slate-500 p-6 text-center space-y-1">
                      <span className="text-2xl">🖼️</span>
                      <p className="text-xs font-semibold">Image {idx + 1} Empty</p>
                      <p className="text-[10px] text-slate-600">Assign image in editor</p>
                    </div>
                  )}
                  {displayUrl && (
                    <div className="absolute inset-0 bg-black/10 opacity-0 group-hover/threeimg:opacity-100 transition-all duration-500 flex items-center justify-center pointer-events-none" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }
    if (block.type === 'carousel') {
      const carouselItems = (block.items && block.items.length > 0) ? block.items : (block.images || []);
      return (
        <div key={i} className={`w-full group/carousel ${blockSpacing} py-12`}>
          {(block.title || block.description) && (
            <div className={`max-w-5xl mx-auto px-6 md:px-12 pt-8 pb-12 space-y-4 ${
              block.alignment === 'left' ? 'text-left' : block.alignment === 'right' ? 'text-right' : 'text-center'
            }`}>
              {block.title && <h3 className="font-serif font-bold text-4xl md:text-5xl text-[var(--title-color)]">{block.title}</h3>}
              {block.description && (
                <div 
                  className={`font-normal leading-relaxed text-[var(--text-color)] prose-custom ${
                    block.alignment === 'left' ? 'mr-auto' : block.alignment === 'right' ? 'ml-auto' : 'mx-auto'
                  } max-w-2xl ${
                    (block.alignment === 'center' ? 'text-center' : block.alignment === 'right' ? 'text-right' : block.alignment === 'justify' ? 'text-justify' : 'text-left')
                  } ${
                    (block.fontSize === 'lg' ? 'text-lg' : block.fontSize === 'xl' ? 'text-xl md:text-2xl' : block.fontSize === '2xl' ? 'text-2xl md:text-3xl' : 'text-lg md:text-xl')
                  }`}
                  dangerouslySetInnerHTML={{ __html: block.description || "" }} 
                />
              )}
            </div>
          )}
          <div className="relative">
            <Carousel
              opts={{ align: "start", loop: true, duration: 15 }}
              className="w-full"
            >
              <CarouselContent className="-ml-0">
                {carouselItems.map((item: any, idx: number) => {
                  const imgUrl = typeof item === 'string' ? item : item.image || item.url || "";
                  const name = typeof item === 'object' ? item.name : "";
                  const role = typeof item === 'object' ? item.role : "";
                  const description = typeof item === 'object' ? item.description : "";

                  const isTapped = activeTappedItem === `${i}_${idx}`;
                  const handleItemClick = () => {
                    if (isTapped) {
                      setActiveTappedItem(null);
                    } else {
                      setActiveTappedItem(`${i}_${idx}`);
                    }
                  };

                  return (
                    <CarouselItem key={idx} className="pl-0 basis-full md:basis-1/2 lg:basis-1/4 select-none">
                      <div className="p-0 border-r border-slate-100 last:border-r-0 h-full">
                        <div 
                           className="relative group overflow-hidden aspect-[3/4] h-full cursor-pointer"
                          onClick={handleItemClick}
                        >
                          <img
                            src={imgUrl}
                            alt={name || `Carousel ${idx}`}
                            className={`w-full h-full object-cover transition-all duration-1000 md:group-hover:scale-110 grayscale md:group-hover:grayscale-0 contrast-110 ${
                              isTapped ? 'md:scale-110 grayscale-0' : ''
                            }`}
                            referrerPolicy="no-referrer"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent flex flex-col justify-end p-8 text-left">
                            <div className={`relative transform transition-all duration-700 group-hover:-translate-y-28 ${
                              isTapped ? '-translate-y-28' : ''
                            }`}>
                              <div className="space-y-1">
                                {name && <h4 className="font-serif text-2xl !text-white leading-tight tracking-tight">{name}</h4>}
                                {role && <p className="text-[10px] uppercase tracking-[0.2em] font-black !text-[var(--accent-color)]">{role}</p>}
                              </div>
                              <div className={`absolute top-full left-0 w-full pt-4 transition-all duration-700 delay-100 pointer-events-none ${
                                isTapped 
                                  ? 'opacity-100 transform translate-y-0' 
                                  : 'opacity-0 group-hover:opacity-100 transform translate-y-4 group-hover:translate-y-0'
                              }`}>
                                {description && (
                                  <p className="text-xs !text-white/80 line-clamp-6 font-normal leading-relaxed">
                                    {description}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CarouselItem>
                  );
                })}
              </CarouselContent>
              {carouselItems.length > 1 && (
                <>
                  <CarouselPrevious className="absolute left-4 top-1/2 -translate-y-1/2 active:-translate-y-1/2 active:scale-100 z-20 flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full border border-slate-200/50 bg-white/90 text-slate-800 hover:bg-white dark:bg-slate-900/90 dark:text-slate-100 dark:border-slate-800/50 dark:hover:bg-slate-900 shadow-md backdrop-blur-md opacity-85 sm:opacity-0 sm:group-hover/carousel:opacity-100 hover:!opacity-100 transition-all duration-150 disabled:pointer-events-none disabled:opacity-30" />
                  <CarouselNext className="absolute right-4 top-1/2 -translate-y-1/2 active:-translate-y-1/2 active:scale-100 z-20 flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full border border-slate-200/50 bg-white/90 text-slate-800 hover:bg-white dark:bg-slate-900/90 dark:text-slate-100 dark:border-slate-800/50 dark:hover:bg-slate-900 shadow-md backdrop-blur-md opacity-85 sm:opacity-0 sm:group-hover/carousel:opacity-100 hover:!opacity-100 transition-all duration-150 disabled:pointer-events-none disabled:opacity-30" />
                </>
              )}
            </Carousel>
          </div>
        </div>
      );
    }
    if (block.type === 'entourage') {
      const getShapeClasses = () => {
        if (block.imageShape === 'circle') return 'aspect-square rounded-full max-w-[110px] md:max-w-[130px]';
        if (block.imageShape === 'square') return 'aspect-square rounded-xl max-w-[140px] md:max-w-[160px]';
        return 'aspect-[3/4] rounded-lg max-w-[140px] md:max-w-[160px]'; // Match classic portrait buddy aspect ratio
      };
      
      const textAlignment = 'text-center';
      const items = block.items || [];
      const hasGroups = items.some((item: any) => (item.group && item.group.trim() !== '') || (item.category && item.category.trim() !== ''));
      const entourageColor = getEntourageColor();

      const renderItem = (item: any, visualIdx: number, globalIdx: number) => {
        const handleOpen = () => {
          const lightboxItems = items.map((it: any) => ({
            url: it.image || "",
            name: it.name || "",
            role: it.role || "",
            category: it.group || it.category || "",
            description: it.description || ""
          }));
          openLightbox(lightboxItems, globalIdx);
        };

        return (
          <motion.div 
            key={globalIdx} 
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.2, delay: (visualIdx % 5) * 0.04 }}
            className={`flex flex-col items-center group ${textAlignment} bg-[var(--bg-color)] overflow-hidden w-[calc(50%-10px)] sm:w-[calc(33.333%-14px)] md:w-[calc(25%-15px)] lg:w-[calc(20%-16px)] max-w-[180px] cursor-pointer`}
            onClick={handleOpen}
          >
            <div className={`relative overflow-hidden bg-[var(--text-color)]/5 w-full mx-auto ${getShapeClasses()}`}>
              <img
                src={item.image || ""}
                alt={item.name || `Entourage ${globalIdx}`}
                className="w-full h-full object-cover transition-all duration-700 ease-in-out md:grayscale md:group-hover:grayscale-0 md:group-hover:scale-105 block"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
              <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none duration-500">
                <div className="w-10 h-10 rounded-full border border-white flex items-center justify-center text-white bg-white/20 backdrop-blur-md transition-transform duration-500 scale-50 group-hover:scale-100">
                  <Maximize2 size={18} />
                </div>
              </div>
            </div>
            <div className="space-y-1 py-3 px-1 w-full text-center">
               {item.name && <h4 className="font-serif text-sm md:text-base font-bold leading-snug text-[var(--title-color)]">{item.name}</h4>}
               {item.role && <p className="text-[10px] uppercase tracking-[0.15em] font-black" style={{ color: entourageColor }}>{item.role}</p>}
            </div>
          </motion.div>
        );
      };

      return (
        <div key={i} className={`max-w-6xl mx-auto px-6 md:px-12 w-full pt-8 ${blockSpacing}`}>
          {(block.title || block.description) && (
            <div className={`mb-12 space-y-3 ${
              block.alignment === 'left' ? 'text-left' : block.alignment === 'right' ? 'text-right' : 'text-center'
            }`}>
              {block.title && <h3 className="font-serif font-bold text-4xl md:text-5xl text-[var(--title-color)]">{block.title}</h3>}
              {block.description && (
                <p className={`max-w-2xl leading-relaxed whitespace-pre-wrap text-[var(--text-color)] text-lg md:text-xl opacity-80 ${
                  block.alignment === 'left' ? 'mr-auto' : block.alignment === 'right' ? 'ml-auto' : 'mx-auto'
                }`}>
                  {block.description}
                </p>
              )}
            </div>
          )}

          {!hasGroups ? (
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-9">
              {items.map((item: any, idx: number) => renderItem(item, idx, idx))}
            </div>
          ) : (
            <div className="space-y-12">
              {(() => {
                const groupsMap: Record<string, any[]> = {};
                const orderedGroupNames: string[] = [];
                
                items.forEach((item: any) => {
                  const rawGroup = item.group || item.category || '';
                  const cleanGroup = rawGroup.trim() === '' ? 'Entourage' : rawGroup.trim();
                  if (!groupsMap[cleanGroup]) {
                    groupsMap[cleanGroup] = [];
                    orderedGroupNames.push(cleanGroup);
                  }
                  groupsMap[cleanGroup].push(item);
                });

                return orderedGroupNames.map((groupName, gIdx) => (
                  <div key={gIdx} className="space-y-6">
                    <div className="text-center">
                      <span className="text-xs uppercase tracking-[0.25em] font-extrabold" style={{ color: entourageColor }}>{groupName}</span>
                      <div className="h-[1px] w-12 mx-auto mt-2.5" style={{ backgroundColor: entourageColor, opacity: 0.3 }} />
                    </div>
                    <div className="flex flex-wrap justify-center gap-x-5 gap-y-9">
                      {groupsMap[groupName].map((item, idx) => {
                        const globalIdx = items.indexOf(item);
                        return renderItem(item, idx, Math.max(0, globalIdx));
                      })}
                    </div>
                  </div>
                ));
              })()}
            </div>
          )}
        </div>
      );
    }
    if (block.type === 'ceremonyReception') {
      return (
        <div key={i} className={`max-w-5xl mx-auto px-6 md:px-12 pt-8 w-full ${blockSpacing}`}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <LocationCard type="Ceremony" data={block.ceremony} />
            <LocationCard type="Reception" data={block.reception} />
          </div>
        </div>
      );
    }

    if (block.type === 'countdown') {
      // Use T00:00:00 to ensure local midnight instead of UTC midnight
      const targetDate = block.date ? (block.date.includes('T') ? new Date(block.date).getTime() : new Date(`${block.date}T00:00:00`).getTime()) : 0;
      const align = block.alignment || 'center';
      const alignClass = align === 'left' ? 'text-left items-start' : align === 'right' ? 'text-right items-end' : 'text-center items-center';
      const justifyClass = align === 'left' ? 'justify-start' : align === 'right' ? 'justify-end' : 'justify-center';

      let weddingTime = new Date(2026, 6, 11, 15, 0, 0).getTime();
      if (targetDate) {
        const d = new Date(targetDate);
        weddingTime = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 15, 0, 0).getTime();
      }
      const graceEndTime = weddingTime + (1 * 60 * 60 * 1000) + (1 * 60 * 1000);
      if (Date.now() >= graceEndTime) {
        return null;
      }
      const isWeddingDone = Date.now() >= weddingTime;

      return (
        <div key={i} className={`max-w-5xl mx-auto px-6 md:px-12 pt-12 pb-8 w-full ${blockSpacing} flex flex-col ${alignClass}`}>
          {!isWeddingDone && (
            <>
              {block.title && <h3 className="font-serif font-bold text-3xl md:text-5xl text-[var(--title-color)] mb-4">{block.title}</h3>}
              {block.paragraph && <p className="font-sans text-base leading-relaxed text-[var(--text-color)] opacity-85 mb-8 max-w-2xl">{block.paragraph}</p>}
            </>
          )}
          <div className={`w-full flex ${justifyClass}`}>
            <CountdownTimer targetDate={targetDate} />
          </div>
        </div>
      );
    }
    if (block.type === 'faq') {
      return (
        <div key={i} className={`w-full ${blockSpacing}`}>
          <FAQSection items={block.items || []} title={block.title} description={block.description} alignment={block.alignment} />
        </div>
      );
    }
    if (block.type === 'rsvpForm') {
      const align = block.alignment || 'center';
      const isPreviewMode =
        !weddingId ||
        weddingId.startsWith('preview-') ||
        weddingId.includes('preview') ||
        weddingId.includes('sample') ||
        weddingId.includes('template') ||
        (typeof window !== 'undefined' && window.location.pathname.includes('/site/featured/'));
      return (
        <div key={i} className={`max-w-4xl mx-auto px-6 md:px-12 pt-16 pb-16 w-full ${blockSpacing}`}>
           <div className={`mb-12 space-y-4 ${
             align === 'left' ? 'text-left' : align === 'right' ? 'text-right' : 'text-center'
           }`}>
             <h3 className="font-serif font-bold text-3xl sm:text-4xl md:text-5xl text-[var(--title-color)]">{block.title || "Kindly Respond"}</h3>
             {block.description && (
               <p className={`text-[var(--text-color)] text-lg md:text-xl opacity-80 ${
                 align === 'left' ? 'mr-auto' : align === 'right' ? 'ml-auto' : 'mx-auto'
               } max-w-2xl`}>
                 {block.description}
               </p>
             )}
           </div>
           {!isPreviewMode && (block.enableRsvpQrCode === true || block.enableRsvpQrCode === 'true') && block.rsvpQrCodeLink ? (() => {
             const rsvpTheme = resolveSiteTheme(settings);
             const rsvpRadius = settings?.siteStyles?.cornerStyle === 'rounded' ? '14px' : settings?.siteStyles?.cornerStyle === 'soft' ? '6px' : '0px';
             const isOutline = settings?.siteStyles?.buttonStyle === 'outline';
             return (
               <div
                 className="mb-12 flex flex-col items-center justify-center p-8 shadow-xl border space-y-6 max-w-lg mx-auto"
                 style={{
                   backgroundColor: rsvpTheme.cardBg,
                   borderColor: rsvpTheme.borderSubtle,
                   borderRadius: rsvpRadius,
                 }}
               >
                 <p className="text-sm font-medium" style={{ color: rsvpTheme.deep }}>
                   Scan to RSVP on your device
                 </p>
                 <div
                   className="bg-white p-4 border shadow-sm"
                   style={{ borderColor: rsvpTheme.borderSubtle, borderRadius: rsvpRadius }}
                 >
                   <QRCode value={block.rsvpQrCodeLink} size={200} level="M" />
                 </div>
                 <a
                   href={block.rsvpQrCodeLink}
                   target="_blank"
                   rel="noopener noreferrer"
                   className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.35em] font-semibold px-10 py-4 transition-opacity hover:opacity-90"
                   style={{
                     backgroundColor: isOutline ? 'transparent' : rsvpTheme.primaryBg,
                     color: isOutline ? rsvpTheme.accentOnLight : rsvpTheme.primaryText,
                     border: `1.5px solid ${rsvpTheme.primaryBg}`,
                     borderRadius: rsvpRadius,
                   }}
                 >
                   Or Submit Here
                 </a>
               </div>
             );
           })() : (
             <RSVPForm rsvpDeadline={block.rsvpDeadline} />
           )}
        </div>
      );
    }
    if (block.type === 'whatToWear') {
       const align = block.alignment || customSec.titleAlignment || 'center';
       const headingColor = getHeadingColor();
       const displayTitle = block.title !== undefined ? block.title : (settings?.wearTitle || settings?.menuLabels?.wear || "What to Wear");
       const displayDesc = block.description || "";
       
       return (
         <div key={i} className={`w-full ${blockSpacing}`}>
            {(displayTitle || displayDesc) && (
              <div className="header-inner w-full mb-12">
                <div className="container mx-auto">
                  <div className={`header-inner-content flex flex-col w-full ${
                    align === 'left' ? 'justify-start items-start text-left' :
                    align === 'right' ? 'justify-end items-end text-right' :
                    'justify-center items-center text-center'
                  }`}>
                    {displayTitle && (
                      <h3 
                        className={`font-serif font-bold text-3xl sm:text-4xl md:text-5xl lg:text-6xl tracking-[0.1em] max-w-4xl w-full normal-case capitalize ${
                          align === 'left' ? 'text-left' :
                          align === 'right' ? 'text-right' :
                          'text-center'
                        }`}
                        style={{ color: headingColor }}
                      >
                        {displayTitle}
                      </h3>
                    )}
                    {displayDesc && (
                      <div 
                        className={`font-sans font-normal leading-relaxed max-w-4xl text-[var(--text-color)] prose-custom w-full mt-6 ${
                          align === 'left' ? 'text-left' :
                          align === 'right' ? 'text-right' :
                          align === 'justify' ? 'text-justify' :
                          'text-center'
                        } text-xl md:text-2xl opacity-80`}
                      >
                        {displayDesc}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
            <WearSection 
              title={displayTitle}
              heroImage={block.heroImage}
              sponsorData={block.sponsorData}
              guestData={block.guestData}
              showHero={false}
            />
         </div>
       )
    }

    if (block.type === 'ourStory') {
      const storyTitle = block.storyTitle || "Our Story";
      const narrative = block.narrative || "";
      const coupleImage = block.coupleImage;

      // Determine final alignment
      const finalAlign = block.alignment || (coupleImage ? 'left' : 'center');

      return (
        <div key={i} className={`max-w-5xl mx-auto px-6 md:px-12 pt-8 w-full ${blockSpacing}`}>
          {coupleImage ? (
            // Layout with image
            finalAlign === 'center' ? (
              // New Centered Stacked Layout for Our Story when align is 'center'
              <div className="flex flex-col items-center text-center space-y-6 max-w-3xl mx-auto">
                <Heart className="mx-auto text-[var(--accent-color)] opacity-70 animate-pulse" size={32} />
                <h3 className="font-serif font-bold text-3xl md:text-5xl text-[var(--title-color)]">
                  {storyTitle}
                </h3>
                <div className="h-[2px] w-16 bg-[var(--accent-color)] mx-auto opacity-60" />
                <div className="relative group overflow-hidden bg-[var(--text-color)]/5 aspect-[4/3] md:aspect-[16/10] w-full max-w-xl rounded-xl shadow-md border border-slate-100 my-4">
                  <img 
                    src={coupleImage} 
                    alt="Couple Illustration" 
                    className="w-full h-full object-cover transition-transform duration-700 md:group-hover:scale-105"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onClick={() => openLightbox([{ url: coupleImage, name: storyTitle }], 0)}
                  />
                </div>
                <p className="font-sans text-base leading-relaxed text-[var(--text-color)] opacity-85 whitespace-pre-wrap max-w-2xl mx-auto">
                  {narrative}
                </p>
              </div>
            ) : finalAlign === 'right' ? (
              // Right-aligned Layout (Image on Right, Text on Left)
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-center">
                <div className="md:col-span-5 order-2 md:order-2">
                  <div className="relative group overflow-hidden bg-[var(--text-color)]/5 aspect-[4/5] rounded-xl shadow-md border border-slate-100">
                    <img 
                      src={coupleImage} 
                      alt="Couple Illustration" 
                      className="w-full h-full object-cover transition-transform duration-700 md:group-hover:scale-105"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onClick={() => openLightbox([{ url: coupleImage, name: storyTitle }], 0)}
                    />
                  </div>
                </div>
                <div className="md:col-span-7 order-1 md:order-1 space-y-4 text-right flex flex-col items-end w-full">
                  <h3 className="font-serif font-bold text-3xl md:text-5xl text-[var(--title-color)]">
                    {storyTitle}
                  </h3>
                  <div className="h-[2px] w-16 bg-[var(--accent-color)] opacity-60 ml-auto" />
                  <p className="font-sans text-base leading-relaxed text-[var(--text-color)] opacity-85 whitespace-pre-wrap">
                    {narrative}
                  </p>
                </div>
              </div>
            ) : (
              // Default Left-aligned Layout (Image on Left, Text on Right)
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 items-center">
                <div className="md:col-span-5 order-2 md:order-1">
                  <div className="relative group overflow-hidden bg-[var(--text-color)]/5 aspect-[4/5] rounded-xl shadow-md border border-slate-100">
                    <img 
                      src={coupleImage} 
                      alt="Couple Illustration" 
                      className="w-full h-full object-cover transition-transform duration-700 md:group-hover:scale-105"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onClick={() => openLightbox([{ url: coupleImage, name: storyTitle }], 0)}
                    />
                  </div>
                </div>
                <div className="md:col-span-7 order-1 md:order-2 space-y-4 text-left flex flex-col items-start w-full">
                  <h3 className="font-serif font-bold text-3xl md:text-5xl text-[var(--title-color)]">
                    {storyTitle}
                  </h3>
                  <div className="h-[2px] w-16 bg-[var(--accent-color)] opacity-60 mr-auto" />
                  <p className="font-sans text-base leading-relaxed text-[var(--text-color)] opacity-85 whitespace-pre-wrap">
                    {narrative}
                  </p>
                </div>
              </div>
            )
          ) : (
            // Layout without image (text only)
            finalAlign === 'right' ? (
              <div className="space-y-4 max-w-3xl ml-auto text-right flex flex-col items-end w-full">
                <Heart className="text-[var(--accent-color)] opacity-70 animate-pulse" size={32} />
                <h3 className="font-serif font-bold text-3xl md:text-5xl text-[var(--title-color)]">
                  {storyTitle}
                </h3>
                <div className="h-[2px] w-16 bg-[var(--accent-color)] opacity-60" />
                <p className="font-sans text-base leading-relaxed text-[var(--text-color)] opacity-85 whitespace-pre-wrap">
                  {narrative}
                </p>
              </div>
            ) : finalAlign === 'left' ? (
              <div className="space-y-4 max-w-3xl mr-auto text-left flex flex-col items-start w-full">
                <Heart className="text-[var(--accent-color)] opacity-70 animate-pulse" size={32} />
                <h3 className="font-serif font-bold text-3xl md:text-5xl text-[var(--title-color)]">
                  {storyTitle}
                </h3>
                <div className="h-[2px] w-16 bg-[var(--accent-color)] opacity-60" />
                <p className="font-sans text-base leading-relaxed text-[var(--text-color)] opacity-85 whitespace-pre-wrap">
                  {narrative}
                </p>
              </div>
            ) : (
              <div className="md:col-span-12 text-center space-y-4 max-w-3xl mx-auto flex flex-col items-center">
                <Heart className="mx-auto text-[var(--accent-color)] opacity-70 animate-pulse" size={32} />
                <h3 className="font-serif font-bold text-3xl md:text-5xl text-[var(--title-color)]">
                  {storyTitle}
                </h3>
                <div className="h-[2px] w-16 bg-[var(--accent-color)] mx-auto opacity-60" />
                <p className="font-sans text-base leading-relaxed text-[var(--text-color)] opacity-85 whitespace-pre-wrap">
                  {narrative}
                </p>
              </div>
            )
          )}
        </div>
      );
    }

    if (block.type === 'video') {
      const videoUrl = block.videoUrl || "";
      const title = block.title || "";
      const description = block.description || "";

      const isDirectVideo = (url: string) => {
        if (!url) return false;
        const cleanUrl = url.toLowerCase().split('?')[0];
        return (
          cleanUrl.endsWith('.mp4') ||
          cleanUrl.endsWith('.webm') ||
          cleanUrl.endsWith('.mov') ||
          cleanUrl.endsWith('.ogg') ||
          cleanUrl.endsWith('.m4v') ||
          url.includes('firebasestorage.googleapis.com') ||
          (url.includes('cloudinary.com') && url.includes('/video/upload'))
        );
      };

      // Helper function to convert watch url to embed url
      const getEmbedUrl = (url: string) => {
        if (!url) return '';
        
        // 1. Google Drive view link conversion
        if (url.includes('drive.google.com/file/d/')) {
          const driveMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
          if (driveMatch && driveMatch[1]) {
            return `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
          }
        }

        // 2. YouTube conversion
        let videoId = '';
        if (url.includes('youtu.be/')) {
          videoId = url.split('youtu.be/')[1]?.split('?')[0] || '';
        } else if (url.includes('youtube.com/watch')) {
          const urlParams = new URLSearchParams(url.split('?')[1]);
          videoId = urlParams.get('v') || '';
        } else if (url.includes('youtube.com/embed/')) {
          videoId = url.split('youtube.com/embed/')[1]?.split('?')[0] || '';
        }
        if (videoId) {
          return `https://www.youtube.com/embed/${videoId}?enablejsapi=1`;
        }

        // 3. Vimeo conversion
        if (url.includes('vimeo.com/')) {
          // If already a player/video URL, clean and return it (retaining query parameters)
          if (url.includes('player.vimeo.com/video/')) {
            return url.replace(/&amp;/g, '&');
          }
          // Standard vimeo.com link
          const urlParts = url.split('?')[0].split('/');
          const vimeoId = urlParts[urlParts.length - 1];
          if (vimeoId && /^\d+$/.test(vimeoId)) {
            const queryStr = url.split('?')[1] ? `?${url.split('?')[1]}` : '';
            return `https://player.vimeo.com/video/${vimeoId}?api=1${queryStr ? `&${queryStr}` : ''}`.replace(/&amp;/g, '&');
          }
        }

        return url;
      };

      const embedSrc = getEmbedUrl(videoUrl);
      const isDirect = isDirectVideo(videoUrl);

      return (
        <div key={i} className={`max-w-4xl mx-auto px-6 pt-8 w-full ${blockSpacing} text-center space-y-6`}>
          {(title || description) && (
            <div className="space-y-2">
              {title && <h3 className="font-serif font-bold text-3xl md:text-4xl text-[var(--title-color)]">{title}</h3>}
              {description && <p className="text-sm text-[var(--text-color)] opacity-75">{description}</p>}
            </div>
          )}
          {isDirect ? (
            <div className="aspect-video w-full rounded-xl overflow-hidden shadow-lg border border-slate-150 bg-slate-950 flex items-center justify-center">
              <WeddingVideoPlayer videoUrl={videoUrl} />
            </div>
          ) : embedSrc ? (
            <div className="aspect-video w-full rounded-xl overflow-hidden shadow-lg border border-slate-100 bg-slate-900">
              <iframe
                src={embedSrc}
                title={title || "Save the Date Video"}
                className="w-full h-full border-0"
                allow="autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          ) : (
            <div className="relative overflow-hidden aspect-video w-full rounded-xl flex flex-col items-center justify-center bg-slate-50 border border-dashed border-slate-200">
              <Video className="text-slate-300 mb-2" size={48} />
              <p className="text-slate-400 text-xs font-medium">Please configure a valid YouTube/Vimeo video link</p>
            </div>
          )}
        </div>
      );
    }

    if (block.type === 'timeline') {
      const title = block.title || "Wedding Day Timeline";
      const description = block.description || "";
      const items = block.items || [];

      return (
        <div key={i} className={`max-w-3xl mx-auto px-6 pt-8 w-full ${blockSpacing}`}>
          {(title || description) && (
            <div className="text-center mb-12 space-y-2">
              {title && <h3 className="font-serif font-bold text-3xl md:text-4xl text-[var(--title-color)]">{title}</h3>}
              {description && <p className="text-sm text-[var(--text-color)] opacity-75 max-w-lg mx-auto">{description}</p>}
            </div>
          )}
          {items.length > 0 ? (
            <div className="relative pl-6 sm:pl-0 border-l border-slate-200 sm:border-l-0 sm:before:absolute sm:before:left-1/2 sm:before:top-0 sm:before:bottom-0 sm:before:w-[1px] sm:before:bg-slate-200">
              <div className="space-y-8 relative">
                {items.map((milestone: any, mIdx: number) => {
                  const isLeft = mIdx % 2 === 0;
                  return (
                    <div key={mIdx} className="relative flex flex-col sm:flex-row sm:justify-between items-start select-none">
                      {/* Left space/card spacer for desktop */}
                      <div className="hidden sm:block w-[45%] text-right pr-6 pt-1">
                        {isLeft && (
                          <div className="space-y-1">
                            <span className="text-xs uppercase font-mono tracking-widest text-[var(--accent-color)] font-bold">{milestone.time}</span>
                            <h4 className="font-serif text-lg font-bold text-[var(--title-color)]">{milestone.label}</h4>
                            <p className="text-xs text-[var(--text-color)] opacity-80 leading-relaxed">{milestone.details}</p>
                          </div>
                        )}
                      </div>

                      {/* Icon connector indicator ball */}
                      <div className="absolute left-[-24px] sm:left-1/2 sm:translate-x-[-50%] top-1.5 w-4 h-4 rounded-full border-2 border-[var(--accent-color)] bg-white z-10 flex items-center justify-center">
                        <div className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)]" />
                      </div>

                      {/* Right space/card spacer */}
                      <div className="w-full sm:w-[45%] text-left sm:pl-6 pt-1">
                        {(!isLeft || !window.matchMedia("(min-width: 640px)").matches) && (
                          <div className="space-y-1">
                            <span className="text-xs uppercase font-mono tracking-widest text-[var(--accent-color)] font-bold">{milestone.time}</span>
                            <h4 className="font-serif text-lg font-bold text-[var(--title-color)]">{milestone.label}</h4>
                            <p className="text-xs text-[var(--text-color)] opacity-80 leading-relaxed">{milestone.details}</p>
                          </div>
                        )}
                        {isLeft && window.matchMedia("(min-width: 640px)").matches && (
                          <div className="h-4" /> // Spacing matching
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-center text-slate-400 text-xs">No schedule milestones configured.</p>
          )}
        </div>
      );
    }

    if (block.type === 'giftRegistry') {
      const title = block.title || "Cash Gift Registry";
      const description = block.description || "";
      const methods = block.methods || [];
      const stripHtml = (html: unknown) => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
      const siblingParagraph = blocks.find(
        (b: any) => b.type === 'paragraph' && stripHtml(b.text).length > 0
      );
      const inheritedSize = siblingParagraph
        ? (siblingParagraph.fontSize || 'base')
        : (customSec?.content && stripHtml(customSec.content).length > 0
            ? (customSec.fontSize || 'xl')
            : (pageParagraphFontSize || customSec?.fontSize || 'xl'));
      const sizeOpt = block.fontSize || inheritedSize;
      const sizeClass =
        sizeOpt === 'lg'
          ? 'text-lg'
          : sizeOpt === 'xl'
          ? 'text-xl md:text-2xl'
          : sizeOpt === '2xl'
          ? 'text-2xl md:text-3xl'
          : 'text-base';

      return (
        <div key={i} className={`max-w-5xl mx-auto px-6 pt-8 w-full ${blockSpacing}`}>
          {(title || description) && (
            <div className="text-center mb-10 space-y-3">
              {title && <h3 className="font-serif font-bold text-3xl md:text-4xl text-[var(--title-color)]">{title}</h3>}
              {description && (
                <p className={`font-sans font-normal leading-relaxed text-[var(--text-color)] opacity-80 max-w-4xl mx-auto whitespace-pre-wrap ${sizeClass}`}>
                  {description}
                </p>
              )}
            </div>
          )}
          {methods.length > 0 ? (
            <div className="flex flex-wrap gap-6 pt-4 justify-center">
              {methods.map((method: any, mIdx: number) => {
                const cashKey = `${i}-${mIdx}`;
                const isHovered = hoveredCashKey === cashKey;
                return (
                <div
                  key={mIdx}
                  onMouseEnter={() => setHoveredCashKey(cashKey)}
                  onMouseLeave={() => setHoveredCashKey(null)}
                  style={{
                    transform: isHovered ? 'translateY(-6px)' : 'translateY(0px)',
                    boxShadow: isHovered
                      ? '0 20px 38px -12px rgba(15, 23, 42, 0.14), 0 8px 16px -6px rgba(15, 23, 42, 0.07)'
                      : '0 1px 3px rgba(15, 23, 42, 0.06)',
                    borderColor: isHovered ? 'rgba(148, 163, 184, 0.45)' : 'rgb(241, 245, 249)',
                    transition: 'transform 0.4s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.4s ease, border-color 0.35s ease',
                  }}
                  className="cash-registry-card bg-white p-6 rounded-2xl border border-slate-100 flex flex-col justify-between w-full sm:max-w-xs md:max-w-[290px] lg:max-w-[320px]"
                >
                  <div className="space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center">
                        {method.type === 'bank' ? <Landmark size={20} /> : <Gift size={20} />}
                      </div>
                      <div>
                        <h4 className="font-sans text-sm font-semibold text-slate-800">{method.name || "Registry Portal"}</h4>
                        {method.bankName && <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">{method.bankName}</p>}
                      </div>
                    </div>
                    
                    <div className="space-y-1.5 p-3.5 bg-slate-50 rounded-xl">
                      <div className="flex justify-between items-center text-slate-400 text-[9px] font-bold uppercase tracking-widest font-mono">Account Holder</div>
                      <div className="font-serif text-sm font-bold text-slate-800 truncate">{method.accountName || "N/A"}</div>
                      <div className="border-t border-slate-200/60 my-1"/>
                      <div className="flex justify-between items-center text-slate-400 text-[9px] font-bold uppercase tracking-widest font-mono">Account / Phone #</div>
                      <div className="font-mono text-sm font-bold text-slate-800 tracking-wide select-all truncate">{method.accountNumber || "N/A"}</div>
                    </div>

                    {method.qrImage && (
                      <div className="pt-2 text-center">
                        <div 
                          className="relative group/qr mx-auto w-28 h-28 bg-slate-50 border border-slate-100 rounded-lg overflow-hidden cursor-pointer flex items-center justify-center hover:bg-slate-100/50"
                          onClick={() => {
                            openLightbox([{ 
                              url: method.qrImage, 
                              name: method.name || "QR Code", 
                              role: method.accountNumber || "", 
                              description: `Account Name: ${method.accountName || "N/A"}`
                            }], 0);
                          }}
                        >
                          <img
                            src={method.qrImage}
                            alt="QR Code"
                            style={{
                              transform: isHovered ? 'scale(1.08)' : 'scale(1)',
                              transition: 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                            className="cash-registry-card-qr w-full h-full object-contain p-1"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/qr:opacity-100 transition-opacity flex items-center justify-center text-white text-[9px] uppercase tracking-wider font-extrabold">
                            Zoom Code
                          </div>
                        </div>
                        <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mt-2 font-mono">Tap QR to Scan / Save</p>
                      </div>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          ) : (
            <p className="text-center text-slate-400 text-xs">No monetary methods configured.</p>
          )}
        </div>
      );
    }

    if (block.type === 'physicalGiftRegistry') {
      const stripHtml = (html: unknown) => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
      const siblingParagraph = blocks.find(
        (b: any) => b.type === 'paragraph' && stripHtml(b.text).length > 0
      );
      const inheritedSize = siblingParagraph
        ? (siblingParagraph.fontSize || 'base')
        : (customSec?.content && stripHtml(customSec.content).length > 0
            ? (customSec.fontSize || 'xl')
            : (pageParagraphFontSize || customSec?.fontSize || 'xl'));
      return (
        <PhysicalGiftRegistryBlock 
          key={i}
          block={block}
          weddingId={weddingId || settings?.id || 'main'}
          settings={settings}
          openLightbox={openLightbox}
          inheritedFontSize={inheritedSize}
        />
      );
    }

    if (block.type === 'weddingHashtag') {
      const hashtag = block.hashtag || "#OurSpecialDay";
      const subtext = block.subtext || "Share your beautiful captured moments on Instagram!";

      return (
        <div key={i} className={`max-w-4xl mx-auto px-6 pt-12 pb-6 w-full ${blockSpacing} text-center select-none`}>
          <div className="bg-gradient-to-br from-orange-50/20 via-white to-slate-50 border border-slate-200/60 p-8 md:p-12 rounded-3xl shadow-3xs space-y-3 relative overflow-hidden group">
            <div className="absolute -top-12 -right-12 w-28 h-28 bg-orange-100/30 rounded-full blur-xl pointer-events-none group-hover:scale-110 transition-transform duration-1000" />
            <Sparkles className="mx-auto text-[var(--accent-color)] opacity-70 animate-bounce" size={24} />
            <h3 className="font-serif italic font-bold text-3xl md:text-5xl text-orange-600 tracking-wide select-all font-mono">
              {hashtag}
            </h3>
            {subtext && (
              <p className="text-sm font-sans text-slate-500 font-medium tracking-wide">
                {subtext}
              </p>
            )}
          </div>
        </div>
      );
    }

    if (block.type === 'announcements') {
      const title = block.title || "Announcements Board";
      const description = block.description || "Wedding day updates and important bulletins.";
      const items = block.items || [];

      return (
        <div key={i} className={`max-w-3xl mx-auto px-6 pt-8 w-full ${blockSpacing}`}>
          {(title || description) && (
            <div className="text-center mb-10 space-y-2">
              {title && <h3 className="font-serif font-bold text-3xl md:text-4xl text-[var(--title-color)]">{title}</h3>}
              {description && <p className="text-sm text-[var(--text-color)] opacity-75 max-w-lg mx-auto">{description}</p>}
            </div>
          )}
          {items.length > 0 ? (
            <div className="space-y-4">
              {items.map((ann: any, aIdx: number) => (
                <div key={aIdx} className="bg-white p-5 rounded-2xl border border-slate-100 shadow-3xs flex flex-col md:flex-row gap-2 md:gap-6 relative group overflow-hidden">
                  <div className="absolute top-0 bottom-0 left-0 w-1.5 bg-orange-500" />
                  <div className="md:w-44 shrink-0">
                    <div className="inline-flex items-center gap-1.5 bg-orange-50 text-orange-700 text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full font-mono border border-orange-100">
                      <Bell size={11} className="shrink-0" />
                      {ann.date || "Update"}
                    </div>
                  </div>
                  <div className="space-y-1 min-w-0 pr-2">
                    <p className="font-sans text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">{ann.text}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center text-slate-400 text-xs">No announcements log entries.</p>
          )}
        </div>
      );
    }

    if (block.type === 'transportation') {
      const title = block.title || "Transportation & Parking";
      const parkingInfo = block.parkingInfo || "";
      const shuttleInfo = block.shuttleInfo || "";

      return (
        <div key={i} className={`max-w-4xl mx-auto px-6 pt-8 w-full ${blockSpacing} space-y-8`}>
          {title && (
            <div className="text-center">
              <h3 className="font-serif font-bold text-2xl md:text-3xl text-[var(--title-color)]">{title}</h3>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-3xs space-y-3 flex flex-col">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center">
                  <Car size={18} />
                </div>
                <h4 className="font-serif text-lg font-bold text-slate-800">Parking Guideline Info</h4>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed whitespace-pre-wrap flex-1">{parkingInfo || "Complimentary public parking facilities are available around the ceremony venue."}</p>
            </div>
            
            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-3xs space-y-3 flex flex-col">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-slate-50 text-slate-600 flex items-center justify-center">
                  <MapPin size={18} />
                </div>
                <h4 className="font-serif text-lg font-bold text-slate-800">Shuttle / Commute Route</h4>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed whitespace-pre-wrap flex-1">{shuttleInfo || "Free return transportation shuttle coaches will operate from the wedding venue."}</p>
            </div>
          </div>
        </div>
      );
    }

    if (block.type === 'customMonogram') {
      const initials = block.initials || "J & J";
      const date = block.date || "";
      const animationStyle = block.animationStyle || "pulse-slow";

      let animationClasses = '';
      if (animationStyle === 'pulse-slow') animationClasses = 'animate-[pulse_4s_infinite_ease-in-out]';
      else if (animationStyle === 'spin-slow') animationClasses = 'animate-[spin_40s_infinite_linear]';
      else if (animationStyle === 'bounce-slow') animationClasses = 'animate-[bounce_6s_infinite_ease-in-out]';

      return (
        <div key={i} className={`max-w-md mx-auto px-6 pt-10 pb-6 w-full ${blockSpacing} text-center select-none flex flex-col items-center justify-center`}>
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4 }}
            className={`w-40 h-40 rounded-full border-2 border-[var(--accent-color)]/30 bg-white/40 flex flex-col items-center justify-center p-4 relative ${animationClasses}`}
          >
            <div className="absolute inset-2 border border-dashed border-[var(--accent-color)]/20 rounded-full" />
            <h3 className="font-serif italic font-bold text-3xl text-slate-805 tracking-wide mb-1 leading-none select-none">
              {initials}
            </h3>
            {date && (
              <div className="relative pt-1 max-w-[110px] border-t border-slate-200/50 mt-1">
                <p className="text-[9px] font-bold uppercase tracking-widest text-[var(--accent-color)] leading-snug">{date}</p>
              </div>
            )}
          </motion.div>
        </div>
      );
    }

    return null;
  }

  // Split blocks into groups: consecutive non-carousel blocks go into a centered section,
  // carousel and threeImages blocks break out as full-width.
  const groups: Array<{ type: 'inline' | 'carousel' | 'threeImages', blocks: Array<{ block: any, i: number }> }> = [];
  blocks.forEach((block: any, i: number) => {
    if (block.type === 'carousel') {
      groups.push({ type: 'carousel', blocks: [{ block, i }] });
    } else if (block.type === 'threeImages') {
      groups.push({ type: 'threeImages', blocks: [{ block, i }] });
    } else {
      const last = groups[groups.length - 1];
      if (last && last.type === 'inline') {
        last.blocks.push({ block, i });
      } else {
        groups.push({ type: 'inline', blocks: [{ block, i }] });
      }
    }
  });

  return (
    <div 
      id={customSec.id} 
      data-section-theme={customSec.theme || 'white'}
      data-has-image={!!customSec.image}
      data-show-overlay={customSec.showOverlay ?? true}
      className="bg-[var(--bg-color)] text-[var(--text-color)] transition-colors duration-700 overflow-x-clip relative"
    >
      {/* Optional hero parallax image */}
      {customSec.image && (
        <ParallaxSection
          image={customSec.image}
          imageSize={customSec.imageSize || 'full'}
          title={customSec.title}
          subtitle={customSec.content}
          titleAlignment={customSec.titleAlignment}
          alignment={customSec.alignment}
          height="100dvh"
          overlay={true} /* Only the image gets the overlay now */
          disableParallax={customSec.disableParallax ?? false}
          isFirst={isFirst}
        >
          {isHome && isFirst && (settings?.enableViewInvitation !== false || showDigitalInvite) && (
            <motion.div 
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.8 }}
              className="pt-12 flex flex-col md:flex-row items-center justify-center gap-4 px-6 w-full max-w-sm md:max-w-none mx-auto"
            >
              {settings?.enableViewInvitation !== false && (
                <motion.button 
                  type="button" 
                  onClick={handleViewInvitation}
                  whileHover={{ scale: 1.05 }}
                  className="group/button w-full md:w-auto inline-flex shrink-0 items-center justify-center border-transparent bg-clip-padding whitespace-nowrap outline-none select-none rounded-none px-12 md:px-16 py-8 text-xs uppercase tracking-[0.3em] font-bold transition-all duration-300 active:scale-95 border"
                  style={getInvitationStyles('view')}
                >
                  View Invitation
                  <motion.span
                    animate={{ x: [0, 5, 0] }}
                    transition={{ repeat: Infinity, duration: 1.5 }}
                    style={{ color: 'inherit' }}
                    className="ml-2 font-bold"
                  >
                    &rarr;
                  </motion.span>
                </motion.button>
              )}
              {showDigitalInvite && (
                <motion.button 
                  type="button"
                  onClick={onDigitalInvite}
                  whileHover={{ scale: 1.05 }}
                  className="group/button w-full md:w-auto inline-flex shrink-0 items-center justify-center border-transparent bg-clip-padding whitespace-nowrap outline-none select-none rounded-none px-12 md:px-16 py-8 text-xs uppercase tracking-[0.3em] font-bold transition-all duration-300 active:scale-95 border"
                  style={getInvitationStyles('digital')}
                >
                  Digital Invite
                </motion.button>
              )}
            </motion.div>
          )}
        </ParallaxSection>
      )}

      {/* If no image but has title/content, render it before the block groups */}
      {!customSec.image && (customSec.title || customSec.content) && blocks.length > 0 && (
        <section className={`bg-transparent ${isFirst ? 'pt-36 sm:pt-40 md:pt-44' : 'pt-32'} px-6 pb-8`}>
          <div className="w-full max-w-7xl mx-auto flex flex-col justify-center space-y-6">
            {customSec.title && (
              <div className="header-inner w-full">
                <div className="container mx-auto">
                  <div className={`header-inner-content flex w-full ${
                    customSec.titleAlignment === 'left' ? 'justify-center text-center md:justify-start md:text-left' :
                    customSec.titleAlignment === 'right' ? 'justify-center text-center md:justify-end md:text-right' :
                    'justify-center text-center'
                  }`}>
                    <h1 
                      style={{ 
                        opacity: 1, 
                        transform: "translate3d(0px, 0px, 0px) scale3d(1, 1, 1) rotateX(0deg) rotateY(0deg) rotateZ(0deg) skew(0deg, 0deg)", 
                        transformStyle: "preserve-3d" 
                      }} 
                      className={`h1 font-serif font-bold text-3xl sm:text-4xl md:text-6xl lg:text-7xl tracking-[0.15em] leading-[1.1] mb-4 text-[var(--title-color)] w-full max-w-4xl ${
                        customSec.titleAlignment === 'left' ? 'text-center md:text-left' :
                        customSec.titleAlignment === 'right' ? 'text-center md:text-right' :
                        'text-center'
                      }`}
                    >
                      {customSec.title}
                    </h1>
                  </div>
                </div>
              </div>
            )}
            {customSec.content && (
              <div className="header-inner w-full">
                <div className="container mx-auto">
                  <div className={`header-inner-content flex w-full ${
                    customSec.alignment === 'left' ? 'justify-center text-center md:justify-start md:text-left' :
                    customSec.alignment === 'right' ? 'justify-center text-center md:justify-end md:text-right' :
                    'justify-center text-center'
                  }`}>
                    <div 
                      className={`font-normal leading-relaxed max-w-4xl text-[var(--text-color)] prose-custom w-full ${
                        customSec.alignment === 'left' ? 'text-center md:text-left' :
                        customSec.alignment === 'right' ? 'text-center md:text-right' :
                        customSec.alignment === 'justify' ? 'text-justify' :
                        'text-center'
                      } ${
                        customSec.fontSize === 'base' ? 'text-base' :
                        customSec.fontSize === 'lg' ? 'text-lg font-medium' :
                        customSec.fontSize === '2xl' ? 'text-2xl md:text-3xl' :
                        'text-xl md:text-2xl'
                      }`}
                      dangerouslySetInnerHTML={{ __html: customSec.content }}
                    />
                  </div>
                </div>
              </div>
            )}
            {isHome && isFirst && (settings?.enableViewInvitation !== false || showDigitalInvite) && (
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.8 }}
                className="pt-12 flex flex-col md:flex-row items-center justify-center gap-4 px-6 w-full max-w-sm md:max-w-none mx-auto"
              >
                {settings?.enableViewInvitation !== false && (
                  <motion.button 
                    type="button"
                    onClick={handleViewInvitation}
                    whileHover={{ scale: 1.05 }}
                    className="group/button w-full md:w-auto inline-flex shrink-0 items-center justify-center border-transparent bg-clip-padding whitespace-nowrap outline-none select-none rounded-none px-12 md:px-16 py-8 text-xs uppercase tracking-[0.3em] font-bold transition-all duration-300 active:scale-95 border"
                    style={getInvitationStyles('view')}
                  >
                    View Invitation
                    <motion.span
                      animate={{ x: [0, 5, 0] }}
                      transition={{ repeat: Infinity, duration: 1.5 }}
                      style={{ color: 'inherit' }}
                      className="ml-2 font-bold"
                    >
                      &rarr;
                    </motion.span>
                  </motion.button>
                )}
                {showDigitalInvite && (
                  <motion.button 
                    type="button"
                    onClick={onDigitalInvite}
                    whileHover={{ scale: 1.05 }}
                    className="group/button w-full md:w-auto inline-flex shrink-0 items-center justify-center border-transparent bg-clip-padding whitespace-nowrap outline-none select-none rounded-none px-12 md:px-16 py-8 text-xs uppercase tracking-[0.3em] font-bold transition-all duration-300 active:scale-95 border"
                    style={getInvitationStyles('digital')}
                  >
                    Digital Invite
                  </motion.button>
                )}
              </motion.div>
            )}
          </div>
        </section>
      )}

      {/* Render block groups and content */}
      {(!customSec.image || blocks.length > 0) && groups.map((group, gi) => {
        if (group.type === 'carousel') {
          return (
            <div key={gi} className="bg-transparent">
              {group.blocks.map(({ block, i }) => renderBlock(block, i))}
            </div>
          );
        }
        if (group.type === 'threeImages') {
          return (
            <div key={gi} className="w-full overflow-hidden p-0 m-0 bg-transparent">
              {group.blocks.map(({ block, i }) => renderBlock(block, i))}
            </div>
          );
        }
        // inline group — container for blocks
        return (
          <section key={gi} className={`px-6 ${!customSec.image && gi === 0 ? (isFirst && !(customSec.title || customSec.content) ? 'pb-24 pt-36 sm:pt-40 md:pt-44' : 'pb-24 pt-8') : 'py-24'}`}>
            <div className="w-full max-w-7xl mx-auto flex flex-col justify-center space-y-0">
              {group.blocks.map(({ block, i }) => renderBlock(block, i))}
            </div>
          </section>
        );
      })}

      {/* If no blocks, but needs content/title below parallax or without parallax */}
      {blocks.length === 0 && !customSec.image && (customSec.title || customSec.content) && (
        <section className={`px-6 bg-transparent ${isFirst ? 'pt-36 sm:pt-40 md:pt-44 pb-24' : 'py-24'}`}>
          <div className="w-full max-w-7xl mx-auto flex flex-col justify-center space-y-6">
            {customSec.title && (
              <div className="header-inner w-full">
                <div className="container mx-auto">
                  <div className={`header-inner-content flex w-full ${
                    customSec.titleAlignment === 'left' ? 'justify-center text-center md:justify-start md:text-left' :
                    customSec.titleAlignment === 'right' ? 'justify-center text-center md:justify-end md:text-right' :
                    'justify-center text-center'
                  }`}>
                    <h1 
                      style={{ 
                        opacity: 1, 
                        transform: "translate3d(0px, 0px, 0px) scale3d(1, 1, 1) rotateX(0deg) rotateY(0deg) rotateZ(0deg) skew(0deg, 0deg)", 
                        transformStyle: "preserve-3d" 
                      }} 
                      className={`h1 font-serif font-bold text-3xl sm:text-4xl md:text-6xl lg:text-7xl tracking-[0.15em] leading-[1.1] mb-4 text-[var(--title-color)] w-full max-w-4xl ${
                        customSec.titleAlignment === 'left' ? 'text-center md:text-left' :
                        customSec.titleAlignment === 'right' ? 'text-center md:text-right' :
                        'text-center'
                      }`}
                    >
                      {customSec.title}
                    </h1>
                  </div>
                </div>
              </div>
            )}
            {customSec.content && (
              <div className="header-inner w-full">
                <div className="container mx-auto">
                  <div className={`header-inner-content flex w-full ${
                    customSec.alignment === 'left' ? 'justify-center text-center md:justify-start md:text-left' :
                    customSec.alignment === 'right' ? 'justify-center text-center md:justify-end md:text-right' :
                    'justify-center text-center'
                  }`}>
                    <div 
                      className={`font-normal leading-relaxed max-w-4xl text-[var(--text-color)] prose-custom w-full ${
                        customSec.alignment === 'left' ? 'text-center md:text-left' :
                        customSec.alignment === 'right' ? 'text-center md:text-right' :
                        customSec.alignment === 'justify' ? 'text-justify' :
                        'text-center'
                      } ${
                        customSec.fontSize === 'base' ? 'text-base' :
                        customSec.fontSize === 'lg' ? 'text-lg font-medium' :
                        customSec.fontSize === '2xl' ? 'text-2xl md:text-3xl' :
                        'text-xl md:text-2xl'
                      }`}
                      dangerouslySetInnerHTML={{ __html: customSec.content }}
                    />
                  </div>
                </div>
              </div>
            )}
            {isHome && isFirst && (settings?.enableViewInvitation !== false || showDigitalInvite) && (
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.8 }}
                className="flex flex-col md:flex-row items-center justify-center gap-4 mt-12 px-6 w-full max-w-sm md:max-w-none mx-auto"
              >
                {settings?.enableViewInvitation !== false && (
                  <motion.button 
                    onClick={handleViewInvitation}
                    whileHover={{ scale: 1.05 }}
                    className="w-full md:w-auto rounded-none px-12 py-8 text-sm uppercase tracking-[0.3em] font-bold shadow-2xl transition-all flex items-center justify-center border-none"
                    style={getInvitationStyles('view')}
                  >
                    View Invitation
                    <motion.span
                      animate={{ x: [0, 5, 0] }}
                      transition={{ repeat: Infinity, duration: 1.5 }}
                      style={{ color: 'inherit' }}
                      className="ml-2 font-bold"
                    >
                      &rarr;
                    </motion.span>
                  </motion.button>
                )}
                {showDigitalInvite && (
                  <motion.button 
                    onClick={onDigitalInvite}
                    whileHover={{ scale: 1.05 }}
                    className="w-full md:w-auto rounded-none px-12 py-8 text-sm uppercase tracking-[0.3em] font-bold shadow-2xl transition-all flex items-center justify-center"
                    style={getInvitationStyles('digital')}
                  >
                    Digital Invite
                    <svg className="ml-3 w-4 h-4 -rotate-45" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
                  </motion.button>
                )}
              </motion.div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export function PhysicalGiftRegistryBlock({ block, weddingId, settings, openLightbox, inheritedFontSize }: any) {
  const [claims, setClaims] = useState<any[]>([]);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [activeClaimItem, setActiveClaimItem] = useState<any | null>(null);
  const [purchaserName, setPurchaserName] = useState("");
  const [guestSearchText, setGuestSearchText] = useState(""); // Search input state
  const [filteredGuests, setFilteredGuests] = useState<any[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [guestList, setGuestList] = useState<any[]>([]); // New state
  const [claimQuantity, setClaimQuantity] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSuccess, setIsSuccess] = useState(false);

  // Filter guests
  useEffect(() => {
    if (guestSearchText.length < 3) {
      setFilteredGuests([]);
      setShowDropdown(false);
      return;
    }

    const normalizedSearch = guestSearchText.toLowerCase().trim().replace(/[^\w\s]/g, "");
    const filtered = (guestList || []).filter(guest => {
      const name = (guest.name || "").toLowerCase().replace(/[^\w\s]/g, "");
      return name.includes(normalizedSearch);
    });
    setFilteredGuests(filtered.slice(0, 5));
    setShowDropdown(filtered.length > 0);
  }, [guestSearchText, guestList]);

  useEffect(() => {
    if (!weddingId) return;
    const fetchGuests = async () => {
      const weddingIds = settings?.slug && settings.slug !== weddingId
        ? [weddingId, settings.slug]
        : [weddingId];
      
      const q = query(collection(db, 'rsvps'), where('weddingId', 'in', weddingIds));
      const snap = await getDocs(q);
      const rsvpGuests = snap.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) }));

      // Also get names from settings.guestList (the registry uses this as a source if they haven't RSVPed yet)
      const manualGuests: any[] = [];
      if (settings?.guestList) {
        const lines = (settings.guestList as string)
          .split(/\r?\n/)
          .map((l: string) => l.trim())
          .filter(Boolean);
        
        lines.forEach((line: string) => {
          const names = line
            .split(/[,&+]|\band\b/i)
            .map((n: string) => n.trim())
            .filter(Boolean);
          names.forEach((name: string) => {
            if (!rsvpGuests.some((r: any) => (r.name || "").toLowerCase().trim() === name.toLowerCase().trim())) {
              manualGuests.push({ name });
            }
          });
        });
      }

      setGuestList([...rsvpGuests, ...manualGuests]);
    };
    fetchGuests();
  }, [weddingId, settings?.slug, settings?.guestList]);

  useEffect(() => {
    if (!weddingId) return;
    const q = query(collection(db, 'gift_claims'), where('weddingId', '==', weddingId));
    const unsub = onSnapshot(q, (snapshot) => {
      const list = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setClaims(list);
    }, (error) => {
      console.error("Error reading claims:", error);
    });
    return () => unsub();
  }, [weddingId]);

  const getClaimedCount = (itemId: string) => {
    return claims
      .filter(c => c.itemId === itemId)
      .reduce((sum, c) => sum + (c.quantity || 1), 0);
  };

  const getClaimers = (itemId: string) => {
    return claims
      .filter(c => c.itemId === itemId)
      .map(c => c.purchaserName);
  };

  const handleOpenClaim = (item: any, available: number) => {
    if (available <= 0) return;
    setActiveClaimItem(item);
    setPurchaserName("");
    setClaimQuantity(1);
    setErrorMessage("");
    setIsSuccess(false);
  };

  const handleConfirmClaim = async () => {
    let finalPurchaserName = purchaserName;

    // Auto-resolve: if user typed a name that exactly matches one guest in the list, consider it selected
    if (!finalPurchaserName.trim()) {
      const match = guestList.find(g => (g.name || "").toLowerCase().trim() === guestSearchText.toLowerCase().trim());
      if (match) {
        finalPurchaserName = match.name;
      }
    }

    if (!finalPurchaserName.trim() || finalPurchaserName.trim().toLowerCase() !== guestSearchText.trim().toLowerCase()) {
      setErrorMessage("Please select your name from the list to reserve this gift.");
      return;
    }

    if (claimQuantity < 1) {
      setErrorMessage("Please select at least 1 item to claim.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    try {
      // Prevent race conditions: fetch latest claims count
      const totalClaimed = getClaimedCount(activeClaimItem.id);
      const available = activeClaimItem.quantity - totalClaimed;

      if (available < claimQuantity) {
        setErrorMessage(`Sorry! Only ${available} units of this item are still available to claim. Another guest may have just reserved it.`);
        setIsSubmitting(false);
        return;
      }

      await addDoc(collection(db, 'gift_claims'), {
        weddingId,
        itemId: activeClaimItem.id,
        itemName: activeClaimItem.name || "Registry Item",
        purchaserName: finalPurchaserName.trim(),
        quantity: claimQuantity,
        createdAt: serverTimestamp()
      });

      setIsSuccess(true);
      setTimeout(() => {
        setActiveClaimItem(null);
        setIsSuccess(false);
      }, 1800);
    } catch (err: any) {
      console.error("Error adding gift claim:", err);
      try {
        handleFirestoreError(err, OperationType.CREATE, 'gift_claims');
      } catch (fErr: any) {
        setErrorMessage("An error occurred while reserving your gift. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const items = block.items || [];
  const title = block.title || "Gift Registry";
  const description = block.description || "We have curated a list of physical gifts we would love to have in our home.";
  const sizeOpt = block.fontSize || inheritedFontSize || 'xl';
  const sizeClass =
    sizeOpt === 'lg'
      ? 'text-lg'
      : sizeOpt === 'xl'
      ? 'text-xl md:text-2xl'
      : sizeOpt === '2xl'
      ? 'text-2xl md:text-3xl'
      : 'text-base';

  return (
    <div className="max-w-6xl mx-auto px-6 pt-8 w-full pb-16">
      {(title || description) && (
        <div className="text-center mb-10 space-y-3">
          {title && <h3 className="font-serif font-bold text-3xl md:text-4xl text-[var(--title-color)]">{title}</h3>}
          {description && (
            <p className={`font-sans font-normal leading-relaxed text-[var(--text-color)] opacity-80 max-w-4xl mx-auto whitespace-pre-wrap ${sizeClass}`}>
              {description}
            </p>
          )}
        </div>
      )}

      {items.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 pt-4 pb-4">
          {items.map((item: any, idx: number) => {
            const itemQuantity = Number(item.quantity) || 1;
            const claimed = getClaimedCount(item.id);
            const remaining = Math.max(0, itemQuantity - claimed);
            const isFullyClaimed = remaining <= 0;
            const claimers = getClaimers(item.id);

            const hasPriority = item.priority === 'High';
            const isHovered = hoveredIdx === idx;

            return (
              <div 
                key={item.id || idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{
                  transform: isHovered ? 'translateY(-8px)' : 'translateY(0px)',
                  boxShadow: isHovered
                    ? '0 22px 44px -12px rgba(15, 23, 42, 0.16), 0 10px 20px -8px rgba(15, 23, 42, 0.08)'
                    : '0 2px 8px -2px rgba(15, 23, 42, 0.06)',
                  borderColor: isHovered ? 'rgba(148, 163, 184, 0.5)' : 'rgb(241, 245, 249)',
                  transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.45s ease, border-color 0.35s ease',
                  willChange: 'transform',
                }}
                className="gift-registry-card bg-white rounded-2xl border border-slate-100 overflow-hidden flex flex-col justify-between relative"
              >
                {/* Status indicator: "✦ Must Have" and/or "Claimed" status */}
                {hasPriority && (
                  <span className="absolute top-3 left-3 bg-red-50 text-red-600 border border-red-100 font-sans uppercase tracking-widest text-[9px] font-black px-2.5 py-1 rounded-full z-10 shadow-3xs">
                    ✦ Must Have
                  </span>
                )}

                {claimed > 0 && (
                  <span className={`absolute top-3 right-3 font-sans uppercase tracking-widest text-[9px] font-black px-2.5 py-1 rounded-full z-10 shadow-3xs border ${
                    isFullyClaimed 
                      ? 'bg-slate-100 text-slate-500 border-slate-200' 
                      : 'bg-emerald-50 text-emerald-600 border-emerald-100'
                  }`}>
                    {isFullyClaimed 
                      ? '✓ Fully Claimed' 
                      : `✓ Claimed (${claimed}/${itemQuantity})`
                    }
                  </span>
                )}

                {/* Gift image with placeholder rendering */}
                <div className="h-56 w-full bg-slate-50 relative overflow-hidden flex items-center justify-center border-b border-slate-100">
                  {item.image ? (
                    <>
                      <img 
                        src={item.image} 
                        alt={item.name}
                        style={{
                          transform: isHovered ? 'scale(1.12)' : 'scale(1)',
                          transition: 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)',
                          willChange: 'transform',
                        }}
                        className="gift-registry-card-img w-full h-full object-cover select-none block"
                        referrerPolicy="no-referrer"
                      />
                      <div
                        style={{
                          opacity: isHovered ? 1 : 0,
                          transition: 'opacity 0.45s ease',
                        }}
                        className="gift-registry-card-overlay pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/15 via-transparent to-transparent"
                      />
                    </>
                  ) : (
                    <div
                      style={{
                        transform: isHovered ? 'scale(1.1)' : 'scale(1)',
                        transition: 'transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                      className="gift-registry-card-img text-slate-300 flex flex-col items-center gap-2"
                    >
                      <Gift size={40} className="stroke-1" />
                      <span className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400">Registry Item</span>
                    </div>
                  )}
                </div>

                {/* Content details block */}
                <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <h4 className="font-serif text-lg font-bold text-slate-800 leading-tight">
                      {item.name || "Registry Item"}
                    </h4>
                    {item.description && (
                      <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 pt-2">
                    {itemQuantity > 1 && (
                      <div className="flex items-center justify-between text-xs text-slate-500 bg-slate-50/50 p-2 rounded-lg border border-slate-100">
                        <span className="font-sans">Total Quantity: <span className="font-semibold text-slate-700">{itemQuantity}</span></span>
                        {claimed > 0 && (
                          <span className="font-sans font-medium text-emerald-600">
                            {isFullyClaimed ? 'Fully Claimed' : `${remaining} Remaining`}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Reserve button - Always visible but disabled and styled differently once fully claimed */}
                  <div className="pt-2 space-y-2">
                    {item.link && (
                      <a 
                        href={item.link.startsWith("http") ? item.link : `https://${item.link}`} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 font-sans uppercase tracking-widest text-[10px] font-bold py-2.5 rounded-xl border border-slate-200/80 transition-all text-center focus:outline-none focus:ring-1 focus:ring-slate-400"
                      >
                        🔗 View / Buy online
                      </a>
                    )}
                    <button 
                      type="button" 
                      disabled={isFullyClaimed}
                      onClick={() => handleOpenClaim(item, remaining)}
                      style={isFullyClaimed ? {} : { color: 'var(--palette-0, #ffffff)' }}
                      className={`w-full font-sans uppercase tracking-widest text-xs font-bold py-3 rounded-xl transition-all ${
                        isFullyClaimed
                          ? 'bg-slate-100 text-slate-400 border border-slate-250 cursor-not-allowed shadow-none'
                          : 'bg-slate-900 text-white !text-white hover:bg-slate-800 shadow-3xs hover:shadow-2xs active:scale-[0.98]'
                      }`}
                    >
                      {isFullyClaimed ? '🎁 Fully Claimed' : '🎁 Claim this Gift'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-12 text-center max-w-md mx-auto">
          <Gift size={32} className="text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-serif italic text-slate-500">The registry lists no physical gifts yet. Check back soon!</p>
        </div>
      )}

      {/* Modern, elegant modal container for claiming gifts */}
      {activeClaimItem && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative space-y-4 animate-scale-up">
            <button 
              type="button" 
              onClick={() => setActiveClaimItem(null)} 
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 text-sm"
            >
              ✕
            </button>

            {isSuccess ? (
              <div className="text-center py-6 space-y-3">
                <span className="text-4xl">🎉</span>
                <h4 className="font-serif text-lg font-bold text-slate-800">Thank you so much!</h4>
                <p className="text-xs text-slate-500">You have successfully claimed this gift for the couple. Your kindness was saved!</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1">
                  <h4 className="font-serif text-lg font-bold text-slate-900">Claim Gift Item</h4>
                  <p className="text-xs text-slate-500">Please enter your details below to reserve this gift. Once claimed, it will show as purchased.</p>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-150 rounded-xl flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 overflow-hidden">
                    <div className="w-12 h-12 bg-white rounded-lg border border-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                      {activeClaimItem.image ? (
                        <img src={activeClaimItem.image} alt={activeClaimItem.name} className="w-full h-full object-cover" />
                      ) : (
                        <Gift size={20} className="text-slate-400" />
                      )}
                    </div>
                    <div className="overflow-hidden">
                      <h5 className="font-bold text-xs text-slate-800 truncate max-w-[150px]">{activeClaimItem.name}</h5>
                      <p className="text-[10px] text-slate-400 font-mono uppercase font-semibold">Priority: {activeClaimItem.priority || "Medium"}</p>
                    </div>
                  </div>
                  {activeClaimItem.link && (
                    <a 
                      href={activeClaimItem.link.startsWith("http") ? activeClaimItem.link : `https://${activeClaimItem.link}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg text-[10px] font-bold tracking-wider uppercase px-2.5 py-1.5 flex items-center gap-1 transition-all"
                    >
                      🔗 Buy Link
                    </a>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="space-y-1 relative">
                    <label className="text-[10px] uppercase tracking-widest font-black text-slate-400 block">Your Name (Gift Giver)</label>
                    <input 
                      type="text" 
                      placeholder="Start typing your name..."
                      value={guestSearchText}
                      onChange={e => {
                        setGuestSearchText(e.target.value);
                        setPurchaserName(""); // Reset if user changes it
                      }}
                      className="w-full p-3 text-xs bg-slate-50 hover:bg-white focus:bg-white border rounded-xl outline-none focus:border-slate-800 transition"
                    />
                    {showDropdown && (
                      <ul className="absolute z-50 w-full bg-white border border-slate-200 mt-1 max-h-40 overflow-y-auto rounded-xl shadow-lg">
                        {filteredGuests.map((guest, i) => (
                          <li 
                            key={i} 
                            className="p-2 text-xs hover:bg-slate-100 cursor-pointer"
                            onClick={() => {
                              setPurchaserName(guest.name);
                              setGuestSearchText(guest.name);
                              setShowDropdown(false);
                            }}
                          >
                            {guest.name}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {activeClaimItem.quantity > 1 && (
                    <div className="space-y-1">
                      <label className="text-[10px] uppercase tracking-widest font-black text-slate-400 block">Quantity to Claim</label>
                      <select 
                        value={claimQuantity} 
                        onChange={e => setClaimQuantity(parseInt(e.target.value, 10))}
                        className="w-full p-3 text-xs bg-slate-50 border rounded-xl outline-none focus:border-slate-800 cursor-pointer"
                      >
                        {Array.from({ length: activeClaimItem.quantity - getClaimedCount(activeClaimItem.id) }).map((_, index) => (
                          <option key={index + 1} value={index + 1}>{index + 1}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {errorMessage && (
                    <p className="text-[10px] font-bold text-red-500 bg-red-50 p-2.5 rounded-lg border border-red-150 leading-relaxed font-sans shadow-3xs">
                      ⚠️ {errorMessage}
                    </p>
                  )}

                  <div className="pt-2 flex items-center gap-2">
                    <button 
                      type="button" 
                      onClick={() => setActiveClaimItem(null)}
                      className="flex-1 bg-slate-50 hover:bg-slate-100 text-slate-600 font-sans uppercase tracking-widest text-[10px] font-black py-3 rounded-xl border border-slate-200 transition-colors"
                    >
                      Cancel
                    </button>
                    <button 
                      type="button" 
                      disabled={isSubmitting}
                      onClick={handleConfirmClaim}
                      style={{ color: 'var(--palette-0, #ffffff)' }}
                      className="flex-1 bg-slate-950 hover:bg-slate-900 text-white !text-white font-sans uppercase tracking-widest text-[10px] font-black py-3 rounded-xl shadow-3xs transition-all flex items-center justify-center gap-1"
                    >
                      {isSubmitting ? "Claiming..." : "Confirm Claim"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
