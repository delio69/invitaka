import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useSettings } from '@/lib/settings';
import { LoadingFallback } from '@/App';
import { CustomSectionRenderer } from '@/components/wedding-site/CustomSectionRenderer';
import { ImageLightbox } from '@/components/wedding-site/ImageLightbox';

function getPageParagraphFontSize(page: any): string {
  const stripHtml = (html: unknown) => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  for (const sec of page?.customSections || []) {
    if (sec.enabled === false) continue;
    const pBlocks = (Array.isArray(sec.blocks) ? sec.blocks : []).filter(
      (b: any) => b.type === 'paragraph' && stripHtml(b.text).length > 0
    );
    if (pBlocks.length > 0) {
      return pBlocks[0].fontSize || 'base';
    }
    if (sec.content && stripHtml(sec.content).length > 0) {
      return sec.fontSize || 'xl';
    }
  }
  return 'xl';
}

export function CustomDynamicPage() {
  const { weddingId, pageSlug } = useParams();
  const { settings, loading, resolvedId } = useSettings(weddingId);
  const [lightbox, setLightbox] = useState<{ images: (string | any)[], index: number } | null>(null);

  const isSinglePage = Boolean(settings?.singlePageMode);
  const customPages = (settings?.customPages || [])
    .filter((p: any) => p.enabled !== false && !p.deletedAt);
  const homePageObj = customPages.find((p: any) => p.isHome) || customPages[0];

  // If someone visits /site/:weddingId/:pageSlug directly while Single-Page Mode is active, scroll to that section
  useEffect(() => {
    if (loading || !isSinglePage || !pageSlug) return;
    if (pageSlug === 'home' || pageSlug === homePageObj?.slug) return;
    const timer = window.setTimeout(() => {
      const target = document.getElementById(`page-${pageSlug}`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 100);
    return () => window.clearTimeout(timer);
  }, [loading, isSinglePage, pageSlug, homePageObj?.slug, customPages.length]);

  if (loading || !settings || !settings.id) {
    return <LoadingFallback message="Loading wedding page..." />;
  }

  const openLightbox = (images: (string | any)[], index: number) => {
    setLightbox({ images, index });
  };

  const handleDigitalInvite = () => {
    const urls = settings.digitalInvitationUrls || (settings.digitalInvitationUrl ? [settings.digitalInvitationUrl] : []);
    if (urls.length > 0) {
      setLightbox({ images: urls, index: 0 });
    }
  };

  const resolvedWeddingId = resolvedId || weddingId || settings?.id || 'main';

  // ── Single-Page Website Mode ──────────────────────────────────────────────
  if (isSinglePage) {
    const orderedPages = homePageObj
      ? [homePageObj, ...customPages.filter((p: any) => p !== homePageObj)]
      : customPages;

    if (orderedPages.length === 0) {
      return (
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-center space-y-4">
            <h2 className="font-serif text-3xl text-slate-900">Page Not Found</h2>
            <p className="text-slate-500 italic">This destination is yet to be discovered.</p>
          </div>
        </div>
      );
    }

    const secondPage = orderedPages[1];
    const singlePageNextUrl = secondPage ? `#page-${secondPage.slug}` : undefined;

    return (
      <div className="w-full">
        {orderedPages.map((page: any, pageIdx: number) => {
          const enabledSections = (page.customSections || []).filter((sec: any) => sec.enabled !== false);
          const pageParagraphFontSize = getPageParagraphFontSize(page);
          const isPageHome = Boolean(page.isHome) || pageIdx === 0;

          return (
            <div
              key={page.id || page.slug || pageIdx}
              id={`page-${page.slug}`}
              data-single-page-section={page.slug}
            >
              {enabledSections.map((sec: any, secIndex: number) => (
                <div key={sec.id}>
                  <CustomSectionRenderer
                    customSec={sec}
                    openLightbox={openLightbox}
                    isHome={isPageHome}
                    isFirst={pageIdx === 0 && secIndex === 0}
                    digitalInvitationUrl={settings.digitalInvitationUrl}
                    nextPageUrl={isPageHome ? singlePageNextUrl : undefined}
                    showDigitalInvite={settings.enableDigitalInvitation === true}
                    onDigitalInvite={handleDigitalInvite}
                    settings={settings}
                    weddingId={resolvedWeddingId}
                    pageParagraphFontSize={pageParagraphFontSize}
                  />
                </div>
              ))}
            </div>
          );
        })}

        {lightbox && (
          <ImageLightbox
            images={lightbox.images}
            index={lightbox.index}
            onClose={() => setLightbox(null)}
            onPrev={() => setLightbox({ ...lightbox, index: (lightbox.index - 1 + lightbox.images.length) % lightbox.images.length })}
            onNext={() => setLightbox({ ...lightbox, index: (lightbox.index + 1) % lightbox.images.length })}
            onSelect={(i) => setLightbox({ ...lightbox, index: i })}
          />
        )}
      </div>
    );
  }

  // ── Standard Multi-Page Mode ──────────────────────────────────────────────
  const customPage = customPages.find((p: any) => p.slug === pageSlug)
    || homePageObj;

  if (!customPage) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-4">
          <h2 className="font-serif text-3xl text-slate-900">Page Not Found</h2>
          <p className="text-slate-500 italic">This destination is yet to be discovered.</p>
        </div>
      </div>
    );
  }

  const navPages = (settings.customPages || [])
    .filter((p: any) => p.enabled !== false && !p.deletedAt && p.showInNav !== false);
  
  const currentIndex = navPages.findIndex((p: any) => p.slug === customPage.slug);
  const nextPage = navPages[currentIndex + 1] || navPages[0];
  const nextPageUrl = nextPage ? `/site/${weddingId}/${nextPage.slug}` : undefined;
  const pageParagraphFontSize = getPageParagraphFontSize(customPage);
  const enabledSections = (customPage.customSections || []).filter((sec: any) => sec.enabled !== false);

  return (
    <div className="w-full">
      {/* Dynamic Sections */}
      {enabledSections.map((sec: any, secIndex: number) => (
        <div key={sec.id || `sec-${secIndex}`}>
          <CustomSectionRenderer 
            customSec={sec.id ? sec : { ...sec, id: `sec-${secIndex}` }} 
            openLightbox={openLightbox} 
            isHome={customPage.isHome}
            isFirst={secIndex === 0}
            digitalInvitationUrl={settings.digitalInvitationUrl}
            nextPageUrl={nextPageUrl}
            showDigitalInvite={settings.enableDigitalInvitation === true}
            onDigitalInvite={handleDigitalInvite}
            settings={settings}
            weddingId={resolvedWeddingId}
            pageParagraphFontSize={pageParagraphFontSize}
          />
        </div>
      ))}

      {enabledSections.length === 0 && (
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-12 text-center space-y-4">
           <h2 className="font-serif font-bold text-4xl">{customPage.title}</h2>
           <p className="text-slate-500 italic max-w-md mx-auto">This page is ready for your content. Add sections in the admin panel to begin.</p>
        </div>
      )}

      {/* Lightbox for Gallery Blocks and Digital Invites */}
      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          index={lightbox.index}
          onClose={() => setLightbox(null)}
          onPrev={() => setLightbox({ ...lightbox, index: (lightbox.index - 1 + lightbox.images.length) % lightbox.images.length })}
          onNext={() => setLightbox({ ...lightbox, index: (lightbox.index + 1) % lightbox.images.length })}
          onSelect={(i) => setLightbox({ ...lightbox, index: i })}
        />
      )}
    </div>
  );
}
