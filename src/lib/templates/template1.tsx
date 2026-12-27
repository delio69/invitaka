import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';

export const TEMPLATE_1_IMAGES = [
  "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&q=80&w=2070",
  "https://images.unsplash.com/photo-1607190074257-dd4b7af0309f?q=80&w=687&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  "https://images.unsplash.com/photo-1460978812857-470ed1c77af0?q=80&w=1595&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  "https://images.unsplash.com/photo-1595407753234-0882f1e77954?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  "https://images.unsplash.com/photo-1525258946800-98cfd641d0de?q=80&w=687&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  "https://images.unsplash.com/photo-1519491050282-cf00c82424b4?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  "https://images.unsplash.com/photo-1477672680933-0287a151330e?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  "https://images.unsplash.com/photo-1524824267900-2fa9cbf7a506?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  "https://images.unsplash.com/photo-1754909562948-0b81a453260a?q=80&w=759&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  "https://images.unsplash.com/photo-1778166071688-763afe2ddd29?q=80&w=764&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  "https://images.unsplash.com/photo-1629494939819-b84558c66e73?q=80&w=688&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
  "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&q=80&w=2074",
  "https://images.unsplash.com/photo-1537633552985-df8429e8048b?auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1513201099705-a9746e1e201f?auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1510076857177-7470076d4098?auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1515934751635-c81c6bc9a2d8?auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1567023286549-0e3953fa05a8?w=1200&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDF8fHxlbnwwfHx8fHw%3D",
  "https://images.unsplash.com/photo-1766104798125-314e9659cf5a?w=1200&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDJ8fHxlbnwwfHx8fHw%3D",
  "https://images.unsplash.com/photo-1683539036769-70e93474fa54?w=1200&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDN8fHxlbnwwfHx8fHw%3D",
  "https://plus.unsplash.com/premium_photo-1664540415069-bc45ce3e711e?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDR8fHxlbnwwfHx8fHw%3D",
  'https://images.unsplash.com/photo-1607901530007-4cc7d15a06ad?w=1200&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDd8fHxlbnwwfHx8fHw%3D',
  'https://images.unsplash.com/photo-1551876382-b34022fc3c40?q=80&w=1200&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D',
  'https://images.unsplash.com/photo-1664849372807-6c2a1ee40f2c?w=1200&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDJ8fHxlbnwwfHx8fHw%3D',
  'https://images.unsplash.com/photo-1628607150817-6d9194d259b2?w=1200&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDV8fHxlbnwwfHx8fHw%3D',
  'https://plus.unsplash.com/premium_photo-1661438500495-1fb160089d5f?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDh8fHxlbnwwfHx8fHw%3D',
  'https://images.unsplash.com/photo-1700712928103-96196d9f3b96?w=1200&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDEwfHx8ZW58MHx8fHx8',
  'https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&q=80&w=800',
  'https://images.unsplash.com/photo-1513201099705-a9746e1e201f?auto=format&fit=crop&q=80&w=800',
  'https://images.unsplash.com/photo-1537633552985-df8429e8048b?auto=format&fit=crop&q=80&w=800',
  'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&q=80&w=800',
  'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&q=80&w=800',
  'https://images.unsplash.com/photo-1469334031218-e382a71b716b?auto=format&fit=crop&q=80&w=800',
  'https://images.unsplash.com/photo-1520854221256-17451cc331bf?auto=format&fit=crop&q=80&w=800'
  
];

