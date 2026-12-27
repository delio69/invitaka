import React, { useState, useEffect, useMemo } from 'react';
import { getPublicSiteUrl } from '@/lib/urls';
import { 
  collection, query, where, onSnapshot, doc, getDoc, updateDoc, 
  serverTimestamp, addDoc 
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { 
  Users, UserCheck, UserX, Search, Filter, Download, Share2, 
  Check, Copy, Clock, Sparkles, Crown, ArrowUpRight, CheckCircle2,
  X, RefreshCw, FileText, Send, UserPlus, SlidersHorizontal, ChevronRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, 
  WidthType, AlignmentType, BorderStyle, HeadingLevel, ShadingType
} from 'docx';
import { saveAs } from 'file-saver';

interface RSVP {
  id: string;
  name: string;
  attendance: 'yes' | 'no' | 'N/A';
  tableNo?: string;
  isVip?: boolean;
  isCheckIn?: boolean;
  checkInTime?: any;
  createdAt?: any;
  companionsList?: any[];
  plusOneName?: string;
  isPlusOne?: boolean;
  category?: string;
  guestType?: string;
}

interface GuestAttendanceProps {
  weddingId: string;
  isCoordinatorMode?: boolean; // If true, explicitly highlights coordinator manual actions
}

export function GuestAttendance({ weddingId, isCoordinatorMode = true }: GuestAttendanceProps) {
  const [rsvps, setRsvps] = useState<RSVP[]>([]);
  const [siteSettings, setSiteSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<'all' | 'checked-in' | 'not-checked-in'>('all');

  // Modals state
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isGeneratingDoc, setIsGeneratingDoc] = useState(false);

  // Add Guest Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addName, setAddName] = useState("");
  const [addCategory, setAddCategory] = useState("Regular");
  const [addTable, setAddTable] = useState("");
  const [addIsVip, setAddIsVip] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  // Auto-dismiss toast
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Subscribe to real-time RSVPs for this wedding
  useEffect(() => {
    if (!weddingId) return;

    const q = query(collection(db, 'rsvps'), where('weddingId', '==', weddingId));
    const unsub = onSnapshot(q, (snap) => {
      const docs = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ...data,
          attendance: data.attendance || 'N/A',
          name: data.name || 'Anonymous Guest'
        } as RSVP;
      });

      // Sort: Checked-In first, then VIPs, then Alphabetical
      docs.sort((a, b) => {
        if (a.isCheckIn && !b.isCheckIn) return -1;
        if (!a.isCheckIn && b.isCheckIn) return 1;
        if (a.isVip && !b.isVip) return -1;
        if (!a.isVip && b.isVip) return 1;
        return a.name.localeCompare(b.name);
      });

      setRsvps(docs);
      setLoading(false);
    }, (err) => {
      console.error("Error loading attendance rsvps:", err);
      setLoading(false);
    });

    // Fetch site details (Event name & date)
    const fetchSettings = async () => {
      try {
        let data: any = null;
        const settingsSnap = await getDoc(doc(db, 'settings', weddingId));
        if (settingsSnap.exists()) {
          data = settingsSnap.data();
        }
        const weddingSnap = await getDoc(doc(db, 'weddings', weddingId));
        if (weddingSnap.exists()) {
          data = { ...weddingSnap.data(), ...data };
        }
        if (data) {
          setSiteSettings(data);
        }
      } catch (err) {
        console.error("Error fetching site settings:", err);
      }
    };
    fetchSettings();

    return () => unsub();
  }, [weddingId]);

  // Event Details
  const eventName = siteSettings?.coupleNames || siteSettings?.titleHeader || 'Wedding Event';
  const rawDate = siteSettings?.weddingDate;
  const eventDate = rawDate ? new Date(rawDate).toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }) : 'Date TBD';

  // Key Attendance Stats
  const stats = useMemo(() => {
    // Expand to count companions / plus ones if present
    const totalGuestsCount = rsvps.reduce((acc, rsvp) => {
      let count = 1;
      if (rsvp.plusOneName) count += 1;
      if (Array.isArray(rsvp.companionsList)) count += rsvp.companionsList.length;
      return acc + count;
    }, 0);

    const checkedInCount = rsvps.reduce((acc, rsvp) => {
      let count = rsvp.isCheckIn ? 1 : 0;
      // If plus one or companions are checked in
      if (rsvp.companionsList) {
        count += rsvp.companionsList.filter((c: any) => c.isCheckIn).length;
      }
      return acc + count;
    }, 0);

    const notCheckedInCount = Math.max(0, totalGuestsCount - checkedInCount);
    const attendanceRate = totalGuestsCount > 0 
      ? Math.round((checkedInCount / totalGuestsCount) * 1000) / 10 
      : 0;

    return {
      total: totalGuestsCount,
      checkedIn: checkedInCount,
      notCheckedIn: notCheckedInCount,
      rate: attendanceRate
    };
  }, [rsvps]);

  // Filtered Guest List
  const filteredGuests = useMemo(() => {
    return rsvps.filter((rsvp) => {
      const nameMatch = rsvp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (rsvp.plusOneName && rsvp.plusOneName.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (rsvp.category && rsvp.category.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (rsvp.tableNo && rsvp.tableNo.toLowerCase().includes(searchQuery.toLowerCase()));

      if (!nameMatch) return false;

      if (filterTab === 'checked-in') return rsvp.isCheckIn;
      if (filterTab === 'not-checked-in') return !rsvp.isCheckIn;

      return true;
    });
  }, [rsvps, searchQuery, filterTab]);

  // Coordinator Actions: Toggle Check-in
  const handleToggleCheckIn = async (rsvp: RSVP) => {
    try {
      const docRef = doc(db, 'rsvps', rsvp.id);
      const nextState = !rsvp.isCheckIn;
      
      await updateDoc(docRef, {
        isCheckIn: nextState,
        checkInTime: nextState ? serverTimestamp() : null,
        lastUpdatedBy: 'Coordinator'
      });

      setToastMessage(nextState ? `Checked in ${rsvp.name}!` : `Check-in cancelled for ${rsvp.name}`);
    } catch (err) {
      console.error("Failed to update check-in status:", err);
      setToastMessage("Error updating check-in. Please try again.");
    }
  };

  // Add Guest Manual Submit
  const handleAddGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addName.trim() || !weddingId) return;

    setIsAdding(true);
    try {
      await addDoc(collection(db, 'rsvps'), {
        weddingId,
        name: addName.trim(),
        category: addCategory,
        tableNo: addTable.trim(),
        isVip: addIsVip,
        attendance: 'yes',
        isCheckIn: true,
        checkInTime: serverTimestamp(),
        createdAt: serverTimestamp()
      });

      setToastMessage(`Added and checked in ${addName.trim()}!`);
      setAddName("");
      setAddTable("");
      setAddIsVip(false);
      setIsAddModalOpen(false);
    } catch (err) {
      console.error("Failed to add guest:", err);
      setToastMessage("Failed to add guest.");
    } finally {
      setIsAdding(false);
    }
  };

  // Format Helper for Timestamps
  const formatCheckInTime = (timestamp: any) => {
    if (!timestamp) return 'Not Checked In';
    try {
      const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ', ' +
             date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch {
      return 'Checked In';
    }
  };

  // Helper to determine guest category badge
  const getGuestCategory = (rsvp: RSVP) => {
    if (rsvp.isVip) return 'VIP 👑';
    if (rsvp.category) return rsvp.category;
    if (rsvp.isPlusOne) return 'Plus One';
    return 'Regular Guest';
  };

  // Generator for Word (.docx) Document
  const generateWordDocument = async (mode: 'all' | 'filtered') => {
    setIsGeneratingDoc(true);
    try {
      const targetList = mode === 'filtered' ? filteredGuests : rsvps;

      // Header paragraphs
      const titleParagraph = new Paragraph({
        text: `${eventName} — Guest Attendance Report`,
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 }
      });

      const subtitleParagraph = new Paragraph({
        children: [
          new TextRun({ text: `Event Date: `, bold: true }),
          new TextRun({ text: `${eventDate} | ` }),
          new TextRun({ text: `Report Scope: `, bold: true }),
          new TextRun({ text: `${mode === 'filtered' ? 'Filtered Selection' : 'All Registered Guests'} (${targetList.length} items)` })
        ],
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 }
      });

      // Stats Table Box
      const statsTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                children: [
                  new Paragraph({ children: [new TextRun({ text: "TOTAL GUESTS", bold: true, size: 16 })], alignment: AlignmentType.CENTER }),
                  new Paragraph({ children: [new TextRun({ text: `${stats.total}`, bold: true, size: 28 })], alignment: AlignmentType.CENTER })
                ],
                shading: { fill: "F8FAFC", type: ShadingType.CLEAR, color: "auto" }
              }),
              new TableCell({
                children: [
                  new Paragraph({ children: [new TextRun({ text: "CHECKED-IN", bold: true, size: 16 })], alignment: AlignmentType.CENTER }),
                  new Paragraph({ children: [new TextRun({ text: `${stats.checkedIn}`, bold: true, size: 28 })], alignment: AlignmentType.CENTER })
                ],
                shading: { fill: "F0FDF4", type: ShadingType.CLEAR, color: "auto" }
              }),
              new TableCell({
                children: [
                  new Paragraph({ children: [new TextRun({ text: "NOT CHECKED-IN", bold: true, size: 16 })], alignment: AlignmentType.CENTER }),
                  new Paragraph({ children: [new TextRun({ text: `${stats.notCheckedIn}`, bold: true, size: 28 })], alignment: AlignmentType.CENTER })
                ],
                shading: { fill: "FEF2F2", type: ShadingType.CLEAR, color: "auto" }
              }),
              new TableCell({
                children: [
                  new Paragraph({ children: [new TextRun({ text: "ATTENDANCE RATE", bold: true, size: 16 })], alignment: AlignmentType.CENTER }),
                  new Paragraph({ children: [new TextRun({ text: `${stats.rate}%`, bold: true, size: 28 })], alignment: AlignmentType.CENTER })
                ],
                shading: { fill: "FFF7ED", type: ShadingType.CLEAR, color: "auto" }
              })
            ]
          })
        ]
      });

      const sectionSpacer = new Paragraph({ text: "", spacing: { after: 240 } });

      // Table Header Row
      const tableHeaders = new TableRow({
        children: [
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: "#", bold: true, color: "FFFFFF", size: 18 })] })],
            shading: { fill: "0F172A", type: ShadingType.CLEAR, color: "auto" }
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: "GUEST NAME", bold: true, color: "FFFFFF", size: 18 })] })],
            shading: { fill: "0F172A", type: ShadingType.CLEAR, color: "auto" }
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: "TYPE / CATEGORY", bold: true, color: "FFFFFF", size: 18 })] })],
            shading: { fill: "0F172A", type: ShadingType.CLEAR, color: "auto" }
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: "TABLE", bold: true, color: "FFFFFF", size: 18 })] })],
            shading: { fill: "0F172A", type: ShadingType.CLEAR, color: "auto" }
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: "CHECK-IN STATUS", bold: true, color: "FFFFFF", size: 18 })] })],
            shading: { fill: "0F172A", type: ShadingType.CLEAR, color: "auto" }
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: "CHECK-IN TIME", bold: true, color: "FFFFFF", size: 18 })] })],
            shading: { fill: "0F172A", type: ShadingType.CLEAR, color: "auto" }
          })
        ]
      });

      // Data Rows
      const dataRows = targetList.map((guest, idx) => {
        const isOdd = idx % 2 === 1;
        const bgFill = isOdd ? "F8FAFC" : "FFFFFF";

        return new TableRow({
          children: [
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: `${idx + 1}`, size: 18 })] })],
              shading: { fill: bgFill, type: ShadingType.CLEAR, color: "auto" }
            }),
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: guest.name, bold: true, size: 18 })] })],
              shading: { fill: bgFill, type: ShadingType.CLEAR, color: "auto" }
            }),
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: getGuestCategory(guest), size: 18 })] })],
              shading: { fill: bgFill, type: ShadingType.CLEAR, color: "auto" }
            }),
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: guest.tableNo || 'Unassigned', size: 18 })] })],
              shading: { fill: bgFill, type: ShadingType.CLEAR, color: "auto" }
            }),
            new TableCell({
              children: [new Paragraph({ 
                children: [
                  new TextRun({ 
                    text: guest.isCheckIn ? "CHECKED IN" : "NOT CHECKED IN", 
                    bold: true,
                    color: guest.isCheckIn ? "166534" : "991B1B",
                    size: 18
                  })
                ] 
              })],
              shading: { fill: guest.isCheckIn ? "DCFCE7" : "FEE2E2", type: ShadingType.CLEAR, color: "auto" }
            }),
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: formatCheckInTime(guest.checkInTime), size: 18 })] })],
              shading: { fill: bgFill, type: ShadingType.CLEAR, color: "auto" }
            })
          ]
        });
      });

      const guestTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [tableHeaders, ...dataRows]
      });

      // Assemble document
      const doc = new Document({
        sections: [{
          properties: {},
          children: [
            titleParagraph,
            subtitleParagraph,
            statsTable,
            sectionSpacer,
            guestTable
          ]
        }]
      });

      // Generate blob & trigger download
      const blob = await Packer.toBlob(doc);
      const cleanFileName = eventName.replace(/[^a-zA-Z0-9_-]/g, '_');
      saveAs(blob, `${cleanFileName}_Guest_Attendance_List.docx`);

      setToastMessage("Downloaded Guest List (.docx) successfully!");
      setIsDownloadModalOpen(false);
    } catch (err) {
      console.error("Error generating Word document:", err);
      setToastMessage("Failed to generate Word document.");
    } finally {
      setIsGeneratingDoc(false);
    }
  };

  // Coordinator Link for Share Modal
  const coordinatorPortalUrl = getPublicSiteUrl(`/site/${weddingId}/coordinator`);

  const copyCoordinatorLink = () => {
    navigator.clipboard.writeText(coordinatorPortalUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  return (
    <div className="w-full space-y-8 font-sans">
      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-6 right-6 z-[99999] bg-slate-900 text-white px-5 py-3 rounded-xl shadow-2xl flex items-center gap-3 text-xs font-semibold"
          >
            <Sparkles size={16} className="text-orange-400 animate-spin" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* HEADER BAR */}
      <div className="bg-white border border-slate-100/80 rounded-2xl p-6 sm:p-8 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="bg-orange-50 text-orange-600 text-[10px] uppercase font-black tracking-widest px-2.5 py-1 rounded-full border border-orange-100 flex items-center gap-1">
              <UserCheck size={12} /> Live Guest Check-In
            </span>
            <span className="text-slate-400 text-xs">•</span>
            <span className="text-xs text-slate-500 font-medium">{eventDate}</span>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            {eventName}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time guest arrival monitoring and coordinator attendance management.
          </p>
        </div>

        {/* TOP ACTION BUTTONS */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs uppercase tracking-wider font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer border-none"
          >
            <UserPlus size={15} /> Add Walk-In Guest
          </button>

          <button
            onClick={() => setIsDownloadModalOpen(true)}
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs uppercase tracking-wider font-bold rounded-xl transition-all shadow-sm flex items-center gap-2 cursor-pointer border-none"
          >
            <Download size={15} /> Download (.docx)
          </button>

          <button
            onClick={() => setIsShareModalOpen(true)}
            className="px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white text-xs uppercase tracking-wider font-bold rounded-xl transition-all shadow-sm flex items-center gap-2 cursor-pointer border-none"
          >
            <Share2 size={15} /> Share with Coordinator
          </button>
        </div>
      </div>

      {/* STATS OVERVIEW CARDS */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total Guests */}
        <div className="bg-white border border-slate-100 p-5 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] uppercase font-bold tracking-widest text-slate-400">Total Guests</span>
            <div className="w-8 h-8 rounded-xl bg-slate-50 text-slate-600 flex items-center justify-center">
              <Users size={16} />
            </div>
          </div>
          <p className="font-serif text-3xl font-bold text-slate-900">{stats.total}</p>
          <p className="text-[10px] text-slate-400 mt-1">Registered in guestbook</p>
        </div>

        {/* Checked-In Guests */}
        <div className="bg-white border border-emerald-100/80 bg-emerald-50/20 p-5 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] uppercase font-bold tracking-widest text-emerald-700">Checked In</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <UserCheck size={16} />
            </div>
          </div>
          <p className="font-serif text-3xl font-bold text-emerald-900">{stats.checkedIn}</p>
          <p className="text-[10px] text-emerald-600 mt-1">Arrived at venue</p>
        </div>

        {/* Not Checked In */}
        <div className="bg-white border border-amber-100/80 bg-amber-50/20 p-5 rounded-2xl shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] uppercase font-bold tracking-widest text-amber-700">Not Checked In</span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <UserX size={16} />
            </div>
          </div>
          <p className="font-serif text-3xl font-bold text-amber-900">{stats.notCheckedIn}</p>
          <p className="text-[10px] text-amber-600 mt-1">Awaiting arrival</p>
        </div>

        {/* Attendance Rate */}
        <div className="bg-white border border-slate-100 p-5 rounded-2xl shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] uppercase font-bold tracking-widest text-slate-400">Attendance Rate</span>
              <div className="w-8 h-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                <Sparkles size={16} />
              </div>
            </div>
            <p className="font-serif text-3xl font-bold text-slate-900">{stats.rate}%</p>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-3">
            <div 
              className="h-full bg-gradient-to-r from-orange-400 to-amber-500 transition-all duration-500"
              style={{ width: `${Math.min(100, stats.rate)}%` }}
            />
          </div>
        </div>
      </div>

      {/* MAIN GUEST REGISTRY LIST */}
      <div className="bg-white border border-slate-100 rounded-2xl shadow-xs overflow-hidden">
        {/* CONTROLS HEADER */}
        <div className="p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/50">
          {/* SEARCH INPUT */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Search by guest name, category, or table..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-white border border-slate-200 rounded-xl outline-none focus:border-slate-900 transition-all shadow-xs"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer border-none bg-transparent"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* FILTER TABS */}
          <div className="flex items-center p-1 bg-slate-100 rounded-xl gap-1 text-xs font-semibold">
            <button
              onClick={() => setFilterTab('all')}
              className={`px-4 py-2 rounded-lg transition-all cursor-pointer border-none ${
                filterTab === 'all' 
                  ? 'bg-white text-slate-900 shadow-xs font-bold' 
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              All ({rsvps.length})
            </button>
            <button
              onClick={() => setFilterTab('checked-in')}
              className={`px-4 py-2 rounded-lg transition-all cursor-pointer border-none flex items-center gap-1.5 ${
                filterTab === 'checked-in' 
                  ? 'bg-emerald-600 text-white shadow-xs font-bold' 
                  : 'text-slate-500 hover:text-emerald-600'
              }`}
            >
              Checked In ({rsvps.filter(r => r.isCheckIn).length})
            </button>
            <button
              onClick={() => setFilterTab('not-checked-in')}
              className={`px-4 py-2 rounded-lg transition-all cursor-pointer border-none flex items-center gap-1.5 ${
                filterTab === 'not-checked-in' 
                  ? 'bg-amber-600 text-white shadow-xs font-bold' 
                  : 'text-slate-500 hover:text-amber-600'
              }`}
            >
              Not Checked In ({rsvps.filter(r => !r.isCheckIn).length})
            </button>
          </div>
        </div>

        {/* TABLE DISPLAY */}
        {loading ? (
          <div className="p-16 text-center text-slate-400 text-xs uppercase tracking-widest font-bold flex flex-col items-center gap-3">
            <RefreshCw className="animate-spin text-slate-300" size={24} />
            Fetching guest list...
          </div>
        ) : filteredGuests.length === 0 ? (
          <div className="p-16 text-center text-slate-400">
            <UserX size={32} className="mx-auto mb-3 text-slate-300" />
            <p className="font-semibold text-sm text-slate-600">No matching guests found</p>
            <p className="text-xs text-slate-400 mt-1">Try adjusting your search query or filter criteria.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-[10px] uppercase font-bold tracking-widest text-slate-400">
                  <th className="px-6 py-4">Guest Name</th>
                  <th className="px-6 py-4">Category / Type</th>
                  <th className="px-6 py-4">Table</th>
                  <th className="px-6 py-4">Check-In Status</th>
                  <th className="px-6 py-4">Check-In Time</th>
                  <th className="px-6 py-4 text-right">Coordinator Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredGuests.map((rsvp) => (
                  <tr 
                    key={rsvp.id}
                    className={`hover:bg-slate-50/80 transition-colors ${rsvp.isCheckIn ? 'bg-emerald-50/10' : ''}`}
                  >
                    {/* Name */}
                    <td className="px-6 py-4 font-semibold text-slate-900">
                      <div className="flex items-center gap-2">
                        <span>{rsvp.name}</span>
                        {rsvp.isVip && (
                          <span className="bg-amber-100 text-amber-800 text-[9px] font-extrabold px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                            <Crown size={10} /> VIP
                          </span>
                        )}
                      </div>
                      {rsvp.plusOneName && (
                        <p className="text-[10px] text-slate-400 font-normal mt-0.5">
                          +1 Companion: {rsvp.plusOneName}
                        </p>
                      )}
                    </td>

                    {/* Category */}
                    <td className="px-6 py-4 text-slate-600">
                      <span className="bg-slate-100 text-slate-700 text-[10px] font-bold px-2.5 py-1 rounded-md">
                        {getGuestCategory(rsvp)}
                      </span>
                    </td>

                    {/* Table */}
                    <td className="px-6 py-4 text-slate-500">
                      {rsvp.tableNo || <span className="text-slate-300 italic">Unassigned</span>}
                    </td>

                    {/* Status */}
                    <td className="px-6 py-4">
                      {rsvp.isCheckIn ? (
                        <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] uppercase font-extrabold tracking-wider px-2.5 py-1 rounded-full">
                          <CheckCircle2 size={12} /> Checked In
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 bg-slate-100 text-slate-500 border border-slate-200 text-[10px] uppercase font-extrabold tracking-wider px-2.5 py-1 rounded-full">
                          <Clock size={12} /> Pending
                        </span>
                      )}
                    </td>

                    {/* Check-In Time */}
                    <td className="px-6 py-4 text-slate-500 font-mono text-[11px]">
                      {rsvp.isCheckIn ? formatCheckInTime(rsvp.checkInTime) : '—'}
                    </td>

                    {/* Manual Actions (Coordinator Permissions) */}
                    <td className="px-6 py-4 text-right">
                      {rsvp.isCheckIn ? (
                        <button
                          onClick={() => handleToggleCheckIn(rsvp)}
                          className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-all cursor-pointer"
                          title="Undo / Cancel guest check-in"
                        >
                          Cancel Check-In
                        </button>
                      ) : (
                        <button
                          onClick={() => handleToggleCheckIn(rsvp)}
                          className="px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-all cursor-pointer border-none flex items-center gap-1 ml-auto"
                        >
                          <UserCheck size={12} /> Check In
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* DOWNLOAD GUEST LIST MODAL */}
      <AnimatePresence>
        {isDownloadModalOpen && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDownloadModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative bg-white border border-slate-100 rounded-2xl max-w-md w-full p-6 shadow-2xl z-10 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                    <FileText size={16} />
                  </div>
                  <h3 className="font-serif font-bold text-lg text-slate-900">
                    Download Guest List (.docx)
                  </h3>
                </div>
                <button 
                  onClick={() => setIsDownloadModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer border-none bg-transparent p-1"
                >
                  <X size={18} />
                </button>
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                Export your latest attendance and check-in records into a beautifully formatted Microsoft Word (.docx) document.
              </p>

              <div className="space-y-3 pt-2">
                <button
                  disabled={isGeneratingDoc}
                  onClick={() => generateWordDocument('all')}
                  className="w-full p-4 border border-slate-200 hover:border-slate-900 rounded-xl text-left transition-all group flex items-center justify-between cursor-pointer bg-white"
                >
                  <div>
                    <p className="font-bold text-xs text-slate-900">Download All Guests ({rsvps.length})</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">Exports full registry regardless of active search filter.</p>
                  </div>
                  <ChevronRight size={16} className="text-slate-300 group-hover:text-slate-900 group-hover:translate-x-1 transition-all" />
                </button>

                <button
                  disabled={isGeneratingDoc || filteredGuests.length === 0}
                  onClick={() => generateWordDocument('filtered')}
                  className="w-full p-4 border border-slate-200 hover:border-slate-900 rounded-xl text-left transition-all group flex items-center justify-between cursor-pointer bg-white disabled:opacity-50"
                >
                  <div>
                    <p className="font-bold text-xs text-slate-900">Download Currently Filtered Guests ({filteredGuests.length})</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">Exports only the guests matching your search / status filter.</p>
                  </div>
                  <ChevronRight size={16} className="text-slate-300 group-hover:text-slate-900 group-hover:translate-x-1 transition-all" />
                </button>
              </div>

              {isGeneratingDoc && (
                <div className="py-2 text-center text-xs text-slate-500 font-semibold flex items-center justify-center gap-2">
                  <RefreshCw className="animate-spin text-orange-500" size={14} /> Generating Microsoft Word Document...
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SHARE WITH COORDINATOR MODAL */}
      <AnimatePresence>
        {isShareModalOpen && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsShareModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative bg-white border border-slate-100 rounded-2xl max-w-lg w-full p-6 sm:p-8 shadow-2xl z-10 space-y-6"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-orange-500 text-white flex items-center justify-center">
                    <Share2 size={16} />
                  </div>
                  <h3 className="font-serif font-bold text-xl text-slate-900">
                    Share Attendance with Coordinator
                  </h3>
                </div>
                <button 
                  onClick={() => setIsShareModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer border-none bg-transparent p-1"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Summary Details Preview */}
              <div className="bg-slate-50 p-4 rounded-xl space-y-3 border border-slate-100">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">Event Name:</span>
                  <span className="font-bold text-slate-900">{eventName}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">Event Date:</span>
                  <span className="font-bold text-slate-900">{eventDate}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 text-center">
                  <div className="bg-white p-2 rounded-lg border border-slate-100">
                    <p className="text-[9px] uppercase font-bold text-slate-400">Total</p>
                    <p className="font-serif font-bold text-sm text-slate-900">{stats.total}</p>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-emerald-100">
                    <p className="text-[9px] uppercase font-bold text-emerald-600">Checked In</p>
                    <p className="font-serif font-bold text-sm text-emerald-800">{stats.checkedIn}</p>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-orange-100">
                    <p className="text-[9px] uppercase font-bold text-orange-600">Rate</p>
                    <p className="font-serif font-bold text-sm text-orange-800">{stats.rate}%</p>
                  </div>
                </div>
              </div>

              {/* Direct Link Input */}
              <div className="space-y-2">
                <label className="text-[10px] uppercase font-bold tracking-widest text-slate-400 block">
                  Coordinator Direct Check-In Portal URL
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={coordinatorPortalUrl}
                    className="flex-1 px-3 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none font-mono text-slate-700"
                  />
                  <button
                    onClick={copyCoordinatorLink}
                    className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs uppercase font-bold tracking-wider rounded-xl transition-all cursor-pointer border-none flex items-center gap-1.5"
                  >
                    {copiedLink ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                    {copiedLink ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="p-3 bg-amber-50 border border-amber-200/60 rounded-xl text-amber-800 text-[11px] leading-relaxed flex items-start gap-2">
                <Crown size={14} className="text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Coordinator Access:</strong> Coordinators opening this link can view real-time guest arrivals, scan guest QR codes, and manually check-in or update guest status directly on event day.
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ADD WALK-IN GUEST MODAL */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative bg-white border border-slate-100 rounded-2xl max-w-md w-full p-6 shadow-2xl z-10 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center">
                    <UserPlus size={16} />
                  </div>
                  <h3 className="font-serif font-bold text-lg text-slate-900">
                    Add & Check In Walk-In Guest
                  </h3>
                </div>
                <button 
                  onClick={() => setIsAddModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer border-none bg-transparent p-1"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleAddGuest} className="space-y-4 text-xs">
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-slate-400 block mb-1">
                    Guest Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Maria Santos"
                    value={addName}
                    onChange={(e) => setAddName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-slate-900 transition-all"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] uppercase font-bold tracking-widest text-slate-400 block mb-1">
                      Category
                    </label>
                    <select
                      value={addCategory}
                      onChange={(e) => setAddCategory(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-slate-900 transition-all cursor-pointer"
                    >
                      <option value="Regular">Regular Guest</option>
                      <option value="VIP">VIP Guest</option>
                      <option value="Family">Family Member</option>
                      <option value="Entourage">Entourage</option>
                      <option value="Friend">Friend</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] uppercase font-bold tracking-widest text-slate-400 block mb-1">
                      Table / Seating
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Table 5"
                      value={addTable}
                      onChange={(e) => setAddTable(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-slate-900 transition-all"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="addIsVip"
                    checked={addIsVip}
                    onChange={(e) => setAddIsVip(e.target.checked)}
                    className="w-4 h-4 rounded-sm accent-slate-900"
                  />
                  <label htmlFor="addIsVip" className="text-slate-700 font-semibold cursor-pointer">
                    Mark as VIP 👑
                  </label>
                </div>

                <div className="pt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="flex-1 py-2.5 text-xs uppercase font-bold tracking-wider text-slate-500 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all border-none cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isAdding || !addName.trim()}
                    className="flex-1 py-2.5 text-xs uppercase font-bold tracking-wider text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-all shadow-sm border-none cursor-pointer disabled:opacity-50"
                  >
                    {isAdding ? 'Adding...' : 'Add & Check In'}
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
