import React, { useState, useEffect, useMemo } from 'react';
import { getPublicSiteUrl } from '@/lib/urls';
import { useParams } from 'react-router-dom';
import {
  collection, query, where, onSnapshot, doc, getDoc, updateDoc,
  serverTimestamp, addDoc, deleteField
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  Users, Search, CheckCircle2, Clock, MapPin, Plus,
  Download, QrCode, Check, X, UserCheck, Eye, Crown,
  ChevronRight, Activity, UserPlus
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import QRCode from 'react-qr-code';
import { resolveSiteTheme, mixHex } from '@/lib/siteTheme';

interface RSVP {
  id: string;
  name: string;
  attendance: 'yes' | 'no' | 'N/A' | 'Invalid';
  tableNo?: string;
  placement?: string;
  isVip?: boolean;
  isCheckIn?: boolean;
  eventStatus?: 'Present' | 'Pending' | string;
  checkInTime?: any;
  createdAt?: any;
  companionsList?: any[];
  plusOneName?: string;
  isPlusOne?: boolean;
  approved?: boolean;
}

const isGuestPresent = (guest: RSVP) =>
  typeof guest.isCheckIn === 'boolean' ? guest.isCheckIn : guest.eventStatus === 'Present';

const normalizeTableConfigs = (
  rawConfigs?: Record<string, { capacity: number; isVip?: boolean }>
): Record<string, { capacity: number; isVip?: boolean }> => {
  if (!rawConfigs || Object.keys(rawConfigs).length === 0) {
    const defaults: Record<string, { capacity: number; isVip?: boolean }> = {};
    for (let i = 1; i <= 10; i++) {
      const isVip = i === 1;
      const key = isVip ? `vip_Table ${i}` : `reg_Table ${i}`;
      defaults[key] = { capacity: 8, isVip };
    }
    return defaults;
  }

  const normalized: Record<string, { capacity: number; isVip?: boolean }> = {};
  Object.entries(rawConfigs).forEach(([key, val]) => {
    if (key.startsWith('vip_') || key.startsWith('reg_')) {
      normalized[key] = { capacity: val?.capacity || 8, isVip: val?.isVip ?? key.startsWith('vip_') };
    } else {
      const isVip = !!val?.isVip;
      const clean = key.trim();
      const newKey = isVip ? `vip_${clean}` : `reg_${clean}`;
      normalized[newKey] = { capacity: val?.capacity || 8, isVip };
    }
  });
  return normalized;
};

function AvailableTableSelect({
  value,
  isVip,
  options,
  onChange,
  compact = false,
}: {
  value: string;
  isVip?: boolean;
  options: { key: string; label: string; occupied: number; capacity: number; isVip: boolean }[];
  onChange: (val: string) => void;
  compact?: boolean;
}) {
  return (
    <select
      value={value}
      aria-label="Assigned table"
      onChange={(e) => onChange(e.target.value)}
      className={`border outline-none rounded-lg text-xs font-medium transition-colors cursor-pointer ${
        compact ? 'py-2 px-2.5 max-w-[165px]' : 'py-1.5 px-2.5 w-full max-w-[205px]'
      } ${
        value
          ? isVip || value.startsWith('vip_')
            ? 'bg-amber-50/80 border-amber-200 text-amber-900 hover:bg-amber-50'
            : 'bg-indigo-50/70 border-indigo-200 text-indigo-900 hover:bg-indigo-50'
          : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
      }`}
    >
      <option value="">Unassigned</option>
      {options.map((opt) => {
        const isCurrent = value === opt.key;
        const isFull = opt.occupied >= opt.capacity;
        const avail = Math.max(0, opt.capacity - opt.occupied);
        const statusText = isFull ? 'Full' : `${avail} open`;
        return (
          <option key={opt.key} value={opt.key}>
            {opt.label} ({opt.occupied}/{opt.capacity} • {isCurrent ? 'Assigned' : statusText})
          </option>
        );
      })}
    </select>
  );
}

export default function CoordinatorPortal() {
  const { weddingId } = useParams();
  const [rsvps, setRsvps] = useState<RSVP[]>([]);
  const [weddingSettings, setWeddingSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'list' | 'map' | 'logs' | 'qr'>('list');

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'checked-in' | 'pending' | 'vips'>('all');

  // New Guest State
  const [isAddGuestModalOpen, setIsAddGuestModalOpen] = useState(false);
  const [newGuestName, setNewGuestName] = useState('');
  const [newGuestAttendance, setNewGuestAttendance] = useState<'yes' | 'no' | 'N/A'>('yes');
  const [newGuestTable, setNewGuestTable] = useState('');
  const [newGuestIsVip, setNewGuestIsVip] = useState(false);
  const [addingGuest, setAddingGuest] = useState(false);

  // Success toast state
  const [successToast, setSuccessToast] = useState<string | null>(null);

  useEffect(() => {
    if (successToast) {
      const timer = setTimeout(() => setSuccessToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [successToast]);

  // Subscribe to real-time RSVP updates
  useEffect(() => {
    if (!weddingId) return;

    const rsvpQuery = query(collection(db, 'rsvps'), where('weddingId', '==', weddingId));

    const unsubRSVP = onSnapshot(
      rsvpQuery,
      (snap) => {
        const data = snap.docs.map((d) => {
          const docData = d.data();
          return {
            id: d.id,
            ...docData,
            attendance: docData.attendance || 'N/A',
            name: docData.name || 'Anonymous',
          } as RSVP;
        });

        // Sort: VIPs first, then alphabetical by name
        data.sort((a, b) => {
          if (a.isVip && !b.isVip) return -1;
          if (!a.isVip && b.isVip) return 1;
          return a.name.localeCompare(b.name);
        });

        setRsvps(data);
        setLoading(false);
      },
      (error) => {
        console.error('RSVP listener failed in Portal:', error);
        setLoading(false);
      }
    );

    let weddingDocData: any = {};
    const loadWeddingBase = async () => {
      try {
        const weddingSnap = await getDoc(doc(db, 'weddings', weddingId));
        if (weddingSnap.exists()) {
          weddingDocData = weddingSnap.data();
          setWeddingSettings((prev: any) => ({ ...weddingDocData, ...(prev || {}) }));
        }
      } catch (err) {
        console.error('Failed to load wedding document:', err);
      }
    };
    loadWeddingBase();

    const unsubSettings = onSnapshot(
      doc(db, 'settings', weddingId),
      (settingsSnap) => {
        if (settingsSnap.exists()) {
          setWeddingSettings({ ...weddingDocData, ...settingsSnap.data() });
        }
      },
      (err) => {
        console.error('Failed to subscribe to wedding settings:', err);
      }
    );

    return () => {
      unsubRSVP();
      unsubSettings();
    };
  }, [weddingId]);

  // Actions
  const handleToggleCheckIn = async (rsvp: RSVP) => {
    try {
      const docRef = doc(db, 'rsvps', rsvp.id);
      const nextPresent = !isGuestPresent(rsvp);
      await updateDoc(docRef, {
        isCheckIn: nextPresent,
        checkInTime: nextPresent ? serverTimestamp() : null,
        eventStatus: nextPresent ? 'Present' : 'Pending',
      });
      setSuccessToast(
        nextPresent ? `${rsvp.name} marked Present.` : `${rsvp.name} marked Pending.`
      );
    } catch (err) {
      console.error('Failed to update seat status:', err);
    }
  };

  const handleUpdateRSVPStatus = async (id: string, status: 'yes' | 'no' | 'N/A') => {
    try {
      const docRef = doc(db, 'rsvps', id);
      await updateDoc(docRef, {
        attendance: status,
      });
      setSuccessToast('RSVP status updated.');
    } catch (err) {
      console.error('Failed to update RSVP status:', err);
    }
  };

  const handleUpdateTableNo = async (id: string, tableNo: string) => {
    try {
      const docRef = doc(db, 'rsvps', id);
      const cleanedTable = tableNo.trim();
      const updatePayload: Record<string, any> = {
        tableNo: cleanedTable || deleteField(),
        placement: cleanedTable || deleteField(),
      };
      if (cleanedTable.startsWith('vip_')) {
        updatePayload.isVip = true;
      }
      await updateDoc(docRef, updatePayload);
      setSuccessToast(cleanedTable ? 'Table assignment updated.' : 'Table assignment cleared.');
    } catch (err) {
      console.error('Failed to update table assignment:', err);
    }
  };

  const handleAddGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGuestName.trim() || !weddingId) return;

    setAddingGuest(true);
    try {
      const cleanedTable = newGuestTable.trim();
      const isVipGuest = newGuestIsVip || cleanedTable.startsWith('vip_');
      const res = await fetch('/api/rsvps/coordinator-add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weddingId,
          name: newGuestName.trim(),
          attendance: newGuestAttendance,
          tableNo: cleanedTable,
          isVip: isVipGuest,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || 'Could not add guest. The event may have reached its guest limit.');
        return;
      }

      setSuccessToast(`Added ${newGuestName.trim()} to guest registry.`);
      setNewGuestName('');
      setNewGuestTable('');
      setNewGuestIsVip(false);
      setIsAddGuestModalOpen(false);
    } catch (err) {
      console.error('Failed to add guest:', err);
      alert('Failed to add guest. Please try again.');
    } finally {
      setAddingGuest(false);
    }
  };

  const handleToggleVip = async (rsvp: RSVP) => {
    try {
      const docRef = doc(db, 'rsvps', rsvp.id);
      await updateDoc(docRef, {
        isVip: !rsvp.isVip,
      });
      setSuccessToast(`${rsvp.name} marked as ${!rsvp.isVip ? 'VIP' : 'Regular'}.`);
    } catch (err) {
      console.error('Failed to toggle VIP status:', err);
    }
  };

  // Helper formatting
  const formatTableNo = (tableNo?: string) => {
    if (!tableNo) return 'Unassigned';
    const clean = tableNo.trim();
    if (clean.toLowerCase().startsWith('vip_')) {
      const label = clean.substring(4);
      return /^\d+$/.test(label) ? `VIP Table ${label}` : `VIP ${label}`;
    }
    if (clean.toLowerCase().startsWith('reg_')) {
      const label = clean.substring(4);
      return /^\d+$/.test(label) ? `Table ${label}` : label;
    }
    if (/^\d+$/.test(clean)) {
      return `Table ${clean}`;
    }
    return clean;
  };

  // Active guest list (excludes disapproved/invalid plus-ones)
  const validGuestList = useMemo(
    () => rsvps.filter((r) => !(r.isPlusOne && r.approved === false)),
    [rsvps]
  );

  // Guest list base used for Total Guest List denominator (main guests + approved plus-ones)
  const officialGuestList = useMemo(
    () => validGuestList.filter((r) => !r.isPlusOne || r.approved === true),
    [validGuestList]
  );

  // Resolve configured & occupied tables
  const { tableConfigsMap, availableTableOptions, resolveGuestTableKey } = useMemo(() => {
    const configs = normalizeTableConfigs(weddingSettings?.tableConfigs);

    const resolveKey = (guest: RSVP) => {
      const raw = (guest.tableNo || guest.placement || '').trim();
      if (!raw) return '';
      if (configs[raw]) return raw;
      if (raw.startsWith('vip_') || raw.startsWith('reg_')) return raw;
      const prefixed = guest.isVip ? `vip_${raw}` : `reg_${raw}`;
      if (configs[prefixed]) return prefixed;
      const tablePrefixed = guest.isVip ? `vip_Table ${raw}` : `reg_Table ${raw}`;
      if (configs[tablePrefixed]) return tablePrefixed;
      return raw;
    };

    const occupancy: Record<string, number> = {};
    validGuestList.forEach((r) => {
      const k = resolveKey(r);
      if (k) {
        occupancy[k] = (occupancy[k] || 0) + 1;
        if (!configs[k]) {
          configs[k] = { capacity: 8, isVip: k.startsWith('vip_') || !!r.isVip };
        }
      }
    });

    const options = Object.entries(configs)
      .map(([key, cfg]) => ({
        key,
        label: formatTableNo(key),
        occupied: occupancy[key] || 0,
        capacity: cfg.capacity || 8,
        isVip: !!cfg.isVip || key.startsWith('vip_'),
      }))
      .sort((a, b) => {
        if (a.isVip && !b.isVip) return -1;
        if (!a.isVip && b.isVip) return 1;
        return a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' });
      });

    return {
      tableConfigsMap: configs,
      availableTableOptions: options,
      resolveGuestTableKey: resolveKey,
    };
  }, [weddingSettings?.tableConfigs, validGuestList]);

  // Statistics
  const stats = useMemo(() => {
    const total = officialGuestList.length;
    const confirmedList = officialGuestList.filter((r) => r.attendance === 'yes');
    const confirmed = confirmedList.length;
    const declined = officialGuestList.filter((r) => r.attendance === 'no').length;
    const noResponse = officialGuestList.filter((r) => r.attendance !== 'yes' && r.attendance !== 'no').length;

    const present = officialGuestList.filter((r) => isGuestPresent(r)).length;
    const awaitingArrival = confirmedList.filter((r) => !isGuestPresent(r)).length;
    const seatedConfirmed = confirmedList.filter((r) => !!(r.tableNo || r.placement)).length;

    const vipsTotal = officialGuestList.filter((r) => r.isVip).length;
    const vipsConfirmed = confirmedList.filter((r) => r.isVip).length;
    const vipsPresent = officialGuestList.filter((r) => r.isVip && isGuestPresent(r)).length;
    const vipsTarget = vipsConfirmed > 0 ? vipsConfirmed : vipsTotal;

    const confirmedPct = total > 0 ? Math.round((confirmed / total) * 100) : 0;
    const arrivalPct = confirmed > 0 ? Math.min(100, Math.round((present / confirmed) * 100)) : 0;
    const vipArrivalPct = vipsTarget > 0 ? Math.min(100, Math.round((vipsPresent / vipsTarget) * 100)) : 0;

    return {
      total,
      confirmed,
      declined,
      noResponse,
      present,
      awaitingArrival,
      seatedConfirmed,
      vipsTotal,
      vipsConfirmed,
      vipsPresent,
      vipsTarget,
      confirmedPct,
      arrivalPct,
      vipArrivalPct,
    };
  }, [officialGuestList]);

  // Filtered lists for Guest Registry tab
  const filteredGuests = useMemo(() => {
    return validGuestList.filter((rsvp) => {
      const q = searchQuery.toLowerCase();
      const matchSearch =
        rsvp.name.toLowerCase().includes(q) ||
        (rsvp.tableNo && rsvp.tableNo.toLowerCase().includes(q)) ||
        formatTableNo(rsvp.tableNo).toLowerCase().includes(q) ||
        (rsvp.companionsList &&
          rsvp.companionsList.some((c: any) => c.name?.toLowerCase().includes(q)));

      if (!matchSearch) return false;

      if (statusFilter === 'checked-in') return isGuestPresent(rsvp);
      if (statusFilter === 'pending') return !isGuestPresent(rsvp);
      if (statusFilter === 'vips') return rsvp.isVip;

      return true;
    });
  }, [validGuestList, searchQuery, statusFilter]);

  // Real-time checked-in arrival logs
  const checkInLogs = useMemo(() => {
    return validGuestList
      .filter((r) => isGuestPresent(r))
      .sort((a, b) => {
        const timeA = a.checkInTime?.toMillis
          ? a.checkInTime.toMillis()
          : a.checkInTime?.seconds
          ? a.checkInTime.seconds * 1000
          : 0;
        const timeB = b.checkInTime?.toMillis
          ? b.checkInTime.toMillis()
          : b.checkInTime?.seconds
          ? b.checkInTime.seconds * 1000
          : 0;
        return timeB - timeA;
      });
  }, [validGuestList]);

  // Table map view data grouping (includes all configured tables + unassigned guests)
  const tablesMap = useMemo(() => {
    const map: { [key: string]: RSVP[] } = {};
    Object.keys(tableConfigsMap).forEach((k) => {
      map[k] = [];
    });
    validGuestList.forEach((r) => {
      const key = resolveGuestTableKey(r) || 'unassigned';
      if (!map[key]) map[key] = [];
      map[key].push(r);
    });
    return map;
  }, [validGuestList, tableConfigsMap, resolveGuestTableKey]);

  const siteTheme = useMemo(() => resolveSiteTheme(weddingSettings), [weddingSettings]);

  const seatFinderUrl = getPublicSiteUrl(`/site/${weddingId}/seat-finder`);

  if (loading) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center font-sans"
        style={{ backgroundColor: siteTheme.pageBg }}
      >
        <LoaderSpinner accentColor={siteTheme.primaryBg} />
        <p className="text-slate-500 text-xs uppercase tracking-widest font-semibold mt-4">
          Syncing Gate Registry...
        </p>
      </div>
    );
  }

  const coupleNames =
    weddingSettings?.coupleNames ||
    weddingSettings?.titleHeader ||
    weddingSettings?.title ||
    'Wedding Gate';

  return (
    <div
      className="min-h-screen text-slate-900 font-sans pb-16 transition-colors duration-300"
      style={{ backgroundColor: siteTheme.pageBg }}
    >
      {/* Toast Notification */}
      <AnimatePresence>
        {successToast && (
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="fixed top-5 left-1/2 -translate-x-1/2 z-[9999] text-xs font-medium py-2.5 px-5 rounded-lg shadow-lg border flex items-center gap-2 whitespace-nowrap"
            style={{
              backgroundColor: siteTheme.headerBg,
              color: siteTheme.headerText,
              borderColor: mixHex(siteTheme.headerBg, '#ffffff', 0.18),
            }}
          >
            <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
            <span>{successToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Navigation Bar */}
      <header
        className="border-b sticky top-0 z-[100]"
        style={{
          backgroundColor: siteTheme.headerBg,
          color: siteTheme.headerText,
          borderColor: mixHex(siteTheme.headerBg, '#ffffff', 0.14),
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Brand Zone */}
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
              style={{
                backgroundColor: mixHex(siteTheme.headerBg, '#ffffff', 0.1),
                borderColor: mixHex(siteTheme.headerBg, '#ffffff', 0.18),
                color: siteTheme.accent,
              }}
            >
              <UserCheck size={18} />
            </div>
            <h1
              className="font-serif text-lg sm:text-xl font-semibold tracking-tight truncate"
              style={{ color: siteTheme.headerText }}
            >
              {coupleNames}
            </h1>
          </div>

          {/* Right Context + Action */}
          <div className="flex items-center gap-4 shrink-0">
            <span
              className="hidden sm:inline text-xs font-medium whitespace-nowrap opacity-75"
              style={{ color: siteTheme.headerText }}
            >
              Coordinator Gate
            </span>
            <a
              href={seatFinderUrl}
              target="_blank"
              rel="noreferrer"
              style={{
                backgroundColor: siteTheme.cardBg,
                color: siteTheme.headerBg,
              }}
              className="inline-flex items-center gap-2 hover:opacity-90 font-semibold text-xs px-4 py-2 rounded-lg transition-opacity whitespace-nowrap shrink-0 no-underline"
            >
              <Eye size={14} />
              <span>Kiosk Mode</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 space-y-6">
        {/* 1. Overview KPI Stat Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Confirmed RSVPs (Confirmed / Total Guest List) */}
          <div
            className="border p-5 rounded-xl flex flex-col justify-between gap-3"
            style={{ backgroundColor: siteTheme.cardBg, borderColor: siteTheme.borderSubtle }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <span className="text-xs font-medium text-slate-500 block">Confirmed RSVPs</span>
                <p className="text-2xl font-bold text-slate-900 tabular-nums">
                  {stats.confirmed}{' '}
                  <span className="text-sm font-normal text-slate-400">/ {stats.total}</span>
                </p>
              </div>
              <div
                className="p-2.5 rounded-lg border shrink-0"
                style={{
                  backgroundColor: siteTheme.softSurface,
                  color: siteTheme.accentOnLight,
                  borderColor: siteTheme.borderSubtle,
                }}
              >
                <Check size={18} />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${stats.confirmedPct}%`,
                    backgroundColor: siteTheme.accentOnLight,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                <span>{stats.confirmedPct}% of guest list</span>
                <span>{stats.declined} declined · {stats.noResponse} pending</span>
              </div>
            </div>
          </div>

          {/* Present / Checked In (Present / Confirmed RSVPs) */}
          <div
            className="border p-5 rounded-xl flex flex-col justify-between gap-3"
            style={{ backgroundColor: siteTheme.cardBg, borderColor: siteTheme.borderSubtle }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <span className="text-xs font-medium text-slate-500 block">Guests Present</span>
                <p className="text-2xl font-bold text-slate-900 tabular-nums">
                  {stats.present}{' '}
                  <span className="text-sm font-normal text-slate-400">/ {stats.confirmed}</span>
                </p>
              </div>
              <div className="bg-emerald-50 text-emerald-600 p-2.5 rounded-lg border border-emerald-100 shrink-0">
                <CheckCircle2 size={18} />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${stats.arrivalPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                <span>{stats.arrivalPct}% of confirmed arrived</span>
                <span>Seat status</span>
              </div>
            </div>
          </div>

          {/* Pending Arrivals (Confirmed & not yet Present) */}
          <div
            className="border p-5 rounded-xl flex flex-col justify-between gap-3"
            style={{ backgroundColor: siteTheme.cardBg, borderColor: siteTheme.borderSubtle }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <span className="text-xs font-medium text-slate-500 block">Pending Arrivals</span>
                <p className="text-2xl font-bold text-slate-900 tabular-nums">
                  {stats.awaitingArrival}
                </p>
              </div>
              <div className="bg-slate-50 text-slate-600 p-2.5 rounded-lg border border-slate-200 shrink-0">
                <Clock size={18} />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-slate-400 rounded-full transition-all duration-500"
                  style={{
                    width: `${stats.confirmed > 0 ? Math.round((stats.seatedConfirmed / stats.confirmed) * 100) : 0}%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                <span>Confirmed not checked in</span>
                <span>{stats.seatedConfirmed}/{stats.confirmed} seated</span>
              </div>
            </div>
          </div>

          {/* VIP Arrivals */}
          <div
            className="border p-5 rounded-xl flex flex-col justify-between gap-3"
            style={{ backgroundColor: siteTheme.cardBg, borderColor: siteTheme.borderSubtle }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <span className="text-xs font-medium text-amber-700 block">VIP Arrivals</span>
                <p className="text-2xl font-bold text-slate-900 tabular-nums">
                  {stats.vipsPresent}{' '}
                  <span className="text-sm font-normal text-slate-400">/ {stats.vipsTarget}</span>
                </p>
              </div>
              <div className="bg-amber-50 text-amber-600 p-2.5 rounded-lg border border-amber-200 shrink-0">
                <Crown size={18} />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full transition-all duration-500"
                  style={{ width: `${stats.vipArrivalPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                <span>{stats.vipArrivalPct}% VIPs present</span>
                <span>{stats.vipsTotal} total VIPs</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Workspace Tabs & Primary Action */}
        <div
          className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4"
          style={{ borderColor: siteTheme.borderSubtle }}
        >
          <div
            className="flex items-center gap-1 p-1 rounded-lg overflow-x-auto"
            style={{ backgroundColor: mixHex(siteTheme.pageBg, siteTheme.deep, 0.08) }}
          >
            {(
              [
                { key: 'list', label: 'Guest Registry', icon: <Users size={14} /> },
                { key: 'map', label: 'Seating Planner', icon: <MapPin size={14} /> },
                { key: 'logs', label: 'Arrival Logs', icon: <Activity size={14} /> },
                { key: 'qr', label: 'Self-Check QR', icon: <QrCode size={14} /> },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  style={
                    isActive
                      ? { backgroundColor: siteTheme.cardBg, color: siteTheme.accentOnLight }
                      : undefined
                  }
                  className={`flex items-center justify-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 bg-transparent'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'list' && (
            <button
              type="button"
              onClick={() => setIsAddGuestModalOpen(true)}
              style={{
                backgroundColor: siteTheme.primaryBg,
                color: siteTheme.primaryText,
              }}
              className="w-full md:w-auto hover:opacity-90 font-semibold text-xs px-4 py-2.5 rounded-lg inline-flex items-center justify-center gap-2 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus size={14} />
              <span>Add Walk-In Guest</span>
            </button>
          )}
        </div>

        {/* 3. Tab Views */}

        {/* VIEW 1: GUEST LIST REGISTRY */}
        {activeTab === 'list' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Search and Filters */}
            <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/50 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                <input
                  type="text"
                  placeholder="Search guest name, companion, or table..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:border-slate-400 focus:ring-2 focus:ring-slate-900/5 transition outline-none"
                />
              </div>

              <div className="bg-slate-200/70 p-1 rounded-lg flex gap-1 items-center overflow-x-auto shrink-0">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'checked-in', label: 'Present' },
                    { key: 'pending', label: 'Pending' },
                    { key: 'vips', label: 'VIPs' },
                  ] as const
                ).map((filter) => (
                  <button
                    key={filter.key}
                    type="button"
                    onClick={() => setStatusFilter(filter.key)}
                    className={`flex-1 sm:flex-none px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                      statusFilter === filter.key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 bg-transparent'
                    }`}
                  >
                    {filter.key === 'vips' && (
                      <Crown size={12} className="text-amber-500 shrink-0" />
                    )}
                    <span>{filter.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs font-semibold">
                    <th className="py-3 px-5">Guest Name</th>
                    <th className="py-3 px-4">RSVP Status</th>
                    <th className="py-3 px-4">Assigned Table</th>
                    <th className="py-3 px-4 text-center">Seat Status</th>
                    <th className="py-3 px-5 text-right">VIP Tag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredGuests.map((guest) => {
                    const present = isGuestPresent(guest);
                    const currentTableKey = resolveGuestTableKey(guest);
                    return (
                    <tr
                      key={guest.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        guest.isVip ? 'bg-amber-50/25' : ''
                      }`}
                    >
                      {/* Name / Info */}
                      <td className="py-3.5 px-5">
                        <div className="flex items-start gap-2">
                          {guest.isVip && (
                            <Crown
                              size={14}
                              className="text-amber-500 fill-amber-400/25 shrink-0 mt-0.5"
                            />
                          )}
                          <div className="min-w-0">
                            <span
                              className={`text-sm font-semibold block ${
                                guest.isVip ? 'text-amber-950' : 'text-slate-900'
                              }`}
                            >
                              {guest.name}
                            </span>
                            {guest.companionsList && guest.companionsList.length > 0 && (
                              <span className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                                <Users size={11} className="text-slate-400 shrink-0" />
                                <span>
                                  +{guest.companionsList.length}{' '}
                                  {guest.companionsList.map((c) => c.name).join(', ')}
                                </span>
                              </span>
                            )}
                            {guest.plusOneName && (
                              <span className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                                <Plus size={11} className="text-slate-400 shrink-0" />
                                <span>Plus One: {guest.plusOneName}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* RSVP Status */}
                      <td className="py-3.5 px-4">
                        <select
                          value={guest.attendance || 'N/A'}
                          onChange={(e) =>
                            handleUpdateRSVPStatus(guest.id, e.target.value as any)
                          }
                          aria-label={`RSVP status for ${guest.name}`}
                          className={`text-xs font-medium rounded-lg py-1.5 px-2.5 border outline-none cursor-pointer ${
                            guest.attendance === 'yes'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : guest.attendance === 'no'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          <option value="yes">Attending</option>
                          <option value="no">Declined</option>
                          <option value="N/A">Pending</option>
                        </select>
                      </td>

                      {/* Assigned Table */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          {guest.isVip ? (
                            <Crown size={14} className="text-amber-500 shrink-0" />
                          ) : (
                            <MapPin size={14} className="text-slate-400 shrink-0" />
                          )}
                          <AvailableTableSelect
                            value={currentTableKey}
                            isVip={guest.isVip}
                            options={availableTableOptions}
                            onChange={(val) => handleUpdateTableNo(guest.id, val)}
                          />
                        </div>
                      </td>

                      {/* Seat Status Toggle (Pending / Present) */}
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleCheckIn(guest)}
                          title={present ? 'Seat Status: Present — click to mark Pending' : 'Seat Status: Pending — click to mark Present'}
                          className={`mx-auto rounded-lg px-3.5 py-1.5 text-xs font-semibold border transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                            present
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600'
                          }`}
                        >
                          {present ? (
                            <>
                              <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                              <span>Present</span>
                            </>
                          ) : (
                            <>
                              <Clock size={13} className="text-slate-400 shrink-0" />
                              <span>Pending</span>
                            </>
                          )}
                        </button>
                      </td>

                      {/* VIP Toggle */}
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleVip(guest)}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                            guest.isVip
                              ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                              : 'bg-white text-slate-500 hover:text-slate-800 border-slate-200 hover:bg-slate-50'
                          }`}
                          title={guest.isVip ? 'Remove VIP tag' : 'Tag as VIP'}
                        >
                          <Crown
                            size={13}
                            className={guest.isVip ? 'text-amber-500 fill-amber-400/25' : 'text-slate-400'}
                          />
                          <span>{guest.isVip ? 'VIP' : 'Regular'}</span>
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredGuests.map((guest) => {
                const present = isGuestPresent(guest);
                const currentTableKey = resolveGuestTableKey(guest);
                return (
                <div
                  key={guest.id}
                  className={`p-4 space-y-3 ${guest.isVip ? 'bg-amber-50/25' : 'bg-white'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2 min-w-0">
                      {guest.isVip && (
                        <Crown
                          size={15}
                          className="text-amber-500 fill-amber-400/25 shrink-0 mt-0.5"
                        />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold truncate ${
                            guest.isVip ? 'text-amber-950' : 'text-slate-900'
                          }`}
                        >
                          {guest.name}
                        </p>
                        {guest.companionsList && guest.companionsList.length > 0 && (
                          <p className="text-xs text-slate-500 mt-0.5">
                            +{guest.companionsList.length} companions
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleVip(guest)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                        guest.isVip
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-white text-slate-500 border-slate-200'
                      }`}
                    >
                      <Crown size={12} className={guest.isVip ? 'text-amber-500' : 'text-slate-400'} />
                      <span>{guest.isVip ? 'VIP' : 'Regular'}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <select
                        value={guest.attendance || 'N/A'}
                        onChange={(e) => handleUpdateRSVPStatus(guest.id, e.target.value as any)}
                        className="text-xs font-medium rounded-lg py-2 px-2.5 border border-slate-200 bg-slate-50 text-slate-700 outline-none"
                      >
                        <option value="yes">Attending</option>
                        <option value="no">Declined</option>
                        <option value="N/A">Pending</option>
                      </select>
                      <AvailableTableSelect
                        value={currentTableKey}
                        isVip={guest.isVip}
                        options={availableTableOptions}
                        onChange={(val) => handleUpdateTableNo(guest.id, val)}
                        compact
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleCheckIn(guest)}
                      className={`rounded-lg px-3.5 py-2 text-xs font-semibold border inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                        present
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {present ? (
                        <>
                          <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                          <span>Present</span>
                        </>
                      ) : (
                        <>
                          <Clock size={13} className="text-slate-400 shrink-0" />
                          <span>Pending</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                );
              })}
            </div>

            {filteredGuests.length === 0 && (
              <div className="p-14 text-center space-y-2">
                <p className="text-slate-600 font-medium text-sm">No matching guests found</p>
                <p className="text-slate-400 text-xs">
                  Adjust your search query or status filter, or add a walk-in guest.
                </p>
              </div>
            )}
          </div>
        )}

        {/* VIEW 2: SEATING PLANNER */}
        {activeTab === 'map' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="pb-5 border-b border-slate-200 mb-6">
              <h2 className="font-serif text-xl font-semibold text-slate-900">
                Venue Seating Overview
              </h2>
              <p className="text-slate-500 text-xs mt-1">
                Live table occupancy, VIP placements, and guest arrival status.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {Object.keys(tablesMap)
                .filter((key) => key !== 'unassigned' || tablesMap[key].length > 0)
                .sort((a, b) => {
                  if (a === 'unassigned') return 1;
                  if (b === 'unassigned') return -1;
                  const vipA = a.startsWith('vip_') || !!tableConfigsMap[a]?.isVip;
                  const vipB = b.startsWith('vip_') || !!tableConfigsMap[b]?.isVip;
                  if (vipA && !vipB) return -1;
                  if (!vipA && vipB) return 1;
                  return formatTableNo(a).localeCompare(formatTableNo(b), undefined, { numeric: true });
                })
                .map((tableKey) => {
                  const guestsAtTable = tablesMap[tableKey];
                  const isUnassigned = tableKey === 'unassigned';
                  const isTableVip =
                    !isUnassigned &&
                    (tableKey.startsWith('vip_') ||
                      !!tableConfigsMap[tableKey]?.isVip ||
                      guestsAtTable.some((g) => g.isVip));
                  const capacity = !isUnassigned ? tableConfigsMap[tableKey]?.capacity || 8 : null;

                  return (
                    <div
                      key={tableKey}
                      className={`bg-white border rounded-xl overflow-hidden flex flex-col ${
                        isTableVip
                          ? 'border-amber-300'
                          : isUnassigned
                          ? 'border-dashed border-slate-300'
                          : 'border-slate-200'
                      }`}
                    >
                      <div
                        className={`px-4 py-3 flex items-center justify-between border-b ${
                          isTableVip
                            ? 'bg-amber-50/70 border-amber-200'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {isTableVip ? (
                            <Crown size={14} className="text-amber-500 shrink-0" />
                          ) : (
                            <MapPin size={14} className="text-slate-400 shrink-0" />
                          )}
                          <span
                            className={`text-xs font-semibold ${
                              isTableVip ? 'text-amber-900' : 'text-slate-800'
                            }`}
                          >
                            {isUnassigned ? 'Unassigned Guests' : formatTableNo(tableKey)}
                          </span>
                        </div>
                        <span className="text-xs font-medium text-slate-500 tabular-nums">
                          {capacity !== null
                            ? `${guestsAtTable.length} / ${capacity} seated`
                            : `${guestsAtTable.length} unassigned`}
                        </span>
                      </div>

                      <div className="px-4 py-2 flex-1 divide-y divide-slate-100 max-h-56 overflow-y-auto">
                        {guestsAtTable.map((g) => {
                          const present = isGuestPresent(g);
                          return (
                          <div key={g.id} className="py-2.5 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {g.isVip && <Crown size={12} className="text-amber-500 shrink-0" />}
                              <span
                                className={`text-xs font-medium truncate ${
                                  g.isVip ? 'text-amber-950' : 'text-slate-700'
                                }`}
                              >
                                {g.name}
                              </span>
                            </div>
                            <span
                              className={`text-[11px] font-medium shrink-0 ${
                                present ? 'text-emerald-600' : 'text-slate-400'
                              }`}
                            >
                              {present ? 'Present' : 'Pending'}
                            </span>
                          </div>
                          );
                        })}
                        {guestsAtTable.length === 0 && (
                          <p className="py-6 text-center text-xs text-slate-400">
                            Available — no guests assigned yet
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* VIEW 3: LIVE CHECK-IN ARRIVAL LOGS */}
        {activeTab === 'logs' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="pb-5 border-b border-slate-200 mb-6 flex items-center justify-between flex-wrap gap-4">
              <div>
                <h2 className="font-serif text-xl font-semibold text-slate-900">
                  Entrance Arrival Log
                </h2>
                <p className="text-slate-500 text-xs mt-1">
                  Real-time arrival feed of guests marked Present.
                </p>
              </div>

              <div className="text-xs font-medium text-slate-600 tabular-nums">
                {stats.present} / {stats.confirmed} confirmed guests present
              </div>
            </div>

            <div className="max-w-2xl mx-auto space-y-4">
              {checkInLogs.map((log, index) => {
                const isLogVip = log.isVip;
                let checkInTimeStr = 'Just now';
                if (log.checkInTime) {
                  const dateObj = log.checkInTime.toDate
                    ? log.checkInTime.toDate()
                    : new Date(
                        log.checkInTime.seconds ? log.checkInTime.seconds * 1000 : log.checkInTime
                      );
                  checkInTimeStr = dateObj.toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                }

                return (
                  <motion.div
                    key={log.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(index * 0.02, 0.2) }}
                    className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${
                      isLogVip
                        ? 'bg-amber-50/40 border-amber-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                          isLogVip
                            ? 'bg-amber-50 text-amber-600 border-amber-200'
                            : 'bg-emerald-50 text-emerald-600 border-emerald-200'
                        }`}
                      >
                        {isLogVip ? <Crown size={14} /> : <CheckCircle2 size={14} />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{log.name}</p>
                        <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                          <span>{log.tableNo ? formatTableNo(log.tableNo) : 'Unassigned seat'}</span>
                          {log.isVip && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 font-medium">VIP Guest</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <span className="text-xs font-mono tabular-nums text-slate-500 flex items-center gap-1.5 shrink-0">
                      <Clock size={12} className="text-slate-400" />
                      <span>{checkInTimeStr}</span>
                    </span>
                  </motion.div>
                );
              })}

              {checkInLogs.length === 0 && (
                <div className="p-12 text-center border border-dashed border-slate-300 bg-slate-50 rounded-xl space-y-2">
                  <p className="text-slate-600 font-medium text-sm">No arrivals recorded yet</p>
                  <p className="text-slate-400 text-xs max-w-md mx-auto">
                    Checked-in guests from the gate desk or self-lookup kiosk will appear here in
                    real time.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 4: ENTRANCE GREETING QR DISPLAY */}
        {activeTab === 'qr' && (
          <div
            className="border rounded-xl p-6 sm:p-10 max-w-lg mx-auto text-center flex flex-col items-center"
            style={{ backgroundColor: siteTheme.cardBg, borderColor: siteTheme.borderSubtle }}
          >
            <div
              className="p-3 rounded-xl inline-flex mb-4 border"
              style={{
                backgroundColor: siteTheme.softSurface,
                color: siteTheme.accentOnLight,
                borderColor: siteTheme.borderSubtle,
              }}
            >
              <QrCode size={28} />
            </div>

            <h2 className="font-serif text-2xl font-semibold text-slate-900">
              Kiosk Entry QR Code
            </h2>
            <p className="text-slate-500 text-xs leading-relaxed mt-2 max-w-sm">
              Display this QR code at the venue entrance so guests can scan and look up their
              assigned table number.
            </p>

            <div
              className="bg-white p-5 border rounded-xl my-7 inline-flex justify-center"
              style={{ borderColor: siteTheme.borderSubtle }}
            >
              <QRCode
                id="portal-seating-qr"
                value={seatFinderUrl}
                size={210}
                level="H"
                fgColor={siteTheme.headerBg}
                style={{ height: 'auto', maxWidth: '100%', width: '100%' }}
              />
            </div>

            <div className="w-full space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  const svg = document.getElementById('portal-seating-qr');
                  if (svg) {
                    const svgString = new XMLSerializer().serializeToString(svg);
                    const svgBlob = new Blob([svgString], {
                      type: 'image/svg+xml;charset=utf-8',
                    });
                    const blobURL = window.URL.createObjectURL(svgBlob);
                    const image = new Image();
                    image.onload = () => {
                      const canvas = document.createElement('canvas');
                      canvas.width = 400;
                      canvas.height = 400;
                      const context = canvas.getContext('2d');
                      if (context) {
                        context.fillStyle = '#ffffff';
                        context.fillRect(0, 0, 400, 400);
                        context.drawImage(image, 50, 50, 300, 300);
                        const png = canvas.toDataURL('image/png');
                        const downloadLink = document.createElement('a');
                        downloadLink.href = png;
                        downloadLink.download = 'Entrance_Seating_Board_QR.png';
                        document.body.appendChild(downloadLink);
                        downloadLink.click();
                        document.body.removeChild(downloadLink);
                      }
                    };
                    image.src = blobURL;
                  }
                }}
                style={{
                  backgroundColor: siteTheme.primaryBg,
                  color: siteTheme.primaryText,
                }}
                className="w-full flex items-center justify-center gap-2 hover:opacity-90 font-semibold text-xs py-3 px-4 rounded-lg transition-opacity cursor-pointer"
              >
                <Download size={14} />
                <span>Download PNG QR Code</span>
              </button>

              <a
                href={seatFinderUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full flex items-center justify-center gap-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold text-xs py-3 px-4 rounded-lg transition-colors no-underline"
              >
                <span>Open Seat Finder Kiosk</span>
                <ChevronRight size={14} />
              </a>
            </div>
          </div>
        )}
      </main>

      {/* MODAL: ADD WALK-IN GUEST */}
      <AnimatePresence>
        {isAddGuestModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddGuestModalOpen(false)}
              className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.16 }}
              className="relative bg-white w-full max-w-md rounded-xl border border-slate-200 shadow-xl overflow-hidden z-10 flex flex-col"
            >
              <form onSubmit={handleAddGuestSubmit}>
                <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <div>
                    <h3 className="font-serif text-lg font-semibold text-slate-900">
                      Add Walk-In Guest
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Record a walk-in or manual guest entry.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddGuestModalOpen(false)}
                    className="p-1.5 hover:bg-slate-200/60 rounded-lg text-slate-400 hover:text-slate-900 cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Guest Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. John Doe"
                      value={newGuestName}
                      onChange={(e) => setNewGuestName(e.target.value)}
                      className="w-full bg-white border border-slate-200 focus:border-slate-400 outline-none rounded-lg py-2.5 px-3 text-sm text-slate-800 transition"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Attendance Status
                    </label>
                    <select
                      value={newGuestAttendance}
                      onChange={(e) => setNewGuestAttendance(e.target.value as any)}
                      className="w-full bg-white border border-slate-200 focus:border-slate-400 outline-none rounded-lg py-2.5 px-3 text-sm text-slate-800 transition cursor-pointer"
                    >
                      <option value="yes">Attending & Present</option>
                      <option value="N/A">Pending</option>
                      <option value="no">Declined</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Assigned Table
                    </label>
                    <select
                      value={newGuestTable}
                      onChange={(e) => setNewGuestTable(e.target.value)}
                      className="w-full bg-white border border-slate-200 focus:border-slate-400 outline-none rounded-lg py-2.5 px-3 text-sm text-slate-800 transition cursor-pointer"
                    >
                      <option value="">Unassigned</option>
                      {availableTableOptions.map((opt) => {
                        const avail = Math.max(0, opt.capacity - opt.occupied);
                        const isFull = opt.occupied >= opt.capacity;
                        return (
                          <option key={opt.key} value={opt.key}>
                            {opt.label} ({opt.occupied}/{opt.capacity} • {isFull ? 'Full' : `${avail} open`})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <div className="flex items-center gap-2.5">
                      <Crown
                        className={newGuestIsVip ? 'text-amber-500' : 'text-slate-300'}
                        size={16}
                      />
                      <div>
                        <span className="text-xs font-semibold text-slate-800 block">
                          Mark as VIP Guest
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Adds VIP crown highlight in registry
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNewGuestIsVip((v) => !v)}
                      aria-label="Toggle VIP Guest"
                      className={`w-10 h-6 rounded-full p-1 transition-colors duration-200 cursor-pointer ${
                        newGuestIsVip ? 'bg-amber-500' : 'bg-slate-200'
                      }`}
                    >
                      <div
                        className={`bg-white w-4 h-4 rounded-full shadow-xs transform transition-transform duration-200 ${
                          newGuestIsVip ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddGuestModalOpen(false)}
                    className="bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={addingGuest || !newGuestName.trim()}
                    style={{
                      backgroundColor: siteTheme.primaryBg,
                      color: siteTheme.primaryText,
                    }}
                    className="hover:opacity-90 px-4 py-2 rounded-lg text-xs font-semibold transition-opacity cursor-pointer disabled:opacity-50"
                  >
                    {addingGuest ? 'Adding...' : 'Add Guest'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function LoaderSpinner({ accentColor = '#0f172a' }: { accentColor?: string }) {
  return (
    <div className="relative flex items-center justify-center">
      <div
        className="w-10 h-10 border-2 border-slate-200 rounded-full animate-spin"
        style={{ borderTopColor: accentColor }}
      />
    </div>
  );
}
