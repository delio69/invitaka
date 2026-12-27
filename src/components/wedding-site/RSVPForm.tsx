import React, { useState, useEffect, useRef } from "react";
import { collection, serverTimestamp, query, where, getDocs, doc, getDoc, setDoc, onSnapshot, deleteDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useParams, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { Check, X, Church, Calendar, MapPin, Clock, AlertCircle, Loader2, Plus, Trash2 } from "lucide-react";
import { useSettings } from "@/lib/settings";
import { resolveSiteTheme, getContrastText, getContrastRatio, mixHex } from "@/lib/siteTheme";

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: undefined, // Requires auth object from Firebase, but we just need to satisfy the structure
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface RSVPData {
  name: string;
  normalizedName: string;
  attendance: "yes" | "no";
  message?: string;
  weddingId: string;
  ownerId?: string;
}

export function RSVPForm({ rsvpDeadline: propRsvpDeadline }: { rsvpDeadline?: string } = {}) {
  const { weddingId } = useParams();
  const location = useLocation();
  const { settings, loading: settingsLoading, resolvedId } = useSettings(weddingId);
  const isPreview =
    !weddingId ||
    weddingId.startsWith("preview-") ||
    weddingId.includes("preview") ||
    weddingId.includes("sample") ||
    weddingId.includes("template") ||
    location.pathname.includes("/site/featured/");

  const ceremonyReceptionBlock = React.useMemo(() => {
    return settings?.customPages
      ?.flatMap((page: any) => page.customSections || [])
      ?.flatMap((section: any) => section.blocks || [])
      ?.find((block: any) => block.type === 'ceremonyReception');
  }, [settings?.customPages]);

  const rsvpFormBlock = React.useMemo(() => {
    return settings?.customPages
      ?.flatMap((page: any) => page.customSections || [])
      ?.flatMap((section: any) => section.blocks || [])
      ?.find((block: any) => block.type === 'rsvpForm');
  }, [settings?.customPages]);

  const effectiveRsvpDeadline =
    propRsvpDeadline !== undefined
      ? propRsvpDeadline
      : (rsvpFormBlock?.rsvpDeadline !== undefined ? rsvpFormBlock.rsvpDeadline : settings?.rsvpDeadline);

  // States
  const [searchName, setSearchName] = useState("");
  const [party, setParty] = useState<string[]>([]);
  const [plusOnes, setPlusOnes] = useState<Record<string, string[]>>({});
  const [votes, setVotes] = useState<Record<string, "yes" | "no" | "Not Response Yet">>({});
  const [originalVotes, setOriginalVotes] = useState<Record<string, "yes" | "no" | "Not Response Yet">>({});
  const [originalPlusOnes, setOriginalPlusOnes] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState("");
  const [originalMessage, setOriginalMessage] = useState("");
  const [showModal, setShowModal] = useState(false);
  const showModalRef = useRef(false);
  useEffect(() => { showModalRef.current = showModal; }, [showModal]);

  const [showErrorModal, setShowErrorModal] = useState(false);
  const [showMultipleMatchesModal, setShowMultipleMatchesModal] = useState(false);
  const [matchingGuests, setMatchingGuests] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [guestListContent, setGuestListContent] = useState<string>("");
  const [isUpdateFlow, setIsUpdateFlow] = useState(false);
  const [showAlreadySubmittedView, setShowAlreadySubmittedView] = useState(false);
  const [isPastDeadline, setIsPastDeadline] = useState(false);
  const [confirmedGuests, setConfirmedGuests] = useState<Record<string, boolean>>({});
  const [guestGroups, setGuestGroups] = useState<Record<string, string>>({});
  const [companionApprovals, setCompanionApprovals] = useState<Record<string, boolean | undefined>>({});

  const partyRef = useRef(party);
  const plusOnesRef = useRef<Record<string, string[]>>(plusOnes);
  const votesRef = useRef(votes);
  const originalVotesRef = useRef(originalVotes);
  const showAlreadySubmittedViewRef = useRef(showAlreadySubmittedView);

  useEffect(() => { partyRef.current = party; }, [party]);
  useEffect(() => { plusOnesRef.current = plusOnes; }, [plusOnes]);
  useEffect(() => { votesRef.current = votes; }, [votes]);
  useEffect(() => { originalVotesRef.current = originalVotes; }, [originalVotes]);
  useEffect(() => { showAlreadySubmittedViewRef.current = showAlreadySubmittedView; }, [showAlreadySubmittedView]);

  // Helper for partial two-way matching (First+Partial Last, or Last+Partial First) with at least 3 chars for partials, supporting multi-word and middle/compound names
  const matchPartialBothWays = (searchString: string, guestName: string): boolean => {
    const s = normalizeName(searchString);
    const g = normalizeName(guestName);

    if (!s || !g) return false;
    if (s === g) return true;

    const sWords = s.split(/\s+/).filter(Boolean);
    const gWords = g.split(/\s+/).filter(Boolean);

    // If guest name is a single word, require single word search that matches exactly or partially (>=3 chars)
    if (gWords.length === 1) {
      if (sWords.length !== 1) return false;
      const sw = sWords[0];
      const gw = gWords[0];
      return sw === gw || (sw.length >= 3 && gw.startsWith(sw)) || (gw.length >= 3 && sw.startsWith(gw));
    }

    // For multi-word guest names, require at least 2 words in the search to satisfy First + Last requirements
    if (sWords.length < 2) {
      return false;
    }

    // Bipartite matching helper using backtracking to find ANY valid assignment of search words to unique guest words
    const checkMatch = (sIdx: number, matchedIndices: Set<number>): boolean => {
      if (sIdx === sWords.length) {
        return true;
      }

      const sw = sWords[sIdx];

      for (let i = 0; i < gWords.length; i++) {
        if (matchedIndices.has(i)) continue;

        const gw = gWords[i];
        let isWordMatch = false;

        if (sw === gw) {
          isWordMatch = true;
        } else if (sw.length >= 3 && gw.startsWith(sw)) {
          isWordMatch = true;
        } else if (gw.length >= 3 && sw.startsWith(gw)) {
          isWordMatch = true;
        }

        if (isWordMatch) {
          matchedIndices.add(i);
          if (checkMatch(sIdx + 1, matchedIndices)) {
            return true;
          }
          matchedIndices.delete(i); // backtrack
        }
      }

      return false;
    };

    return checkMatch(0, new Set<number>());
  };

  // Helper to find exact matches for a name search
  const findMatchingGuests = async (searchText: string): Promise<string[]> => {
    if (isPreview) {
      return [searchText.trim()];
    }
    const normalizedSearch = normalizeName(searchText);
    if (!normalizedSearch) return [];

    const weddingIds = settings?.slug && settings.slug !== resolvedId
      ? [resolvedId, settings.slug]
      : [resolvedId];

    const rsvpQuery = query(
      collection(db, "rsvps"),
      where("weddingId", "in", weddingIds)
    );
    const rsvpSnapshot = await getDocs(rsvpQuery);

    const groupsMap: Record<string, string> = {};
    const confirmedMap: Record<string, boolean> = {};
    const rsvpNames = rsvpSnapshot.docs.map(doc => {
      const data = doc.data();
      const n = data.name || "";
      const grp = data.group || "";
      const attendance = data.attendance;
      if (n) {
        if (grp) {
          groupsMap[normalizeName(n)] = grp;
        }
        if (attendance === "yes" || attendance === "no") {
          confirmedMap[normalizeName(n)] = true;
        }
      }
      return n;
    });
    setGuestGroups(groupsMap);
    setConfirmedGuests(confirmedMap);

    const guestListStr = [settings?.guestList || "", rsvpNames.join('\n')].join('\n');
    const lines = guestListStr
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const matches: string[] = [];

    for (const line of lines) {
      const names = line
        .split(/[,&+]|\band\b/i)
        .map((n) => n.trim())
        .filter(Boolean);

      for (const name of names) {
        if (matchPartialBothWays(normalizedSearch, name)) {
          if (!matches.includes(name)) {
            matches.push(name);
          }
        }
      }
    }

    // Sort matches so that guests who are in the same group appear together
    matches.sort((a, b) => {
      const groupA = groupsMap[normalizeName(a)] || "";
      const groupB = groupsMap[normalizeName(b)] || "";
      if (groupA && !groupB) return -1;
      if (!groupA && groupB) return 1;
      if (groupA && groupB) {
        return groupA.localeCompare(groupB);
      }
      return a.localeCompare(b);
    });

    return matches;
  };

  // Live countdown timer to dynamic deadline date
  const [timeLeft, setTimeLeft] = useState({
    days: 9,
    hours: 10,
    minutes: 16,
    seconds: 57,
  });

  const loadGuestParty = async (guestName: string) => {
    setShowMultipleMatchesModal(false);
    setShowModal(true);
    setLoading(true);
    try {
      if (isPreview) {
        // Build mock party for robust preview testing (completely disconnected from live Firestore)
        const partyMembers = [guestName, "Companion Guest (Jane)"];
        const initialPlusOnes: Record<string, string[]> = {};
        partyMembers.forEach((m) => {
          initialPlusOnes[m] = [];
        });
        setParty(partyMembers);
        setPlusOnes(initialPlusOnes);
        setOriginalPlusOnes({ ...initialPlusOnes });
        setCompanionApprovals({});
        setMessage("");
        setOriginalMessage("");

        const initialVotes: Record<string, "yes" | "no" | "Not Response Yet"> = {};
        for (const m of partyMembers) {
          initialVotes[m] = "Not Response Yet";
        }
        setVotes(initialVotes);
        setOriginalVotes({ ...initialVotes });
        setSubmitted(false);
        setShowAlreadySubmittedView(false);
        setIsUpdateFlow(false);
        setShowModal(true);
        setLoading(false);
        return;
      }

      let partyMembers = await getPartyForName(guestName);
      // Ensure the guest who is searching/submitting is always on top (at index 0)
      const normalizedSubmitter = normalizeName(guestName);
      partyMembers = [...partyMembers].sort((a, b) => {
        const normA = normalizeName(a);
        const normB = normalizeName(b);
        if (normA === normalizedSubmitter) return -1;
        if (normB === normalizedSubmitter) return 1;
        return 0;
      });
      setParty(partyMembers);

      // Initialize an empty array for each party member in the new plusOnes record structure
      const newPlusOnesRecord: Record<string, string[]> = {};
      partyMembers.forEach(name => {
        newPlusOnesRecord[name] = [];
      });
      if (partyMembers.length === 0) {
        newPlusOnesRecord[guestName] = [];
      }

      // Fetch existing RSVP statuses for all party members
      const normalizedMembers = partyMembers.map((n) => normalizeName(n));
      const q = query(
        collection(db, "rsvps"),
        where("weddingId", "==", resolvedId),
        where("normalizedName", "in", normalizedMembers)
      );

      const snapshot = await getDocs(q);
      const initialVotes: Record<string, "yes" | "no" | "Not Response Yet"> = {};
      let sharedMessage = "";
      let previouslySubmitted = false;

      snapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        const normName = data.normalizedName;
        const matchedOrig = partyMembers.find((p) => normalizeName(p) === normName);
        if (matchedOrig && (data.attendance === "yes" || data.attendance === "no" || data.attendance === "Not Response Yet")) {
          initialVotes[matchedOrig] = data.attendance;
          previouslySubmitted = true;
        }
        if (data.message) {
          sharedMessage = data.message;
        }
      });

      // Default any un-RSVP'd members to "Not Response Yet" (not yet response)
      partyMembers.forEach((name) => {
        if (!initialVotes[name]) {
          initialVotes[name] = "Not Response Yet";
        }
      });

      // Also fetch any existing plus-ones companion RSVPs submitted previously for this main search guest or any guest in their party/group
      const primaryGuest = partyMembers[0] || guestName;
      const qPlus = query(
        collection(db, "rsvps"),
        where("weddingId", "==", resolvedId),
        where("companionOf", "in", partyMembers.length > 0 ? partyMembers : [guestName]),
        where("isPlusOne", "==", true)
      );
      const snapshotPlus = await getDocs(qPlus);
      const companionApprovalsMap: Record<string, boolean | undefined> = {};
      
      snapshotPlus.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.name) {
          // Identify who this companion is a companion of
          const owner = data.companionOf || primaryGuest;
          if (!newPlusOnesRecord[owner]) {
            newPlusOnesRecord[owner] = [];
          }
          newPlusOnesRecord[owner].push(data.name);
          companionApprovalsMap[data.name] = data.approved;
          if (data.attendance === "yes" || data.attendance === "no" || data.attendance === "Not Response Yet") {
            initialVotes[data.name] = data.attendance;
            previouslySubmitted = true;
          }
        }
      });

      setIsUpdateFlow(previouslySubmitted);
      setShowAlreadySubmittedView(previouslySubmitted);
      setPlusOnes(newPlusOnesRecord);

      const copyOfOriginal: Record<string, string[]> = {};
      Object.keys(newPlusOnesRecord).forEach(k => {
        copyOfOriginal[k] = [...newPlusOnesRecord[k]];
      });
      setOriginalPlusOnes(copyOfOriginal);

      setCompanionApprovals(companionApprovalsMap);
      setVotes(initialVotes);
      setOriginalVotes({ ...initialVotes });
      if (sharedMessage) {
        setMessage(sharedMessage);
        setOriginalMessage(sharedMessage);
      }
      setShowModal(true);
      setShowMultipleMatchesModal(false);
    } catch (err) {
      console.error(err);
      setError("An error occurred during verification. Please try again.");
      setShowModal(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Cutoff target is dynamic from RSVP Registry block's rsvpDeadline (or settings fallback) or defaulting to 2050-06-05
    const targetDateStr = effectiveRsvpDeadline || "2050-06-05";
    const parsedTarget = new Date(`${targetDateStr}T23:59:59`).getTime();
    // In Testing Mode (preview), RSVP must never be closed — if the configured date is in the past,
    // use a rolling 14-day testing countdown target so users can always test RSVP.
    const fallbackPreviewTarget = Date.now() + 14 * 24 * 60 * 60 * 1000;
    const target =
      isPreview && (isNaN(parsedTarget) || parsedTarget <= Date.now())
        ? fallbackPreviewTarget
        : parsedTarget;
    
    const updateTimer = () => {
      const now = new Date().getTime();
      const diff = target - now;
      if (diff <= 0) {
        if (isPreview) {
          setIsPastDeadline(false);
          setTimeLeft({ days: 14, hours: 0, minutes: 0, seconds: 0 });
          return;
        }
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 });
        setIsPastDeadline(true);
        return;
      }
      setIsPastDeadline(false);
      setTimeLeft({
        days: Math.floor(diff / (1000 * 60 * 60 * 24)),
        hours: Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
        minutes: Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)),
        seconds: Math.floor((diff % (1000 * 60)) / 1000),
      });
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [effectiveRsvpDeadline, isPreview]);

  // Real-time listener for RSVP updates (never subscribe to actual Firestore in testing/preview mode)
  useEffect(() => {
    if (!resolvedId || isPreview) return;

    const q = query(
      collection(db, "rsvps"),
      where("weddingId", "==", resolvedId)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const newCompanionApprovals: Record<string, boolean | undefined> = {};
        snapshot.docs.forEach((doc) => {
          const data = doc.data();
          const name = data.name;
          if (name && data.isPlusOne) {
            newCompanionApprovals[name] = data.approved;
          }
        });
        
        // Always sync companion approvals live immediately
        setCompanionApprovals(prev => ({ ...prev, ...newCompanionApprovals }));

        // Real-time synchronization of votes if the modal is open
        if (showModalRef.current) {
          const currentParty = partyRef.current;
          const currentPlusOnes = Object.values(plusOnesRef.current).flat();
          
          setVotes(prevVotes => {
            const nextVotes = { ...prevVotes };
            let updated = false;
            const isEditing = !showAlreadySubmittedViewRef.current;

            snapshot.docs.forEach((docSnap) => {
              const data = docSnap.data();
              const name = data.name;

              if (name && (currentParty.includes(name) || currentPlusOnes.includes(name))) {
                const dbVote = (data.attendance === "yes" || data.attendance === "no") ? data.attendance : "Not Response Yet";
                
                if (!isEditing) {
                  // In Already Submitted view, perfectly sync to database
                  if (nextVotes[name] !== dbVote) {
                    nextVotes[name] = dbVote;
                    updated = true;
                  }
                } else {
                  // In editing view, only sync if the user didn't modify this specific vote yet
                  const userHasModifiedThisVote = prevVotes[name] !== originalVotesRef.current[name];
                  if (!userHasModifiedThisVote) {
                    if (nextVotes[name] !== dbVote) {
                      nextVotes[name] = dbVote;
                      updated = true;
                    }
                  }
                }
              }
            });

            if (updated) {
              setOriginalVotes(prevOrig => {
                const nextOrig = { ...prevOrig };
                snapshot.docs.forEach((docSnap) => {
                  const data = docSnap.data();
                  const name = data.name;
                  if (name && (currentParty.includes(name) || currentPlusOnes.includes(name))) {
                    nextOrig[name] = (data.attendance === "yes" || data.attendance === "no") ? data.attendance : "Not Response Yet";
                  }
                });
                return nextOrig;
              });
              return nextVotes;
            }
            return prevVotes;
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "rsvps");
      }
    );

    return () => unsubscribe();
  }, [resolvedId, isPreview]);

  const normalizeName = (val: string) =>
    val.trim().toLowerCase().replace(/\s+/g, " ");
    
  // Robust normalization that removes all non-word characters
  const normalizeForMatch = (val: string) => val.toLowerCase().replace(/[^\w]/g, "");
    
  const flexibleNormalize = (val: string) => 
    normalizeName(val).replace(/[^\w\s]/g, "");

  // Parser to find a party based on guest list lines
  const getPartyForName = async (searchText: string): Promise<string[]> => {
    const normalizedSearch = normalizeName(searchText);
    if (!normalizedSearch) return [];

    const weddingIds = settings?.slug && settings.slug !== resolvedId 
      ? [resolvedId, settings.slug] 
      : [resolvedId];

    // Fetch all RSVPs for this wedding to build the guest list
    const rsvpQuery = query(
      collection(db, "rsvps"),
      where("weddingId", "in", weddingIds)
    );
    const rsvpSnapshot = await getDocs(rsvpQuery);
    const rsvpsData = rsvpSnapshot.docs.map(doc => doc.data());

    // Check if there is an RSVP document for this guest that has a group
    const matchingRsvpWithGroup = rsvpsData.find(r => {
      const dbName = r.name || "";
      const dbNorm = r.normalizedName || "";
      return (
        r.weddingId === resolvedId &&
        r.group &&
        r.group.trim() !== "" &&
        (normalizeName(dbName) === normalizedSearch || dbNorm === normalizedSearch)
      );
    });

    if (matchingRsvpWithGroup) {
      const targetGroup = matchingRsvpWithGroup.group;
      console.log(`RSVPForm: Found group "${targetGroup}" for guest "${searchText}"`);
      // Find all in the same group and return their names
      const groupMembers = rsvpsData
        .filter(r => r.weddingId === resolvedId && r.group === targetGroup)
        .map(r => r.name)
        .filter(Boolean);
        
      if (groupMembers.length > 0) {
        return groupMembers;
      }
    }

    const rsvpNames = rsvpSnapshot.docs.map(doc => doc.data().name).join('\n');
    const guestListStr = [settings?.guestList || "", rsvpNames].join('\n');
    const lines = guestListStr
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    console.log("RSVPForm: Searching for =", normalizedSearch);
    console.log("RSVPForm: Guest List Lines =", lines);

    for (const line of lines) {
      const names = line
        .split(/[,&+]|\band\b/i)
        .map((n) => n.trim())
        .filter(Boolean);

      for (const name of names) {
        if (matchPartialBothWays(normalizedSearch, name)) {
          return names;
        }
      }
    }

    if (settings?.requireGuestListMatch) {
      console.log("RSVPForm: No match found and guest list match is required.");
      return [];
    }

    console.log("RSVPForm: No match found, defaulting to single name.");
    return [searchText.trim()];
  };

  // Calculate change status for button enabling with clean trimmed companion arrays
  const getCleanPlusOnes = (record: Record<string, string[]>) => {
    const clean: Record<string, string[]> = {};
    Object.keys(record || {}).forEach(k => {
      clean[k] = (record[k] || []).map(p => (p || "").trim()).filter(Boolean);
    });
    return clean;
  };

  const cleanPlusOnes = getCleanPlusOnes(plusOnes);
  const cleanOriginalPlusOnes = getCleanPlusOnes(originalPlusOnes);
  const plusOnesChanged = JSON.stringify(cleanPlusOnes) !== JSON.stringify(cleanOriginalPlusOnes);

  // Filter out any of the originalVotes keys for companion guests that are no longer part of cleanPlusOnes
  // This ensures that when a companion is successfully removed in the UI, we don't hold a stale comparison in votes vs originalVotes
  const getRelevantVotes = (currentVotes: Record<string, string>, currentCompanions: Record<string, string[]>) => {
    const relevant: Record<string, string> = {};
    // Keep all primary party votes
    party.forEach(passenger => {
      if (currentVotes[passenger]) {
        relevant[passenger] = currentVotes[passenger];
      }
    });
    // Keep only companions currently listed
    const activeCompanions = Object.values(currentCompanions).flat();
    activeCompanions.forEach(companion => {
      if (currentVotes[companion]) {
        relevant[companion] = currentVotes[companion];
      }
    });
    return relevant;
  };

  const relevantVotes = getRelevantVotes(votes, cleanPlusOnes);
  const relevantOriginalVotes = getRelevantVotes(originalVotes, cleanOriginalPlusOnes);

  const hasChanges = JSON.stringify(relevantVotes) !== JSON.stringify(relevantOriginalVotes) || message !== originalMessage || plusOnesChanged;
  const allCurrentPlusOnes = Object.values(cleanPlusOnes).flat() as string[];
  
  // A response is incomplete if any of the primary guests don't have a vote or are "Not Response Yet"
  // OR if any of the currently listed companion guests (with valid, non-empty names) don't have a vote or are "Not Response Yet"
  const isResponseIncomplete = party.some(guest => !votes[guest] || votes[guest] === "Not Response Yet") || 
    allCurrentPlusOnes
      .filter(p => companionApprovals[p] !== false)
      .some(guest => !votes[guest] || votes[guest] === "Not Response Yet");

  const isSubmittable = !isResponseIncomplete && (isUpdateFlow ? hasChanges : true);

  console.log("RSVPForm State Debug:", {
    isUpdateFlow,
    cleanPlusOnes,
    cleanOriginalPlusOnes,
    plusOnesChanged,
    relevantVotes,
    relevantOriginalVotes,
    hasChanges,
    isResponseIncomplete,
    isSubmittable
  });

  // Theme dynamic colors styling derived from active Site Style settings
  const siteTheme = React.useMemo(() => resolveSiteTheme(settings), [settings]);
  const cornerStyle = settings?.siteStyles?.cornerStyle || "sharp";
  const siteRadius = cornerStyle === "rounded" ? "14px" : cornerStyle === "soft" ? "6px" : "0px";
  const innerRadius = cornerStyle === "rounded" ? "10px" : cornerStyle === "soft" ? "4px" : "0px";
  const isOutlineBtn = settings?.siteStyles?.buttonStyle === "outline";

  const themeColors = React.useMemo(() => {
    const cardBg = siteTheme.cardBg;
    const baseText = getContrastText(cardBg, siteTheme.ink, "#FFFFFF");
    const heading = getContrastRatio(siteTheme.ink, cardBg) >= 4.5 ? siteTheme.ink : baseText;
    const body = mixHex(heading, cardBg, 0.34);
    const muted = mixHex(heading, cardBg, 0.48);
    const subtleBorder = siteTheme.borderSubtle;
    const strongBorder = mixHex(subtleBorder, heading, 0.24);
    const softSurface = siteTheme.softSurface;
    const softSurfaceAlt = mixHex(cardBg, siteTheme.palette[1] || "#E0E0DB", 0.22);
    const primaryBg = siteTheme.primaryBg;
    const primaryText = siteTheme.primaryText;
    const accentText =
      getContrastRatio(siteTheme.accentOnLight, cardBg) >= 4.0
        ? siteTheme.accentOnLight
        : heading;
    const outlineText =
      getContrastRatio(primaryBg, cardBg) >= 4.0 ? primaryBg : heading;
    const backdrop = `${mixHex("#000000", siteTheme.ink, 0.2)}a8`;

    return {
      cardBg,
      heading,
      body,
      muted,
      subtleBorder,
      strongBorder,
      softSurface,
      softSurfaceAlt,
      primaryBg,
      primaryText,
      accentBar: siteTheme.accentBar,
      accentText,
      outlineText,
      backdrop,
      fontHeading: "var(--heading-font, Georgia, serif)",
      fontBody: "var(--body-font, system-ui, sans-serif)",
    };
  }, [siteTheme]);

  const getActiveStyle = (): React.CSSProperties => {
    return {
      backgroundColor: themeColors.primaryBg,
      color: themeColors.primaryText,
      borderColor: themeColors.primaryBg,
      borderRadius: innerRadius,
    };
  };

  const getInactiveStyle = (): React.CSSProperties => {
    return {
      backgroundColor: themeColors.cardBg,
      color: themeColors.body,
      borderColor: themeColors.subtleBorder,
      borderRadius: innerRadius,
    };
  };

  const getBadgeStyle = (): React.CSSProperties => {
    return {
      backgroundColor: themeColors.primaryBg,
      color: themeColors.primaryText,
      borderRadius: innerRadius,
    };
  };

  const getCustomButtonStyle = (): React.CSSProperties => {
    if (isOutlineBtn) {
      return {
        backgroundColor: "transparent",
        color: themeColors.outlineText,
        borderColor: themeColors.primaryBg,
        borderWidth: "1.5px",
        borderStyle: "solid",
        borderRadius: siteRadius,
      };
    }
    return {
      backgroundColor: themeColors.primaryBg,
      color: themeColors.primaryText,
      borderColor: themeColors.primaryBg,
      borderWidth: "1px",
      borderStyle: "solid",
      borderRadius: siteRadius,
    };
  };

  const getSecondaryButtonStyle = (): React.CSSProperties => {
    return {
      backgroundColor: "transparent",
      color: themeColors.body,
      borderColor: themeColors.strongBorder,
      borderWidth: "1px",
      borderStyle: "solid",
      borderRadius: siteRadius,
    };
  };

  const getErrorModalButtonStyle = (): React.CSSProperties => {
    return getCustomButtonStyle();
  };

  // Format dynamic RSVP deadline text
  const getDeadlineText = () => {
    if (!effectiveRsvpDeadline) return "";
    try {
      const d = new Date(effectiveRsvpDeadline);
      if (isNaN(d.getTime())) return "";
      if (isPreview && d.getTime() <= Date.now()) {
        const futureTestDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
        return futureTestDate.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
      }
      return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    } catch {
      return "";
    }
  };

  const formattedDeadline = getDeadlineText();

  // Execute name lookup and fetch existing RSVP votes
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = searchName.trim();
    if (!trimmed) {
      setError("Please enter your name.");
      return;
    }

    const parts = trimmed.split(/\s+/);
    const firstName = parts[0];
    const lastName = parts.length > 1 ? parts.slice(1).join(' ') : "";

    // Validation: 
    // 1. If only one part entered, it's not enough (needs at least two parts)
    // 2. If two or more parts:
    //    - Both parts combined must satisfy the rules.
    //    - We need at least one part to be long enough (>=3 chars) IF the other part exists.
    // Actually, the user says:
    // First name + atleast 3 letters of the last name
    // Last name + Atleast 3 letters of the first name.
    if (!isPreview) {
      if (parts.length < 2) {
        setError("Please enter both your first and last name.");
        return;
      }
      
      const p1 = parts[0];
      const p2 = parts.slice(1).join(' ');
      
      const isValid = (p1.length >= 3 && p2.length >= 1) || (p2.length >= 3 && p1.length >= 1);
      
      if (!isValid) {
        setError("Please enter a more complete name (at least 3 letters for one of the parts).");
        return;
      }
    }

    if (!isPreview && !resolvedId) {
      setError("Wedding details could not be loaded.");
      return;
    }

    setLoading(true);

    try {
      const matches = await findMatchingGuests(trimmed);

      if (matches.length === 0) {
        if (!settings?.requireGuestListMatch) {
          await loadGuestParty(trimmed);
          return;
        }
        setShowErrorModal(true);
        setLoading(false);
        return;
      }

      if (matches.length > 1) {
        setMatchingGuests(matches);
        setShowMultipleMatchesModal(true);
        setLoading(false);
        return;
      }

      // If one match, proceed as before
      await loadGuestParty(matches[0]);
    } catch (err) {
      console.error(err);
      setError("An error occurred during verification. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleVote = (guest: string, decision: "yes" | "no") => {
    setVotes((prev) => {
      const current = prev[guest];
      if (current === decision) {
        return { ...prev, [guest]: "Not Response Yet" };
      }
      return { ...prev, [guest]: decision };
    });
  };

  const handleRSVPSubmit = async () => {
    if (isPreview) {
      setLoading(true);
      setTimeout(() => {
        setOriginalVotes({ ...votes });
        const copyOfOriginal: Record<string, string[]> = {};
        Object.keys(plusOnes).forEach((k) => {
          copyOfOriginal[k] = [...(plusOnes[k] || [])];
        });
        setOriginalPlusOnes(copyOfOriginal);
        setOriginalMessage(message);
        setSubmitted(true);
        setShowAlreadySubmittedView(true);
        setIsUpdateFlow(true);
        setShowModal(true);
        setLoading(false);
      }, 500);
      return;
    }
    
    setLoading(true);

    try {
      console.log("RSVPForm: [STEP 1] Starting submission pipeline...");
      console.log("RSVPForm: [STEP 1] resolvedId:", resolvedId);
      
      const weddingIds = (settings?.slug && settings.slug !== resolvedId)
        ? [resolvedId, settings.slug]
        : [resolvedId];

      console.log("RSVPForm: [STEP 2] Fetching existing records for weddingIds:", weddingIds);
      const rsvpFetchQuery = query(
        collection(db, "rsvps"),
        where("weddingId", "in", weddingIds)
      );

      let freshRsvpsSnap;
      try {
        freshRsvpsSnap = await getDocs(rsvpFetchQuery);
        console.log("RSVPForm: [STEP 2] Snapshot size:", freshRsvpsSnap.size);
      } catch (qErr: any) {
        console.error("RSVPForm: [STEP 2] Critical fail fetching RSVPs snapshot:", qErr);
        throw qErr;
      }
      
      const existingRsvpsList = freshRsvpsSnap.docs.map(docSnap => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: d.name || "",
          normalizedName: d.normalizedName || normalizeName(d.name || ""),
          guestId: d.guestId,
          isPlusOne: d.isPlusOne || false,
          approved: d.approved !== false, // defaults to true if undefined
          companionOf: d.companionOf || ""
        };
      });

      const primaryGuest = party[0] || searchName;
      const submissionTimestamp = serverTimestamp();

      // Find any companions in database for any member of this party that have been removed in the UI
      const partyNamesLower = party.map(p => p.toLowerCase().trim());
      const oldCompanions = existingRsvpsList.filter(
        r => (r.isPlusOne || r.companionOf) && r.companionOf && partyNamesLower.includes(r.companionOf.toLowerCase().trim())
      );
      
      const allCurrentPlusOnes = (Object.values(plusOnes).flat() as string[])
        .map(p => (p || "").trim())
        .filter(Boolean);
      const newCompanionNamesNormalized = allCurrentPlusOnes
        .filter(p => companionApprovals[p] !== false)
        .map(p => normalizeName(p));

      const companionsToDelete = oldCompanions.filter(oc => {
        const docNameLower = oc.name.toLowerCase().trim();
        const docNameNorm = oc.normalizedName;
        
        // Find if there is any companion kept in the state that matches this doc's name
        const stillExists = allCurrentPlusOnes.some(p => {
          if (!p.trim()) return false;
          const pLower = p.toLowerCase().trim();
          const pNorm = normalizeName(p);
          return pLower === docNameLower || pNorm === docNameNorm;
        });
        
        return !stillExists;
      });

      // Perform synchronous deletions of removed companions
      for (const comp of companionsToDelete) {
        console.log(`RSVPForm: Deleting removed companion RSVP: ${comp.name} (${comp.id})`);
        try {
          await deleteDoc(doc(db, "rsvps", comp.id));
        } catch (delErr) {
          console.error(`Failed to delete companion RSVP ${comp.id}:`, delErr);
        }
      }

      // Re-filter the existing list to exclude the deleted companions for accurate limits and counts checks
      const activeExistingRsvpsList = existingRsvpsList.filter(r => !companionsToDelete.some(dc => dc.id === r.id));

      const currentCount = activeExistingRsvpsList.filter(r => r.approved).length;
      
      const guestsToSubmit: { name: string; isPlusOne: boolean; companionOf?: string }[] = [];
      party.forEach(name => {
        guestsToSubmit.push({ name, isPlusOne: false });
        const companions = plusOnes[name] || [];
        companions.filter(p => p.trim() && companionApprovals[p] !== false).forEach(companionName => {
          guestsToSubmit.push({ name: companionName, isPlusOne: true, companionOf: name });
        });
      });

      // Identify brand new guests
      let newGuestsCount = 0;
      for (const guest of guestsToSubmit) {
        const normalized = normalizeName(guest.name);
        const exists = activeExistingRsvpsList.some(r => r.normalizedName === normalized || r.name.toLowerCase().trim() === guest.name.toLowerCase().trim());
        if (!exists) {
          newGuestsCount++;
        }
      }
      console.log(`RSVPForm: [STEP 3] Existing: ${currentCount}, New: ${newGuestsCount}, Total will be: ${currentCount + newGuestsCount}`);

      // Limits check - Only if adding NEW guests
      if (newGuestsCount > 0) {
        let ownerLimit = 30;
        const ownerId = settings?.ownerId;
        
        if (ownerId) {
          try {
            console.log(`RSVPForm: [STEP 3.1] Checking owner profile for limits (uid: ${ownerId})...`);
            const ownerSnap = await getDoc(doc(db, "users", ownerId));
            if (ownerSnap.exists()) {
              const ownerData = ownerSnap.data();
              if (ownerData.maxPax !== undefined && ownerData.maxPax !== null) {
                ownerLimit = ownerData.maxPax;
              } else {
                const planId = ownerData.planId || ownerData.role || "free";
                const planSnap = await getDoc(doc(db, "plans", planId));
                if (planSnap.exists()) {
                  ownerLimit = planSnap.data().maxPax;
                } else {
                  const { DEFAULT_PLANS } = await import('@/lib/limits');
                  ownerLimit = (DEFAULT_PLANS[planId] || DEFAULT_PLANS.free).maxPax;
                }
              }
              console.log(`RSVPForm: [STEP 3.1] Owner found. role: ${ownerData.role}, planId: ${ownerData.planId}, limit: ${ownerLimit}`);
            }
          } catch (fetchErr) {
            console.warn("RSVPForm: [STEP 3.1] Owner lookup error:", fetchErr);
            const { SYSTEM_LIMITS } = await import('@/lib/limits');
            ownerLimit = SYSTEM_LIMITS.DEFAULT_MAX_PAX;
          }
        }
        
        console.log(`RSVPForm: [STEP 3.2] Current ${currentCount} + New ${newGuestsCount} vs Limit ${ownerLimit}. ownerId: ${ownerId}`);
        console.log(`RSVPForm: [DEBUG] existingRsvpsList:`, JSON.stringify(existingRsvpsList));

        if (currentCount + newGuestsCount > ownerLimit) {
          console.error(`RSVPForm: Limit reached! CurrentCount: ${currentCount}, NewGuests: ${newGuestsCount}, OwnerLimit: ${ownerLimit}`);
          setLoading(false);
          setError(`Guest limit reached for this wedding (${ownerLimit}).`);
          alert("Wedding Guest Limit Reached. The host needs to upgrade their plan to accommodate more RSVPs.");
          return;
        }
      }

      console.log(`RSVPForm: [STEP 4] Loop starting for ${guestsToSubmit.length} guest(s)...`);

      for (let i = 0; i < guestsToSubmit.length; i++) {
        const { name: guestName, isPlusOne, companionOf } = guestsToSubmit[i];
        const normalized = normalizeName(guestName);
        const choice = votes[guestName] || "Not Response Yet";
        
        console.log(`RSVPForm: [STEP 4.%d] Processing: "${guestName}"`, i + 1);
        
        const existing = existingRsvpsList.find(r => r.normalizedName === normalized || r.name.toLowerCase().trim() === guestName.toLowerCase().trim());
        
        const payload: any = {
          name: guestName,
          normalizedName: normalized,
          attendance: choice,
          message: isPlusOne ? `${message.trim()} (Companion of ${companionOf})`.trim() : message.trim(),
          weddingId: resolvedId,
          ownerId: settings?.ownerId || "",
          updatedAt: submissionTimestamp,
        };

        if (isPlusOne) {
          payload.isPlusOne = true;
          payload.companionOf = companionOf;
          if (!existing) {
            payload.approved = false;
          }
        } else {
          payload.approved = true;
        }

        if (existing) {
          console.log(`RSVPForm: [STEP 5.%d] Updating existing: ${existing.id}`, i + 1);
          const docRef = doc(db, "rsvps", existing.id);
          try {
            await setDoc(docRef, { ...payload, guestId: existing.guestId || existing.id }, { merge: true });
            console.log(`RSVPForm: [STEP 5.%d] Update OK.`, i + 1);
          } catch (writeErr: any) {
            console.error(`RSVPForm: [STEP 5.%d] Update FAILED:`, i + 1, writeErr);
            throw writeErr;
          }
        } else {
          console.log(`RSVPForm: [STEP 6.%d] Creating NEW guest: "${guestName}"`, i + 1);
          
          // Get next guest id
          const rsvpQuery = query(collection(db, "rsvps"), where("weddingId", "==", resolvedId));
          const rsvpSnap = await getDocs(rsvpQuery);
          let maxNum = 0;
          rsvpSnap.docs.forEach((snap) => {
            const id = snap.id;
            if (id.startsWith("Guest-")) {
              const num = parseInt(id.split("_")[0].split("-")[1], 10);
              if (!isNaN(num) && num > maxNum) maxNum = num;
            }
          });
          
          const nextGuestId = `Guest-${String(maxNum + 1).padStart(3, '0')}`;
          const firestoreDocId = `${nextGuestId}_${resolvedId}`;

          const docRef = doc(db, "rsvps", firestoreDocId);
          try {
            await setDoc(docRef, {
              ...payload,
              id: firestoreDocId,
              guestId: nextGuestId,
              createdAt: submissionTimestamp,
            });
            console.log(`RSVPForm: [STEP 6.%d] Creation OK (ID: ${firestoreDocId}).`, i + 1);
          } catch (writeErr: any) {
            console.error(`RSVPForm: [STEP 6.%d] Creation FAILED:`, i + 1, writeErr);
            throw writeErr;
          }
        }
      }

      console.log("RSVPForm: [FINISH] All actions succeeded.");
      setOriginalVotes({ ...votes });
      
      const copyOfOriginal: Record<string, string[]> = {};
      Object.keys(plusOnes).forEach(k => {
        copyOfOriginal[k] = [...plusOnes[k]];
      });
      setOriginalPlusOnes(copyOfOriginal);

      setOriginalMessage(message);
      setSubmitted(true);
      setShowAlreadySubmittedView(true);
      setIsUpdateFlow(true);
      setShowModal(true);
    } catch (err: any) {
      console.error("RSVPForm CRITICAL ERROR:", err);
      const errMsg = err?.message || String(err);
      const errCode = err?.code || "N/A";
      alert(`Oops! Something went wrong while saving your RSVP.\n\nError: ${errMsg} (${errCode})\n\nPlease check your internet and try again. Contact the host if this persists.`);
    } finally {
      setLoading(false);
    }
  };

  // Helper date configuration
  const getWeddingDateInfo = () => {
    const dateStr = settings?.weddingDate || "2026-07-11";
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) {
        return { month: "JUL", day: "11", full: "Jul 11, 2026" };
      }
      const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const month = monthNames[date.getMonth()];
      const day = date.getDate().toString();
      const full = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      return { month, day, full };
    } catch {
      return { month: "JUL", day: "11", full: "Jul 11, 2026" };
    }
  };

  const weddingDateInfo = getWeddingDateInfo();

  const ceremony = ceremonyReceptionBlock?.ceremony || {
    name: settings?.churchName || "Sta. Maria Della Strada Parish",
    address: settings?.churchAddress || "Katipunan Avenue corner Pansol Avenue, Diliman, QC",
    time: settings?.churchTime || "14:30"
  };

  const reception = ceremonyReceptionBlock?.reception || {
    name: settings?.venueName || "Acropolis Greens Club House",
    address: settings?.venueAddress || "Penelope Ln, Bagumbayan, QC",
    time: settings?.venueTime || "18:00"
  };

  if (settingsLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <Loader2 className="w-8 h-8 animate-spin" style={{ color: themeColors.muted }} />
        <span className="ml-3 text-sm" style={{ color: themeColors.body, fontFamily: themeColors.fontBody }}>
          Loading RSVP Details...
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-8" style={{ fontFamily: themeColors.fontBody }}>
      
      {/* RSVP SEARCH CARD OR CONFIRMATION SCREEN */}
      {!submitted ? (
        <div
          className="max-w-[540px] mx-auto p-8 md:p-12 shadow-[0_20px_50px_rgba(0,0,0,0.08)] text-left relative border"
          style={{
            backgroundColor: themeColors.cardBg,
            borderColor: themeColors.subtleBorder,
            color: themeColors.heading,
            borderRadius: siteRadius,
          }}
        >
          
          {isPreview && (
            <div
              className="mb-6 p-4 text-xs flex items-center gap-2.5 border"
              style={{
                backgroundColor: themeColors.softSurface,
                borderColor: themeColors.subtleBorder,
                color: themeColors.body,
                borderRadius: innerRadius,
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" style={{ color: themeColors.accentText }} />
              <span><strong>Testing Mode:</strong> You can fully search names and submit responses for testing. No response data will be stored.</span>
            </div>
          )}
          
          {/* Theme background colored Badge Label */}
          <div
            style={getBadgeStyle()}
            className="inline-block text-[9px] tracking-[0.25em] font-extrabold px-3.5 py-1 uppercase mb-6 shadow-sm"
          >
            RSVP
          </div>

          {/* Countdown Numbers */}
          {effectiveRsvpDeadline && (
            <div
              className="grid grid-cols-4 gap-2 max-w-[340px] mx-auto mb-8 p-4 border"
              style={{
                backgroundColor: themeColors.softSurface,
                borderColor: themeColors.subtleBorder,
                borderRadius: innerRadius,
              }}
            >
              {[
                { val: timeLeft.days, unit: "Days" },
                { val: timeLeft.hours, unit: "Hours" },
                { val: timeLeft.minutes, unit: "Mins" },
                { val: timeLeft.seconds, unit: "Secs" },
              ].map((item, idx) => (
                <div key={idx} className="flex flex-col items-center">
                  <span
                    className="text-3xl md:text-4xl font-semibold tracking-tight leading-none mb-1 tabular-nums"
                    style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
                  >
                    {item.val}
                  </span>
                  <span
                    className="text-[9px] uppercase tracking-wider font-bold"
                    style={{ color: themeColors.muted }}
                  >
                    {item.unit}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Heading and Subheading */}
          {!isPreview && isPastDeadline ? (
            <>
              <h3
                className="font-bold text-3xl md:text-4xl mb-2"
                style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
              >
                RSVP Closed
              </h3>
              <p
                className="max-w-md mx-auto leading-relaxed mb-10 font-normal"
                style={{ color: themeColors.body }}
              >
                The deadline to RSVP for our wedding has passed. If you need to make changes or have questions, please reach out to us directly.
              </p>
            </>
          ) : (
            <>
              <h3
                className="font-bold text-3xl md:text-4xl mb-2"
                style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
              >
                Find your invite
              </h3>
              <p
                className="max-w-md mx-auto leading-relaxed mb-10 font-normal"
                style={{ color: themeColors.body }}
              >
                Let’s get your RSVP sorted. Whether it’s just you or your whole party, you’ll respond for everyone in one go.
                {effectiveRsvpDeadline && (
                  <>
                    {" Please respond by "}
                    <span style={{ color: themeColors.accentText }} className="font-semibold">
                      {formattedDeadline}
                    </span>
                    {"."}
                  </>
                )}
              </p>

              {/* Inline line-styled input field */}
              <form onSubmit={handleSearch} className="space-y-6 text-left">
                <div className="space-y-1">
                  <label
                    className="text-[10px] uppercase tracking-[0.18em] font-bold block"
                    style={{ color: themeColors.body }}
                  >
                    Enter your full name
                  </label>
                  <div className="italic mb-2 text-sm" style={{ color: themeColors.muted }}>
                    (Ex. Michael Doe or Doe Michael)
                  </div>
                  
                  <div className="relative mt-2">
                    <input
                      type="text"
                      placeholder="e.g. Eleanor Vance"
                      value={searchName}
                      onChange={(e) => {
                        setSearchName(e.target.value);
                        setError(null);
                      }}
                      className="w-full text-base md:text-lg border-0 border-b focus:ring-0 outline-none rounded-none py-3 pr-10 bg-transparent transition-all"
                      style={{
                        color: themeColors.heading,
                        borderColor: themeColors.strongBorder,
                        fontFamily: themeColors.fontBody,
                      }}
                      onFocus={(e) => {
                        e.currentTarget.style.borderColor = themeColors.primaryBg;
                      }}
                      onBlur={(e) => {
                        e.currentTarget.style.borderColor = themeColors.strongBorder;
                      }}
                    />
                    
                    {searchName && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchName("");
                          setError(null);
                        }}
                        className="absolute right-0 top-1/2 -translate-y-1/2 p-1 cursor-pointer transition-opacity hover:opacity-70"
                        style={{ color: themeColors.muted }}
                      >
                        <X className="w-4.5 h-4.5" />
                      </button>
                    )}
                  </div>
                </div>

                {error && (
                  <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-100 rounded-sm text-red-600 text-xs">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  style={getCustomButtonStyle()}
                  className="w-full active:scale-[0.98] hover:opacity-90 transition-all py-4 uppercase tracking-[0.2em] text-xs font-bold flex justify-center items-center gap-2 shadow-sm cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Searching...
                    </>
                  ) : (
                    "Search"
                  )}
                </button>
              </form>
            </>
          )}

        </div>
      ) : (
        /* SUCCESS SCREEN OR SUBMISSION CONFIRMATION */
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-[540px] mx-auto p-12 border text-center space-y-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]"
          style={{
            backgroundColor: themeColors.cardBg,
            borderColor: themeColors.subtleBorder,
            color: themeColors.heading,
            borderRadius: siteRadius,
          }}
        >
          <div
            className="w-14 h-14 rounded-full border flex items-center justify-center mx-auto mb-4"
            style={{
              backgroundColor: themeColors.softSurface,
              borderColor: themeColors.subtleBorder,
              color: themeColors.accentText,
            }}
          >
            <Check className="w-7 h-7" />
          </div>

          <h3
            className="text-3xl font-bold"
            style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
          >
            Thank You!
          </h3>

          <p
            className="text-sm md:text-base leading-relaxed max-w-sm mx-auto"
            style={{ color: themeColors.body }}
          >
            Your RSVP responses have been saved successfully. We can't wait to share our special day with you!
          </p>

          <div className="flex flex-col gap-3 pt-4">
            <button
              onClick={() => {
                setSubmitted(false);
                setShowAlreadySubmittedView(false);
                setShowModal(true);
              }}
              style={getCustomButtonStyle()}
              className="w-full py-4 text-xs font-bold uppercase tracking-[0.18em] hover:opacity-90 transition-all cursor-pointer"
            >
              Update RSVP
            </button>

            <button
              onClick={() => {
                setSubmitted(false);
                setSearchName("");
                setParty([]);
                setVotes({});
                setOriginalVotes({});
                setMessage("");
                setPlusOnes({});
                setOriginalPlusOnes({});
                setIsUpdateFlow(false);
              }}
              className="w-full bg-transparent py-2.5 text-xs font-semibold uppercase tracking-[0.18em] transition-opacity hover:opacity-80 cursor-pointer border-0"
              style={{ color: themeColors.muted }}
            >
              Check Another Guest
            </button>
          </div>
        </motion.div>
      )}

      {/* TWO-COLUMN RSVP OPTIONS MODAL OVERLAY */}
      <AnimatePresence>
        {showModal && (
          <div
            className="fixed inset-0 z-50 overflow-y-auto backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 md:p-10"
            style={{ backgroundColor: themeColors.backdrop }}
          >
            
            <motion.div
              initial={{ opacity: 0, y: 15, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 15, scale: 0.98 }}
              transition={{ duration: 0.25 }}
              className="relative w-full max-w-5xl shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 max-h-[90vh] md:max-h-[85vh] overflow-y-auto md:overflow-visible border"
              style={{
                backgroundColor: themeColors.cardBg,
                borderColor: themeColors.subtleBorder,
                borderRadius: siteRadius,
              }}
            >
              {loading && (
                <div
                  className="absolute inset-0 backdrop-blur-[2px] z-50 flex flex-col items-center justify-center min-h-[400px]"
                  style={{ backgroundColor: `${themeColors.cardBg}f2` }}
                >
                  <Loader2 className="w-8 h-8 animate-spin" style={{ color: themeColors.heading }} />
                  <span
                    className="mt-4 text-[10px] font-bold uppercase tracking-[0.2em]"
                    style={{ color: themeColors.muted }}
                  >
                    Loading Invite...
                  </span>
                </div>
              )}
              
              {/* LEFT COLUMN: RSVP MULTI-GUEST SELECTIONS */}
              <div className="md:col-span-7 p-6 sm:p-8 md:p-10 flex flex-col justify-between space-y-6 overflow-y-auto max-h-[60vh] md:max-h-[80vh] text-left">
                {showAlreadySubmittedView ? (
                  <>
                    {/* Header elements inside Left Column */}
                    <div className="flex justify-between items-start">
                      <div
                        style={getBadgeStyle()}
                        className="inline-block text-[9px] tracking-[0.25em] font-extrabold px-3.5 py-1 uppercase shadow-sm"
                      >
                        RSVP
                      </div>
                      
                      {/* Close X */}
                      <button
                        onClick={() => setShowModal(false)}
                        className="transition-opacity hover:opacity-65 p-1 cursor-pointer"
                        style={{ color: themeColors.muted }}
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    {/* Checkmark icon & Already Submitted title */}
                    <div className="flex items-center gap-4 py-2">
                      {party.length > 0 && votes[party[0]] === "no" ? (
                        <div className="w-12 h-12 rounded-full bg-rose-50 border border-rose-100 flex items-center justify-center shrink-0">
                          <div className="w-6 h-6 rounded-full bg-red-500 flex items-center justify-center text-white">
                            <X className="w-3.5 h-3.5" strokeWidth={3} />
                          </div>
                        </div>
                      ) : party.length > 0 && votes[party[0]] === "Not Response Yet" ? (
                        <div
                          className="w-12 h-12 rounded-full border flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: themeColors.softSurface,
                            borderColor: themeColors.subtleBorder,
                          }}
                        >
                          <div
                            className="w-6 h-6 rounded-full flex items-center justify-center"
                            style={{ backgroundColor: themeColors.muted, color: themeColors.cardBg }}
                          >
                            <AlertCircle className="w-3.5 h-3.5" strokeWidth={3} />
                          </div>
                        </div>
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
                          <div className="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center text-white">
                            <Check className="w-3.5 h-3.5" strokeWidth={3} />
                          </div>
                        </div>
                      )}
                      <div className="space-y-1">
                        <h2
                          className="font-bold text-2xl sm:text-3xl leading-tight"
                          style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
                        >
                          {party.length > 0 && votes[party[0]] === "Not Response Yet"
                            ? "RSVP Not Yet Submitted"
                            : "RSVP Already Submitted"}
                        </h2>
                        <p className="text-sm sm:text-base font-normal" style={{ color: themeColors.body }}>
                          {party.length > 0 && votes[party[0]] === "Not Response Yet"
                            ? "Please complete your RSVP. We’re excited to celebrate with you."
                            : party.length > 0 && votes[party[0]] === "no"
                            ? "We're sorry you can't make it."
                            : "Thank you! We're excited to celebrate with you."}
                        </p>
                      </div>
                    </div>

                    {/* Guests & Responses summary container */}
                    <div
                      className="p-5 border space-y-3"
                      style={{
                        backgroundColor: themeColors.softSurfaceAlt,
                        borderColor: themeColors.subtleBorder,
                        borderRadius: siteRadius,
                      }}
                    >
                      <div
                        className="text-[10px] uppercase tracking-[0.18em] font-extrabold"
                        style={{ color: themeColors.muted }}
                      >
                        GUESTS & RESPONSES
                      </div>
                      <div className="divide-y" style={{ borderColor: themeColors.subtleBorder }}>
                        {party.map((guestName) => {
                          const vote = votes[guestName];
                          const displayVote = vote === "yes" ? "YES" : vote === "no" ? "NO" : "Not Response Yet";
                          const badgeClass = vote === "yes"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : vote === "no"
                            ? "bg-red-50 text-red-700 border border-red-200"
                            : "border";
                          const neutralBadgeStyle = vote !== "yes" && vote !== "no"
                            ? {
                                backgroundColor: themeColors.softSurface,
                                borderColor: themeColors.subtleBorder,
                                color: themeColors.body,
                              }
                            : undefined;

                          return (
                            <div
                              key={guestName}
                              className="py-3 first:pt-0 last:pb-0"
                              style={{ borderColor: themeColors.subtleBorder }}
                            >
                              <div className="flex items-center justify-between">
                                <span
                                  className="font-bold text-sm tracking-wider uppercase"
                                  style={{ color: themeColors.heading }}
                                >
                                  {guestName}
                                </span>
                                <span
                                  className={`text-[9px] font-black tracking-widest uppercase px-2 py-0.5 ${badgeClass}`}
                                  style={{ ...neutralBadgeStyle, borderRadius: innerRadius }}
                                >
                                  {displayVote}
                                </span>
                              </div>

                              {/* Plus-ones nested nicely under their respective owner guest */}
                              {(plusOnes[guestName] || []).filter(c => c.trim()).map((companionName) => {
                                const compVote = votes[companionName];                
                                const displayCompVote = companionApprovals[companionName] === false ? "Invalid" : (compVote === "yes" ? "YES" : compVote === "no" ? "NO" : "Not Response Yet");
                                const isNeutralComp = companionApprovals[companionName] !== false && compVote !== "yes" && compVote !== "no";
                                const compBadgeClass = companionApprovals[companionName] === false 
                                  ? "bg-red-50 text-red-600 border border-red-100"
                                  : (compVote === "yes"
                                    ? "bg-emerald-50 text-emerald-600 border border-emerald-100"
                                    : compVote === "no"
                                    ? "bg-red-50 text-red-600 border border-red-100"
                                    : "border");

                                return (
                                  <div 
                                    key={companionName}
                                    className={`grid grid-cols-3 gap-2 items-center text-[10px] my-2 p-2 border ${companionApprovals[companionName] === false ? 'bg-red-50 border-red-100' : ''}`}
                                    style={
                                      companionApprovals[companionName] === false
                                        ? { borderRadius: innerRadius }
                                        : {
                                            backgroundColor: themeColors.cardBg,
                                            borderColor: themeColors.subtleBorder,
                                            borderRadius: innerRadius,
                                          }
                                    }
                                  >
                                    <span className="font-bold truncate" style={{ color: themeColors.heading }}>
                                      {companionName}
                                    </span>
                                    <span
                                      className={`text-[8px] font-bold uppercase text-center ${companionApprovals[companionName] === true ? 'text-emerald-600' : companionApprovals[companionName] === false ? 'text-red-500' : ''}`}
                                      style={companionApprovals[companionName] === undefined ? { color: themeColors.muted } : undefined}
                                    >
                                       {companionApprovals[companionName] === true ? "Approved" : companionApprovals[companionName] === false ? "Disapproved" : "Pending"}
                                    </span>
                                    <span
                                      className={`text-[8px] font-bold uppercase text-center px-1 py-0.5 ${compBadgeClass}`}
                                      style={
                                        isNeutralComp
                                          ? {
                                              backgroundColor: themeColors.softSurface,
                                              borderColor: themeColors.subtleBorder,
                                              color: themeColors.body,
                                              borderRadius: innerRadius,
                                            }
                                          : { borderRadius: innerRadius }
                                      }
                                    >
                                      {displayCompVote}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Bottom buttons: CLOSE (secondary outline) and UPDATE RSVP (primary themed button) */}
                    <div
                      className="pt-4 border-t flex items-center gap-3 w-full"
                      style={{ borderColor: themeColors.subtleBorder }}
                    >
                      <button
                        onClick={() => setShowModal(false)}
                        style={getSecondaryButtonStyle()}
                        className="flex-1 hover:opacity-80 py-3 text-xs font-black tracking-widest uppercase transition-all active:scale-95 cursor-pointer h-auto text-center shadow-sm"
                      >
                        CLOSE
                      </button>
                      
                      <button
                        onClick={() => setShowAlreadySubmittedView(false)}
                        style={getCustomButtonStyle()}
                        className="flex-1 hover:opacity-90 py-3 text-xs font-black tracking-widest uppercase transition-all active:scale-95 cursor-pointer h-auto text-center shadow-sm"
                      >
                        UPDATE RSVP
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Header elements inside Left Column */}
                    <div className="flex justify-between items-start">
                      <div
                        style={getBadgeStyle()}
                        className="inline-block text-[9px] tracking-[0.25em] font-extrabold px-3 py-1 uppercase shadow-sm"
                      >
                        RSVP
                      </div>
                      
                      {/* Close X */}
                      <button
                        onClick={() => setShowModal(false)}
                        className="transition-opacity hover:opacity-65 p-1 cursor-pointer"
                        style={{ color: themeColors.muted }}
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    {/* Subtitle & Header */}
                    <div className="space-y-1">
                      <span
                        className="text-[10px] uppercase tracking-[0.2em] font-bold block"
                        style={{ color: themeColors.accentText }}
                      >
                        Event: Wedding Day
                      </span>
                      <h2
                        className="font-bold text-2xl sm:text-3xl tracking-normal"
                        style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
                      >
                        Please respond for each guest:
                      </h2>
                    </div>

                    {/* Interactive list of guests in the party */}
                    <div className="space-y-4 my-2">
                      {party.map((guestName, idx) => (
                        <div
                          key={guestName}
                          className="p-4 border flex flex-col gap-4 animate-in fade-in duration-300"
                          style={{
                            backgroundColor: themeColors.softSurface,
                            borderColor: themeColors.subtleBorder,
                            borderRadius: siteRadius,
                          }}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <div
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: themeColors.accentBar }}
                              />
                              <span
                                className="font-bold text-sm tracking-wider uppercase"
                                style={{ color: themeColors.heading }}
                              >
                                {guestName}
                              </span>
                            </div>

                            {/* Vote YES / NO Selectors */}
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => handleVote(guestName, "yes")}
                                style={votes[guestName] === "yes" ? getActiveStyle() : getInactiveStyle()}
                                className="flex-1 sm:flex-none px-6 py-2.5 text-xs uppercase tracking-[0.15em] font-extrabold border transition-all duration-200 select-none cursor-pointer hover:opacity-90"
                              >
                                Yes
                              </button>
                              
                              <button
                                type="button"
                                onClick={() => handleVote(guestName, "no")}
                                style={votes[guestName] === "no" ? getActiveStyle() : getInactiveStyle()}
                                className="flex-1 sm:flex-none px-6 py-2.5 text-xs uppercase tracking-[0.15em] font-extrabold border transition-all duration-200 select-none cursor-pointer hover:opacity-90"
                              >
                                No
                              </button>
                            </div>
                          </div>
                          
                          {/* PLUS ONE COMPANIONS MANAGED HERE (Nested under their respective owner guest) */}
                          <div className="space-y-3">
                            {(plusOnes[guestName] || []).length > 0 && (
                              <div
                                className="mt-2 p-3 border"
                                style={{
                                  backgroundColor: themeColors.cardBg,
                                  borderColor: themeColors.subtleBorder,
                                  borderRadius: innerRadius,
                                }}
                              >
                                <div
                                  className="text-[10px] font-bold uppercase tracking-widest mb-2 border-b pb-1"
                                  style={{ color: themeColors.muted, borderColor: themeColors.subtleBorder }}
                                >
                                  Companions / Plus One
                                </div>
                                {(plusOnes[guestName] || []).map((companionName, pIdx) => (
                                    <div
                                      key={`plus-one-${guestName}-${pIdx}`}
                                      className={`animate-in fade-in duration-300 ${companionApprovals[companionName] === false ? 'bg-red-50' : ''}`}
                                    >
                                      {/* Companion name inputs and status */}
                                      <div
                                        className="grid grid-cols-5 gap-2 items-center mb-2 text-center py-2 border-b"
                                        style={{ borderColor: themeColors.subtleBorder }}
                                      >
                                        <span className="col-span-1 text-[9px] font-bold" style={{ color: themeColors.muted }}>
                                          #{pIdx + 1}
                                        </span>
                                        <input
                                          type="text"
                                          placeholder="Name"
                                          value={companionName || ""}
                                          onChange={(e) => {
                                            const nextPlus = [...(plusOnes[guestName] || [])];
                                            const oldVal = nextPlus[pIdx];
                                            const newVal = e.target.value;
                                            nextPlus[pIdx] = newVal;
                                            setPlusOnes(prev => ({
                                              ...prev,
                                              [guestName]: nextPlus
                                            }));

                                            setVotes((prevVotes) => {
                                              const copy = { ...prevVotes };
                                              if (oldVal && copy[oldVal]) {
                                                copy[newVal] = copy[oldVal];
                                                delete copy[oldVal];
                                              } else {
                                                copy[newVal] = "yes"; // default companion vote to yes
                                              }
                                              return copy;
                                            });
                                          }}
                                          className="col-span-1 text-[10px] border-b outline-none pb-1 bg-transparent"
                                          style={{
                                            color: themeColors.heading,
                                            borderColor: themeColors.strongBorder,
                                            fontFamily: themeColors.fontBody,
                                          }}
                                        />
                                        
                                        <div
                                          className={`col-span-1 text-[9px] font-bold uppercase ${companionApprovals[companionName] === true ? 'text-emerald-600' : companionApprovals[companionName] === false ? 'text-red-500' : ''}`}
                                          style={companionApprovals[companionName] === undefined ? { color: themeColors.muted } : undefined}
                                        >
                                          {companionApprovals[companionName] === true ? "Approved" : companionApprovals[companionName] === false ? "Disapproved" : "Pending"}
                                        </div>

                                        <div className="col-span-1 flex justify-center gap-1">
                                          {companionApprovals[companionName] === false ? (
                                            <span className="text-[9px] font-bold text-red-500 uppercase">Invalid</span>
                                          ) : (
                                            (["yes", "no"] as const).map((choice) => (
                                              <button
                                                key={choice}
                                                type="button"
                                                onClick={() => handleVote(companionName, choice)}
                                                style={votes[companionName] === choice ? getActiveStyle() : getInactiveStyle()}
                                                className="px-1.5 py-0.5 text-[8px] uppercase tracking-wider font-extrabold border transition-all cursor-pointer"
                                              >
                                                {choice === "yes" ? "Y" : "N"}
                                              </button>
                                            ))
                                          )}
                                        </div>
                                        
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const nextPlus = [...(plusOnes[guestName] || [])];
                                            const removedName = nextPlus[pIdx];
                                            nextPlus.splice(pIdx, 1);
                                            setPlusOnes(prev => ({
                                              ...prev,
                                              [guestName]: nextPlus
                                            }));

                                            if (removedName) {
                                              setVotes((v) => {
                                                const copy = { ...v };
                                                delete copy[removedName];
                                                return copy;
                                              });
                                            }
                                          }}
                                          className="col-span-1 text-red-500 hover:text-red-700 justify-center flex cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Add Companion Button - Only for primary guest inside plusOneLimit */}
                              {idx === 0 && (plusOnes[guestName] || []).length < (isPreview ? Math.max(settings?.plusOneLimit ?? 0, 2) : (settings?.plusOneLimit ?? 0)) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPlusOnes(prev => ({
                                      ...prev,
                                      [guestName]: [...(prev[guestName] || []), ""]
                                    }));
                                  }}
                                  className="w-full border-2 border-dashed p-4 flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-wider transition-opacity hover:opacity-80 py-3 cursor-pointer"
                                  style={{
                                    borderColor: themeColors.strongBorder,
                                    color: themeColors.body,
                                    borderRadius: innerRadius,
                                  }}
                                >
                                  <Plus className="w-4 h-4" />
                                  Add Companion / Plus One ({(plusOnes[guestName] || []).filter(p => companionApprovals[p] !== false).length}/{isPreview ? Math.max(settings?.plusOneLimit ?? 0, 2) : settings.plusOneLimit})
                                </button>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Shared Party wishes message */}
                    <div className="space-y-2">
                      <label
                        className="text-[10px] uppercase tracking-widest font-bold block"
                        style={{ color: themeColors.muted }}
                      >
                        Wishes for the Couple (Optional)
                      </label>
                      <textarea
                        placeholder="Leave a message or warm wish for the couple..."
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        className="w-full border focus:ring-0 outline-none p-3.5 bg-transparent min-h-[90px] text-sm resize-none transition-colors"
                        style={{
                          borderColor: themeColors.strongBorder,
                          color: themeColors.heading,
                          borderRadius: innerRadius,
                          fontFamily: themeColors.fontBody,
                        }}
                        onFocus={(e) => {
                          e.currentTarget.style.borderColor = themeColors.primaryBg;
                        }}
                        onBlur={(e) => {
                          e.currentTarget.style.borderColor = themeColors.strongBorder;
                        }}
                      />
                    </div>

                    {/* Submitting bottom row button */}
                    <div className="pt-4 border-t" style={{ borderColor: themeColors.subtleBorder }}>
                      <button
                        onClick={handleRSVPSubmit}
                        disabled={loading || !isSubmittable}
                        style={getCustomButtonStyle()}
                        className={`w-full active:scale-[0.99] hover:opacity-90 py-4.5 uppercase tracking-[0.25em] text-xs font-bold flex justify-center items-center gap-2 shadow-md transition-all cursor-pointer ${
                          (loading || !isSubmittable) 
                          ? 'opacity-50 cursor-not-allowed' 
                          : ''
                        }`}
                      >
                        {loading ? (
                          <>
                            <Loader2 className="w-4.5 h-4.5 animate-spin" />
                            {isUpdateFlow ? "Updating Response..." : "Submitting RSVP..."}
                          </>
                        ) : (
                          isUpdateFlow ? "Update Response" : "Submit RSVP"
                        )}
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* RIGHT COLUMN: WEDDING INFORMATION DETAILS SIDEBAR */}
              <div
                className="md:col-span-5 p-6 sm:p-8 md:p-10 flex flex-col justify-start items-start space-y-6 border-t md:border-t-0 md:border-l text-left"
                style={{
                  backgroundColor: themeColors.softSurface,
                  borderColor: themeColors.subtleBorder,
                }}
              >
                
                <div>
                  <h3
                    className="font-extrabold text-2xl leading-tight"
                    style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
                  >
                    Wedding Day
                  </h3>
                  <hr className="my-3" style={{ borderColor: themeColors.subtleBorder }} />
                  <p className="text-base leading-relaxed font-normal" style={{ color: themeColors.body }}>
                    The ceremony will take place at the church, followed by a reception. We hope you can be part of our special day.
                  </p>
                </div>

                {/* Detail Blocks */}
                <div className="space-y-6 pt-2">
                  
                  {/* Church details from settings */}
                  <div className="flex items-start gap-3.5">
                    <div
                      className="w-12 h-12 rounded-full border flex items-center justify-center flex-shrink-0 shadow-sm"
                      style={{
                        backgroundColor: themeColors.cardBg,
                        borderColor: themeColors.subtleBorder,
                        color: themeColors.accentText,
                      }}
                    >
                      <Church className="w-5 h-5 stroke-[1.35]" />
                    </div>
                    <div>
                      <h4
                        className="text-base font-bold leading-tight"
                        style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
                      >
                        {ceremony.name}
                      </h4>
                      <p className="text-base mt-1 leading-relaxed" style={{ color: themeColors.body }}>
                        {ceremony.address}
                      </p>
                    </div>
                  </div>

                  {/* Calendar / Date details */}
                  <div className="flex items-start gap-4">
                    <div
                      className="w-12 h-12 rounded-full border flex flex-col items-center justify-start flex-shrink-0 shadow-sm overflow-hidden"
                      style={{
                        backgroundColor: themeColors.cardBg,
                        borderColor: themeColors.subtleBorder,
                      }}
                    >
                      <div
                        className="w-full text-center py-1.5 border-b"
                        style={{
                          backgroundColor: themeColors.primaryBg,
                          borderColor: themeColors.primaryBg,
                        }}
                      >
                        <span
                          className="text-[8px] uppercase tracking-widest font-black block leading-none"
                          style={{ color: themeColors.primaryText }}
                        >
                          {weddingDateInfo.month}
                        </span>
                      </div>
                      <div className="flex-1 flex items-center justify-center w-full">
                        <span
                          className="text-xl font-bold leading-none -mt-0.5"
                          style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
                        >
                          {weddingDateInfo.day}
                        </span>
                      </div>
                    </div>
                    <div>
                      <h4
                        className="text-base font-bold leading-tight"
                        style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
                      >
                        {weddingDateInfo.full}
                      </h4>
                      <div className="flex items-center gap-1.5 text-base mt-1" style={{ color: themeColors.body }}>
                        <Clock className="w-3.5 h-3.5" style={{ color: themeColors.accentText }} />
                        <span>at {ceremony.time}</span>
                      </div>
                    </div>
                  </div>

                  {/* Reception Venue details from settings */}
                  <div className="flex items-start gap-3.5">
                    <div
                      className="w-12 h-12 rounded-full border flex items-center justify-center flex-shrink-0 shadow-sm"
                      style={{
                        backgroundColor: themeColors.cardBg,
                        borderColor: themeColors.subtleBorder,
                        color: themeColors.accentText,
                      }}
                    >
                      <MapPin className="w-5 h-5 stroke-[1.35]" />
                    </div>
                    <div>
                      <h4
                        className="text-base font-bold leading-tight"
                        style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
                      >
                        {reception.name}
                      </h4>
                      <p className="text-base mt-1 leading-relaxed" style={{ color: themeColors.body }}>
                        {reception.address}
                      </p>
                    </div>
                  </div>

                </div>

              </div>

            </motion.div>
          </div>
        )}


        {showMultipleMatchesModal && (
          <div
            className="fixed inset-0 z-50 overflow-y-auto backdrop-blur-sm flex items-center justify-center p-4"
            style={{ backgroundColor: themeColors.backdrop }}
          >
            <motion.div
              initial={{ opacity: 0, y: 15, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 15, scale: 0.98 }}
              className="max-w-lg w-full shadow-2xl p-8 flex flex-col items-center text-center border"
              style={{
                backgroundColor: themeColors.cardBg,
                borderColor: themeColors.subtleBorder,
                borderRadius: siteRadius,
              }}
            >
              <h3
                className="text-2xl font-bold mb-3"
                style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
              >
                Multiple Matches Found
              </h3>
              <p className="mb-8 leading-relaxed" style={{ color: themeColors.body }}>
                Please select the correct guest:
              </p>

              <div className="w-full space-y-3 mb-8">
                {matchingGuests.map((guest, index) => {
                  const groupName = guestGroups[normalizeName(guest)];
                  const isConfirmed = confirmedGuests[normalizeName(guest)] || false;
                  return (
                    <button
                      key={index}
                      onClick={() => loadGuestParty(guest)}
                      className="w-full p-4 border transition-all text-left flex justify-between items-center cursor-pointer hover:opacity-90"
                      style={{
                        backgroundColor: themeColors.softSurfaceAlt,
                        borderColor: themeColors.subtleBorder,
                        borderRadius: innerRadius,
                      }}
                    >
                      <div className="flex flex-col">
                        <span
                          className="text-sm font-semibold uppercase tracking-wider"
                          style={{ color: themeColors.heading }}
                        >
                          {guest}
                        </span>
                        {groupName && (
                          <span
                            className="text-[10px] font-bold uppercase tracking-widest mt-1"
                            style={{ color: themeColors.muted }}
                          >
                            Group: {groupName}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {isConfirmed && (
                          <span className="text-xs bg-emerald-50 text-emerald-600 font-bold px-2.5 py-1 rounded-full border border-emerald-100 flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            Already Confirmed
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {!settings?.requireGuestListMatch && (
                <div
                  className="w-full mb-8 pt-4 border-t"
                  style={{ borderColor: themeColors.subtleBorder }}
                >
                   <p
                     className="text-xs mb-4 tracking-wide uppercase font-bold"
                     style={{ color: themeColors.muted }}
                   >
                     None of these match you?
                   </p>
                   <button
                    onClick={() => {
                      setShowMultipleMatchesModal(false);
                      loadGuestParty(searchName.trim());
                    }}
                    style={getCustomButtonStyle()}
                    className="w-full p-4 hover:opacity-90 transition-all text-sm font-bold uppercase tracking-widest cursor-pointer"
                  >
                    RSVP using "{searchName.trim()}"
                  </button>
                </div>
              )}

              <button
                onClick={() => setShowMultipleMatchesModal(false)}
                className="font-bold text-xs uppercase cursor-pointer transition-opacity hover:opacity-70"
                style={{ color: themeColors.muted }}
              >
                Close
              </button>
            </motion.div>
          </div>
        )}

        {showErrorModal && (
          <div
            className="fixed inset-0 z-50 overflow-y-auto backdrop-blur-sm flex items-center justify-center p-4"
            style={{ backgroundColor: themeColors.backdrop }}
          >
            <motion.div
              initial={{ opacity: 0, y: 15, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 15, scale: 0.98 }}
              className="max-w-lg w-full shadow-2xl p-8 flex flex-col items-center text-center border"
              style={{
                backgroundColor: themeColors.cardBg,
                borderColor: themeColors.subtleBorder,
                borderRadius: siteRadius,
              }}
            >
              <div className="w-16 h-16 rounded-full bg-red-50 flex items-center justify-center mb-6">
                <X className="w-8 h-8 text-red-500" />
              </div>

              <h3
                className="text-2xl font-bold mb-3"
                style={{ color: themeColors.heading, fontFamily: themeColors.fontHeading }}
              >
                Name Not Found
              </h3>
              <p className="mb-8 leading-relaxed max-w-sm" style={{ color: themeColors.body }}>
                We couldn't find an invitation matching that name. Please check the spelling and try again.
              </p>

              <div
                className="w-full border p-6 mb-8 text-left"
                style={{
                  backgroundColor: themeColors.softSurface,
                  borderColor: themeColors.subtleBorder,
                  borderRadius: innerRadius,
                }}
              >
                <h4
                  className="text-xs font-bold uppercase tracking-widest mb-2"
                  style={{ color: themeColors.muted }}
                >
                  NOT ON THE LIST?
                </h4>
                <p className="text-sm" style={{ color: themeColors.body }}>
                  If you believe this is an error or would like to be added to the guest list, please contact the event organizer directly.
                </p>
              </div>

              <button
                onClick={() => setShowErrorModal(false)}
                style={getErrorModalButtonStyle()}
                className="w-full font-bold py-4 hover:opacity-90 transition-opacity cursor-pointer"
              >
                TRY AGAIN
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
