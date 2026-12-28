import React, { useState, useMemo, useEffect } from 'react';
import { getPublicSiteUrl } from '@/lib/urls';
import { doc, updateDoc, serverTimestamp, deleteField, writeBatch, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { 
  Users, Search, CheckCircle2, Clock, MapPin, Sparkles, Plus, 
  Trash2, Filter, ChevronRight, ChevronDown, Download, QrCode, 
  RefreshCw, Check, X, Printer, UserCheck, HelpCircle, LayoutGrid, ListFilter,
  Sliders, Settings, Eye, Crown, Share2, Copy, FileText, AlertCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import QRCode from 'react-qr-code';
import { 
  Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, 
  WidthType, AlignmentType, HeadingLevel, ShadingType
} from 'docx';
import { saveAs } from 'file-saver';

const ALLOWED_TAGS = [
  "Bride's Colleague",
  "Bride's Friend",
  "Bride's Immediate Family",
  "Bride's Relatives",
  "Bridesmaids",
  "Groom's Colleague",
  "Groom's Friend",
  "Groom's Immediate Family",
  "Groom's Relatives",
  "Groomsmen"
];

const formatNameLastFirst = (nameStr: string) => {
  const name = nameStr || '';
  const parts = name.split(',');
  if (parts.length >= 2) {
    return `${parts[0].trim()}, ${parts.slice(1).join(',').trim()}`.toUpperCase();
  }
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) {
    return `${words.slice(1).join(' ').trim()}, ${words[0].trim()}`.toUpperCase();
  }
  return name.toUpperCase();
};

const formatTableNo = (tableNo: string) => {
  if (!tableNo) return "";
  if (tableNo.startsWith("vip_")) {
    return `VIP Table ${tableNo.substring(4)}`;
  }
  if (tableNo.startsWith("reg_")) {
    return `Table ${tableNo.substring(4)}`;
  }
  if (/^\d+$/.test(tableNo)) {
    return `Table ${tableNo}`;
  }
  return tableNo;
};

const getTableDisplayName = (key: string) => {
  if (!key) return "";
  if (key.startsWith("vip_")) return key.substring(4);
  if (key.startsWith("reg_")) return key.substring(4);
  return key;
};

const isTableVip = (key: string) => {
  return key.startsWith("vip_");
};

const getTableKey = (name: string, isVip: boolean) => {
  const clean = name.trim().replace(/^(vip_|reg_)/i, '');
  return isVip ? `vip_${clean}` : `reg_${clean}`;
};

const normalizeConfigs = (rawConfigs: Record<string, { capacity: number; isVip?: boolean }>) => {
  const normalized: Record<string, { capacity: number; isVip?: boolean }> = {};
  Object.entries(rawConfigs).forEach(([key, val]) => {
    if (key.startsWith('vip_') || key.startsWith('reg_')) {
      normalized[key] = val;
    } else {
      const isVip = !!val.isVip;
      const clean = key.trim();
      const newKey = isVip ? `vip_${clean}` : `reg_${clean}`;
      normalized[newKey] = { capacity: val.capacity, isVip };
    }
  });
  return normalized;
};

interface SeatingManagerProps {
  rsvps: any[];
  setRsvps: React.Dispatch<React.SetStateAction<any[]>>;
  weddingId: string;
  settings: any;
}

export function SeatingManager({ rsvps, setRsvps, weddingId, settings }: SeatingManagerProps) {
  // Views: 'map' (Visual Floor Plan) or 'logs' (Arrival Logs)
  const [activeSubTab, setActiveSubTab] = useState<'map' | 'logs'>('map');
  const [isSeatingBoardOpen, setIsSeatingBoardOpen] = useState(false);
  
  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [tableFilter, setTableFilter] = useState<string>("all"); // "all", "assigned", "unassigned"
  const [checkInFilter, setCheckInFilter] = useState<string>("all"); // "all", "checked-in", "pending"
  const [attendanceFilter, setAttendanceFilter] = useState<string>("yes"); // default "yes" for seating
  
  // Table detail edit modals / side panels
  const [activeTableDetail, setActiveTableDetail] = useState<string | null>(null);
  
  // New table form
  const [isAddTableModalOpen, setIsAddTableModalOpen] = useState(false);
  const [newTableName, setNewTableName] = useState("");
  const [newTableCapacity, setNewTableCapacity] = useState(8);
  const [newTableIsVip, setNewTableIsVip] = useState(false);

  // Table Edit details (inside the modal)
  const [editTableName, setEditTableName] = useState("");
  const [editTableCapacity, setEditTableCapacity] = useState(8);
  const [editTableIsVip, setEditTableIsVip] = useState(false);
  const [assignSearchQuery, setAssignSearchQuery] = useState("");
  const [tableCapacityAlert, setTableCapacityAlert] = useState<string | null>(null);

  const [editingGuestTableId, setEditingGuestTableId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Share with Coordinator Modal
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isActionsDropdownOpen, setIsActionsDropdownOpen] = useState(false);
  const [isGeneratingWord, setIsGeneratingWord] = useState(false);
  const coordinatorPortalUrl = getPublicSiteUrl(`/site/${weddingId}/coordinator`);

  const copyCoordinatorLink = () => {
    navigator.clipboard.writeText(coordinatorPortalUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  // Load / persist table configurations in real-time from Firestore, falling back to localStorage
  const [tableConfigs, setTableConfigs] = useState<Record<string, { capacity: number; isVip?: boolean }>>(() => {
    try {
      const saved = localStorage.getItem(`tables_config_${weddingId}`);
      if (saved) {
        return normalizeConfigs(JSON.parse(saved));
      }
    } catch (e) {
      console.error("Failed to load local table configurations:", e);
    }
    // Minimal fallback while loading
    const defaults: Record<string, { capacity: number; isVip?: boolean }> = {};
    for (let i = 1; i <= 10; i++) {
      const isVip = i === 1;
      const key = isVip ? `vip_Table ${i}` : `reg_Table ${i}`;
      defaults[key] = { capacity: 8, isVip };
    }
    return defaults;
  });

  // Live real-time Firestore sync of table configurations
  useEffect(() => {
    if (!weddingId) return;

    const unsub = onSnapshot(doc(db, 'settings', weddingId), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.tableConfigs) {
          const normalized = normalizeConfigs(data.tableConfigs);
          setTableConfigs(normalized);
          try {
            localStorage.setItem(`tables_config_${weddingId}`, JSON.stringify(normalized));
          } catch (e) {}
        } else {
          // Initialize tableConfigs in Firestore if it doesn't exist yet
          const defaults: Record<string, { capacity: number; isVip?: boolean }> = {};
          try {
            const saved = localStorage.getItem(`tables_config_${weddingId}`);
            if (saved) {
              Object.assign(defaults, normalizeConfigs(JSON.parse(saved)));
            }
          } catch (e) {}

          if (Object.keys(defaults).length === 0) {
            for (let i = 1; i <= 10; i++) {
              const isVip = i === 1;
              const key = isVip ? `vip_Table ${i}` : `reg_Table ${i}`;
              defaults[key] = { capacity: 8, isVip };
            }
          }

          updateDoc(doc(db, 'settings', weddingId), {
            tableConfigs: defaults
          }).catch(err => {
            console.error("Error initializing tableConfigs in database:", err);
          });
        }
      }
    }, (err) => {
      console.error("Failed to subscribe to live table configurations:", err);
    });

    return () => unsub();
  }, [weddingId]);

  // Ensure all tables assigned in the actual rsvps exist in tableConfigs with at least default settings
  const mergedTableConfigs = useMemo(() => {
    const configs = { ...tableConfigs };
    rsvps.forEach(r => {
      if (r.tableNo) {
        const rawTable = r.tableNo.trim();
        const tableKey = (rawTable.startsWith('vip_') || rawTable.startsWith('reg_'))
          ? rawTable
          : (r.isVip ? `vip_${rawTable}` : `reg_${rawTable}`);
        
        if (!configs[tableKey]) {
          configs[tableKey] = { capacity: 8, isVip: tableKey.startsWith('vip_') };
        }
      }
    });
    return configs;
  }, [rsvps, tableConfigs]);

  // Sync active edit states when selecting a table for editing
  useEffect(() => {
    if (activeTableDetail) {
      const config = mergedTableConfigs[activeTableDetail] || { capacity: 8, isVip: false };
      setEditTableName(getTableDisplayName(activeTableDetail));
      setEditTableCapacity(config.capacity);
      setEditTableIsVip(!!config.isVip);
      setAssignSearchQuery("");
      setTableCapacityAlert(null);
    }
  }, [activeTableDetail, mergedTableConfigs]);

  // QR Code URL for the guest-facing seat-finder
  const seatFinderUrl = useMemo(() => {
    return getPublicSiteUrl(`/site/${weddingId}/seat-finder`);
  }, [weddingId]);

  // Download QR Code SVG
  const downloadQRCode = () => {
    const svg = document.getElementById("seating-qr-code-svg");
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const img = new Image();
    img.onload = () => {
      canvas.width = 600;
      canvas.height = 600;
      if (ctx) {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, 600, 600);
        ctx.drawImage(img, 50, 50, 500, 500);
        const pngFile = canvas.toDataURL("image/png");
        const downloadLink = document.createElement("a");
        downloadLink.download = `${settings?.coupleNames || 'Wedding'}_ScanToSeat_QR.png`;
        downloadLink.href = pngFile;
        downloadLink.click();
      }
    };
    img.src = "data:image/svg+xml;base64," + btoa(svgData);
  };

  // Stats calculation
  const stats = useMemo(() => {
    const confirmedYes = rsvps.filter(r => r.attendance === 'yes');
    const checkedIn = rsvps.filter(r => r.isCheckIn);
    const assignedSeating = confirmedYes.filter(r => r.tableNo);

    return {
      totalGuests: rsvps.length,
      confirmedYes: confirmedYes.length,
      checkedIn: checkedIn.length,
      assignedSeating: assignedSeating.length,
      unassignedSeating: confirmedYes.length - assignedSeating.length,
      checkInPercentage: confirmedYes.length > 0 ? Math.round((checkedIn.length / confirmedYes.length) * 100) : 0,
      seatingPercentage: confirmedYes.length > 0 ? Math.round((assignedSeating.length / confirmedYes.length) * 100) : 0
    };
  }, [rsvps]);

  // Group guests by table name
  const tables = useMemo(() => {
    const map: Record<string, any[]> = {};
    
    // Ensure all configured tables are listed even if empty
    Object.keys(mergedTableConfigs).forEach(t => {
      map[t] = [];
    });

    rsvps.forEach(r => {
      if (r.tableNo) {
        const rawTable = r.tableNo.trim();
        const tableKey = (rawTable.startsWith('vip_') || rawTable.startsWith('reg_'))
          ? rawTable
          : (r.isVip ? `vip_${rawTable}` : `reg_${rawTable}`);
        
        if (!map[tableKey]) map[tableKey] = [];
        map[tableKey].push(r);
      }
    });

    const sortedEntries = Object.entries(map).sort((a, b) => {
      const isVipA = isTableVip(a[0]);
      const isVipB = isTableVip(b[0]);
      
      // VIP tables always together at the top
      if (isVipA && !isVipB) return -1;
      if (!isVipA && isVipB) return 1;
      
      const nameA = getTableDisplayName(a[0]);
      const nameB = getTableDisplayName(b[0]);
      return nameA.localeCompare(nameB, undefined, { numeric: true, sensitivity: 'base' });
    });
    
    // Sort guests within each table alphabetically by formatted name
    sortedEntries.forEach(([_, guests]) => {
      guests.sort((a, b) => formatNameLastFirst(a.name).localeCompare(formatNameLastFirst(b.name)));
    });

    return sortedEntries;
  }, [rsvps, mergedTableConfigs]);

  // List of guests who are Confirmed YES and have no assigned table
  const unassignedGuests = useMemo(() => {
    const unassigned = rsvps.filter(r => r.attendance === 'yes' && !r.tableNo);
    return [...unassigned].sort((a, b) => formatNameLastFirst(a.name).localeCompare(formatNameLastFirst(b.name)));
  }, [rsvps]);

  const filteredUnassignedForModal = useMemo(() => {
    const filtered = unassignedGuests.filter(g => 
      g.name.toLowerCase().includes(assignSearchQuery.toLowerCase()) ||
      (g.group && g.group.toLowerCase().includes(assignSearchQuery.toLowerCase()))
    );
    return [...filtered].sort((a, b) => formatNameLastFirst(a.name).localeCompare(formatNameLastFirst(b.name)));
  }, [unassignedGuests, assignSearchQuery]);

  // Filtered guests for Registry list
  const filteredGuests = useMemo(() => {
    const filtered = rsvps.filter(guest => {
      // 1. Search Match
      const matchesSearch = guest.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            (guest.group && guest.group.toLowerCase().includes(searchQuery.toLowerCase()));
      if (!matchesSearch) return false;

      // 2. Table Filter
      if (tableFilter === 'assigned' && !guest.tableNo) return false;
      if (tableFilter === 'unassigned' && guest.tableNo) return false;

      // 3. Check-In Filter
      if (checkInFilter === 'checked-in' && !guest.isCheckIn) return false;
      if (checkInFilter === 'pending' && guest.isCheckIn) return false;

      // 4. RSVP Attendance Filter
      if (attendanceFilter !== 'all' && guest.attendance !== attendanceFilter) return false;

      return true;
    });

    return [...filtered].sort((a, b) => formatNameLastFirst(a.name).localeCompare(formatNameLastFirst(b.name)));
  }, [rsvps, searchQuery, tableFilter, checkInFilter, attendanceFilter]);

  // Real-time checked-in arrival logs
  const arrivalLogs = useMemo(() => {
    return rsvps
      .filter(r => r.isCheckIn)
      .sort((a, b) => {
        const parseTime = (val: any) => {
          if (!val) return 0;
          if (typeof val.toMillis === 'function') return val.toMillis();
          if (val.seconds) return val.seconds * 1000;
          if (val instanceof Date) return val.getTime();
          if (typeof val === 'string') {
            const parsed = Date.parse(val);
            return isNaN(parsed) ? 0 : parsed;
          }
          return 0;
        };
        return parseTime(b.checkInTime) - parseTime(a.checkInTime); // newest first
      });
  }, [rsvps]);

  // Search filter specifically for logs
  const filteredLogs = useMemo(() => {
    if (!searchQuery) return arrivalLogs;
    const queryLower = searchQuery.toLowerCase();
    return arrivalLogs.filter(log => 
      (log.name || "").toLowerCase().includes(queryLower) ||
      (log.tableNo ? formatTableNo(log.tableNo) : "").toLowerCase().includes(queryLower) ||
      (log.group || "").toLowerCase().includes(queryLower)
    );
  }, [arrivalLogs, searchQuery]);

  // Assign guest to table (enforcing maximum seat capacity)
  const handleAssignGuestToTable = async (guestId: string, tableKey: string) => {
    if (updatingId !== null) return;
    const cleanTableKey = tableKey.trim();
    const isVip = isTableVip(cleanTableKey);

    // Check current seat count against configured maximum seats
    const seatedCount = rsvps.filter((r) => {
      if (r.id === guestId) return false;
      return resolveGuestTableKey(r) === cleanTableKey;
    }).length;
    const maxSeats =
      activeTableDetail === cleanTableKey
        ? editTableCapacity
        : (mergedTableConfigs[cleanTableKey]?.capacity || 8);

    if (seatedCount >= maxSeats) {
      setTableCapacityAlert(
        `${formatTableNo(cleanTableKey)} is full (${seatedCount}/${maxSeats} seats). Unseat a guest or increase seat capacity before assigning more.`
      );
      return;
    }

    setTableCapacityAlert(null);
    setUpdatingId(guestId);
    try {
      const docRef = doc(db, 'rsvps', guestId);
      await updateDoc(docRef, {
        tableNo: cleanTableKey,
        placement: cleanTableKey, // keep in sync
        isVip: isVip,
        updatedAt: serverTimestamp()
      });
      setRsvps(prev => prev.map(r => r.id === guestId ? { ...r, tableNo: cleanTableKey, placement: cleanTableKey, isVip } : r));
    } catch (err) {
      console.error("Error assigning guest to table:", err);
    } finally {
      setUpdatingId(null);
    }
  };

  // Remove guest from table (make unassigned)
  const handleUnseatGuest = async (guestId: string) => {
    setTableCapacityAlert(null);
    setUpdatingId(guestId);
    try {
      const docRef = doc(db, 'rsvps', guestId);
      await updateDoc(docRef, {
        tableNo: deleteField(),
        placement: deleteField(),
        updatedAt: serverTimestamp()
      });
      setRsvps(prev => prev.map(r => {
        if (r.id === guestId) {
          const updated = { ...r };
          delete updated.tableNo;
          delete updated.placement;
          return updated;
        }
        return r;
      }));
    } catch (err) {
      console.error("Error unseating guest:", err);
    } finally {
      setUpdatingId(null);
    }
  };

  // Create table
  const handleAddTable = async () => {
    const cleanName = newTableName.trim();
    if (!cleanName) return;
    const isVip = newTableIsVip;
    const tableKey = getTableKey(cleanName, isVip);
    
    const existingTable = tableConfigs[tableKey];
    if (existingTable) {
      alert(`A ${isVip ? 'VIP' : 'Regular'} table with this name already exists!`);
      return;
    }
    
    const nextConfigs = {
      ...tableConfigs,
      [tableKey]: { capacity: newTableCapacity, isVip: isVip }
    };

    setUpdatingId("table-add");
    try {
      await updateDoc(doc(db, 'settings', weddingId), {
        tableConfigs: nextConfigs
      });
      setNewTableName("");
      setNewTableCapacity(8);
      setNewTableIsVip(false);
      setIsAddTableModalOpen(false);
    } catch (err) {
      console.error("Error adding table to database:", err);
      alert("Failed to create table. Please try again.");
    } finally {
      setUpdatingId(null);
    }
  };

  // Save Table Configuration Updates
  const handleSaveTableConfig = async () => {
    if (!activeTableDetail) return;
    const oldKey = activeTableDetail.trim();
    const newNameInput = editTableName.trim();
    if (!newNameInput) return;

    const newKey = getTableKey(newNameInput, editTableIsVip);

    if (oldKey !== newKey) {
      const targetTable = tableConfigs[newKey];
      if (targetTable) {
        alert(`A table with name "${newNameInput}" and the same VIP status already exists!`);
        return;
      }
    }

    setUpdatingId("table-config-save");
    try {
      const guestsAtTable = rsvps.filter(r => {
        if (!r.tableNo) return false;
        const currentKey = (r.tableNo.startsWith('vip_') || r.tableNo.startsWith('reg_'))
          ? r.tableNo
          : (r.isVip ? `vip_${r.tableNo.trim()}` : `reg_${r.tableNo.trim()}`);
        return currentKey === oldKey;
      });

      const batch = writeBatch(db);

      // 1. Update all guest positions atomically
      for (const guest of guestsAtTable) {
        const docRef = doc(db, 'rsvps', guest.id);
        batch.update(docRef, {
          tableNo: newKey,
          placement: newKey,
          isVip: editTableIsVip,
          updatedAt: serverTimestamp()
        });
      }

      // 2. Update table configs inside settings document atomically
      const nextConfigs = { ...tableConfigs };
      delete nextConfigs[oldKey];
      nextConfigs[newKey] = {
        capacity: editTableCapacity,
        isVip: editTableIsVip
      };

      const settingsRef = doc(db, 'settings', weddingId);
      batch.update(settingsRef, {
        tableConfigs: nextConfigs
      });

      // Commit everything atomically
      await batch.commit();

      setActiveTableDetail(newKey);
    } catch (err) {
      console.error("Error saving table config atomically:", err);
      alert("Failed to save changes. Please try again.");
    } finally {
      setUpdatingId(null);
    }
  };

  // Delete Table config and unseat its guests
  const handleDeleteTable = async (tableKey: string) => {
    const cleanKey = tableKey.trim();
    if (!confirm(`Are you sure you want to delete "${formatTableNo(cleanKey)}"? This will unseat all ${tables.find(t => t[0] === cleanKey)?.[1].length || 0} guests currently assigned to it.`)) return;

    setUpdatingId("table-delete");
    try {
      const guestsAtTable = rsvps.filter(r => {
        if (!r.tableNo) return false;
        const currentKey = (r.tableNo.startsWith('vip_') || r.tableNo.startsWith('reg_'))
          ? r.tableNo
          : (r.isVip ? `vip_${r.tableNo.trim()}` : `reg_${r.tableNo.trim()}`);
        return currentKey === cleanKey;
      });

      const batch = writeBatch(db);

      // 1. Unseat all guests atomically
      for (const guest of guestsAtTable) {
        const docRef = doc(db, 'rsvps', guest.id);
        batch.update(docRef, {
          tableNo: deleteField(),
          placement: deleteField(),
          updatedAt: serverTimestamp()
        });
      }

      // 2. Remove from tableConfigs map atomically
      const nextConfigs = { ...tableConfigs };
      delete nextConfigs[cleanKey];

      const settingsRef = doc(db, 'settings', weddingId);
      batch.update(settingsRef, {
        tableConfigs: nextConfigs
      });

      // Commit everything atomically
      await batch.commit();

      setActiveTableDetail(null);
    } catch (err) {
      console.error("Error deleting table atomically:", err);
      alert("Failed to delete table. Please try again.");
    } finally {
      setUpdatingId(null);
    }
  };

  // Handle individual updates (guest row details)
  const handleUpdateGuestDetails = async (guestId: string, updates: { tableNo?: string; group?: string; isVip?: boolean }) => {
    setUpdatingId(guestId);
    try {
      const docRef = doc(db, 'rsvps', guestId);
      const updateData: any = {
         updatedAt: serverTimestamp()
      };
      
      if (updates.tableNo !== undefined) {
        const cleanTableKey = updates.tableNo.trim();
        updateData.tableNo = cleanTableKey || deleteField();
        updateData.placement = cleanTableKey || deleteField(); // keep in sync
        if (cleanTableKey) {
          updateData.isVip = isTableVip(cleanTableKey);
        }
      }
      if (updates.group !== undefined) {
        updateData.group = updates.group || deleteField();
      }
      if (updates.isVip !== undefined) {
        updateData.isVip = updates.isVip;
      }
      
      await updateDoc(docRef, updateData);
      
      // Update local state
      setRsvps(prev => prev.map(r => {
        if (r.id === guestId) {
          const updated = { ...r };
          if (updates.tableNo !== undefined) {
            const cleanTableKey = updates.tableNo.trim();
            updated.tableNo = cleanTableKey || undefined;
            updated.placement = cleanTableKey || undefined;
            if (cleanTableKey) {
              updated.isVip = isTableVip(cleanTableKey);
            }
          }
          if (updates.group !== undefined) {
            updated.group = updates.group || undefined;
          }
          if (updates.isVip !== undefined) {
            updated.isVip = updates.isVip;
          }
          return updated;
        }
        return r;
      }));
      setEditingGuestTableId(null);
    } catch (err) {
      console.error("Error updating guest details:", err);
    } finally {
      setUpdatingId(null);
    }
  };

  // Toggle guest check-in
  const handleToggleCheckIn = async (guest: any) => {
    setUpdatingId(guest.id);
    const nextCheckedState = !guest.isCheckIn;
    try {
      const docRef = doc(db, 'rsvps', guest.id);
      await updateDoc(docRef, {
        isCheckIn: nextCheckedState,
        checkInTime: nextCheckedState ? serverTimestamp() : deleteField(),
        eventStatus: nextCheckedState ? 'Present' : 'Pending', // sync eventStatus
        updatedAt: serverTimestamp()
      });
      setRsvps(prev => prev.map(r => r.id === guest.id ? { ...r, isCheckIn: nextCheckedState, eventStatus: nextCheckedState ? 'Present' : 'Pending', checkInTime: nextCheckedState ? new Date() : undefined } : r));
    } catch (err) {
      console.error("Error toggling guest check-in:", err);
    } finally {
      setUpdatingId(null);
    }
  };

  // Helper: normalize table key for any guest
  const resolveGuestTableKey = (g: any): string => {
    if (!g?.tableNo) return "";
    const rawTable = String(g.tableNo).trim();
    if (!rawTable) return "";
    if (rawTable.startsWith('vip_') || rawTable.startsWith('reg_')) return rawTable;
    return g.isVip ? `vip_${rawTable}` : `reg_${rawTable}`;
  };

  // Helper: resolve parent guest for a companion record
  const findParentGuest = (companion: any) => {
    if (!companion?.companionOf) return null;
    const targetName = String(companion.companionOf).replace(/\s+Group$/i, '').trim().toLowerCase();
    return rsvps.find(
      (r) => !r.isPlusOne && (r.name || '').trim().toLowerCase() === targetName
    ) || null;
  };

  // Helper: collect all companions linked to a main guest
  const getLinkedCompanions = (mainGuest: any) => {
    const mainNameLower = (mainGuest?.name || '').trim().toLowerCase();
    if (!mainNameLower) return [];

    const matched: any[] = [];
    const seenNames = new Set<string>();

    // 1. Separate RSVP docs marked isPlusOne
    rsvps.forEach((c) => {
      if (!c.isPlusOne || c.approved === false) return;
      const compOf = (c.companionOf || '').replace(/\s+Group$/i, '').trim().toLowerCase();
      if (compOf === mainNameLower) {
        const key = (c.name || '').trim().toLowerCase();
        if (key) seenNames.add(key);
        matched.push(c);
      }
    });

    // 2. Embedded companionsList array (if not already in rsvps)
    if (Array.isArray(mainGuest.companionsList)) {
      mainGuest.companionsList.forEach((c: any) => {
        const cName = typeof c === 'string' ? c : c?.name;
        const clean = (cName || '').trim();
        if (clean && !seenNames.has(clean.toLowerCase())) {
          seenNames.add(clean.toLowerCase());
          matched.push({
            id: `${mainGuest.id}-comp-${clean}`,
            name: clean,
            isPlusOne: true,
            companionOf: mainGuest.name,
            group: mainGuest.group || '',
            attendance: mainGuest.attendance,
            tableNo: c?.tableNo || mainGuest.tableNo,
          });
        }
      });
    }

    // 3. Legacy plusOneName field (if not already included)
    if (typeof mainGuest.plusOneName === 'string' && mainGuest.plusOneName.trim()) {
      const clean = mainGuest.plusOneName.trim();
      if (!seenNames.has(clean.toLowerCase())) {
        seenNames.add(clean.toLowerCase());
        matched.push({
          id: `${mainGuest.id}-plusone`,
          name: clean,
          isPlusOne: true,
          companionOf: mainGuest.name,
          group: mainGuest.group || '',
          attendance: mainGuest.attendance,
          tableNo: mainGuest.tableNo,
        });
      }
    }

    return matched;
  };

  // Build seating export grouped per table (companions nested under owner; shared emittedIds prevents duplicates)
  const buildGroupedSeatingExport = () => {
    const groups: {
      tableTitle: string;
      guestCount: number;
      rows: {
        fullName: string;
        companionLines: string[];
        group: string;
      }[];
    }[] = [];

    const emittedIds = new Set<string>();

    const buildRowsForGuestList = (guestList: any[], tableKey: string | null) => {
      const rows: {
        fullName: string;
        companionLines: string[];
        group: string;
      }[] = [];
      let totalPax = 0;

      guestList.forEach((guest) => {
        if (emittedIds.has(guest.id)) return;

        if (!guest.isPlusOne) {
          emittedIds.add(guest.id);
          totalPax += 1;
          const allCompanions = getLinkedCompanions(guest).filter((c) => c.attendance !== 'no');
          const companionLines: string[] = [];

          allCompanions.forEach((comp) => {
            const compTableKey = resolveGuestTableKey(comp);
            const belongsHere = tableKey
              ? !compTableKey || compTableKey === tableKey
              : !compTableKey;
            if (belongsHere && (!comp.id || !emittedIds.has(comp.id))) {
              if (comp.id) emittedIds.add(comp.id);
              companionLines.push(formatNameLastFirst(comp.name));
              totalPax += 1;
            }
          });

          rows.push({
            fullName: `${formatNameLastFirst(guest.name)}${guest.isVip ? ' (VIP)' : ''}`,
            companionLines,
            group: guest.group || '—',
          });
        } else {
          emittedIds.add(guest.id);
          totalPax += 1;
          const parent = findParentGuest(guest);
          const parentName =
            parent?.name ||
            (guest.companionOf ? String(guest.companionOf).replace(/\s+Group$/i, '').trim() : '');
          rows.push({
            fullName: formatNameLastFirst(guest.name),
            companionLines: [
              parentName ? `Companion of ${formatNameLastFirst(parentName)}` : 'Companion',
            ],
            group: guest.group || parent?.group || '—',
          });
        }
      });

      return { rows, totalPax };
    };

    tables.forEach(([tableKey, guests]) => {
      const { rows, totalPax } = buildRowsForGuestList(guests, tableKey);
      if (rows.length > 0) {
        groups.push({
          tableTitle: formatTableNo(tableKey),
          guestCount: totalPax,
          rows,
        });
      }
    });

    if (unassignedGuests.length > 0) {
      const { rows, totalPax } = buildRowsForGuestList(unassignedGuests, null);
      if (rows.length > 0) {
        groups.push({
          tableTitle: 'Unassigned Guests',
          guestCount: totalPax,
          rows,
        });
      }
    }

    return groups;
  };

  // Download Word (.docx) Seating Chart — separated per table
  const handleDownloadWord = async () => {
    setIsGeneratingWord(true);
    try {
      const eventName = settings?.coupleNames || settings?.titleHeader || 'Our Wedding';
      const rawDate = settings?.weddingDate;
      const eventDate = rawDate
        ? new Date(rawDate).toLocaleDateString(undefined, {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })
        : 'Date TBD';

      const tableGroups = buildGroupedSeatingExport();

      const docChildren: (Paragraph | Table)[] = [
        new Paragraph({
          text: `${eventName} — Table Seating Chart`,
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
          spacing: { after: 120 },
        }),
        new Paragraph({
          children: [
            new TextRun({ text: 'Event Date: ', bold: true }),
            new TextRun({ text: eventDate }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 280 },
        }),
      ];

      if (tableGroups.length === 0) {
        docChildren.push(
          new Paragraph({
            children: [
              new TextRun({
                text: 'No seated guests available.',
                italics: true,
                size: 20,
                color: '64748B',
              }),
            ],
            alignment: AlignmentType.CENTER,
            spacing: { before: 240 },
          })
        );
      } else {
        tableGroups.forEach((tbl, groupIdx) => {
          const paxLabel = `${tbl.guestCount} ${tbl.guestCount === 1 ? 'guest' : 'guests'}`;

          // Dedicated heading for each table (keepNext keeps heading attached to its table)
          docChildren.push(
            new Paragraph({
              heading: HeadingLevel.HEADING_2,
              keepNext: true,
              spacing: { before: groupIdx === 0 ? 120 : 360, after: 100 },
              children: [
                new TextRun({
                  text: tbl.tableTitle,
                  bold: true,
                  size: 26,
                  color: '0F172A',
                }),
                new TextRun({
                  text: `   (${paxLabel})`,
                  size: 20,
                  color: '64748B',
                }),
              ],
            })
          );

          const tableHeaders = new TableRow({
            tableHeader: true,
            children: [
              new TableCell({
                width: { size: 8, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: '#', bold: true, color: 'FFFFFF', size: 18 })],
                    alignment: AlignmentType.CENTER,
                  }),
                ],
                shading: { fill: '0F172A', type: ShadingType.CLEAR, color: 'auto' },
              }),
              new TableCell({
                width: { size: 62, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: 'FULL NAME', bold: true, color: 'FFFFFF', size: 18 })],
                  }),
                ],
                shading: { fill: '0F172A', type: ShadingType.CLEAR, color: 'auto' },
              }),
              new TableCell({
                width: { size: 30, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: 'GROUP', bold: true, color: 'FFFFFF', size: 18 })],
                  }),
                ],
                shading: { fill: '0F172A', type: ShadingType.CLEAR, color: 'auto' },
              }),
            ],
          });

          const dataRows = tbl.rows.map((row, idx) => {
            const bgFill = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
            const fullNameParagraphs = [
              new Paragraph({
                children: [
                  new TextRun({ text: row.fullName, bold: true, size: 18, color: '0F172A' }),
                ],
              }),
              ...row.companionLines.map(
                (compName) =>
                  new Paragraph({
                    children: [new TextRun({ text: compName, size: 16, color: '94A3B8' })],
                    spacing: { before: 40 },
                  })
              ),
            ];

            return new TableRow({
              children: [
                new TableCell({
                  width: { size: 8, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: `${idx + 1}`, size: 18, color: '475569' })],
                      alignment: AlignmentType.CENTER,
                    }),
                  ],
                  shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
                }),
                new TableCell({
                  width: { size: 62, type: WidthType.PERCENTAGE },
                  children: fullNameParagraphs,
                  shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
                }),
                new TableCell({
                  width: { size: 30, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: row.group, size: 18, color: '334155' })],
                    }),
                  ],
                  shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
                }),
              ],
            });
          });

          docChildren.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [tableHeaders, ...dataRows],
            })
          );
        });
      }

      const wordDoc = new Document({
        sections: [
          {
            properties: {},
            children: docChildren,
          },
        ],
      });

      const blob = await Packer.toBlob(wordDoc);
      const cleanFileName = String(eventName).replace(/[^a-zA-Z0-9_-]/g, '_');
      saveAs(blob, `${cleanFileName}_Table_Seating.docx`);
    } catch (err) {
      console.error('Error generating Table Seating Word document:', err);
      alert('Failed to generate Word document. Please try again.');
    } finally {
      setIsGeneratingWord(false);
    }
  };

  // Print function (without Status, with Companions)
  const handlePrintSeating = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    
    let tablesHtml = "";
    tables.forEach(([tableKey, guests]) => {
      const renderedGuestIds = new Set<string>();
      const listItems: string[] = [];

      guests.forEach((g) => {
        if (renderedGuestIds.has(g.id)) return;
        if (!g.isPlusOne) {
          renderedGuestIds.add(g.id);
          const comps = getLinkedCompanions(g).filter((c) => {
            const cTable = resolveGuestTableKey(c);
            return c.attendance !== 'no' && (!cTable || cTable === tableKey);
          });
          listItems.push(`<li>${formatNameLastFirst(g.name)}${g.isVip ? ' <span>(VIP)</span>' : ''}</li>`);
          comps.forEach((c) => {
            if (c.id) renderedGuestIds.add(c.id);
            listItems.push(`<li>${formatNameLastFirst(c.name)} <span>(Companion of ${formatNameLastFirst(g.name)})</span></li>`);
          });
        } else {
          renderedGuestIds.add(g.id);
          const parent = findParentGuest(g);
          const parentName = parent?.name || (g.companionOf ? String(g.companionOf).replace(/\s+Group$/i, '').trim() : '');
          listItems.push(`<li>${formatNameLastFirst(g.name)} <span>(${parentName ? `Companion of ${formatNameLastFirst(parentName)}` : 'Companion'})</span></li>`);
        }
      });

      tablesHtml += `
        <div class="table-card">
          <h3>${formatTableNo(tableKey)} (${listItems.length} Seated)</h3>
          <ul>
            ${listItems.join('')}
          </ul>
        </div>
      `;
    });

    let unassignedHtml = "";
    if (unassignedGuests.length > 0) {
      unassignedHtml = `
        <div class="table-card unassigned">
          <h3>Unassigned Guests (${unassignedGuests.length})</h3>
          <ul>
            ${unassignedGuests.map(g => `<li>${formatNameLastFirst(g.name)}${g.isPlusOne ? ' <span>(Companion)</span>' : ''}</li>`).join('')}
          </ul>
        </div>
      `;
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>${settings?.coupleNames || 'Our Wedding'} - Seating Chart</title>
          <style>
            body { font-family: system-ui, sans-serif; padding: 40px; color: #1A1715; background: #FFFEFB; }
            h1 { font-family: serif; font-size: 32px; text-align: center; margin-bottom: 5px; color: #1A1715; }
            .subtitle { text-align: center; color: #524C44; font-size: 13px; margin-bottom: 40px; }
            .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 24px; }
            .table-card { border: 1px solid #D6D0C4; padding: 20px; border-radius: 4px; background: #FFFEFB; }
            .table-card h3 { margin-top: 0; font-size: 18px; border-bottom: 2px solid #C55221; padding-bottom: 8px; color: #1A1715; }
            .table-card ul { padding-left: 20px; margin-bottom: 0; }
            .table-card li { margin-bottom: 6px; font-size: 14px; color: #1A1715; }
            .table-card span { font-size: 10px; color: #524C44; font-weight: bold; text-transform: uppercase; margin-left: 6px; }
            .unassigned { border-style: dashed; background: #F8F6F1; }
            .unassigned h3 { border-bottom-color: #D6D0C4; }
            @media print {
              body { padding: 0; }
              .grid { grid-template-columns: repeat(2, 1fr); }
            }
          </style>
        </head>
        <body>
          <h1>${settings?.coupleNames || 'Our Wedding'}</h1>
          <p class="subtitle">Official Seating Assignments & Guest List • Generated on ${new Date().toLocaleDateString()}</p>
          <div class="grid">
            ${tablesHtml}
            ${unassignedHtml}
          </div>
          <script>window.print();</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-8">
      
      {/* 1. Editorial Header with View Switcher & Action Toolbar */}
      <div className="pb-6 border-b border-[#D6D0C4] space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[#524C44]">
              <MapPin size={13} className="text-[#C55221]" />
              <span>Management Portal</span>
              <span className="text-[#D6D0C4]">/</span>
              <span className="text-[#1A1715] font-bold">Table Seating</span>
            </div>
            <h2 className="font-display-impeccable font-bold text-2xl md:text-3xl text-[#1A1715] leading-tight">
              Table Seating & Check-In
            </h2>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={handleDownloadWord}
              disabled={isGeneratingWord}
              className="inline-flex items-center gap-2 bg-[#FFFEFB] hover:bg-[#EFECE5] text-[#1A1715] border border-[#D6D0C4] hover:border-[#C55221]/60 px-4 py-2.5 rounded-sm font-mono text-[10px] font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer disabled:opacity-50"
            >
              <FileText size={14} className="text-[#C55221]" />
              <span>{isGeneratingWord ? 'Generating...' : 'Download Word (.docx)'}</span>
            </button>

            <div className="relative">
              <button
                onClick={() => setIsActionsDropdownOpen(!isActionsDropdownOpen)}
                className="inline-flex items-center gap-2 bg-[#C55221] hover:bg-[#9F3E16] text-white px-4 py-2.5 rounded-sm font-mono text-[10px] font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer border border-[#9F3E16]"
              >
                <Settings size={14} className="text-white" />
                <span>Planner Actions</span>
                <ChevronDown size={13} className={`transition-transform duration-200 ${isActionsDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {isActionsDropdownOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40 bg-transparent" 
                    onClick={() => setIsActionsDropdownOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-64 rounded-sm bg-[#FFFEFB] border border-[#D6D0C4] shadow-xl py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                    <button
                      onClick={() => {
                        setIsSeatingBoardOpen(true);
                        setIsActionsDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs font-semibold text-[#1A1715] hover:text-[#C55221] hover:bg-[#F8F6F1] transition-colors flex items-center gap-3 border-none bg-transparent cursor-pointer"
                    >
                      <QrCode size={15} className="text-[#C55221] shrink-0" />
                      <span>Entrance Seating Board</span>
                    </button>

                    <button
                      onClick={() => {
                        handleDownloadWord();
                        setIsActionsDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs font-semibold text-[#1A1715] hover:text-[#C55221] hover:bg-[#F8F6F1] transition-colors flex items-center gap-3 border-none bg-transparent cursor-pointer"
                    >
                      <FileText size={15} className="text-[#C55221] shrink-0" />
                      <span>Download Word (.docx)</span>
                    </button>

                    <button
                      onClick={() => {
                        handlePrintSeating();
                        setIsActionsDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs font-semibold text-[#1A1715] hover:text-[#C55221] hover:bg-[#F8F6F1] transition-colors flex items-center gap-3 border-none bg-transparent cursor-pointer"
                    >
                      <Printer size={15} className="text-[#524C44] shrink-0" />
                      <span>Print Seating Chart</span>
                    </button>

                    <div className="h-px bg-[#D6D0C4]/60 my-1.5" />

                    <button
                      onClick={() => {
                        setIsShareModalOpen(true);
                        setIsActionsDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs font-semibold text-[#1A1715] hover:text-[#C55221] hover:bg-[#F8F6F1] transition-colors flex items-center gap-3 border-none bg-transparent cursor-pointer"
                    >
                      <Share2 size={15} className="text-[#C55221] shrink-0" />
                      <span>Share with Coordinator</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* View Switcher Subtabs */}
        <div className="inline-flex p-1 bg-[#EFECE5] rounded-sm border border-[#D6D0C4]">
          <button
            onClick={() => setActiveSubTab('map')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-sm font-mono text-[10px] font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer border-none ${
              activeSubTab === 'map' 
                ? 'bg-[#FFFEFB] text-[#C55221] shadow-xs' 
                : 'text-[#524C44] hover:text-[#1A1715] bg-transparent'
            }`}
          >
            <LayoutGrid size={13} className={activeSubTab === 'map' ? 'text-[#C55221]' : 'text-[#524C44]/70'} />
            <span>Floor Plan</span>
          </button>
          <button
            onClick={() => setActiveSubTab('logs')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-sm font-mono text-[10px] font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer border-none ${
              activeSubTab === 'logs' 
                ? 'bg-[#FFFEFB] text-[#C55221] shadow-xs' 
                : 'text-[#524C44] hover:text-[#1A1715] bg-transparent'
            }`}
          >
            <Clock size={13} className={activeSubTab === 'logs' ? 'text-[#C55221]' : 'text-[#524C44]/70'} />
            <span>Arrival Logs</span>
          </button>
        </div>
      </div>

      {/* 2. Stats Dashboard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Confirmed Attendees */}
        <div className="bg-[#F8F6F1] border border-[#D6D0C4] p-5 rounded-sm flex items-center gap-4">
          <div className="bg-[#FFFEFB] border border-[#D6D0C4] text-[#C55221] p-3 rounded-sm shrink-0">
            <Users size={18} />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase font-bold tracking-[0.14em] text-[#524C44]">Attendees</p>
            <h3 className="text-xl font-bold text-[#1A1715] mt-0.5 tabular-nums">
              {stats.confirmedYes} <span className="font-mono text-[10px] font-normal text-[#524C44] uppercase">pax</span>
            </h3>
          </div>
        </div>

        {/* Assigned Seating */}
        <div className="bg-[#F8F6F1] border border-[#D6D0C4] p-5 rounded-sm flex items-center gap-4">
          <div className="bg-[#C55221]/10 border border-[#C55221]/25 text-[#C55221] p-3 rounded-sm shrink-0">
            <MapPin size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-mono text-[10px] uppercase font-bold tracking-[0.14em] text-[#524C44]">Seated Guests</p>
            <h3 className="text-xl font-bold text-[#1A1715] mt-0.5 tabular-nums">
              {stats.assignedSeating} <span className="text-xs font-normal text-[#524C44]">/ {stats.confirmedYes}</span>
            </h3>
            <div className="w-full bg-[#EFECE5] h-1.5 rounded-sm mt-2 overflow-hidden border border-[#D6D0C4]/50">
              <div className="bg-[#C55221] h-full rounded-sm transition-all duration-500" style={{ width: `${stats.seatingPercentage}%` }} />
            </div>
          </div>
        </div>

        {/* Checked In */}
        <div className="bg-[#F8F6F1] border border-[#D6D0C4] p-5 rounded-sm flex items-center gap-4">
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 p-3 rounded-sm shrink-0">
            <UserCheck size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-mono text-[10px] uppercase font-bold tracking-[0.14em] text-[#524C44]">Present At Venue</p>
            <h3 className="text-xl font-bold text-[#1A1715] mt-0.5 tabular-nums">
              {stats.checkedIn} <span className="text-xs font-normal text-[#524C44]">/ {stats.confirmedYes}</span>
            </h3>
            <div className="w-full bg-[#EFECE5] h-1.5 rounded-sm mt-2 overflow-hidden border border-[#D6D0C4]/50">
              <div className="bg-emerald-600 h-full rounded-sm transition-all duration-500" style={{ width: `${stats.checkInPercentage}%` }} />
            </div>
          </div>
        </div>

        {/* Total Tables */}
        <div className="bg-[#F8F6F1] border border-[#D6D0C4] p-5 rounded-sm flex items-center gap-4">
          <div className="bg-[#FFFEFB] border border-[#D6D0C4] text-[#C55221] p-3 rounded-sm shrink-0">
            <QrCode size={18} />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase font-bold tracking-[0.14em] text-[#524C44]">Venue Tables</p>
            <h3 className="text-xl font-bold text-[#1A1715] mt-0.5 tabular-nums">
              {tables.length} <span className="font-mono text-[10px] font-normal text-[#524C44] uppercase">tables</span>
            </h3>
          </div>
        </div>
      </div>

      {/* 3. Main Full-Width Layout */}
      <div className="space-y-6">
          
          {activeSubTab === 'map' ? (
            /* 🗺️ VISUAL FLOOR PLAN VIEW */
            <div className="space-y-6">
              <div className="bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm p-6">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6 pb-5 border-b border-[#D6D0C4]/70">
                  <div className="space-y-1">
                    <h3 className="font-serif text-lg text-[#1A1715] font-bold">Interactive Room Floor Map</h3>
                    <p className="text-xs text-[#524C44] leading-relaxed">
                      Circles represent physical tables. Seat dots show live status:
                    </p>
                    <div className="flex flex-wrap items-center gap-4 pt-1 font-mono text-[10px] uppercase tracking-wider text-[#524C44]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" /> Present
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#C55221] inline-block" /> Seated
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#EFECE5] border border-[#D6D0C4] inline-block" /> Empty
                      </span>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="shrink-0 bg-[#FFFEFB] border border-[#D6D0C4] text-[#1A1715] font-mono text-[10px] font-bold uppercase tracking-wider px-3 py-1.5 rounded-sm tabular-nums">
                      {stats.unassignedSeating} Unassigned
                    </span>
                  </div>
                </div>

                {/* Grid of Tables */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {tables.map(([tableName, guests]) => {
                    const config = mergedTableConfigs[tableName] || { capacity: 8, isVip: false };
                    const isVip = !!config.isVip;
                    const capacity = config.capacity || 8;
                    const presentCount = guests.filter(g => g.isCheckIn).length;

                    return (
                      <div 
                        key={tableName}
                        onClick={() => setActiveTableDetail(tableName)}
                        className={`group relative rounded-sm p-5 flex flex-col items-center justify-center bg-[#FFFEFB] border cursor-pointer transition-all duration-200 hover:shadow-md ${
                          isVip 
                            ? 'border-amber-300 bg-gradient-to-b from-[#FFFEFB] to-amber-50/40' 
                            : 'border-[#D6D0C4] hover:border-[#C55221]/60'
                        }`}
                      >
                        {/* VIP Crown Label */}
                        {isVip && (
                          <span className="absolute top-3 right-3 text-amber-700 font-mono text-[9px] flex items-center gap-1 font-bold uppercase tracking-wider bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-sm">
                            <Crown size={10} /> VIP
                          </span>
                        )}

                        {/* Visual Table Circle with Symmetrical Seats */}
                        <div className="relative w-40 h-40 flex items-center justify-center my-2">
                          
                          {/* Inner Table Circle */}
                          <div className={`w-20 h-20 rounded-full flex flex-col items-center justify-center text-center border z-10 transition group-hover:scale-105 ${
                            isVip 
                              ? 'bg-amber-50 border-amber-300 text-amber-900' 
                              : 'bg-[#F8F6F1] border-[#D6D0C4] text-[#1A1715]'
                          }`}>
                            <span className="font-mono text-[8px] uppercase tracking-wider text-[#524C44] font-bold leading-none">
                              {isVip ? 'VIP Table' : 'Table'}
                            </span>
                            <span className="font-display-impeccable font-bold text-xl tracking-tight my-0.5 leading-none tabular-nums">
                              {tableName.startsWith('vip_') ? tableName.substring(4) : (tableName.startsWith('reg_') ? tableName.substring(4) : tableName)}
                            </span>
                            <span className="font-mono text-[9px] font-medium text-[#524C44] leading-none tabular-nums">
                              {guests.length}/{capacity}
                            </span>
                          </div>

                          {/* Outer Symmetrical Seat Dots */}
                          {Array.from({ length: capacity }).map((_, i) => {
                            const angle = (2 * Math.PI * i) / capacity - Math.PI / 2;
                            const radius = 56;
                            const dotSize = 11;
                            const left = 80 + radius * Math.cos(angle) - dotSize / 2;
                            const top = 80 + radius * Math.sin(angle) - dotSize / 2;

                            const guest = guests[i];

                            return (
                              <div 
                                key={i}
                                style={{ left: `${left}px`, top: `${top}px`, width: `${dotSize}px`, height: `${dotSize}px` }}
                                className="absolute rounded-full group/seat cursor-pointer"
                              >
                                {/* Seat Dot Visualizer */}
                                <div className={`w-full h-full rounded-full transition-all duration-200 border ${
                                  guest 
                                    ? (guest.isCheckIn 
                                        ? 'bg-emerald-600 border-emerald-700 scale-110' 
                                        : 'bg-[#C55221] border-[#9F3E16] scale-110')
                                    : 'bg-[#EFECE5] border-[#D6D0C4] hover:border-[#C55221]/60 hover:scale-125'
                                }`} />
                                
                                {/* Pure CSS Tooltip on Hover */}
                                {guest && (
                                  <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/seat:flex flex-col items-center z-50 pointer-events-none">
                                    <div className="bg-[#1A1715] text-[#F8F6F1] text-[10px] py-1.5 px-2.5 rounded-sm font-medium whitespace-nowrap shadow-xl leading-none flex items-center gap-1.5">
                                      {guest.isVip && <Crown size={9} className="text-amber-400" />}
                                      <span>{formatNameLastFirst(guest.name)}</span>
                                      {guest.isCheckIn ? (
                                        <span className="text-emerald-400 font-mono text-[8px] font-bold uppercase">(Present)</span>
                                      ) : (
                                        <span className="text-[#E09B7D] font-mono text-[8px] font-bold uppercase">(Seated)</span>
                                      )}
                                    </div>
                                    <div className="w-1.5 h-1.5 bg-[#1A1715] rotate-45 -mt-0.5" />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Footer details */}
                        <div className="w-full text-center mt-2 border-t border-[#D6D0C4]/60 pt-2.5 flex items-center justify-between font-mono text-[10px] tabular-nums">
                          <span className="text-[#524C44]">Cap: {capacity}</span>
                          <span className={`font-bold ${presentCount === guests.length && guests.length > 0 ? 'text-emerald-700' : 'text-[#524C44]'}`}>
                            {presentCount} present
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {/* Add Table Card */}
                  <button 
                    onClick={() => setIsAddTableModalOpen(true)}
                    className="group relative rounded-sm p-5 min-h-[228px] flex flex-col items-center justify-center bg-[#FFFEFB]/60 hover:bg-[#FFFEFB] border-2 border-dashed border-[#D6D0C4] hover:border-[#C55221] cursor-pointer transition-all duration-200 w-full"
                  >
                    <div className="w-14 h-14 rounded-sm bg-[#EFECE5] group-hover:bg-[#C55221]/10 border border-[#D6D0C4] group-hover:border-[#C55221]/40 flex items-center justify-center transition-colors mb-3">
                      <Plus className="text-[#524C44] group-hover:text-[#C55221] w-6 h-6 transition-colors" />
                    </div>
                    <span className="font-serif text-sm font-bold text-[#1A1715] group-hover:text-[#C55221] transition-colors">Add New Table</span>
                    <span className="font-mono text-[10px] text-[#524C44] mt-1 uppercase tracking-wider">Configure Seating & Type</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* 🕒 ARRIVAL LOGS VIEW */
            <div className="space-y-6">
              <div className="bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm p-6">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
                  <div>
                    <h3 className="font-serif text-lg text-[#1A1715] font-bold">Real-time Guest Arrival Logs</h3>
                    <p className="text-xs text-[#524C44]">
                      Live stream of checked-in guests attending the event, with arrival times and assigned tables.
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="shrink-0 bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-[10px] font-bold uppercase tracking-wider px-3 py-1.5 rounded-sm flex items-center gap-1.5 tabular-nums">
                      <UserCheck size={12} className="text-emerald-700" /> {arrivalLogs.length} Checked In
                    </span>
                  </div>
                </div>

                {/* Filter and Search Bar inside logs tab */}
                <div className="flex items-center gap-3 bg-[#FFFEFB] border border-[#D6D0C4] focus-within:border-[#C55221] rounded-sm px-3 py-2 max-w-md transition-colors">
                  <Search size={14} className="text-[#524C44]/70 shrink-0" />
                  <input
                    type="text"
                    placeholder="Search arrival logs..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="bg-transparent text-xs w-full outline-none text-[#1A1715] placeholder:text-[#524C44]/60"
                  />
                  {searchQuery && (
                    <button 
                      onClick={() => setSearchQuery("")}
                      className="p-0.5 hover:bg-[#EFECE5] rounded-sm text-[#524C44] hover:text-[#1A1715] transition cursor-pointer border-none bg-transparent"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                {/* Logs Table Container */}
                <div className="mt-5 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm overflow-hidden">
                  <div className="overflow-x-auto max-h-[550px] overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#EFECE5] border-b border-[#D6D0C4] sticky top-0 z-10">
                        <tr className="font-mono text-[10px] uppercase font-bold tracking-[0.14em] text-[#524C44]">
                          <th className="px-5 py-3.5 whitespace-nowrap">Full Name</th>
                          <th className="px-5 py-3.5 whitespace-nowrap">Group</th>
                          <th className="px-5 py-3.5 whitespace-nowrap">Time Check In</th>
                          <th className="px-5 py-3.5 whitespace-nowrap">Table Number</th>
                          <th className="px-5 py-3.5 text-right whitespace-nowrap">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6D0C4]/50 text-xs">
                        {filteredLogs.map((log) => {
                          let checkInTimeStr = "Just now";
                          if (log.checkInTime) {
                            try {
                              const dateObj = log.checkInTime.toDate 
                                ? log.checkInTime.toDate() 
                                : new Date(log.checkInTime.seconds ? log.checkInTime.seconds * 1000 : log.checkInTime);
                              checkInTimeStr = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                            } catch (e) {
                              checkInTimeStr = "Present";
                            }
                          }
                          const isVip = log.tableNo ? isTableVip(log.tableNo) : !!log.isVip;
                          const parentGuest = log.isPlusOne ? findParentGuest(log) : null;
                          const resolvedGroup = log.group || parentGuest?.group || "";

                          return (
                            <tr key={log.id} className="hover:bg-[#F8F6F1] transition-colors">
                              <td className="px-5 py-3.5 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-[#1A1715] text-[13px]">
                                    {formatNameLastFirst(log.name)}
                                  </span>
                                  {isVip && (
                                    <span className="text-amber-700 font-mono text-[9px] shrink-0 bg-amber-50 px-1.5 py-0.5 rounded-sm border border-amber-200 font-bold inline-flex items-center gap-0.5" title="VIP Guest">
                                      <Crown size={9} /> VIP
                                    </span>
                                  )}
                                  {log.isPlusOne && (
                                    <span className="text-[#524C44] font-mono text-[9px] shrink-0 bg-[#EFECE5] px-1.5 py-0.5 rounded-sm border border-[#D6D0C4] font-medium uppercase">
                                      Companion
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-5 py-3.5 whitespace-nowrap">
                                {resolvedGroup ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-[#524C44] bg-[#F8F6F1] px-2.5 py-1 rounded-sm font-medium border border-[#D6D0C4]">
                                    <Users size={10} /> {resolvedGroup}
                                  </span>
                                ) : (
                                  <span className="text-[#524C44]/40 italic">—</span>
                                )}
                              </td>
                              <td className="px-5 py-3.5 whitespace-nowrap">
                                <span className="font-mono text-xs text-[#524C44] font-medium inline-flex items-center gap-1.5 tabular-nums">
                                  <Clock size={12} className="text-[#C55221]" /> {checkInTimeStr}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 whitespace-nowrap">
                                <span className={`font-mono text-[11px] font-bold tabular-nums px-2.5 py-1 rounded-sm border inline-block ${
                                  isVip
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-[#F8F6F1] text-[#1A1715] border-[#D6D0C4]'
                                }`}>
                                  {log.tableNo ? formatTableNo(log.tableNo) : "Unassigned"}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 text-right whitespace-nowrap">
                                <button
                                  onClick={() => handleToggleCheckIn(log)}
                                  className="px-2.5 py-1 rounded-sm font-mono text-[10px] font-bold uppercase tracking-wider border transition inline-flex items-center gap-1 cursor-pointer bg-[#FFFEFB] hover:bg-red-50 text-[#524C44] hover:text-red-600 border-[#D6D0C4] hover:border-red-200"
                                  title="Checkout guest"
                                >
                                  <X size={12} /> Checkout
                                </button>
                              </td>
                            </tr>
                          );
                        })}

                        {filteredLogs.length === 0 && (
                          <tr>
                            <td colSpan={5} className="p-12 text-center text-[#524C44] italic text-xs">
                              {searchQuery ? "No matching logs found." : "No checked-in arrivals logged yet."}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

      {/* ═ MODAL: ENTRANCE SEATING BOARD QR ═ */}
      <AnimatePresence>
        {isSeatingBoardOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSeatingBoardOpen(false)}
              className="absolute inset-0 bg-[#1A1715]/60 backdrop-blur-xs" 
            />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="relative bg-[#FFFEFB] border border-[#D6D0C4] w-full max-w-md rounded-sm shadow-2xl overflow-hidden z-10 flex flex-col"
            >
              {/* Header */}
              <div className="p-6 border-b border-[#D6D0C4] bg-[#F8F6F1] flex items-center justify-between">
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#1A1715]">Entrance Seating Board</h3>
                  <p className="text-xs text-[#524C44]">Scan code to find table numbers live.</p>
                </div>
                <button 
                  onClick={() => setIsSeatingBoardOpen(false)}
                  className="p-1.5 hover:bg-[#EFECE5] rounded-sm text-[#524C44] hover:text-[#1A1715] transition border-none bg-transparent cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Content */}
              <div className="p-6 flex flex-col items-center text-center space-y-6">
                <p className="text-xs text-[#524C44] px-2 leading-relaxed">
                  Download and print this QR code for the greeting desk. Entering guests can scan it on their smartphones to instantly check in and view their table assignments.
                </p>

                {/* QR Code Container */}
                <div className="bg-[#FFFEFB] p-4 border border-[#D6D0C4] rounded-sm inline-flex justify-center">
                  <QRCode
                    id="seating-qr-code-svg"
                    value={seatFinderUrl}
                    size={220}
                    level="H"
                    style={{ height: "auto", maxWidth: "100%", width: "100%" }}
                  />
                </div>

                {/* Print/Download Links */}
                <div className="w-full space-y-2.5">
                  <button
                    onClick={downloadQRCode}
                    className="w-full flex items-center justify-center gap-2 bg-[#C55221] hover:bg-[#9F3E16] text-white py-3 px-4 rounded-sm font-mono text-[10px] font-bold uppercase tracking-[0.16em] transition-colors border border-[#9F3E16] cursor-pointer"
                  >
                    <Download size={14} /> Download HQ QR Code
                  </button>
                  
                  <a
                    href={seatFinderUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full flex items-center justify-center gap-2 bg-[#F8F6F1] hover:bg-[#EFECE5] text-[#1A1715] py-3 px-4 rounded-sm font-mono text-[10px] font-bold uppercase tracking-[0.16em] transition-colors border border-[#D6D0C4] text-center no-underline"
                  >
                    Launch Live Seat Finder <ChevronRight size={14} />
                  </a>
                </div>

                {/* Info and Tips */}
                <div className="w-full border-t border-[#D6D0C4]/70 pt-4 flex items-start gap-2.5 text-left text-[#524C44]">
                  <HelpCircle size={14} className="shrink-0 mt-0.5 text-[#C55221]" />
                  <p className="text-[11px] leading-relaxed text-[#524C44]">
                    Guests can look up their own records live. Checked-in guests are marked <strong>Present</strong> instantly, helping hosts track headcount in real time.
                  </p>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ═ MODAL: EDIT TABLE DETAILS ═ */}
      <AnimatePresence>
        {activeTableDetail && (() => {
          const seatedGuestsAtTable = tables.find(t => t[0] === activeTableDetail)?.[1] || [];
          const presentCountAtTable = seatedGuestsAtTable.filter(g => g.isCheckIn).length;
          const isOverCapacity = seatedGuestsAtTable.length > editTableCapacity;
          const isTableFull = seatedGuestsAtTable.length >= editTableCapacity;
          const remainingSeats = Math.max(0, editTableCapacity - seatedGuestsAtTable.length);

          return (
            <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-6">
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setActiveTableDetail(null)}
                className="absolute inset-0 bg-[#1A1715]/60 backdrop-blur-xs" 
              />
              
              <motion.div 
                initial={{ opacity: 0, scale: 0.97, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 10 }}
                className="relative bg-[#FFFEFB] border border-[#D6D0C4] w-full max-w-5xl rounded-sm shadow-2xl overflow-hidden z-10 flex flex-col max-h-[88vh]"
              >
                {/* Header */}
                <div className="px-6 py-4 sm:px-7 border-b border-[#D6D0C4] bg-[#F8F6F1] flex items-center justify-between gap-4 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="font-serif text-lg sm:text-xl font-bold text-[#1A1715]">
                        Manage: {formatTableNo(activeTableDetail)}
                      </h3>
                      {editTableIsVip && (
                        <span className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 text-amber-800 font-mono text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-sm shrink-0">
                          <Crown size={10} /> VIP
                        </span>
                      )}
                      {isTableFull && (
                        <span className={`inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-sm border shrink-0 ${
                          isOverCapacity
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {isOverCapacity ? 'Over Capacity' : 'Table Full'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#524C44] mt-0.5">
                      Configure seats, check in attendees, and assign unassigned guests side by side.
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="hidden sm:flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider tabular-nums">
                      <span className={`px-2.5 py-1 rounded-sm border whitespace-nowrap ${
                        isOverCapacity
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : isTableFull
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-[#FFFEFB] text-[#1A1715] border-[#D6D0C4]'
                      }`}>
                        {seatedGuestsAtTable.length} / {editTableCapacity} Seated
                      </span>
                      <span className="px-2.5 py-1 rounded-sm border bg-emerald-50 text-emerald-800 border-emerald-200 whitespace-nowrap">
                        {presentCountAtTable} Present
                      </span>
                    </div>
                    <button 
                      onClick={() => setActiveTableDetail(null)}
                      className="p-1.5 hover:bg-[#EFECE5] rounded-sm text-[#524C44] hover:text-[#1A1715] transition border-none bg-transparent cursor-pointer shrink-0"
                      aria-label="Close modal"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>

                {/* Horizontal Table Settings Strip */}
                <div className="px-6 py-4 sm:px-7 border-b border-[#D6D0C4] bg-[#F8F6F1]/60 shrink-0">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
                    <div className="lg:col-span-4 space-y-1.5">
                      <label className="font-mono text-[10px] uppercase font-bold text-[#524C44] tracking-wider block">
                        Table # / Name
                      </label>
                      <input
                        type="text"
                        value={editTableName}
                        onChange={(e) => setEditTableName(e.target.value)}
                        className="w-full h-9 text-xs font-semibold px-3 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm text-[#1A1715] focus:outline-none focus:border-[#C55221]"
                        placeholder="e.g. 1"
                      />
                    </div>

                    <div className="lg:col-span-3 space-y-1.5">
                      <label className="font-mono text-[10px] uppercase font-bold text-[#524C44] tracking-wider block">
                        Seat Capacity
                      </label>
                      <select
                        value={editTableCapacity}
                        onChange={(e) => {
                          setEditTableCapacity(Number(e.target.value));
                          setTableCapacityAlert(null);
                        }}
                        className="w-full h-9 text-xs font-semibold px-3 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm text-[#1A1715] focus:outline-none focus:border-[#C55221] cursor-pointer"
                      >
                        {[2, 4, 6, 8, 10, 12, 14, 16].map(c => (
                          <option key={c} value={c}>{c} Seats</option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2 lg:col-span-5">
                      <div className="h-9 px-3.5 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <Crown className={editTableIsVip ? 'text-amber-600 shrink-0' : 'text-[#524C44]/50 shrink-0'} size={15} />
                          <span className="text-xs font-semibold text-[#1A1715] truncate">Mark as VIP Table</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditTableIsVip(p => !p)}
                          className={`w-10 h-5 rounded-full p-0.5 transition-colors duration-200 focus:outline-none border-none cursor-pointer shrink-0 ${
                            editTableIsVip ? 'bg-amber-600' : 'bg-[#D6D0C4]'
                          }`}
                          aria-pressed={editTableIsVip}
                          aria-label="Toggle VIP Table"
                        >
                          <div className={`bg-[#FFFEFB] w-4 h-4 rounded-full shadow-sm transform transition-transform duration-200 ${
                            editTableIsVip ? 'translate-x-5' : 'translate-x-0'
                          }`} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Main Two-Column Guest Management Workspace */}
                <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#D6D0C4] overflow-y-auto lg:overflow-hidden">
                  
                  {/* Left Column: Currently Seated Guests */}
                  <div className="flex flex-col lg:min-h-0 bg-[#FFFEFB]">
                    <div className="px-6 py-3.5 border-b border-[#D6D0C4]/70 bg-[#FFFEFB] flex items-center justify-between gap-3 shrink-0">
                      <div>
                        <h4 className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#524C44]">
                          Currently Seated
                        </h4>
                        <p className="text-[11px] text-[#524C44] mt-0.5">
                          Toggle arrival check-in or unseat guests from this table.
                        </p>
                      </div>
                      <span className={`font-mono text-[11px] font-bold tabular-nums px-2.5 py-1 rounded-sm border shrink-0 whitespace-nowrap ${
                        isOverCapacity
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : isTableFull
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-[#F8F6F1] text-[#1A1715] border-[#D6D0C4]'
                      }`}>
                        {seatedGuestsAtTable.length} / {editTableCapacity}
                      </span>
                    </div>

                    <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto divide-y divide-[#D6D0C4]/50">
                      {seatedGuestsAtTable.map(g => (
                        <div key={g.id} className="px-6 py-3 flex items-center justify-between gap-3 text-xs hover:bg-[#F8F6F1] transition-colors">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-[#1A1715] truncate">
                                {formatNameLastFirst(g.name)}
                              </span>
                              {g.isVip && <Crown size={11} className="text-amber-600 shrink-0" />}
                              {g.isPlusOne && (
                                <span className="text-[#524C44] font-mono text-[9px] shrink-0 bg-[#EFECE5] px-1.5 py-0.5 rounded-sm border border-[#D6D0C4] uppercase">
                                  Companion
                                </span>
                              )}
                            </div>
                            {g.group && (
                              <span className="text-[10px] text-[#524C44] block mt-0.5 truncate">{g.group}</span>
                            )}
                          </div>
                          
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={() => handleToggleCheckIn(g)}
                              disabled={updatingId !== null}
                              className={`px-2.5 py-1 rounded-sm font-mono text-[10px] font-bold uppercase border transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                                g.isCheckIn 
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                                  : 'bg-[#F8F6F1] text-[#524C44] border-[#D6D0C4] hover:text-[#1A1715] hover:border-[#C55221]/50'
                              }`}
                            >
                              {g.isCheckIn ? 'Present' : 'Check-In'}
                            </button>
                            <button
                              onClick={() => handleUnseatGuest(g.id)}
                              disabled={updatingId !== null}
                              className="p-1.5 text-[#524C44]/70 hover:text-red-600 hover:bg-red-50 rounded-sm transition border-none bg-transparent cursor-pointer shrink-0 disabled:opacity-50"
                              title="Unseat guest"
                              aria-label={`Unseat ${g.name}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}

                      {seatedGuestsAtTable.length === 0 && (
                        <div className="p-10 text-center text-[#524C44] italic text-xs">
                          No guests seated here yet. Select guests from the right panel to assign them.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Assign Unassigned Guests */}
                  <div className="flex flex-col lg:min-h-0 bg-[#FFFEFB]">
                    <div className="px-6 py-3.5 border-b border-[#D6D0C4]/70 bg-[#FFFEFB] space-y-2.5 shrink-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h4 className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#524C44]">
                          Seat Unassigned Guest
                        </h4>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`font-mono text-[10px] font-bold tabular-nums px-2 py-1 rounded-sm border whitespace-nowrap ${
                            isOverCapacity
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : isTableFull
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          }`}>
                            {isTableFull ? 'Full (0 seats left)' : `${remainingSeats} seat${remainingSeats === 1 ? '' : 's'} left`}
                          </span>
                          <span className="font-mono text-[10px] font-bold tabular-nums px-2 py-1 rounded-sm bg-[#F8F6F1] text-[#1A1715] border border-[#D6D0C4] whitespace-nowrap">
                            {unassignedGuests.length} unassigned
                          </span>
                        </div>
                      </div>

                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-[#524C44]/70 pointer-events-none">
                          <Search size={13} />
                        </span>
                        <input
                          type="text"
                          placeholder="Filter unassigned guests by name or group..."
                          value={assignSearchQuery}
                          onChange={(e) => setAssignSearchQuery(e.target.value)}
                          className="w-full pl-8 pr-8 py-2 text-xs bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-[#1A1715] placeholder:text-[#524C44]/60 focus:outline-none focus:border-[#C55221]"
                        />
                        {assignSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setAssignSearchQuery("")}
                            className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-[#524C44] hover:text-[#1A1715] border-none bg-transparent cursor-pointer"
                            aria-label="Clear filter"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {(isTableFull || tableCapacityAlert) && (
                      <div
                        role="status"
                        className={`mx-6 mt-3 px-3.5 py-2.5 rounded-sm border flex items-start gap-2.5 text-xs shrink-0 ${
                          isOverCapacity
                            ? 'bg-red-50 border-red-200 text-red-800'
                            : 'bg-amber-50 border-amber-300 text-amber-900'
                        }`}
                      >
                        <AlertCircle size={15} className={`${isOverCapacity ? 'text-red-600' : 'text-[#C55221]'} shrink-0 mt-0.5`} />
                        <div className="leading-relaxed">
                          <span className="font-bold">
                            {isOverCapacity ? 'Maximum seat limit exceeded.' : 'This table is full.'}
                          </span>{' '}
                          <span>
                            {tableCapacityAlert ||
                              `All ${editTableCapacity} seat${editTableCapacity === 1 ? '' : 's'} are currently occupied. Unseat a guest or increase seat capacity to assign more.`}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto divide-y divide-[#D6D0C4]/50">
                      {filteredUnassignedForModal.map(g => (
                        <div key={g.id} className="px-6 py-3 flex items-center justify-between gap-3 text-xs hover:bg-[#F8F6F1] transition-colors">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-[#1A1715] truncate">{formatNameLastFirst(g.name)}</span>
                              {g.isVip && <Crown size={11} className="text-amber-600 shrink-0" />}
                              {g.isPlusOne && (
                                <span className="text-[#524C44] font-mono text-[9px] shrink-0 bg-[#EFECE5] px-1.5 py-0.5 rounded-sm border border-[#D6D0C4] uppercase">
                                  Companion
                                </span>
                              )}
                            </div>
                            {g.group && <span className="text-[10px] text-[#524C44] block mt-0.5 truncate">{g.group}</span>}
                          </div>
                          <button
                            onClick={() => handleAssignGuestToTable(g.id, activeTableDetail)}
                            disabled={isTableFull || updatingId !== null}
                            title={isTableFull ? `Table is full (${seatedGuestsAtTable.length}/${editTableCapacity} seats)` : 'Assign guest to this table'}
                            className={`flex items-center gap-1 font-mono text-[10px] font-bold uppercase px-3 py-1.5 rounded-sm transition-colors border whitespace-nowrap shrink-0 ${
                              isTableFull || updatingId !== null
                                ? 'bg-[#EFECE5] text-[#524C44]/60 border-[#D6D0C4] cursor-not-allowed opacity-70'
                                : 'bg-[#C55221]/10 hover:bg-[#C55221] text-[#C55221] hover:text-white border-[#C55221]/30 cursor-pointer'
                            }`}
                          >
                            {isTableFull ? (
                              <span>Full</span>
                            ) : (
                              <>
                                <Plus size={11} /> Seat
                              </>
                            )}
                          </button>
                        </div>
                      ))}

                      {filteredUnassignedForModal.length === 0 && (
                        <div className="p-10 text-center text-[#524C44] italic text-xs">
                          {assignSearchQuery ? "No unassigned guests match your search." : "All confirmed guests have been seated."}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="px-6 py-4 sm:px-7 border-t border-[#D6D0C4] bg-[#F8F6F1] flex items-center justify-between flex-wrap gap-3 shrink-0">
                  <button
                    onClick={() => handleDeleteTable(activeTableDetail)}
                    disabled={updatingId !== null}
                    className="flex items-center gap-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 px-4 py-2 rounded-sm font-mono text-[10px] font-bold uppercase tracking-wider transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Trash2 size={13} /> Delete Table
                  </button>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      onClick={() => setActiveTableDetail(null)}
                      className="bg-[#FFFEFB] border border-[#D6D0C4] hover:bg-[#EFECE5] text-[#1A1715] px-4 py-2 rounded-sm font-mono text-[10px] font-bold uppercase tracking-wider transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveTableConfig}
                      disabled={updatingId !== null || !editTableName.trim()}
                      className="bg-[#C55221] hover:bg-[#9F3E16] text-white px-5 py-2 rounded-sm font-mono text-[10px] font-bold uppercase tracking-wider transition-colors border border-[#9F3E16] cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      Save Changes
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* ═ MODAL: ADD NEW TABLE ═ */}
      <AnimatePresence>
        {isAddTableModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddTableModalOpen(false)}
              className="absolute inset-0 bg-[#1A1715]/60 backdrop-blur-xs" 
            />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="relative bg-[#FFFEFB] border border-[#D6D0C4] w-full max-w-sm rounded-sm shadow-2xl overflow-hidden z-10"
            >
              {/* Header */}
              <div className="p-5 border-b border-[#D6D0C4] bg-[#F8F6F1] flex items-center justify-between">
                <div>
                  <h3 className="font-serif text-base font-bold text-[#1A1715]">Create Seating Table</h3>
                  <p className="text-[11px] text-[#524C44]">Add a new table to your room floor plan.</p>
                </div>
                <button 
                  onClick={() => setIsAddTableModalOpen(false)}
                  className="p-1.5 hover:bg-[#EFECE5] rounded-sm text-[#524C44] hover:text-[#1A1715] transition border-none bg-transparent cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Form content */}
              <div className="p-5 space-y-4">
                <div className="space-y-1.5">
                  <label className="font-mono text-[10px] uppercase font-bold text-[#524C44] tracking-wider block">Table #</label>
                  <input
                    type="text"
                    value={newTableName}
                    onChange={(e) => setNewTableName(e.target.value)}
                    className="w-full text-xs font-semibold px-3 py-2 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-[#1A1715] focus:outline-none focus:border-[#C55221]"
                    placeholder="e.g. 1"
                    autoFocus
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-mono text-[10px] uppercase font-bold text-[#524C44] tracking-wider block">Default Seat Capacity</label>
                  <select
                    value={newTableCapacity}
                    onChange={(e) => setNewTableCapacity(Number(e.target.value))}
                    className="w-full text-xs font-semibold px-3 py-2 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-[#1A1715] focus:outline-none focus:border-[#C55221] cursor-pointer"
                  >
                    {[2, 4, 6, 8, 10, 12, 14, 16].map(c => (
                      <option key={c} value={c}>{c} Seats</option>
                    ))}
                  </select>
                </div>

                {/* VIP Toggle Switch */}
                <div className="flex items-center justify-between pt-3 border-t border-[#D6D0C4]/70">
                  <div className="flex items-center gap-2.5">
                    <Crown className={newTableIsVip ? 'text-amber-600' : 'text-[#524C44]/50'} size={16} />
                    <div className="text-left">
                      <span className="text-xs font-semibold text-[#1A1715] block">Mark as VIP Table</span>
                      <span className="text-[10px] text-[#524C44]">Applies VIP highlight and badge</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewTableIsVip(p => !p)}
                    className={`w-10 h-6 rounded-full p-1 transition-colors duration-200 focus:outline-none border-none cursor-pointer ${
                      newTableIsVip ? 'bg-amber-600' : 'bg-[#D6D0C4]'
                    }`}
                  >
                    <div className={`bg-[#FFFEFB] w-4 h-4 rounded-full shadow-sm transform transition-transform duration-200 ${
                      newTableIsVip ? 'translate-x-4' : 'translate-x-0'
                    }`} />
                  </button>
                </div>
              </div>

              {/* Footer */}
              <div className="p-5 border-t border-[#D6D0C4] bg-[#F8F6F1] flex justify-end gap-2">
                <button
                  onClick={() => setIsAddTableModalOpen(false)}
                  className="bg-[#FFFEFB] border border-[#D6D0C4] hover:bg-[#EFECE5] text-[#1A1715] px-4 py-2 rounded-sm font-mono text-[10px] font-bold uppercase tracking-wider transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddTable}
                  disabled={!newTableName.trim()}
                  className="bg-[#C55221] hover:bg-[#9F3E16] text-white px-5 py-2 rounded-sm font-mono text-[10px] font-bold uppercase tracking-wider transition-colors border border-[#9F3E16] cursor-pointer disabled:opacity-50"
                >
                  Create
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SHARE WITH COORDINATOR MODAL */}
      <AnimatePresence>
        {isShareModalOpen && (
          <div className="fixed inset-0 bg-[#1A1715]/60 backdrop-blur-xs z-[9999] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="bg-[#FFFEFB] rounded-sm shadow-2xl max-w-md w-full p-6 sm:p-8 space-y-6 relative border border-[#D6D0C4]"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-sm bg-[#C55221] text-white flex items-center justify-center shrink-0">
                    <Share2 size={18} />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-xl text-[#1A1715]">
                      Share with Coordinator
                    </h3>
                    <p className="text-[11px] text-[#524C44]">Live guest check-in & seating portal link</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsShareModalOpen(false)}
                  className="text-[#524C44] hover:text-[#1A1715] cursor-pointer border-none bg-transparent p-1.5 rounded-sm hover:bg-[#EFECE5] transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Seating & Attendance Stats Summary */}
              <div className="bg-[#F8F6F1] p-4 rounded-sm border border-[#D6D0C4]">
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="bg-[#FFFEFB] p-2.5 rounded-sm border border-[#D6D0C4]">
                    <p className="font-mono text-[9px] uppercase font-bold text-[#524C44]">Seated</p>
                    <p className="font-serif font-bold text-lg text-[#1A1715] tabular-nums">{stats.assignedSeating}</p>
                  </div>
                  <div className="bg-[#FFFEFB] p-2.5 rounded-sm border border-emerald-200">
                    <p className="font-mono text-[9px] uppercase font-bold text-emerald-700">Present</p>
                    <p className="font-serif font-bold text-lg text-emerald-800 tabular-nums">{stats.checkedIn}</p>
                  </div>
                  <div className="bg-[#FFFEFB] p-2.5 rounded-sm border border-[#C55221]/30">
                    <p className="font-mono text-[9px] uppercase font-bold text-[#C55221]">Tables</p>
                    <p className="font-serif font-bold text-lg text-[#1A1715] tabular-nums">{tables.length}</p>
                  </div>
                </div>
              </div>

              {/* Direct Link Input */}
              <div className="space-y-2">
                <label className="font-mono text-[10px] uppercase font-bold tracking-[0.14em] text-[#524C44] block">
                  Coordinator Direct Portal URL
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={coordinatorPortalUrl}
                    className="flex-1 px-3 py-2.5 text-xs bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm outline-none font-mono text-[#1A1715] select-all"
                  />
                  <button
                    onClick={copyCoordinatorLink}
                    className="px-4 py-2.5 bg-[#1A1715] hover:bg-[#C55221] text-white font-mono text-[10px] uppercase font-bold tracking-wider rounded-sm transition-colors cursor-pointer border-none flex items-center gap-1.5 shrink-0"
                  >
                    {copiedLink ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                    {copiedLink ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="p-3.5 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-[#524C44] text-[11px] leading-relaxed flex items-start gap-2.5">
                <Crown size={15} className="text-[#C55221] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#1A1715]">Coordinator Access:</strong> Anyone opening this link can view real-time guest arrivals, scan guest QR codes, and manage table seating on event day.
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