export function getTemplate1DefaultPages(s: any): any[] {
  const coupleNames = s.coupleNames;
  const heroImage = s.heroImage || "https://images.unsplash.com/photo-1532712938310-34cb3982ef74?q=80&w=1200&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D";

  return [
    {
      id: "page-home",
      title: s.menuLabels?.home || "Home",
      slug: "home",
      enabled: s.homeEnabled !== false,
      showInNav: false,
      isHome: true,
      customSections: [
        {
          id: "home-hero",
          title: "We're getting married!",
          content: s.homeSubtitle || "",
          image: heroImage,
          theme: "white",
          enabled: true,
          titleAlignment: "center",
          alignment: "center",
          blocks: []
        }
      ]
    },
    {
      id: "page-story",
      title: s.menuLabels?.story || "Our Story",
      slug: "story",
      enabled: s.storyEnabled !== false,
      showInNav: true,
      isHome: false,
      customSections: [
        {
          id: "story-section",
          title: s.storyTitle || "Our Story",
          content: s.storyHeader || "",
          image: s.storyHeroImage || "https://images.unsplash.com/photo-1541089404510-5c9a779841fc?q=80&w=1200&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
          theme: "white",
          enabled: true,
          titleAlignment: "center",
          alignment: "center",
          blocks: [
            {
              id: "story-h",
              type: "heading",
              alignment: "center",
              text: s.storyTitle || "They met the way most good stories star, unexpectedly."
            },
            {
              id: "story-p",
              type: "paragraph",
              alignment: "center",
              text: s.ourStory || "It wasn’t planned, and it definitely wasn’t dramatic. Just a quiet introduction through friends at a small gathering they almost didn’t attend. A brief conversation turned into shared laughter, and somehow, staying a little longer became the easiest decision that night. After that, life moved on, but something stayed. Messages started small, then became daily. Plans that were “maybe” turned into “of course.” Somewhere between ordinary days and random conversations, they became part of each other’s routines without even noticing. Now, after everything they’ve built together, they’re choosing to make it official—not just in moments, but in forever."
            }
          ]
        }
      ]
    },
    {
      id: "page-location",
      title: s.menuLabels?.location || "When & Where",
      slug: "location",
      enabled: s.ceremonyEnabled !== false,
      showInNav: true,
      isHome: false,
      customSections: [
        {
          id: "location-section",
          title: s.whenWhereTitle || "When & Where",
          content: "December 25, 2028",
          image: s.whenAndWhereImage || "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&q=80&w=2074",
          theme: "white",
          enabled: true,
          titleAlignment: "center",
          alignment: "center",
          blocks: [
            {
              id: "story-h",
              type: "heading",
              alignment: "center",
              text: s.storyTitle || "The Ceremony & Reception."
            },
            {
              id: "location-details",
              type: "ceremonyReception",
              ceremony: {
                name: s.churchName || "San Agustin Church",
                time: s.churchTime || "2:00 PM",
                address: s.churchAddress || "General Luna St, Intramuros, Manila",
                image: s.churchImage || "https://images.unsplash.com/photo-1721535716164-0fd272bd91d1?q=80&w=1200&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
                mapUrl: s.churchMapUrl || ""
              },
              reception: {
                name: s.venueName || "The Blue Leaf Cosmopolitan",
                time: s.venueTime || "6:00 PM",
                address: s.venueAddress || "Hyatt Regency Manila, City of Dreams",
                image: s.venueImage || "https://lh3.googleusercontent.com/p/AF1QipMg7GgjDVAl7hCMzJDZb9VJnYH5FysMY_KvAPAJ=s680-w680-h510-rw",
                mapUrl: s.venueMapUrl || ""
              }
            }
          ]
        }
      ]
    },
    {
      id: "page-party",
      title: s.menuLabels?.party || "Wedding Party",
      slug: "party",
      enabled: s.partyEnabled !== false,
      showInNav: true,
      isHome: false,
      customSections: [
        {
          id: "party-section",
          title: s.partyTitle || "The Wedding Party",
          content: s.weddingPartyText || "",
          image: s.partyImage || "https://images.unsplash.com/photo-1583939411023-14783179e581?q=80&w=1200&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
          theme: "white",
          enabled: true,
          titleAlignment: "center",
          alignment: "center",
          blocks: [
            {
              id: "party-entourage",
              type: "entourage",
              title: "",
              description: "",
              imageShape: s.weddingPartyImageShape || "circle",
              items: s.weddingParty && s.weddingParty.length > 0 ? s.weddingParty : [
                { id: "ps1", name: "Robert Smith", role: "", group: "Principal Sponsors", description: "A respected mentor and guiding presence in the couple's lives. Honored to witness and support their journey into marriage.", image: TEMPLATE_1_IMAGES[4] },
                { id: "ps2", name: "Maria Garcia", role: "", group: "Principal Sponsors", description: "A cherished family friend whose wisdom, kindness, and encouragement have been a blessing to the couple through the years.", image: TEMPLATE_1_IMAGES[5] },
                { id: "ps3", name: "David Johnson", role: "", group: "Principal Sponsors", description: "A trusted source of support and inspiration, celebrating this special milestone with love, pride, and heartfelt blessings.", image: TEMPLATE_1_IMAGES[6] },
                { id: "ps4", name: "Linda Williams", role: "", group: "Principal Sponsors", description: "An important part of the couple's story, offering guidance, warmth, and unwavering encouragement as they begin this new chapter.", image: TEMPLATE_1_IMAGES[9] },
                { id: "ps5", name: "Michael Brown", role: "", group: "Principal Sponsors", description: "Honored to stand as a witness to this union and share in the joy, love, and promise of the couple's future together.", image: TEMPLATE_1_IMAGES[8] },

                { id: "ss1", name: "Jessica Taylor", role: "Maid of Honor", group: "Secondary Sponsors", description: "The bride's closest confidante and dearest friend. She has shared countless memories, milestones, and adventures leading up to this unforgettable day.", image: TEMPLATE_1_IMAGES[20] },
                { id: "ss2", name: "Daniel Anderson", role: "Best Man", group: "Secondary Sponsors", description: "A loyal friend and trusted companion who has stood beside the groom through life's greatest moments and challenges.", image: TEMPLATE_1_IMAGES[15] },

                { id: "bm1", name: "Emily Davies", role: "Bridesmaid", group: "Bridesmaids", description: "A treasured friend whose laughter, support, and friendship have made life's journey brighter and more meaningful.", image: TEMPLATE_1_IMAGES[16] },
                { id: "bm2", name: "Sarah Miller", role: "Bridesmaid", group: "Bridesmaids", description: "A wonderful companion and source of encouragement, celebrating the bride's happiness and standing proudly by her side.", image: TEMPLATE_1_IMAGES[17] },
                { id: "bm3", name: "Chloe Wilson", role: "Bridesmaid", group: "Bridesmaids", description: "A cherished friend who has shared unforgettable memories and joyful experiences throughout the years.", image: TEMPLATE_1_IMAGES[18] },
                { id: "bm4", name: "Sophie Moore", role: "Bridesmaid", group: "Bridesmaids", description: "Honored to be part of this special celebration and support the bride as she begins a beautiful new chapter in life.", image: TEMPLATE_1_IMAGES[19] },

                { id: "gm1", name: "Thomas White", role: "Groomsman", group: "Groomsmen", description: "A steadfast friend whose loyalty, camaraderie, and support have played an important role in the groom's life.", image: TEMPLATE_1_IMAGES[11] },
                { id: "gm2", name: "James Harris", role: "Groomsman", group: "Groomsmen", description: "A trusted companion and lifelong friend, honored to celebrate this meaningful occasion alongside the groom.", image: TEMPLATE_1_IMAGES[12] },
                { id: "gm3", name: "Joshua Martin", role: "Groomsman", group: "Groomsmen", description: "A valued friend whose friendship and encouragement have remained constant through many memorable chapters of life.", image: TEMPLATE_1_IMAGES[13] },
                { id: "gm4", name: "William Thompson", role: "Groomsman", group: "Groomsmen", description: "Proud to stand with the groom and celebrate a day filled with love, commitment, and lifelong promises.", image: TEMPLATE_1_IMAGES[14] },

                { id: "b1", name: "Liam Scott", role: "Ring Bearer", group: "Bearers", description: "Entrusted with carrying the rings that symbolize the couple's everlasting love, commitment, and devotion to one another.", image: TEMPLATE_1_IMAGES[20] },
                { id: "b2", name: "Noah Wright", role: "Bible Bearer", group: "Bearers", description: "Proudly carrying the Bible, representing faith, guidance, and the spiritual foundation of the couple's marriage.", image: TEMPLATE_1_IMAGES[21] },
                { id: "b3", name: "Ethan King", role: "Coin Bearer", group: "Bearers", description: "Honored to present the wedding coins, a meaningful symbol of prosperity, generosity, and shared blessings.", image: TEMPLATE_1_IMAGES[22] },

                { id: "fg1", name: "Mia Hall", role: "", group: "Flower Girls", description: "Bringing beauty and sweetness to the ceremony as she scatters petals along the aisle with grace and joy.", image: TEMPLATE_1_IMAGES[8] },
                { id: "fg2", name: "Isabella Lewis", role: "", group: "Flower Girls", description: "Adding charm and delight to the celebration, creating a magical atmosphere for the couple's special day.", image: TEMPLATE_1_IMAGES[9] },
                { id: "fg3", name: "Ava Young", role: "", group: "Flower Girls", description: "A joyful presence whose smile and enthusiasm help make the wedding ceremony even more memorable and heartwarming.", image: TEMPLATE_1_IMAGES[10] }
              ]
            }
          ]
        }
      ]
    },
    {
      id: "page-gifts",
      title: s.menuLabels?.gifts || "Registry",
      slug: "registry",
      enabled: s.giftsEnabled !== false,
      showInNav: true,
      isHome: false,
      customSections: [
        {
          id: "gifts-section",
          title: s.giftsTitle || "Gifts Registry",
          content: s.giftsContentTitle || "",
          image: s.giftsImage || "https://images.unsplash.com/photo-1521478706270-f2e33c203d95?q=80&w=1200&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D",
          imageSize: "medium",
          theme: "white",
          enabled: true,
          titleAlignment: "center",
          alignment: "center",
          blocks: [
            {
              id: "gifts-text",
              type: "paragraph",
              fontSize: "xl",
              alignment: "center",
              text: s.giftsText || "Your love, support, and presence on our special day mean the world to us. If you wish to bless us with a gift, we’ve thoughtfully prepared a registry to help us begin our new journey together as husband and wife. We are truly grateful for your kindness and generosity."
            }
          ]
        }
      ]
    },
    {
      id: "page-rsvp",
      title: s.menuLabels?.rsvp || "RSVP",
      slug: "rsvp",
      enabled: s.rsvpEnabled !== false,
      showInNav: true,
      isHome: false,
      customSections: [
        {
          id: "rsvp-section",
          title: s.rsvpPageTitle || "We’d Love Your Response",
          content: s.rsvpDescription || "",
          image: s.rsvpImage || "https://images.unsplash.com/photo-1469334031218-e382a71b716b?auto=format&fit=crop&q=80&w=800",
          imageSize: "medium",
          theme: "white",
          enabled: true,
          titleAlignment: "center",
          alignment: "center",
          blocks: [
            {
              id: "rsvp-form-block",
              type: "rsvpForm",
              title: "Be There as We Say I Do",
              description: s.rsvpDescription || "Please confirm your attendance",
              alignment: "center",
              enableRsvpQrCode: s.enableRsvpQrCode || false,
              rsvpQrCodeLink: s.rsvpQrCodeLink || "",
              rsvpDeadline: s.rsvpDeadline || ""
            }
          ]
        }
      ]
    }
  ];
}

