import { useState, useEffect } from 'react';
import { doc, getDoc, setDoc, onSnapshot, query, collection, where, limit, getDocs } from 'firebase/firestore';
import { db } from './firebase';
import { TEMPLATE_1_IMAGES, getTemplate1DefaultPages } from './templates/template1';

export interface WeddingPartyMember {
  id: string;
  name: string;
  role: string;
  group?: string;
  description: string;
  image: string;
}

export interface FAQ {
  id?: string;
  question: string;
  answer: string;
}

export interface SiteStyles {
  palette: string[];
  fontPack: {
    heading: string;
    body: string;
  };
  headingWeight?: 'light' | 'normal' | 'semibold';
  headingCase?: 'normal' | 'uppercase';
  typeScale?: 'compact' | 'balanced' | 'editorial';
  cornerStyle?: 'sharp' | 'soft' | 'rounded';
  buttonStyle?: 'solid' | 'outline';
}

export interface SectionTheme {
  id: string;
  name: string;
  bgIdx: number;
  accentIdx: number;
}

export const SECTION_THEMES: SectionTheme[] = [
  {
    id: 'white',
    name: 'LIGHT 1',
    bgIdx: 0,
    accentIdx: 2,
  },
  {
    id: 'light',
    name: 'LIGHT 2',
    bgIdx: 1,
    accentIdx: 2,
  },
  {
    id: 'bright',
    name: 'BRIGHT 1',
    bgIdx: 2,
    accentIdx: 1,
  },
  {
    id: 'accent',
    name: 'BRIGHT 2',
    bgIdx: 3,
    accentIdx: 2,
  },
  {
    id: 'black',
    name: 'DARK 1',
    bgIdx: 4,
    accentIdx: 2,
  },
];

export interface SiteSettings {
  id?: string;
  coupleNames: string;
  showInitials?: boolean;
  enableViewInvitation?: boolean;
  weddingDate: string;
  heroImage: string;
  heroImageSize?: 'full' | 'medium' | 'half';
  ourStory: string;
  churchName: string;
  churchAddress: string;
  churchTime: string;
  churchImage: string;
  churchMapUrl: string;
  venueName: string;
  venueAddress: string;
  venueTime: string;
  venueImage: string;
  venueMapUrl: string;
  isPublished: boolean;
  homeSubtitle: string;
  weddingPartyText: string;
  weddingParty: WeddingPartyMember[];
  partyTitle?: string;
  giftsText: string;
  giftsTitle?: string;
  giftsContentTitle?: string;
  sponsorsAttire: string;
  sponsorsAttireTitle?: string;
  sponsorsAttireImage?: string;
  guestsAttire: string;
  guestsAttireTitle?: string;
  guestsAttireImage?: string;
  partyImage: string;
  wearImage: string;
  wearTitle?: string;
  giftsImage: string;
  faqsImage: string;
  rsvpImage: string;
  storyHeroImage?: string;
  storyTitle?: string;
  storyHeader?: string;
  firstChapterImage?: string;
  proposedTitle?: string;
  proposedImage?: string;
  yesTitle?: string;
  sheSaidYesImage?: string;
  buddiesTitle?: string;
  buddiesImage?: string;
  buddiesGallery?: string[];
  whenAndWhereImage?: string;
  whenWhereTitle?: string;
  rsvpPageTitle?: string;
  ceremonyExtraTitle?: string;
  ceremonyExtraImage?: string;
  faqsTitle?: string;
  faqsContentTitle?: string;
  faqs: FAQ[];
  mediaLibrary?: string[];
  templateId?: string;
  slug?: string;
  titleHeader?: string;
  menuLabels?: {
    home?: string;
    story?: string;
    location?: string;
    party?: string;
    wear?: string;
    gifts?: string;
    faqs?: string;
    rsvp?: string;
  };
  rsvpDescription?: string;
  requireGuestListMatch: boolean;
  guestList: string;
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
  sponsorsAttireColors?: string;
  guestsAttireColors?: string;
  enableRsvpQrCode?: boolean;
  rsvpQrCodeLink?: string;
  useExternalRsvpIframe?: boolean;
  rsvpIframeUrl?: string;
  enableDigitalInvitation?: boolean;
  digitalInvitationUrl?: string; // keeping for backwards compatibility / pdf URL
  digitalInvitationUrls?: string[];
  logoType?: 'text' | 'image';
  homeCustomSections?: any[];
  storyCustomSections?: any[];
  storyEnabled?: boolean;
  buddiesEnabled?: boolean;
  homeEnabled?: boolean;
  ceremonyEnabled?: boolean;
  partyEnabled?: boolean;
  attireEnabled?: boolean;
  giftsEnabled?: boolean;
  faqsEnabled?: boolean;
  rsvpEnabled?: boolean;
  parallaxEnabled?: boolean;
  weddingPartyImageShape?: 'portrait' | 'square' | 'circle';
  navAlignment?: 'left' | 'center' | 'right';
  navActiveColor?: string;
  navActiveColorIndex?: number;
  navSticky?: boolean;
  singlePageMode?: boolean;
  singlePageDotNav?: boolean;
  buddiesCustomSections?: any[];
  parallaxCustomSections?: any[];
  ceremonyCustomSections?: any[];
  partyCustomSections?: any[];
  attireCustomSections?: any[];
  giftsCustomSections?: any[];
  faqsCustomSections?: any[];
  rsvpCustomSections?: any[];
  ownerId?: string;
  theme?: {
    palette?: string[];
    fonts?: {
      heading: string;
      body: string;
    };
  };
  siteStyles?: SiteStyles;
  customPages?: any[];
  backgroundMusicEnabled?: boolean;
  backgroundMusicUrl?: string;
  backgroundMusicTitle?: string;
  backgroundMusicAutoPlay?: boolean;
  backgroundMusicVolume?: number;
  floatingRsvpEnabled?: boolean;
  rsvpDeadline?: string;
  showCustomQr?: boolean;
  qrDestinationUrl?: string;
  plusOneLimit?: number;
  maintenanceModeEnabled?: boolean;
  maintenanceMessage?: string;
}

