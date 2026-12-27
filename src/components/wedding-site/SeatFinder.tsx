import React, { useState, useEffect, useMemo } from 'react';
import { 
  collection, 
  doc, 
  getDoc,
  onSnapshot,
  query,
  writeBatch,
  where,
  QuerySnapshot,
  DocumentData,
  serverTimestamp
} from 'firebase/firestore';
import { useParams } from 'react-router-dom';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import { useSettings } from '@/lib/settings';
import { resolveSiteTheme, mixHex } from '@/lib/siteTheme';
import { 
  CheckCircle2, 
  Check,
  XCircle, 
  Loader2, 
  Crown, 
  Users2, 
  X, 
  TimerOff,
  AlertTriangle
} from 'lucide-react';

interface Reservation {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  table?: string;
  category?: string;
  indicator?: string;
  companions?: string[];
  docId: string;
  isPresent: boolean;
  isVIP: boolean;
  groupId: string;
  rsvpStatus?: string;
  tags?: string[];
  size?: number;
  time?: number;
  note?: string;
}

// Security Utility: Sanitize search inputs
const sanitize = (str: string): string => {
  if (typeof str !== 'string') return '';
  return str.replace(/<[^>]*>?/gm, '').trim();
};

const normalizeName = (name: string): string => {
  if (typeof name !== 'string') return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    // Strip prefixes: Ma., Ma, Mr., Mrs., Ms., Dr.
    .replace(/^(?:ma\.|ma|mr\.|mrs\.|ms\.|dr\.)\s+/i, '')
    // Strip suffixes: jr, sr, ii, iii, iv, v, vi, vii, viii, ix, x
    .replace(/(?:[\s,.]+)(?:jr|sr|ii|iii|iv|v|vi|vii|viii|ix|x)\.?$/i, '')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const MAIN_TAGS = [
  "Bride's Colleague", "Bride's Friend", "Bride's Immediate Family", "Bride's Relatives",
  "Groom's Colleague", "Groom's Friend", "Groom's Immediate Family", "Groom's Relatives"
];

// Helper to format table key nicely for display
const formatTableNo = (tableNo: string) => {
  if (!tableNo) return "";
  if (tableNo.startsWith("vip_")) {
    return tableNo.substring(4);
  }
  if (tableNo.startsWith("reg_")) {
    return tableNo.substring(4);
  }
  return tableNo;
};

const formatGuestLastFirst = (guest: { firstName?: string; lastName?: string; name?: string } | null): string => {
  if (!guest) return '';
  const first = guest.firstName ? guest.firstName.trim() : '';
  const last = guest.lastName ? guest.lastName.trim() : '';
  if (first && last) {
    return `${last.toUpperCase()}, ${first.toUpperCase()}`;
  }
  if (guest.name) {
    if (guest.name.includes(',')) {
      return guest.name.toUpperCase();
    }
    const parts = guest.name.split(' ').filter(Boolean);
    if (parts.length >= 2) {
      const l = parts[parts.length - 1];
      const f = parts.slice(0, parts.length - 1).join(' ');
      return `${l.toUpperCase()}, ${f.toUpperCase()}`;
    }
    return guest.name.toUpperCase();
  }
  return '';
};

const levenshtein = (a: string, b: string): number => {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
};

const extractGuestNameParts = (guest: Reservation) => {
  let guestFirst = normalizeName(guest.firstName || '');
  let guestLast = normalizeName(guest.lastName || '');

  // Fallback if firstName/lastName is missing from DB
  if (!guestFirst && !guestLast && guest.name) {
    if (guest.name.includes(',')) {
      const commaParts = guest.name.split(',');
      guestLast = normalizeName(commaParts[0] || '');
      guestFirst = normalizeName(commaParts.slice(1).join(' ') || '');
    } else {
      const nameParts = normalizeName(guest.name).split(' ').filter(Boolean);
      if (nameParts.length >= 2) {
        guestFirst = nameParts.slice(0, nameParts.length - 1).join(' ');
        guestLast = nameParts[nameParts.length - 1];
      } else if (nameParts.length === 1) {
        guestFirst = nameParts[0];
      }
    }
  }

  const firstWords = guestFirst.split(' ').filter(Boolean);
  const lastWords = guestLast.split(' ').filter(Boolean);
  return { guestFirst, guestLast, firstWords, lastWords };
};

const matchWord = (word: string, token: string, minPrefixLen: number): number => {
  if (!word || !token) return 0;
  if (word === token) return 100;
  if (word.startsWith(token) && token.length >= Math.min(minPrefixLen, word.length)) {
    return 70 + Math.round((token.length / word.length) * 20);
  }
  // Allow 1-character spelling/silent-letter tolerance (e.g. "Joanne" -> "Jhoanne")
  if (word.length >= 5 && token.length >= 5 && word[0] === token[0] && levenshtein(word, token) <= 1) {
    return 55;
  }
  return 0;
};

// Score guest against search query according to combination rules
const scoreGuestMatch = (
  searchQuery: string,
  guest: Reservation
): { score: number; type: 'primary' | 'secondary' } | null => {
  const normSearch = normalizeName(searchQuery);
  if (!normSearch) return null;
  const tokens = normSearch.split(' ').filter(Boolean);
  if (tokens.length < 2) return null; // Do not match if only a single name fragment is entered

  const { guestFirst, guestLast, firstWords, lastWords } = extractGuestNameParts(guest);
  if (firstWords.length === 0 || lastWords.length === 0) return null;

  const normFirstLast = normalizeName(`${guestFirst} ${guestLast}`);
  const normLastFirst = normalizeName(`${guestLast} ${guestFirst}`);
  const guestStoredName = normalizeName(guest.name || '');

  // Exact full name match
  if (normSearch === normFirstLast || normSearch === normLastFirst || normSearch === guestStoredName) {
    return { score: 1000, type: 'primary' };
  }

  const firstJoined = firstWords.join('');
  const lastJoined = lastWords.join('');

  const scoreAgainstFirst = (token: string, minPrefix: number): number => {
    let best = 0;
    for (const w of firstWords) {
      best = Math.max(best, matchWord(w, token, minPrefix));
    }
    if (firstWords.length > 1) {
      best = Math.max(best, matchWord(firstJoined, token, Math.max(3, minPrefix)));
    }
    return best;
  };

  const scoreAgainstLast = (token: string, minPrefix: number): number => {
    let best = 0;
    for (const w of lastWords) {
      best = Math.max(best, matchWord(w, token, minPrefix));
    }
    if (lastWords.length > 1) {
      best = Math.max(best, matchWord(lastJoined, token, Math.max(3, minPrefix)));
    }
    return best;
  };

  // Primary match: requires matching both a first-name and a last-name portion
  let bestPrimaryScore = 0;
  const allWords = [...firstWords, ...lastWords];

  for (let i = 0; i < tokens.length; i++) {
    for (let j = 0; j < tokens.length; j++) {
      if (i === j) continue;
      const tFirst = tokens[i];
      const tLast = tokens[j];

      const lastExactOrFull = lastWords.some(w => w === tLast) || lastJoined === tLast;
      const firstExactOrFull = firstWords.some(w => w === tFirst) || firstJoined === tFirst;

      // Both first name and last name partial matches require at least 3 letters
      // (e.g. "Edmark Lac" or "Lacaba EDM")
      const firstMinPrefix = 3;
      const lastMinPrefix = 3;

      const fScore = scoreAgainstFirst(tFirst, firstMinPrefix);
      const lScore = scoreAgainstLast(tLast, lastMinPrefix);

      if (fScore > 0 && lScore > 0) {
        const remainingValid = tokens.every((tk, idx) => {
          if (idx === i || idx === j) return true;
          return allWords.some(w => matchWord(w, tk, 1) > 0);
        });
        if (remainingValid) {
          const total = fScore + lScore + (firstExactOrFull ? 20 : 0) + (lastExactOrFull ? 20 : 0);
          if (total > bestPrimaryScore) {
            bestPrimaryScore = total;
          }
        }
      }
    }
  }

  if (bestPrimaryScore > 0) {
    return { score: bestPrimaryScore, type: 'primary' };
  }

  // Secondary match: distinct multi-word combination across the full name
  // (e.g. "Joanne Can" -> "LACABA, JHOANNE CANONOY") when it uniquely identifies one guest
  if (allWords.length >= 2 && tokens.length >= 2) {
    const usedWordIndices = new Set<number>();
    let totalSecScore = 0;
    let allMatched = true;

    for (const tk of tokens) {
      if (tk.length < 3 && !allWords.some(w => w === tk)) {
        allMatched = false;
        break;
      }
      let bestWordIdx = -1;
      let bestWordScore = 0;
      for (let wIdx = 0; wIdx < allWords.length; wIdx++) {
        if (usedWordIndices.has(wIdx)) continue;
        const s = matchWord(allWords[wIdx], tk, 3);
        if (s > bestWordScore) {
          bestWordScore = s;
          bestWordIdx = wIdx;
        }
      }
      if (bestWordIdx === -1) {
        allMatched = false;
        break;
      }
      usedWordIndices.add(bestWordIdx);
      totalSecScore += bestWordScore;
    }

    if (allMatched && usedWordIndices.size >= 2) {
      return { score: totalSecScore, type: 'secondary' };
    }
  }

  return null;
};

const findBestGuestMatch = (searchQuery: string, guests: Reservation[]): Reservation | null => {
  const primaryMatches: { guest: Reservation; score: number }[] = [];
  const secondaryMatches: { guest: Reservation; score: number }[] = [];

  for (const guest of guests) {
    const res = scoreGuestMatch(searchQuery, guest);
    if (!res) continue;
    if (res.type === 'primary') {
      primaryMatches.push({ guest, score: res.score });
    } else {
      secondaryMatches.push({ guest, score: res.score });
    }
  }

  if (primaryMatches.length > 0) {
    primaryMatches.sort((a, b) => b.score - a.score);
    return primaryMatches[0].guest;
  }

  if (secondaryMatches.length === 1) {
    return secondaryMatches[0].guest;
  }

  return null;
};

const NO_MATCH_MESSAGE =
  "We couldn't find a matching guest. Please check the spelling of your name and try again.";

const hasCompleteSearchPattern = (searchQuery: string): boolean => {
  const normSearch = normalizeName(searchQuery);
  if (!normSearch) return false;
  const tokens = normSearch.split(' ').filter(Boolean);
  if (tokens.length < 2) return false;
  return tokens[tokens.length - 1].length >= 3;
};

export function SeatFinder() {
  const { weddingId } = useParams();
  const eid = weddingId || null;
  const { settings, loading: settingsLoading } = useSettings(eid);
  const siteTheme = useMemo(() => resolveSiteTheme(settings), [settings]);

  const [fullName, setFullName] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<Reservation | null>(null);
  const [isAlreadyPresent, setIsAlreadyPresent] = useState(false);
  const [error, setError] = useState<string>('');
  const [showResult, setShowResult] = useState(false);
  const [isConfigLoading, setIsConfigLoading] = useState(true);
  const [isPortalLoaded, setIsPortalLoaded] = useState(false);
  const [timedAccessCode, setTimedAccessCode] = useState<any>(null);
  const [eventOwnerRole, setEventOwnerRole] = useState<'basic' | 'standard' | 'professional' | 'superadmin' | 'client' | null>(null);
  const [ownerValidUntil, setOwnerValidUntil] = useState<any>(null);
  const [ownerCreatedAt, setOwnerCreatedAt] = useState<any>(null);
  const [rawGuests, setRawGuests] = useState<Reservation[]>([]);
  const [eventExists, setEventExists] = useState(true);
  const [matchedGuest, setMatchedGuest] = useState<any | null>(null);
  const [groupMembers, setGroupMembers] = useState<any[]>([]);
  const [selectedGuestIds, setSelectedGuestIds] = useState<string[]>([]);

  const [portalConfig, setPortalConfig] = useState({
    welcome: 'Welcome',
    showWelcome: true,
    instruction: 'Please enter your name as it appears on your invitation.',
    showInstruction: true,
    title: 'Event Title',
    showTitle: true,
    date: 'Date TBD',
    showDate: true,
    location: 'Location TBD',
    showLocation: true,
    startDate: '',
    startTime: '00:00',
    endDate: '',
    endTime: '23:59',
    manualOverride: false,
    allowUnlistedRsvp: false,
    isQrOpen: true,
    branding: {
      primaryColor: '#141414',
      accentColor: '#ff3b30',
      fontFamily: 'Inter',
      darkMode: false,
      borderRadius: 'lg'
    }
  });

  useEffect(() => {
    document.title = "Invitado - Event Guest";
    if (!eid) {
      setEventExists(false);
      setIsConfigLoading(false);
      return;
    }

    // Subscribe to RSVPs for the current weddingId
    const unsubscribeReservations = onSnapshot(
      query(collection(db, 'rsvps'), where('weddingId', '==', eid)), 
      (snapshot: QuerySnapshot<DocumentData>) => {
        const guests = snapshot.docs.map(doc => {
          const data = doc.data();
          const companionsCount = data.companions ? data.companions.length : 0;
          return {
            name: data.name as string,
            firstName: data.firstName as string,
            lastName: data.lastName as string,
            table: (data.tableNo || data.placement || data.table || '') as string,
            category: (data.category || data.group || '') as string,
            indicator: data.indicator as string,
            companions: data.companions as string[],
            docId: doc.id,
            isPresent: !!data.isCheckIn,
            isVIP: !!data.isVip,
            groupId: (data.group || data.groupId || '') as string,
            rsvpStatus: (data.rsvpStatus || data.attendance) as string,
            tags: data.tags as string[] || [],
            size: 1 + companionsCount,
            time: data.createdAt?.seconds || 0,
            note: data.note as string
          } as Reservation;
        });
        setRawGuests(guests.filter(g => g.rsvpStatus !== 'no'));
      }, 
      (err) => handleFirestoreError(err, OperationType.LIST, `rsvps`)
    );

    const checkTimedAccess = async () => {
      const params = new URLSearchParams(window.location.search);
      const st = params.get('st'); 
      const et = params.get('et'); 

      if (st && et) {
        setTimedAccessCode({
          startDate: st.split('T')[0],
          startTime: st.split('T')[1],
          endDate: et.split('T')[0],
          endTime: et.split('T')[1]
        });
      }
    };

    let unsubscribeOwner: any = null;

    const unsubscribeConfig = onSnapshot(doc(db, 'settings', eid), async (snapshot) => {
      if (!snapshot.exists()) {
        setEventExists(false);
        setIsConfigLoading(false);
        return;
      }
      
      setEventExists(true);
      const data = snapshot.data();
      const ownerId = data?.ownerId;

      if (ownerId) {
        try {
          if (unsubscribeOwner) unsubscribeOwner();
          unsubscribeOwner = onSnapshot(doc(db, 'users', ownerId), (ownerDoc) => {
            if (ownerDoc.exists()) {
              const data = ownerDoc.data() as any;
              setEventOwnerRole(data.role);
              setOwnerValidUntil(data.validUntil);
              setOwnerCreatedAt(data.createdAt);
            }
          }, (err) => {
            console.warn("Owner profile read skipped:", err?.code || err?.message);
          });
        } catch (e) {
          console.error("Owner lookup error:", e);
        }
      }

      setIsConfigLoading(false);
    }, (err) => {
      setIsConfigLoading(false);
      handleFirestoreError(err, OperationType.GET, `settings/${eid}`);
    });

    const unsubscribePortal = onSnapshot(doc(db, 'settings', eid, 'settings', 'portal'), (portalSnap) => {
      if (portalSnap.exists()) {
        const pData = portalSnap.data() as any;
        setPortalConfig({
          welcome: sanitize(pData.welcome || 'Welcome'),
          showWelcome: pData.showWelcome !== undefined ? pData.showWelcome : true,
          instruction: sanitize(pData.instruction || 'Please enter your name as it appears on your invitation.'),
          showInstruction: pData.showInstruction !== undefined ? pData.showInstruction : true,
          title: sanitize(pData.title || settings?.coupleNames || 'Our Wedding'),
          showTitle: pData.showTitle !== undefined ? pData.showTitle : true,
          date: sanitize(pData.date || settings?.weddingDate || 'Date TBD'),
          showDate: pData.showDate !== undefined ? pData.showDate : true,
          location: sanitize(pData.location || settings?.venueName || 'Location TBD'),
          showLocation: pData.showLocation !== undefined ? pData.showLocation : true,
          startDate: pData.startDate || '',
          startTime: pData.startTime || '00:00',
          endDate: pData.endDate || '',
          endTime: pData.endTime || '23:59',
          manualOverride: pData.manualOverride !== undefined ? pData.manualOverride : false,
          allowUnlistedRsvp: pData.allowUnlistedRsvp !== undefined ? pData.allowUnlistedRsvp : false,
          isQrOpen: pData.isQrOpen !== undefined ? pData.isQrOpen : true,
          branding: pData.branding || {
            primaryColor: '#141414',
            accentColor: '#ff3b30',
            fontFamily: 'Inter',
            darkMode: false,
            borderRadius: 'lg'
          }
        });
        setIsPortalLoaded(true);
      } else {
        setIsPortalLoaded(true);
      }
    }, (err) => {
      console.warn("Portal sub-settings read skipped:", err?.code || err?.message);
      setIsPortalLoaded(true);
    });

    checkTimedAccess();
    return () => {
      unsubscribeReservations();
      unsubscribeConfig();
      unsubscribePortal();
      if (unsubscribeOwner) unsubscribeOwner();
    };
  }, [eid, window.location.search, settings?.coupleNames, settings?.weddingDate, settings?.venueName]);

  useEffect(() => {
    const checkSession = async () => {
      const checkedInGuestId = sessionStorage.getItem(`fys_checked_in_${eid}`);
      if (checkedInGuestId && eid) {
        setIsProcessing(true);
        try {
          const docRef = doc(db, 'rsvps', checkedInGuestId);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            const data = docSnap.data();
            const companionsCount = data.companions ? data.companions.length : 0;
            const mapped: Reservation = {
              id: docSnap.id,
              docId: docSnap.id,
              name: data.name as string,
              firstName: data.firstName as string,
              lastName: data.lastName as string,
              table: (data.tableNo || data.placement || data.table || '') as string,
              category: (data.category || data.group || '') as string,
              indicator: data.indicator as string,
              companions: data.companions as string[],
              isPresent: !!data.isCheckIn,
              isVIP: !!data.isVip,
              groupId: (data.group || data.groupId || '') as string,
              rsvpStatus: (data.rsvpStatus || data.attendance) as string,
              tags: data.tags as string[] || [],
              size: 1 + companionsCount,
              time: data.createdAt?.seconds || 0,
              note: data.note as string
            };
            setResult(mapped);
            setIsAlreadyPresent(true);
            setShowResult(true);
          } else {
            sessionStorage.removeItem(`fys_checked_in_${eid}`);
          }
        } catch (err) {
          console.error("Session restore error:", err);
          sessionStorage.removeItem(`fys_checked_in_${eid}`);
        } finally {
          setIsProcessing(false);
        }
      }
    };

    if (eid) {
      checkSession();
    }
  }, [eid]);

  const reset = React.useCallback(() => {
    if (eid) {
      sessionStorage.removeItem(`fys_checked_in_${eid}`);
    }
    setFullName('');
    setResult(null);
    setError('');
    setShowResult(false);
    setIsAlreadyPresent(false);
    setMatchedGuest(null);
    setGroupMembers([]);
    setSelectedGuestIds([]);
  }, [eid]);

  useEffect(() => {
    if (!eid || !result?.id) return;

    const unsubscribeGuest = onSnapshot(doc(db, 'rsvps', result.id), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as any;
        if (!data.isCheckIn && (isAlreadyPresent || result.isPresent)) {
          sessionStorage.removeItem(`fys_checked_in_${eid}`);
          reset();
        }
      }
    });

    return () => unsubscribeGuest();
  }, [eid, result?.id, isAlreadyPresent, result?.isPresent, reset]);

  const displayName = useMemo(() => {
    return formatGuestLastFirst(result);
  }, [result]);

  const displayTableNo = useMemo(() => {
    if (!result?.table) return '—';
    let t = result.table;
    if (t.startsWith('vip_')) {
      return t.substring(4);
    }
    if (t.startsWith('reg_')) {
      return t.substring(4);
    }
    return t;
  }, [result]);

  const isVip = useMemo(() => {
    return !!(result?.isVIP || result?.table?.startsWith('vip_'));
  }, [result]);

  const isMatchedVip = useMemo(() => {
    return !!(matchedGuest?.isVIP || matchedGuest?.table?.startsWith('vip_'));
  }, [matchedGuest]);

  const accessStatus = useMemo(() => {
    if (isConfigLoading || !isPortalLoaded || !eventExists) return { allowed: true };
    const now = new Date();
    if (portalConfig.manualOverride) return { allowed: true };

    if (eventOwnerRole !== 'superadmin') {
      if (!ownerValidUntil) {
        const created = ownerCreatedAt?.seconds ? ownerCreatedAt.seconds * 1000 : null;
        if (created) {
          const sixMonths = 6 * 30 * 24 * 60 * 60 * 1000;
          if (now.getTime() > (created + sixMonths)) {
            return { allowed: false, reason: 'owner_expired' };
          }
        }
      } else {
        const expirationTime = ownerValidUntil.seconds * 1000;
        if (now.getTime() > expirationTime) {
          return { allowed: false, reason: 'owner_expired' };
        }
      }
    }

    if (!portalConfig.isQrOpen) return { allowed: false, reason: 'manual_close' };

    if (portalConfig.date && portalConfig.date !== 'Date TBD') {
        const eventDate = new Date(portalConfig.date);
        if (!isNaN(eventDate.getTime())) {
            const expirationDate = new Date(eventDate);
            expirationDate.setDate(expirationDate.getDate() + 7);
            expirationDate.setHours(23, 59, 59, 999);
            
            if (now > expirationDate) return { allowed: false, reason: 'expired' };
        }
    }

    if (timedAccessCode) {
      const start = new Date(`${timedAccessCode.startDate}T${timedAccessCode.startTime || '00:00'}`);
      const end = new Date(`${timedAccessCode.endDate}T${timedAccessCode.endTime || '23:59'}`);
      if (now >= start && now <= end) return { allowed: true };
      return { allowed: false, reason: 'window_closed' };
    }
    
    if (!portalConfig.startDate || !portalConfig.endDate) return { allowed: true }; 

    const startTime = new Date(`${portalConfig.startDate}T${portalConfig.startTime || '00:00'}`);
    const endTime = new Date(`${portalConfig.endDate}T${portalConfig.endTime || '23:59'}`);

    if (now >= startTime && now <= endTime) return { allowed: true };
    return { allowed: false, reason: 'window_closed' };
  }, [portalConfig, isConfigLoading, isPortalLoaded, timedAccessCode, eventExists, eventOwnerRole, ownerValidUntil, ownerCreatedAt]);

  const applyMatchResult = React.useCallback((match: Reservation | null, guestsList: Reservation[]) => {
    setMatchedGuest(match);
    if (match) {
      if (match.groupId) {
        const members = guestsList.filter(g => g.groupId === match.groupId);
        setGroupMembers(members);
        setSelectedGuestIds(members.filter(m => !m.isPresent).map(m => m.docId));
      } else {
        setGroupMembers([]);
        setSelectedGuestIds(match.isPresent ? [] : [match.docId]);
      }
    } else {
      setGroupMembers([]);
      setSelectedGuestIds([]);
    }
  }, []);

  useEffect(() => {
    if (!fullName.trim()) return;
    const match = findBestGuestMatch(fullName, rawGuests);
    if ((match?.docId || null) !== (matchedGuest?.docId || null)) {
      applyMatchResult(match, rawGuests);
    }
  }, [rawGuests, fullName, matchedGuest?.docId, applyMatchResult]);

  const handleFullNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setFullName(val);

    if (error) setError('');

    if (val.trim()) {
      const match = findBestGuestMatch(val, rawGuests);
      applyMatchResult(match, rawGuests);
    } else {
      applyMatchResult(null, rawGuests);
    }
  };

  const [lastSearchTime, setLastSearchTime] = useState(0);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    if (now - lastSearchTime < 1000) {
      setError("Please wait a moment before searching again.");
      return;
    }
    setLastSearchTime(now);
    performCheckIn();
  };

  const performCheckIn = async (overrideName?: string) => {
    if (!accessStatus.allowed || !eid) return;

    const cleanName = sanitize(overrideName || fullName);
    
    if (!cleanName) {
      return;
    }

    setIsProcessing(true);
    setError('');

    try {
      const match = findBestGuestMatch(cleanName, rawGuests);

      if (!match) {
        applyMatchResult(null, rawGuests);
        if (hasCompleteSearchPattern(cleanName)) {
          setError(NO_MATCH_MESSAGE);
        }
        setIsProcessing(false);
        return;
      }
      
      if (match) {
        const guestsToCheckIn = selectedGuestIds.length > 0 
          ? rawGuests.filter(g => selectedGuestIds.includes(g.docId))
          : [match];

        if (guestsToCheckIn.length === 0) {
          setError("Please select at least one guest to check in.");
          setIsProcessing(false);
          return;
        }

        const allPresent = guestsToCheckIn.every(g => g.isPresent);
        if (allPresent) {
           const guestData = { ...guestsToCheckIn[0], id: guestsToCheckIn[0].docId };
           setResult(guestData as any);
           setIsAlreadyPresent(true);
           sessionStorage.setItem(`fys_checked_in_${eid}`, guestData.id);
           setShowResult(true);
           setIsProcessing(false);
           return;
        }

        const batch = writeBatch(db);
        const now = serverTimestamp();
        
        guestsToCheckIn.forEach(guest => {
          if (!guest.isPresent) {
            const ref = doc(db, 'rsvps', guest.docId);
            batch.update(ref, {
              isCheckIn: true,
              checkInTime: now,
              eventStatus: 'Present'
            });
          }
        });

        await batch.commit();
        
        const mainGuest = guestsToCheckIn.find(g => g.docId === (match?.docId || '')) || guestsToCheckIn[0];
        const guestData = { ...mainGuest, id: mainGuest.docId, isPresent: true };
        setResult(guestData as any);
        sessionStorage.setItem(`fys_checked_in_${eid}`, guestData.id);
        setShowResult(true);
        setIsProcessing(false);
        return;
      }
    } catch (err) {
      console.error("Critical portal error:", err);
      setError('Infrastructure error. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const brandingStyles = useMemo(() => {
    const b = portalConfig.branding;
    if (!b) return null;
    
    return (
      <style>
        {`
          @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&family=Playfair+Display:wght@400;700;900&family=JetBrains+Mono:wght@400;700&family=Great+Vibes&family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400&display=swap');
          
          :root {
            --color-brand-deep: ${b.primaryColor};
            --color-brand-vibrant: ${b.accentColor};
            --font-display: Arial, Helvetica, sans-serif;
            --font-sans: Arial, Helvetica, sans-serif;
            --font-script: 'Great Vibes', cursive;
            --font-serif: 'Cormorant Garamond', serif;
          }

          /* ── Global reset ── */
          *, *::before, *::after { box-sizing: border-box; }

          html {
            height: 100%;
            height: -webkit-fill-available;
          }
          body {
            height: 100%;
            margin: 0;
            overflow: hidden;
          }

          /*
           * portal-root  — fixed full-viewport shell, no scroll
           * portal-container — horizontal centering on wide screens
           * portal-card — the glass panel (edge-to-edge on mobile, floating on tablet+)
           * portal-card-inner — accent bar + scrollable column
           * portal-scrollable — THE scrollable region that eats all remaining space
           *   padding lives HERE so it applies everywhere, not on child divs
           */

          .portal-root {
            position: fixed;
            inset: 0;
            width: 100%;
            height: 100dvh;          /* dynamic vh — shrinks when browser chrome appears */
            overflow: hidden;
            display: flex;
            flex-direction: column;
            font-family: 'Plus Jakarta Sans', 'DM Sans', Arial, Helvetica, sans-serif;
            ${b.darkMode ? 'background-color: #0c0c0c; color: #ffffff;' : `background-color: ${siteTheme.pageBg}; color: #18181b;`}
          }

          .portal-container {
            flex: 1;
            min-height: 0;
            width: 100%;
            display: flex;
            flex-direction: column;
            align-items: center;    /* Centered on all screens */
            justify-content: center; /* Centered on all screens */
            padding: 16px;          /* Added padding for mobile floating look */
            overflow: hidden;
          }

          /* Mobile: card = floating card */
          .portal-card {
            flex: unset;            /* Don't fill full height */
            min-height: 0;
            width: 100%;
            max-width: 480px;
            display: flex;
            flex-direction: column;
            overflow: hidden;
            border-radius: 1.5rem;
            box-shadow: 0 12px 40px rgba(0, 0, 0, 0.06), 0 2px 8px rgba(0, 0, 0, 0.03);
          }

          .glass-panel {
            background: ${siteTheme.cardBg};
            border: 1px solid ${siteTheme.borderSubtle};
          }

          /* Mobile (< 640px) full screen overrides */
          @media (max-width: 639px) {
            .portal-container {
              padding: 16px !important;
              justify-content: center !important;
              align-items: center !important;
            }
            .portal-card {
              flex: unset !important;
              height: auto !important;
              max-height: calc(100dvh - 32px) !important;
              width: 100% !important;
              max-width: 460px !important;
              border-radius: 1.5rem !important;
              box-shadow: 0 16px 48px rgba(0,0,0,0.12), 0 4px 12px rgba(0,0,0,0.05) !important;
            }
            .portal-scrollable {
              padding: 24px 20px !important;
              height: auto !important;
            }
          }

          /* Tablet 640px+: centred floating card */
          @media (min-width: 640px) {
            .portal-container {
              padding: 20px 16px;
            }
            .portal-card {
              max-height: calc(100dvh - 40px);
            }
          }

          @media (min-width: 1024px) {
            .portal-container { padding: 28px; }
            .portal-card { max-width: 520px; max-height: calc(100dvh - 56px); }
          }

          .portal-card-inner {
            flex: 1;
            min-height: 0;
            display: flex;
            flex-direction: column;
            overflow: hidden;
          }

          /* ── THE SCROLLABLE ──
             Fills all remaining vertical space.
             All padding is declared here — child content needs no extra px/pt classes. */
          .portal-scrollable {
            flex: 1;
            min-height: 0;
            width: 100%;
            overflow-y: auto;
            overflow-x: hidden;
            -webkit-overflow-scrolling: touch;
            overscroll-behavior-y: contain;
            /* Side & top padding */
            padding: 24px;

          }

          @media (min-width: 640px) {
            .portal-scrollable {
              padding: 36px;
            }
          }

          /* Bottom nav height token */
          :root { --nav-h: 76px; }

          /* Scrollbar */
          .portal-scrollable::-webkit-scrollbar { width: 3px; }
          .portal-scrollable::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.08); border-radius: 2px; }

          .font-script { font-family: var(--font-script) !important; }
          .font-serif { font-family: var(--font-serif) !important; }
          
          ${b.darkMode ? `
            .glass-panel { 
              background: rgba(30, 30, 30, 0.8) !important; 
              border-color: rgba(255, 255, 255, 0.1) !important;
              backdrop-filter: blur(12px);
            }
            .text-zinc-900 { color: #ffffff !important; }
            .text-zinc-600 { color: #a1a1aa !important; }
            .text-zinc-500 { color: #71717a !important; }
            .text-zinc-400 { color: #52525b !important; }
            .bg-white { background-color: #1c1c1c !important; }
            .bg-zinc-50 { background-color: #18181b !important; }
            .bg-stone-50 { background-color: #1c1c1c !important; }
            .bg-stone-100 { background-color: #27272a !important; }
            .border-zinc-200 { border-color: #27272a !important; }
            .border-zinc-50 { border-color: #18181b !important; }
            input, textarea { color: #ffffff !important; }
            .placeholder\\:text-zinc-300::placeholder { color: #3f3f46 !important; }
          ` : ''}

          /* Fluid typography: clamp between mobile and desktop sizes */
          .text-fluid-hero {
            font-size: clamp(1.75rem, 5vw, 2.5rem);
          }
          .text-fluid-table {
            font-size: clamp(4rem, 16vw, 7rem);
          }
          .text-fluid-name {
            font-size: clamp(1.25rem, 4vw, 2rem);
          }

          /* Scrollbar styling */
          .portal-scrollable::-webkit-scrollbar { width: 4px; }
          .portal-scrollable::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.1); border-radius: 2px; }
        `}
      </style>
    );
  }, [portalConfig.branding, siteTheme]);

  if (settingsLoading || isConfigLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <Loader2 size={40} className="animate-spin text-zinc-300" />
      </div>
    );
  }

  if (!eid || !eventExists) {
    return (
      <div className="portal-container flex items-center justify-center p-4">
        {brandingStyles}
        <div className="text-center p-12 glass-panel rounded-[2rem] max-w-md mx-auto">
          <AlertTriangle className="mx-auto text-red-500 mb-6" size={48} />
          <h2 className="text-2xl font-display font-bold text-zinc-900 mb-4">Instance Not Found</h2>
          <p className="text-zinc-600 text-sm mb-8">Please scan a valid event QR code or follow an official guest link.</p>
          <button className="cursor-pointer text-xs font-bold text-zinc-400 hover:text-zinc-900 uppercase tracking-wider transition-all" onClick={() => window.location.reload()}>Client Login</button>
        </div>
      </div>
    );
  }

  if (!accessStatus.allowed) {
    const isExpired = accessStatus.reason === 'expired';
    const isManualClose = accessStatus.reason === 'manual_close';
    const isEventDeadlinePassed = accessStatus.reason === 'event_deadline_passed';
    const isOwnerExpired = accessStatus.reason === 'owner_expired';
    return (
      <div className="portal-container flex flex-col items-center justify-center p-4">
        {brandingStyles}
        <div className="flex flex-col items-center max-w-lg mx-auto w-full px-2 animate-in fade-in zoom-in-95 duration-500">
          <div className="w-full glass-panel p-10 sm:p-16 rounded-[2rem] space-y-8 text-center relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1.5 bg-brand-vibrant opacity-80"></div>
            <div className="inline-flex items-center justify-center p-6 bg-zinc-50 text-brand-vibrant rounded-2xl shadow-inner mb-4">
              <TimerOff size={48} strokeWidth={1.5} />
            </div>
            <div className="space-y-4">
              <h1 className="text-2xl sm:text-3xl font-display font-bold text-zinc-900 leading-tight">
                {isExpired ? "This Event Has Ended." : 
                 isManualClose ? "Event is currently closed." : 
                 isEventDeadlinePassed ? "Access Window Closed" : 
                 isOwnerExpired ? "Portal Expired" :
                 "Access Window Closed"}
              </h1>
              <p className="text-zinc-600 text-sm sm:text-base font-medium max-w-xs mx-auto">
                {isExpired ? "Access to this event is no longer available." : 
                 isManualClose ? "The organizer has temporarily closed the Event portal." : 
                 isEventDeadlinePassed ? "This Event portal is no longer active. The deadline has passed, and access is closed. For further assistance, please contact the couple directly." :
                 isOwnerExpired ? "This event portal has expired. Access is no longer available." :
                 "Access to the seating portal is restricted to a specific time window."}
              </p>
            </div>
            <div className="pt-10">
              <button className="cursor-pointer text-xs font-bold text-zinc-300 hover:text-[var(--color-brand-deep)] uppercase tracking-wider transition-all" onClick={() => window.location.reload()}>Client Login</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {brandingStyles}

      {/* Root wrapper: full viewport, no overflow */}
      <div className="portal-root">
        <div className="portal-container">
          <div className="portal-card glass-panel">
            <div className="portal-card-inner relative">
              <div
                className="w-full h-1.5 shrink-0"
                style={{ backgroundColor: siteTheme.accentBar }}
              />

              {/* Main scrollable area */}
              <div className="portal-scrollable relative">

                {/* ══════════ SEARCH / LANDING ══════════ */}
                {!showResult && (
                  <div className="space-y-6">
                    {/* Header */}
                    <div className="space-y-5 text-left">
                      <div
                        className="flex items-center justify-between pb-5 border-b"
                        style={{ borderColor: siteTheme.borderSubtle }}
                      >
                        <span
                          className="px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.16em] rounded-[4px] inline-block"
                          style={{
                            backgroundColor: siteTheme.primaryBg,
                            color: siteTheme.primaryText,
                          }}
                        >
                          Invitado
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        <h2 className="text-[2rem] sm:text-[2.25rem] font-extrabold text-zinc-900 tracking-tight leading-tight">
                          Take your seat
                        </h2>
                        <p className="text-[15px] leading-relaxed text-zinc-500 font-sans">
                          Enter your name to find your assigned table. You can check in yourself and your group members by selecting or unselecting them.
                        </p>
                      </div>
                    </div>

                    {/* Matched Guest Preview Card (shown above input when matched) */}
                    {matchedGuest && (
                      <div
                        className="px-5 py-6 rounded-2xl border space-y-4 animate-in fade-in slide-in-from-top-1 duration-200"
                        style={{
                          backgroundColor: siteTheme.softSurface,
                          borderColor: siteTheme.borderSubtle,
                        }}
                      >
                        <div className="text-center space-y-1">
                          {matchedGuest.isPresent && (
                            <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 bg-emerald-50 border border-emerald-200 rounded-full text-emerald-700 font-bold text-[10px] uppercase tracking-wider mb-1">
                              <CheckCircle2 size={11} className="text-emerald-600" /> Already Checked In
                            </div>
                          )}
                          <p className="text-lg sm:text-xl font-extrabold uppercase tracking-tight text-zinc-900 leading-snug">
                            {formatGuestLastFirst(matchedGuest)}
                          </p>
                          <div className="flex items-center justify-center gap-1.5 pt-0.5">
                            {isMatchedVip && (
                              <Crown size={12} className="text-amber-500 fill-amber-400/30" />
                            )}
                            <p
                              className="text-[11px] font-extrabold uppercase tracking-[0.18em]"
                              style={{ color: isMatchedVip ? '#d97706' : siteTheme.accentOnLight }}
                            >
                              {isMatchedVip ? 'VIP TABLE' : 'TABLE'}
                            </p>
                          </div>
                          <p
                            className="text-[2.75rem] sm:text-5xl font-black leading-none tracking-tight tabular-nums pt-0.5"
                            style={{ color: isMatchedVip ? '#d97706' : siteTheme.accentOnLight }}
                          >
                            {formatTableNo(matchedGuest.table) || '—'}
                          </p>
                        </div>

                        {matchedGuest.companions && matchedGuest.companions.length > 0 && !matchedGuest.groupId && (
                          <div className="bg-white p-3 rounded-lg border border-zinc-200 text-center">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                              Seated With
                            </p>
                            <div className="flex flex-wrap justify-center gap-1.5">
                              {matchedGuest.companions.map((c: string, i: number) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 bg-zinc-50 text-zinc-700 rounded text-[10px] font-semibold border border-zinc-200 uppercase"
                                >
                                  {sanitize(c)}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Group Members Section */}
                        {groupMembers.length > 1 && (
                          <div className="space-y-3 border-t border-zinc-200/80 pt-3.5 text-left">
                            <div className="flex items-center justify-between">
                              <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                                Party Members
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  const otherCheckable = groupMembers.filter(m => m.docId !== matchedGuest.docId && !m.isPresent);
                                  const otherSelected = selectedGuestIds.filter(id => id !== matchedGuest.docId);

                                  if (otherSelected.length === otherCheckable.length) {
                                    setSelectedGuestIds(matchedGuest.isPresent ? [] : [matchedGuest.docId]);
                                  } else {
                                    const allToSelect = [...otherCheckable.map(m => m.docId)];
                                    if (!matchedGuest.isPresent) allToSelect.push(matchedGuest.docId);
                                    setSelectedGuestIds(allToSelect);
                                  }
                                }}
                                className="cursor-pointer px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider border border-zinc-200 hover:border-zinc-300 bg-white text-zinc-600 rounded-md transition-colors"
                              >
                                {selectedGuestIds.filter(id => id !== matchedGuest.docId).length === groupMembers.filter(m => m.docId !== matchedGuest.docId && !m.isPresent).length
                                  ? 'Deselect All'
                                  : 'Select All'}
                              </button>
                            </div>

                            <div className="space-y-1.5">
                              {groupMembers.filter(m => m.docId !== matchedGuest.docId).map((member) => (
                                <div
                                  key={member.docId}
                                  className={`flex items-center gap-3 p-2.5 rounded-lg border transition-colors ${
                                    member.isPresent
                                      ? 'bg-zinc-50 border-zinc-200 opacity-70 cursor-default'
                                      : selectedGuestIds.includes(member.docId)
                                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950 cursor-pointer'
                                      : 'bg-white border-zinc-200 hover:border-zinc-300 cursor-pointer'
                                  }`}
                                  onClick={() => {
                                    if (member.isPresent) return;
                                    if (selectedGuestIds.includes(member.docId)) {
                                      setSelectedGuestIds(selectedGuestIds.filter(id => id !== member.docId));
                                    } else {
                                      setSelectedGuestIds([...selectedGuestIds, member.docId]);
                                    }
                                  }}
                                >
                                  <div
                                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                      selectedGuestIds.includes(member.docId)
                                        ? 'bg-emerald-600 border-emerald-600 text-white'
                                        : 'border-zinc-300 bg-white'
                                    }`}
                                  >
                                    {selectedGuestIds.includes(member.docId) && (
                                      <Check size={11} className="text-white" strokeWidth={3} />
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                                    <p
                                      className={`text-xs font-bold uppercase truncate ${
                                        member.isPresent ? 'text-emerald-700 line-through' : 'text-zinc-900'
                                      }`}
                                    >
                                      {formatGuestLastFirst(member)}
                                    </p>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {member.isVIP && (
                                        <Crown size={11} className="text-amber-500 fill-amber-400/30" />
                                      )}
                                      <span className="text-[10px] font-bold uppercase text-zinc-400 tabular-nums">
                                        {member.table ? `Table ${formatTableNo(member.table)}` : 'TBD'}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Form */}
                    <form onSubmit={handleSearch} className="space-y-5 text-left font-sans pt-1">
                      <div className="space-y-2">
                        <label className="block text-xs font-medium uppercase tracking-[0.14em] text-zinc-500">
                          Enter your full name
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            className="w-full px-0 py-3 bg-transparent border-0 border-b rounded-none outline-none transition-colors text-base sm:text-lg pr-8 font-medium text-zinc-900"
                            style={{
                              borderBottomColor: fullName.trim()
                                ? siteTheme.primaryBg
                                : siteTheme.borderSubtle,
                            }}
                            value={fullName}
                            onChange={handleFullNameChange}
                            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleSearch(e as any))}
                            autoFocus
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="words"
                            spellCheck={false}
                          />
                          {fullName && (
                            <button
                              type="button"
                              onClick={() => {
                                setFullName('');
                                setMatchedGuest(null);
                                setGroupMembers([]);
                                setSelectedGuestIds([]);
                                setError('');
                              }}
                              aria-label="Clear search"
                              className="cursor-pointer absolute right-0 top-1/2 -translate-y-1/2 p-2 text-zinc-400 hover:text-zinc-700 transition-colors bg-transparent border-none"
                            >
                              <X size={16} />
                            </button>
                          )}
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isProcessing || !rawGuests.length || !matchedGuest}
                        style={{
                          backgroundColor: !matchedGuest
                            ? mixHex(siteTheme.deep, '#ffffff', 0.45)
                            : siteTheme.primaryBg,
                          color: !matchedGuest ? '#ffffff' : siteTheme.primaryText,
                        }}
                        className={`w-full py-4 px-5 rounded-[2px] font-bold uppercase tracking-[0.18em] text-xs transition-all flex items-center justify-center gap-2 ${
                          !matchedGuest
                            ? 'cursor-not-allowed opacity-85'
                            : 'hover:opacity-90 cursor-pointer'
                        }`}
                      >
                        {isProcessing ? (
                          <Loader2 className="animate-spin" size={16} />
                        ) : matchedGuest ? (
                          selectedGuestIds.length > 0 ? (
                            selectedGuestIds.length > 1
                              ? `Check In (${selectedGuestIds.length})`
                              : 'Check In'
                          ) : matchedGuest.isPresent ? (
                            'View Seating'
                          ) : (
                            'Check In'
                          )
                        ) : (
                          'Check In'
                        )}
                      </button>

                      {(error || (hasCompleteSearchPattern(fullName) && rawGuests.length > 0 && !matchedGuest)) && (
                        <div className="bg-red-50 text-red-600 p-4 rounded-xl text-xs flex items-start gap-2.5 border border-red-100">
                          <XCircle size={16} className="shrink-0 mt-0.5" />
                          <span className="font-medium leading-relaxed">
                            {error || NO_MATCH_MESSAGE}
                          </span>
                        </div>
                      )}
                    </form>
                  </div>
                )}

                {/* ══════════ VERIFIED CHECK-IN DISPLAY ══════════ */}
                {showResult && (
                  <div className="w-full font-sans animate-in fade-in zoom-in-95 duration-300 select-none">
                    {/* Inner Verified Card */}
                    <div className="bg-white border border-zinc-200/80 rounded-[1.75rem] px-6 py-10 sm:py-12 text-center shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
                      <div className="flex flex-col items-center justify-center space-y-6">
                        {/* Green Verified Circle Badge */}
                        <div className="w-20 h-20 rounded-full bg-[#ecfdf3] flex items-center justify-center mx-auto">
                          <CheckCircle2 size={38} strokeWidth={2.2} className="text-[#00a63e]" />
                        </div>

                        {/* Guest Info */}
                        <div className="space-y-2.5 px-2">
                          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-zinc-400">
                            Guest Verified
                          </p>
                          <h2 className="text-2xl sm:text-3xl font-extrabold uppercase tracking-tight text-zinc-900 leading-tight">
                            {displayName}
                          </h2>
                          {(result?.category || result?.groupId) && (
                            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-500 pt-0.5">
                              {result.category || result.groupId}
                            </p>
                          )}
                        </div>

                        {/* Subtle Center Divider */}
                        <div
                          className="w-12 h-px mx-auto"
                          style={{ backgroundColor: siteTheme.borderSubtle }}
                        />

                        {/* Designated Table */}
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-zinc-400">
                            Designated Table
                          </p>
                          <div className="flex items-center justify-center gap-1.5">
                            {isVip && (
                              <Crown size={14} className="text-amber-500 fill-amber-400/30" />
                            )}
                            <p
                              className="text-xs font-extrabold uppercase tracking-[0.2em]"
                              style={{ color: isVip ? '#d97706' : siteTheme.accentOnLight }}
                            >
                              {isVip ? 'VIP TABLE' : 'TABLE'}
                            </p>
                          </div>
                          <p
                            className="text-6xl sm:text-7xl font-black leading-none tracking-tight tabular-nums pt-1"
                            style={{ color: isVip ? '#d97706' : siteTheme.accentOnLight }}
                          >
                            {displayTableNo}
                          </p>
                        </div>

                        {/* Footer Celebration Message */}
                        <p className="text-sm italic text-zinc-400 pt-2">
                          Welcome to the celebration!
                        </p>
                      </div>
                    </div>

                    {/* Subtle reset trigger outside the inner card */}
                    <div className="pt-4 text-center">
                      <button
                        type="button"
                        onClick={reset}
                        className="text-[11px] font-medium text-zinc-400 hover:text-zinc-700 transition-colors cursor-pointer bg-transparent border-none px-3 py-1"
                      >
                        Search another guest
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {/* /portal-scrollable */}

            </div>
            {/* /portal-card-inner */}
          </div>
          {/* /portal-card */}
        </div>
        {/* /portal-container */}

      </div>
      {/* /portal-root */}
    </>
  );
}
