import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSettings } from '@/lib/settings';
import { LoadingFallback } from '@/App';
import { CustomSectionRenderer } from '@/components/wedding-site/CustomSectionRenderer';
import { ImageLightbox } from '@/components/wedding-site/ImageLightbox';
import { Button } from '@/components/ui/button';

export function CustomDynamicPage() {
  const { weddingId, pageSlug } = useParams();
  const navigate = useNavigate();
  const { settings, loading, resolvedId } = useSettings(weddingId);
  const [lightbox, setLightbox] = useState<{ images: (string | any)[], index: number } | null>(null);

  if (loading || !settings || !settings.id) {
    return <LoadingFallback message="Loading wedding page..." />;
  }

  const customPages = (settings.customPages || [])
    .filter((p: any) => p.enabled !== false && !p.deletedAt);

  // Find the custom page matching the slug
  const customPage = customPages.find((p: any) => p.slug === pageSlug)
    || customPages.find((p: any) => p.isHome)
    || customPages[0];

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
    .filter((p: any) => p.enabled !== false && p.showInNav !== false);
  
  const currentIndex = navPages.findIndex(p => p.slug === customPage.slug);
  const nextPage = navPages[currentIndex + 1] || navPages[0];
  const nextPageUrl = nextPage ? `/site/${weddingId}/${nextPage.slug}` : undefined;

  const openLightbox = (images: (string | any)[], index: number) => {
    setLightbox({ images, index });
  };

  const isPreview = weddingId?.startsWith('preview-') || weddingId?.includes('sample') || weddingId?.includes('template');

  const pageParagraphFontSize = (() => {
    const stripHtml = (html: unknown) => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
    for (const sec of customPage.customSections || []) {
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
  })();

  return (
    <div className="w-full">
      {/* Dynamic Sections */}
      {(customPage.customSections || []).map((sec: any, secIndex: number) => (
        <div key={sec.id}>
          <CustomSectionRenderer 
            customSec={sec} 
            openLightbox={openLightbox} 
            isHome={customPage.isHome}
            isFirst={secIndex === 0}
            digitalInvitationUrl={settings.digitalInvitationUrl}
            nextPageUrl={nextPageUrl}
            showDigitalInvite={settings.enableDigitalInvitation === true}
            onDigitalInvite={() => {
              const urls = settings.digitalInvitationUrls || (settings.digitalInvitationUrl ? [settings.digitalInvitationUrl] : []);
              if (urls.length > 0) {
                setLightbox({ images: urls, index: 0 });
              }
            }}
            settings={settings}
            weddingId={resolvedId || weddingId || settings?.id || 'main'}
            pageParagraphFontSize={pageParagraphFontSize}
          />
        </div>
      ))}

      {(!customPage.customSections || customPage.customSections.length === 0) && (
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