export const PALETTES = [
  { name: 'Classic Navy', colors: ['#FFFFFF', '#E0E0DB', '#253551', '#2A2829', '#000000'] },
  { name: 'Golden Sun', colors: ['#FFFFFF', '#F4F4F3', '#FFC700', '#383838', '#000000'] },
  { name: 'Rustic Red', colors: ['#F5F5F5', '#EAE6E1', '#A74D4A', '#818B7E', '#000000'] },
  { name: 'Neutral Taupe', colors: ['#FFFFFF', '#EEEDEB', '#E1CCBE', '#757263', '#000000'] },
  { name: 'Minimal Mono', colors: ['#FAFAFA', '#FFFFFF', '#DCDCDC', '#1C1C1C', '#000000'] },
  { name: 'Rose Red', colors: ['#FFFFFF', '#F8DFDB', '#FC221C', '#40140F', '#000000'] },
  { name: 'Blue Sky', colors: ['#FFFFFF', '#EAEAEE', '#8EB6DC', '#1470AF', '#000000'] },
  { name: 'Olive Grove', colors: ['#FEFFE9', '#FFFDC1', '#DFE777', '#B8BC7F', '#2E3105'] },
  { name: 'Terracotta Clay', colors: ['#FAF7F2', '#EFE6DC', '#C55221', '#4A3F38', '#1A1715'] },
  { name: 'Sage & Linen', colors: ['#FBFBF8', '#ECEFE9', '#6B826A', '#3E4A3D', '#1F261E'] },
  { name: 'Midnight Gold', colors: ['#FAF8F4', '#EAE5DA', '#B8913E', '#1E2430', '#12151C'] },
  { name: 'Dusty Mauve', colors: ['#FDF9F9', '#F0E4E6', '#9B6A74', '#4F3B40', '#231A1D'] },
];