export function Template1Landing({ settings, weddingId }: { settings: any, weddingId: string }) {
  const navigate = useNavigate();
  const [isMobile, setIsMobile] = React.useState(false);

  React.useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const sizeMap = {
    full: '100%',
    medium: '80%',
    half: '50%'
  };
  const bgSize = sizeMap[settings.heroImageSize as keyof typeof sizeMap] || '100%';

  return (
    <div className="h-screen w-full relative overflow-hidden flex items-center justify-center bg-[var(--bg-color)]">
      {/* Primary focused background image - Using contain to ensure the image is fully viewed and never cutted */}
      <div 
        className="absolute inset-0 z-0 select-none pointer-events-none transition-all duration-500"
        style={{
          backgroundImage: `url(${settings.heroImage})`,
          backgroundSize: 'contain',
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'center',
          width: bgSize,
          height: bgSize,
          margin: 'auto'
        }}
      />
      
      {/* Content Overlay */}
      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="relative z-10 text-center space-y-8 px-6 bg-[var(--bg-color)]/85 backdrop-blur-md py-8 md:py-12 border border-[var(--title-color)]/10 shadow-xl max-w-xl mx-auto"
      >
        <div className="space-y-4">
            {(settings.logoType === 'image' && settings.coupleLogo) ? (
              <img src={settings.coupleLogo} alt="Wedding Logo" className="max-h-32 mx-auto object-contain" />
            ) : (
              <h1 className="font-serif font-light text-2xl md:text-3xl text-[var(--title-color)] tracking-[0.15em] leading-tight max-w-5xl mx-auto whitespace-pre-line px-4 md:px-8">
                {settings.titleHeader || settings.coupleNames}
              </h1>
            )}
        </div>

        {(settings.enableViewInvitation !== false || (settings.enableDigitalInvitation && settings.digitalInvitationUrl)) && (
          <motion.div
             initial={{ opacity: 0, y: 30 }}
             animate={{ opacity: 1, y: 0 }}
             transition={{ delay: 0.8 }}
             className="flex flex-col sm:flex-row items-center justify-center gap-4"
          >
            {settings.enableViewInvitation !== false && (
              <Button 
                onClick={() => navigate(`/site/${weddingId}/story`)}
                className="w-full sm:w-auto bg-[var(--title-color)] hover:opacity-95 text-[var(--bg-color)] hover:bg-[var(--title-color)] rounded-none px-8 py-6 text-xs uppercase tracking-[0.2em] font-medium shadow-lg transition-all hover:translate-y-[-2px] border-none"
              >
                View Invitation
                <ArrowRight className="ml-3 w-4 h-4" />
              </Button>
            )}

            {settings.enableDigitalInvitation && settings.digitalInvitationUrl && (
              <Button 
                onClick={() => window.open(settings.digitalInvitationUrl, '_blank')}
                variant="outline"
                className="w-full sm:w-auto bg-transparent border-[var(--title-color)] text-[var(--title-color)] hover:bg-[var(--title-color)] hover:text-[var(--bg-color)] rounded-none px-8 py-6 text-xs uppercase tracking-[0.2em] font-medium transition-all hover:translate-y-[-2px] border"
              >
                Digital Invitation
                <ArrowRight className="ml-3 w-4 h-4 -rotate-45" />
              </Button>
            )}
          </motion.div>
        )}
      </motion.div>
    </div>
  );
}
