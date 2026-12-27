import { ParallaxSection } from './ParallaxSection';
import { useSettings } from '../../lib/settings';

export function WearSection({ title, heroImage, sponsorData, guestData, weddingId, showHero = true, alignment = 'center' }: { title?: string, heroImage?: string, sponsorData?: any, guestData?: any, weddingId?: string, showHero?: boolean, alignment?: 'left' | 'center' | 'right' }) {
  const { settings, loading } = useSettings(weddingId);

  // If we have data, render it. If not, don't just return null entirely,
  // to avoid a fully blank page.
  if (loading && !sponsorData && !guestData) return <div className="h-screen w-full flex items-center justify-center text-slate-400">Loading...</div>;

  const parseColors = (colorString: string) => {
    if (!colorString) return [];
    return colorString.split(',').map(s => {
      const [color, name] = s.split(':').map(v => v.trim());
      return { color, name: name || color };
    });
  };

  // If props are provided, use them, otherwise fallback to global settings
  const _title = title || settings?.wearTitle || settings?.menuLabels?.wear || "What to Wear";
  const _heroImage = heroImage || settings?.wearImage; // Parallax image still global for now

  const _sponsorData = sponsorData ? {
      ...sponsorData,
      colors: parseColors(sponsorData.colors || "")
  } : {
      title: settings?.sponsorsAttireTitle || "Sponsors",
      text: settings?.sponsorsAttire || "",
      image: settings?.sponsorsAttireImage || "",
      colors: parseColors(settings?.sponsorsAttireColors || "#E5E4E2:Champagne,#818589:Slate,#1A1110:Onyx")
  };
  const _guestData = guestData ? {
      ...guestData,
      colors: parseColors(guestData.colors || "")
  } : {
      title: settings?.guestsAttireTitle || "Guests",
      text: settings?.guestsAttire || "",
      image: settings?.guestsAttireImage || "",
      colors: parseColors(settings?.guestsAttireColors || "#F5F5DC:Beige,#704214:Sepia,#FDFCFB:Pearl")
  };

  return (
    <div>
      {showHero && (
        <ParallaxSection 
          image={_heroImage} 
          title={_title}
          height="100vh"
        />
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 min-h-[600px]">
        {/* Sponsors */}
        <div className="bg-[#FAF9F6] p-8 md:p-16 lg:p-24 space-y-12 flex flex-col items-center text-center border-r border-slate-100">
            <div className="space-y-4">
              <h3 className="font-serif text-3xl md:text-5xl tracking-tight text-slate-900">{_sponsorData.title}</h3>
              <div className="w-12 h-[1px] bg-slate-200 mx-auto" />
            </div>

            <div className="flex-1 flex flex-col justify-between space-y-8 max-w-sm w-full">
                <p className="text-slate-600 text-lg md:text-xl font-normal leading-relaxed whitespace-pre-wrap">
                    "{_sponsorData.text || "Guidelines for our beloved sponsors."}"
                </p>

                <div className="w-full aspect-[3/4] flex items-center justify-center overflow-hidden group">
                  {_sponsorData.image ? (
                    <img 
                      src={_sponsorData.image} 
                      alt="Sponsors Attire" 
                      className="w-full h-full object-contain transition-transform duration-700 group-hover:scale-105" 
                      referrerPolicy="no-referrer" 
                    />
                  ) : (
                    <div className="text-slate-300 font-serif italic text-sm">No reference provided</div>
                  )}
                </div>
                
                {_sponsorData.colors.length > 0 && (
                  <div className="space-y-6 pt-8 border-t border-slate-100/50">
                      <p className="text-[10px] uppercase tracking-[0.2em] text-slate-400 font-bold">Recommended Palette</p>
                      <div className="flex flex-wrap justify-center gap-6">
                          {_sponsorData.colors.map((c: any, i: number) => (
                              <div key={i}>
                                <ColorDot color={c.color} name={c.name} />
                              </div>
                          ))}
                      </div>
                  </div>
                )}
            </div>
        </div>

        {/* Guests */}
        <div className="bg-white p-8 md:p-16 lg:p-24 space-y-12 flex flex-col items-center text-center">
            <div className="space-y-4">
              <h3 className="font-serif text-3xl md:text-5xl tracking-tight text-slate-900">{_guestData.title}</h3>
              <div className="w-12 h-[1px] bg-slate-200 mx-auto" />
            </div>

            <div className="flex-1 flex flex-col justify-between space-y-8 max-w-sm w-full">
                <p className="text-slate-600 text-lg md:text-xl font-normal leading-relaxed whitespace-pre-wrap">
                    "{_guestData.text || "Guidelines for our wonderful guests."}"
                </p>

                <div className="w-full aspect-[3/4] flex items-center justify-center overflow-hidden group">
                  {_guestData.image ? (
                    <img 
                      src={_guestData.image} 
                      alt="Guests Attire" 
                      className="w-full h-full object-contain transition-transform duration-700 group-hover:scale-105" 
                      referrerPolicy="no-referrer" 
                    />
                  ) : (
                    <div className="text-slate-300 font-serif italic text-sm">No reference provided</div>
                  )}
                </div>
                
                {_guestData.colors.length > 0 && (
                  <div className="space-y-6 pt-8 border-t border-slate-100/50">
                      <p className="text-[10px] uppercase tracking-[0.2em] text-slate-400 font-bold">Recommended Palette</p>
                      <div className="flex flex-wrap justify-center gap-6">
                          {_guestData.colors.map((c: any, i: number) => (
                              <div key={i}>
                                <ColorDot color={c.color} name={c.name} />
                              </div>
                          ))}
                      </div>
                  </div>
                )}
            </div>
        </div>
      </div>
    </div>
  );
}

function ColorDot({ color, name }: { color: string; name: string }) {
    return (
        <div className="flex flex-col items-center gap-2 group">
            <div 
                className="w-10 h-10 rounded-full border border-slate-100 shadow-sm transition-transform group-hover:scale-125" 
                style={{ backgroundColor: color }}
            />
            <span className="text-[10px] uppercase text-slate-400 opacity-60 group-hover:opacity-100 transition-opacity tracking-widest">{name}</span>
        </div>
    )
}