export const FONT_PACKS = [
  { name: 'Brandon Grotesque', heading: 'Brandon Grotesque', body: 'Brandon Grotesque' },
  { name: 'Pacific Classic', heading: 'Brandon Grotesque', body: 'PT Serif' },
  { name: 'Pacific Editorial', heading: 'Brandon Grotesque', body: 'Source Serif 4' },
  { name: 'Default', heading: 'Inter', body: 'Inter' },
  { name: 'Classic Serif', heading: 'Playfair Display', body: 'Playfair Display' },
  { name: 'PT Serif', heading: 'PT Serif', body: 'PT Serif' },
  { name: 'Elegant Serif', heading: 'Crimson Pro', body: 'Crimson Pro' },
  { name: 'Technical', heading: 'JetBrains Mono', body: 'JetBrains Mono' },
  { name: 'Forum', heading: 'Forum', body: 'Forum' },
  { name: 'Editorial Modern', heading: 'Playfair Display', body: 'Plus Jakarta Sans' },
  { name: 'Fine Art', heading: 'Cormorant Garamond', body: 'DM Sans' },
  { name: 'Heritage', heading: 'Forum', body: 'Source Sans 3' },
  { name: 'Soft Romance', heading: 'Fraunces', body: 'Plus Jakarta Sans' },
  { name: 'Timeless Press', heading: 'Cinzel', body: 'Lora' },
];

export const DEFAULT_SETTINGS: SiteSettings = {
  coupleNames: "",
  showInitials: false,
  enableViewInvitation: true,
  weddingDate: "",
  heroImage: "",
  heroImageSize: "full",
  ourStory: "",
  churchName: "",
  churchAddress: "",
  churchTime: "",
  churchImage: "",
  churchMapUrl: "",
  venueName: "",
  venueAddress: "",
  venueTime: "",
  venueImage: "",
  venueMapUrl: "",
  isPublished: true,
  homeSubtitle: "",
  weddingPartyText: "",
  partyTitle: "",
  weddingParty: [],
  giftsText: "",
  giftsTitle: "",
  giftsContentTitle: "",
  sponsorsAttire: "",
  sponsorsAttireTitle: "Sponsors",
  guestsAttire: "",
  guestsAttireTitle: "Guests",
  partyImage: "",
  wearImage: "",
  wearTitle: "",
  giftsImage: "",
  faqsImage: "",
  rsvpImage: "",
  storyHeroImage: "",
  storyTitle: "",
  storyHeader: "",
  firstChapterImage: "",
  proposedTitle: "",
  proposedImage: "",
  yesTitle: "",
  sheSaidYesImage: "",
  buddiesTitle: "",
  buddiesImage: "",
  buddiesGallery: [],
  whenAndWhereImage: "",
  whenWhereTitle: "",
  rsvpPageTitle: "RSVP",
  ceremonyExtraTitle: "",
  ceremonyExtraImage: "",
  faqsTitle: "",
  faqsContentTitle: "",
  faqs: [],
  mediaLibrary: [],
  menuLabels: {
    home: "Home",
    story: "Story",
    location: "Location",
    party: "Party",
    wear: "Attire",
    gifts: "Gifts",
    faqs: "FAQs",
    rsvp: "RSVP"
  },
  templateId: "template-1",
  titleHeader: "",
  rsvpDescription: "",
  requireGuestListMatch: false,
  guestList: "",
  sponsorsAttireColors: "#E5E4E2:Champagne,#818589:Slate,#1A1110:Onyx",
  guestsAttireColors: "#F5F5DC:Beige,#704214:Sepia,#FDFCFB:Pearl",
  homeEnabled: true,
  storyEnabled: true,
  buddiesEnabled: true,
  ceremonyEnabled: true,
  partyEnabled: true,
  attireEnabled: true,
  giftsEnabled: true,
  faqsEnabled: true,
  rsvpEnabled: true,
  parallaxEnabled: true,
  navAlignment: "left",
  navActiveColor: "",
  navActiveColorIndex: 2,
  navSticky: true,
  singlePageMode: false,
  singlePageDotNav: true,
  enableRsvpQrCode: false,
  rsvpQrCodeLink: "",
  useExternalRsvpIframe: false,
  rsvpIframeUrl: "",
  enableDigitalInvitation: false,
  digitalInvitationUrl: "",
  digitalInvitationUrls: [],
  logoType: 'text',
  backgroundMusicEnabled: false,
  backgroundMusicUrl: "",
  backgroundMusicTitle: "",
  backgroundMusicAutoPlay: true,
  backgroundMusicVolume: 50,
  siteStyles: {
    palette: PALETTES[0].colors,
    fontPack: {
      heading: FONT_PACKS[0].heading,
      body: FONT_PACKS[0].body,
    }
  }
};

// SiteSettings and other exports remain...

let cachedSettings: { id: string; data: SiteSettings } | null = null;
let settingsCache: Record<string, SiteSettings> = {};
const settingsListeners = new Set<(id: string, updated: SiteSettings) => void>();

export function useSettings(explicitWeddingId?: string) {
  const detectWeddingId = () => {
    if (explicitWeddingId) return explicitWeddingId;
    
    const path = window.location.pathname;
    const siteMatch = path.match(/\/site\/(?:featured\/)?([^/]+)/);
    if (siteMatch) return siteMatch[1];

    const viewMatch = path.match(/\/v\/([^/]+)/);
    if (viewMatch) return viewMatch[1];
    
    const adminMatch = path.match(/\/admin\/([^/]+)/);
    if (adminMatch) return adminMatch[1];
    
    return 'main';
  };

  const weddingId = detectWeddingId();

  // Snappy initialization for template previews to avoid the LoadingFallback flash
  const isPreviewId = (id: string) => 
    id.startsWith('preview-') || 
    id.includes('sample') || 
    id.includes('template');

  const getPrecachedOrMock = () => {
    if (settingsCache[weddingId]) {
      const hasValidProps = settingsCache[weddingId].coupleNames || (settingsCache[weddingId].customPages && settingsCache[weddingId].customPages.length > 0);
      if (hasValidProps) return settingsCache[weddingId];
    }
    
    // Attempt synchronous recovery from localStorage to instantly eliminate font or layout flicker on load/refresh
    try {
      const saved = localStorage.getItem(`saved_settings_${weddingId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        const hasActivePages = Array.isArray(parsed?.customPages) && parsed.customPages.some((p: any) => !p?.deletedAt && p?.enabled !== false);
        if (parsed && typeof parsed === 'object' && (hasActivePages || parsed.templateId === 'custom')) {
          settingsCache[weddingId] = parsed as SiteSettings;
          return parsed as SiteSettings;
        }
      }
    } catch (e) {
      // ignore JSON parse/disabled storage failures
    }

    if (isPreviewId(weddingId)) {
        const tidInput = weddingId.replace('preview-', '');
        
        const isTemplate1 = tidInput === 'template-1' || weddingId === 'preview-template-1';
        const mock: any = {
          ...DEFAULT_SETTINGS,
          id: weddingId,
          templateId: isTemplate1 ? 'template-1' : tidInput,
          coupleNames: isTemplate1 ? 'John & Lucy' : (tidInput === 'custom' ? 'Custom Canvas' : "Essential Modern Demo"),
          heroImage: isTemplate1 ? 'https://images.unsplash.com/photo-1511285560929-80b456fea0bc?q=80&w=1200&auto=format&fit=crop' : '',
          isPublished: true,
          slug: weddingId,
          siteStyles: isTemplate1 ? {
            palette: ['#FFFFFF', '#EEEDEB', '#E1CCBE', '#757263', '#000000'],
            fontPack: { heading: 'Forum', body: 'Forum' }
          } : DEFAULT_SETTINGS.siteStyles,
        };

      if (mock.templateId === 'custom') {
        mock.customPages = [];
      } else if (!Array.isArray(mock.customPages) || mock.customPages.filter((p: any) => !p?.deletedAt && p?.enabled !== false).length === 0) {
        mock.customPages = getTemplate1DefaultPages(mock);
      }
      
      return mock as SiteSettings;
    }
    return { ...DEFAULT_SETTINGS, id: weddingId, customPages: getTemplate1DefaultPages(DEFAULT_SETTINGS) };
  };

  const initialSettings = getPrecachedOrMock();
  const [settings, setSettings] = useState<SiteSettings>(initialSettings);
  const [resolvedId, setResolvedId] = useState<string>(settingsCache[weddingId]?.id || weddingId);
  
  // Decide initial loading state: if it's a preview or we have cached data, we are not "strictly" loading
  const isCached = !!(settingsCache[weddingId] && (settingsCache[weddingId].coupleNames || (settingsCache[weddingId].customPages && settingsCache[weddingId].customPages.length > 0)));
  const [loading, setLoading] = useState(!isCached && !isPreviewId(weddingId));
  const [isInitialLoading, setIsInitialLoading] = useState(!isCached && !isPreviewId(weddingId));

  useEffect(() => {
    const handleUpdate = (id: string, updated: SiteSettings) => {
      if (id === weddingId) {
        setSettings(updated);
      }
    };
    settingsListeners.add(handleUpdate);
    return () => {
      settingsListeners.delete(handleUpdate);
    };
  }, [weddingId]);

  useEffect(() => {
    let active = true;
    let unsubscribe: () => void = () => {};

    const loadSettings = async () => {
      // Direct cache return to avoid blocking database queries on page navigation transitions
      const hasValidCache = settingsCache[weddingId] && (settingsCache[weddingId].coupleNames || (settingsCache[weddingId].customPages && settingsCache[weddingId].customPages.length > 0));
      if (hasValidCache) {
        if (active) {
          setSettings(settingsCache[weddingId]);
          if (settingsCache[weddingId].id) {
            setResolvedId(settingsCache[weddingId].id);
          }
          setIsInitialLoading(false);
          setLoading(false);
        }
      }

      // Mock data for template previews - only if not in firestore
      if (isPreviewId(weddingId)) {
        // Even if we have defaults, we check for overrides in firestore but don't block render
        const tid = weddingId.replace('preview-', '');
        const mockSettings = getPrecachedOrMock();
        
        // Optimistically set and only await if we suspect there is an override
        setSettings(mockSettings);
        setIsInitialLoading(false);

        try {
          console.log('[DEBUG] Fetching document for weddingId:', weddingId, 'tid:', tid);
          // First fetch settings for the exact weddingId (e.g. preview-template-1)
          let docRef = doc(db, 'settings', weddingId);
          let snap = await getDoc(docRef);

          if (!snap.exists()) {
            // Fall back to the real site (tid), if the preview- wrapper doc doesn't exist
            docRef = doc(db, 'settings', tid);
            snap = await getDoc(docRef);
            
            if (!snap.exists()) {
                console.log('[DEBUG] Not found by ID, trying slug:', tid);
                const q = query(collection(db, 'settings'), where('slug', '==', tid), limit(1));
                const slugSnap = await getDocs(q);
                if (!slugSnap.empty) {
                    docRef = doc(db, 'settings', slugSnap.docs[0].id);
                    snap = await getDoc(docRef);
                }
            }
          }
          
          if (active && snap.exists()) {
            const data = snap.data();
            const { id, ownerId, slug, isPublished, createdAt, updatedAt, ...rest } = data;
            
            const updatedMock: any = { 
              ...mockSettings, 
              ...rest,
              // Still override the ID so it thinks it's the preview site
              id: weddingId, 
              slug: weddingId,
              isPublished: true, // Force preview mode published
              templateId: rest.templateId ?? mockSettings.templateId,
              siteStyles: {
                ...mockSettings.siteStyles,
                ...(rest.siteStyles || {})
              }
            };

            const activePages = Array.isArray(updatedMock.customPages)
              ? updatedMock.customPages.filter((p: any) => !p?.deletedAt && p?.enabled !== false)
              : [];
            if (activePages.length === 0 && updatedMock.templateId !== 'custom') {
              updatedMock.customPages = getTemplate1DefaultPages(updatedMock);
            }
            
            // Save to localStorage as well to prevent font/layout flicker on next loads
            try {
              localStorage.setItem(`saved_settings_${weddingId}`, JSON.stringify(updatedMock));
            } catch (e) {}

            setSettings(updatedMock as SiteSettings);
            settingsCache[weddingId] = updatedMock as SiteSettings;
          }
        } catch (err) {
          // ignore error, we already have mock settings
        }
        return;
      }

      const isCached = !!(settingsCache[weddingId] && (settingsCache[weddingId].coupleNames || (settingsCache[weddingId].customPages && settingsCache[weddingId].customPages.length > 0)));
      if (!isCached) {
        setIsInitialLoading(true);
      }

      const isPreview = weddingId.startsWith('preview-');
      const targetId = isPreview ? weddingId.replace('preview-', '') : weddingId;
      const docRef = doc(db, 'settings', targetId);
      let initialSnap: any = { exists: () => false };
      try {
        initialSnap = await getDoc(docRef);
      } catch (err) {
        console.warn("Error fetching initial snap for", weddingId, err);
        if (!active) return;
        
        if (weddingId.startsWith('preview-')) {
          const tid = weddingId.replace('preview-', '');
          console.log('[DEBUG] Error fetching initial snap, using preview mock for tid:', tid);
          const templateId = tid === 'template-1' || weddingId === 'preview-template-1' ? 'template-1' : tid;
          const isTemplate1 = templateId === 'template-1';
          const mockSettings = {
            ...DEFAULT_SETTINGS,
            coupleNames: isTemplate1 ? 'John & Lucy' : (tid === 'custom' ? 'Custom Canvas' : "Essential Modern Demo"),
            heroImage: isTemplate1 ? 'https://images.unsplash.com/photo-1511285560929-80b456fea0bc?q=80&w=1200&auto=format&fit=crop' : '',
            templateId,
            isPublished: true,
            slug: weddingId,
            siteStyles: isTemplate1 ? {
              palette: ['#FFFFFF', '#EEEDEB', '#E1CCBE', '#757263', '#000000'],
              fontPack: { heading: 'Forum', body: 'Forum' }
            } : DEFAULT_SETTINGS.siteStyles,
          } as any;
          if ((!mockSettings.customPages || mockSettings.customPages.filter((p: any) => !p.deletedAt).length === 0) && templateId !== 'custom') {
            mockSettings.customPages = getTemplate1DefaultPages(mockSettings);
          } else if (templateId === 'custom') {
            mockSettings.customPages = [];
          }
          setSettings(mockSettings as SiteSettings);
          settingsCache[weddingId] = mockSettings;
        } else {
          setSettings(DEFAULT_SETTINGS);
        }
        
        setIsInitialLoading(false);
        setLoading(false);
        return;
      }
      if (!active) return;
      
      let targetDocRef = docRef;
      let actualWeddingId = weddingId;

      if (!initialSnap.exists()) {
        try {
          const q = query(collection(db, 'settings'), where('slug', '==', weddingId), limit(1));
          const slugSnap = await getDocs(q);
          if (!active) return;
          if (!slugSnap.empty) {
            targetDocRef = doc(db, 'settings', slugSnap.docs[0].id);
            actualWeddingId = slugSnap.docs[0].id;
          }
        } catch (err) {
          console.warn("Error checking slug", err);
        }
      }
      
      setResolvedId(actualWeddingId);

      let latestSettingsData: any = null;
      let latestGuestListData: string = "";

      const updateCombinedState = () => {
        if (!active) return;
        let finalSettings = DEFAULT_SETTINGS;
        if (latestSettingsData) {
          const combined = {
            ...DEFAULT_SETTINGS,
            ...latestSettingsData,
            id: actualWeddingId,
            guestList: latestGuestListData || latestSettingsData.guestList || "",
            templateId: latestSettingsData.templateId ?? DEFAULT_SETTINGS.templateId,
            siteStyles: {
              ...DEFAULT_SETTINGS.siteStyles,
              ...(latestSettingsData.siteStyles || {})
            }
          } as any;

          if ((!combined.customPages || combined.customPages.filter((p: any) => !p.deletedAt).length === 0) && combined.templateId !== 'custom') {
            combined.customPages = getTemplate1DefaultPages(combined);
          }
          finalSettings = combined as SiteSettings;
        }
        
        const updatedWithId = { ...finalSettings, id: actualWeddingId } as SiteSettings;
        
        if (latestSettingsData) {
          settingsCache[weddingId] = updatedWithId;
          
          try {
            localStorage.setItem(`saved_settings_${weddingId}`, JSON.stringify(updatedWithId));
          } catch (e) {}
        }

        setSettings(updatedWithId);
        settingsListeners.forEach(listener => listener(weddingId, updatedWithId));
        setLoading(false);
        setIsInitialLoading(false);
      };

      const unsubSettings = onSnapshot(targetDocRef, (docSnap) => {
        if (!active) return;
        if (docSnap.exists()) {
          latestSettingsData = docSnap.data();
        } else {
          latestSettingsData = null;
        }
        updateCombinedState();
      }, (error) => {
        if (!active) return;
        console.error("Error fetching settings:", error);
        
        if (weddingId.startsWith('preview-')) {
          const tid = weddingId.replace('preview-', '');
          const templateId = tid === 'template-1' || weddingId === 'preview-template-1' ? 'template-1' : tid;
          const isTemplate1 = templateId === 'template-1';
          const mockSettings = {
            ...DEFAULT_SETTINGS,
            coupleNames: isTemplate1 ? 'John & Lucy' : (tid === 'custom' ? 'Custom Canvas' : "Essential Modern Demo"),
            heroImage: isTemplate1 ? 'https://images.unsplash.com/photo-1511285560929-80b456fea0bc?q=80&w=1200&auto=format&fit=crop' : '',
            templateId,
            isPublished: true,
            slug: weddingId,
            siteStyles: isTemplate1 ? {
              palette: ['#FFFFFF', '#EEEDEB', '#E1CCBE', '#757263', '#000000'],
              fontPack: { heading: 'Forum', body: 'Forum' }
            } : DEFAULT_SETTINGS.siteStyles,
          } as any;
          if ((!mockSettings.customPages || mockSettings.customPages.filter((p: any) => !p.deletedAt).length === 0) && templateId !== 'custom') {
            mockSettings.customPages = getTemplate1DefaultPages(mockSettings);
          } else if (templateId === 'custom') {
            mockSettings.customPages = [];
          }
          latestSettingsData = mockSettings;
          updateCombinedState();
        } else {
          setSettings(DEFAULT_SETTINGS);
          setLoading(false);
          setIsInitialLoading(false);
        }
      });

      const unsubGuests = onSnapshot(doc(db, 'settings', `guests_${actualWeddingId}`), (guestsSnap) => {
        if (!active) return;
        if (guestsSnap.exists()) {
          latestGuestListData = guestsSnap.data().content || "";
        } else {
          latestGuestListData = "";
        }
        updateCombinedState();
      }, (error) => {
        console.warn("Error fetching guest list real-time snapshot:", error);
      });

      unsubscribe = () => {
        unsubSettings();
        unsubGuests();
      };
    };

    loadSettings();

    return () => {
      active = false;
      unsubscribe();
    };
  }, [weddingId]);

  const updateSettings = async (newSettings: Partial<SiteSettings>) => {
    const docRef = doc(db, 'settings', weddingId);
    const updated = {
      ...settings,
      ...newSettings,
      siteStyles: {
        ...(settings.siteStyles || {}),
        ...(newSettings.siteStyles || {})
      }
    } as SiteSettings;
    settingsCache[weddingId] = updated; // Optimistic update
    try {
      localStorage.setItem(`saved_settings_${weddingId}`, JSON.stringify(updated));
    } catch (e) {}
    setSettings(updated);
    settingsListeners.forEach(listener => listener(weddingId, updated));
    await setDoc(docRef, updated, { merge: true });
  };

  const updateSettingsInMemory = (newSettings: Partial<SiteSettings>) => {
    const prev = settingsCache[weddingId] || settings;
    const updated = {
      ...prev,
      ...newSettings,
      siteStyles: {
        ...(prev.siteStyles || {}),
        ...(newSettings.siteStyles || {})
      }
    } as SiteSettings;
    settingsCache[weddingId] = updated;
    try {
      localStorage.setItem(`saved_settings_${weddingId}`, JSON.stringify(updated));
    } catch (e) {}
    setSettings(updated);
    settingsListeners.forEach(listener => listener(weddingId, updated));
  };

  return { settings, updateSettings, updateSettingsInMemory, loading, isInitialLoading, resolvedId };
}
