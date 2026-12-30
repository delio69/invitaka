import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useErrorNotification } from '@/components/ErrorNotificationProvider';
import * as XLSX from 'xlsx';
import { db, auth, googleProvider, storage } from '@/lib/firebase';
import { signInWithPopup, onAuthStateChanged, User, signOut, signInWithRedirect } from 'firebase/auth';
import { ref as storageRef, deleteObject } from 'firebase/storage';
import {
  collection, query, orderBy, onSnapshot, doc, getDoc,
  setDoc, deleteDoc, updateDoc, addDoc, serverTimestamp, where, getDocs, or, deleteField
} from 'firebase/firestore';
import { createBlock } from '@/lib/blockFactory';
import { MultiImageUploadInput } from '@/components/MultiImageUploadInput';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Users, Mail, ClipboardList, Globe, ShieldAlert, Search,
  Settings as SettingsIcon, Save, Trash, GripVertical, Edit2, Loader2,
  Layout, ChevronUp, ChevronDown, X, Menu, Clock, Calendar, MapPin,
  CheckCircle2, Heart, XCircle, LineChart, Plus, Minus, Trash2, RotateCcw,
  Paintbrush, Palette, UserMinus, HelpCircle, Check, CreditCard, UserCheck,
  Copy, ArrowUp, ArrowDown, MoreVertical, ExternalLink, Gift, Sparkles, Crown,
  Home, EyeOff, Code2, Link2
} from 'lucide-react';
import { ImageUploadInput } from '@/components/ImageUploadInput';
import { WysiwygEditor } from '@/components/WysiwygEditor';
import { motion, AnimatePresence } from 'motion/react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { CustomSectionEditor, GiftClaimManager } from '@/components/CustomSectionEditor';
import { DraggableSectionList, useSectionAccordionItem } from '@/components/DraggableSectionList';
import { SiteStylesEditor } from '@/components/SiteStylesEditor';
import { SeatingManager } from '@/components/wedding-site/SeatingManager';
import { getPublicSiteUrl } from '@/lib/urls';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { LoadingFallback } from '@/App';
import { useDeveloperSettings } from '@/lib/developerSettings';
import { DEFAULT_SETTINGS, PALETTES, FONT_PACKS } from '@/lib/settings';
import { TEMPLATE_1_IMAGES, getTemplate1DefaultPages } from '@/lib/templates/template1';
import { isSuperAdmin, syncUserProfile } from '@/lib/userProfile';
import { getUserMaxPax, getEventMaxPax, getPlanLimit, PLAN_FEATURES } from '@/lib/limits';
import { CapacityUpgradeModal } from '@/components/CapacityUpgradeModal';
import {
  createPlanOrderHybrid,
  deleteRsvpWithCounterHybrid,
  hostAddGuestsHybrid,
  zeroAmountUpgradeHybrid,
} from '@/lib/capacityClientFallback';
import { FloatingMessengerButton } from '@/components/FloatingMessengerButton';
import { Footer } from '@/components/Footer';

// ─── Types ────────────────────────────────────────────────────────────────────

interface RSVP {
  id: string;
  name: string;
  attendance: 'yes' | 'no' | 'N/A' | 'Invalid';
  message: string;
  weddingId: string;
  createdAt: any;
  isPlusOne?: boolean;
  companionOf?: string;
  approved?: boolean;
  group?: string;
  placement?: string;
  isVip?: boolean;
  eventStatus?: 'Present' | 'Pending';
  isCheckIn?: boolean;
  checkInTime?: any;
  companionsList?: any[];
  tableNo?: string;
}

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

interface SectionData {
  sectionLabel: string;
  header: string;
  content: string;
  image: string;
  imageSize?: string;
  position: number;
  blocks: any[];
  alignment?: 'left' | 'center' | 'right' | 'justify';
  fontSize?: 'base' | 'lg' | 'xl' | '2xl';
}

interface AddSectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (data: SectionData) => void;
  sections: { id: string; title: string }[];
  mediaLibrary: string[];
  onMediaLibraryUpdate: (url: string) => void;
  onDeleteImage?: (url: string) => Promise<void>;
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
}

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  
  // Provide human-readable context for common errors
  let userFriendlyMessage = "A database error occurred. Please refresh the page and try again.";
  if (errorMessage.toLowerCase().includes("insufficient permissions") || errorMessage.toLowerCase().includes("permission-denied")) {
    userFriendlyMessage = "Access restricted. You may not have permission to perform this action.";
  }

  // Log detailed info to console for debugging, but keep UI message clean
  console.error(`[Firestore Error] ${operationType} failed at ${path}:`, error);
  
  throw new Error(userFriendlyMessage);
}

const getInitials = (name: string) => {
  if (!name || typeof name !== 'string') return '?';
  const parts = name.trim().split(' ').filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const getAvatarBg = (name: string) => {
  if (!name || typeof name !== 'string') return 'bg-slate-100 text-slate-600';
  const colors = [
    'bg-blue-100 text-blue-700 font-bold',
    'bg-emerald-100 text-emerald-700 font-bold',
    'bg-amber-100 text-amber-700 font-bold',
    'bg-rose-100 text-rose-700 font-bold',
    'bg-violet-100 text-violet-700 font-bold',
    'bg-cyan-100 text-cyan-700 font-bold',
    'bg-orange-100 text-orange-700 font-bold',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
};

// ─── StatCard (outside parent component) ─────────────────────────────────────

function StatCard({ 
  icon, 
  label, 
  value, 
  percentage, 
  colorScheme = 'slate' 
}: { 
  icon: React.ReactNode; 
  label: string; 
  value: number; 
  percentage?: number; 
  colorScheme?: 'blue' | 'emerald' | 'rose' | 'slate' | 'amber' 
}) {
  const themes = {
    blue: {
      bg: 'bg-[#C55221]/10',
      border: 'border-[#D6D0C4]',
      text: 'text-[#C55221]',
      progress: 'bg-[#C55221]',
      iconBg: 'bg-[#C55221] text-white',
    },
    emerald: {
      bg: 'bg-emerald-50',
      border: 'border-[#D6D0C4]',
      text: 'text-emerald-700',
      progress: 'bg-emerald-600',
      iconBg: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    },
    rose: {
      bg: 'bg-[#C55221]/10',
      border: 'border-[#D6D0C4]',
      text: 'text-[#C55221]',
      progress: 'bg-[#C55221]',
      iconBg: 'bg-[#C55221]/10 text-[#C55221] border border-[#C55221]/20',
    },
    slate: {
      bg: 'bg-[#EFECE5]',
      border: 'border-[#D6D0C4]',
      text: 'text-[#1A1715]',
      progress: 'bg-[#333333]',
      iconBg: 'bg-[#EFECE5] text-[#1A1715] border border-[#D6D0C4]',
    },
    amber: {
      bg: 'bg-[#C55221]/10',
      border: 'border-[#D6D0C4]',
      text: 'text-[#C55221]',
      progress: 'bg-[#C55221]',
      iconBg: 'bg-[#C55221]/10 text-[#C55221]',
    }
  };

  const currentTheme = themes[colorScheme] || themes.slate;

  return (
    <motion.div 
      whileHover={{ y: -2, boxShadow: '0 10px 24px -10px rgba(0, 0, 0, 0.08)' }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className={`bg-[#FFFEFB] p-6 rounded-sm border ${currentTheme.border} shadow-2xs flex flex-col justify-between relative overflow-hidden transition-all duration-200 group`}
    >
      <div className="flex items-center gap-4">
        <div className={`w-11 h-11 rounded-sm flex items-center justify-center transition-all group-hover:scale-105 duration-200 shrink-0 ${currentTheme.iconBg}`}>
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-widest text-[#524C44] font-bold mb-0.5">{label}</p>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-bold text-[#1A1715] tracking-tight tabular-nums">{value}</p>
            {percentage !== undefined && (
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${currentTheme.bg} ${currentTheme.text}`}>
                {percentage}%
              </span>
            )}
          </div>
        </div>
      </div>
      {percentage !== undefined && (
        <div className="w-full bg-[#EFECE5] h-1.5 rounded-full mt-4 overflow-hidden">
          <motion.div 
            initial={{ width: 0 }}
            animate={{ width: `${percentage}%` }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
            className={`h-full ${currentTheme.progress} rounded-full`}
          />
        </div>
      )}
    </motion.div>
  );
}

// ─── InlineDeleteConfirm (outside parent component) ──────────────────────────

function InlineDeleteConfirm({
  id,
  pendingDelete,
  onConfirm,
  onCancel,
  onRequest,
  label = 'Delete',
}: {
  id: string;
  pendingDelete: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  onRequest: () => void;
  label?: string;
}) {
  if (pendingDelete === id) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-[#C55221] font-bold uppercase tracking-wider">Delete?</span>
        <button
          onClick={(e) => { e.stopPropagation(); onConfirm(); }}
          className="px-2 py-1 bg-[#C55221] text-white text-[10px] font-bold rounded hover:bg-[#9F3E16] transition-colors cursor-pointer"
        >
          Yes
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onCancel(); }}
          className="px-2 py-1 bg-neutral-200 text-[#1A1715] text-[10px] font-bold rounded hover:bg-neutral-300 transition-colors cursor-pointer"
        >
          No
        </button>
      </div>
    );
  }
  return (
    <Button
      onClick={(e) => { e.stopPropagation(); onRequest(); }}
      variant="ghost"
      size="sm"
      className="text-[#524C44]/75 hover:text-[#C55221] p-1 h-auto"
    >
      <Trash size={14} />
    </Button>
  );
}

// ─── SectionToggle — the canonical toggle used everywhere ────────────────────
// Single source of truth for the on/off toggle pill.

function SectionToggle({
  enabled,
  onToggle,
}: {
  enabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      title={enabled ? 'Disable section' : 'Enable section'}
      className={`
        relative shrink-0 inline-flex h-6 w-11 items-center rounded-full
        transition-colors duration-200 focus-visible:outline-none
        focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-black
        ${enabled ? 'bg-emerald-600' : 'bg-neutral-300'}
      `}
    >
      <span
        className={`
          inline-block h-4 w-4 transform rounded-full bg-[#FFFEFB] shadow-sm
          transition-transform duration-200
          ${enabled ? 'translate-x-[22px]' : 'translate-x-[2px]'}
        `}
      />
    </button>
  );
}

// ─── SectionTitleRow — OUTSIDE WebsiteSettings to avoid remount on every render ────
// All sections use this exact row: [drag handle space] [toggle?] [label input] [delete]

interface SectionTitleRowProps {
  orderKey: string;
  sectionId: string;
  labelValue: string;
  onLabelChange: (val: string) => void;
  // Toggle — pass undefined to hide the toggle for this section
  toggleEnabled?: boolean;
  onToggle?: () => void;
  // Delete
  pendingDelete: any;
  onRequestDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  customSectionsKey?: string;
}

function SectionTitleRow({
  orderKey,
  sectionId,
  labelValue,
  onLabelChange,
  toggleEnabled,
  onToggle,
  pendingDelete,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}: SectionTitleRowProps) {
  const [isEditingLabel, setIsEditingLabel] = useState(false);

  return (
    <div className="flex items-center gap-3 w-full min-w-0">
      {/* Toggle — shown only when onToggle is provided */}
      {onToggle !== undefined && (
        <SectionToggle
          enabled={toggleEnabled ?? true}
          onToggle={onToggle}
        />
      )}

      {/* Clickable title (expands/collapses section) with inline rename via pencil icon */}
      {isEditingLabel ? (
        <input
          autoFocus
          className="
            flex-1 min-w-0 font-display-impeccable font-bold text-xl bg-transparent text-[#1A1715]
            border-0 border-b border-[#C55221]
            outline-none transition-colors
          "
          value={labelValue || ""}
          onChange={(e) => onLabelChange(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onBlur={() => setIsEditingLabel(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
              e.preventDefault();
              setIsEditingLabel(false);
            }
          }}
        />
      ) : (
        <div className="flex-1 min-w-0 flex items-center gap-2">
          <span className="font-display-impeccable font-bold text-xl text-[#1A1715] truncate">
            {labelValue || ""}
          </span>
          <button
            type="button"
            title="Rename section"
            onClick={(e) => {
              e.stopPropagation();
              setIsEditingLabel(true);
            }}
            className="p-1 text-[#524C44]/50 hover:text-[#C55221] rounded-sm transition-colors cursor-pointer shrink-0"
          >
            <Edit2 size={13} />
          </button>
        </div>
      )}

      {/* Delete */}
      <div className="shrink-0 ml-auto">
        <Button
          onClick={(e) => { e.stopPropagation(); onRequestDelete(); }}
          variant="ghost"
          size="sm"
          className="text-[#524C44]/75 hover:text-[#C55221] p-1 h-auto cursor-pointer"
        >
          <Trash size={14} />
        </Button>
      </div>
    </div>
  );
}

// ─── CustomSectionTitleRow — for dynamically-added sections ──────────────────

interface CustomSectionTitleRowProps {
  orderKey: string;
  sec: any;
  index: number;
  customSectionsKey: string;
  settings: any;
  onSettingsChange: (next: any) => void;
  pendingDelete: any;
  onRequestDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

function CustomSectionTitleRow({
  orderKey,
  sec,
  index,
  customSectionsKey,
  settings,
  onSettingsChange,
  pendingDelete,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}: CustomSectionTitleRowProps) {
  const deleteId = `${orderKey}|${sec.id}`;
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const accordionItem = useSectionAccordionItem();

  const handleLabelChange = (val: string) => {
    const newSecs = [...(settings[customSectionsKey] || [])];
    if (newSecs[index]) {
      newSecs[index] = { ...newSecs[index], sectionTitle: val };
      onSettingsChange({ ...settings, [customSectionsKey]: newSecs });
    }
  };

  const handleToggle = () => {
    const newSecs = [...(settings[customSectionsKey] || [])];
    if (newSecs[index]) {
      newSecs[index] = { ...newSecs[index], enabled: !(newSecs[index].enabled ?? true) };
      onSettingsChange({ ...settings, [customSectionsKey]: newSecs });
    }
  };

  const handleCollapseToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (accordionItem) {
      accordionItem.toggle();
    }
  };

  const handleDuplicate = (e: React.MouseEvent) => {
    e.stopPropagation();
    const newId = `custom-section-${Date.now()}`;
    const clonedSection = {
      ...sec,
      id: newId,
      sectionTitle: `${sec.sectionTitle || sec.title || 'Custom Section'} (Copy)`,
      title: `${sec.title || ''} (Copy)`,
      isCollapsed: true,
    };
    const newSecs = [...(settings[customSectionsKey] || [])];
    newSecs.splice(index + 1, 0, clonedSection);
    
    const newOrder = [...(settings[orderKey] || [])];
    const orderIdx = newOrder.indexOf(sec.id);
    if (orderIdx !== -1) {
      newOrder.splice(orderIdx + 1, 0, newId);
    } else {
      newOrder.push(newId);
    }
    onSettingsChange({
      ...settings,
      [customSectionsKey]: newSecs,
      [orderKey]: newOrder
    });
  };

  const handleMoveUp = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (index === 0) return;
    const orderList = [...(settings[orderKey] || [])];
    const itemIndex = orderList.indexOf(sec.id);
    if (itemIndex > 0) {
      [orderList[itemIndex], orderList[itemIndex - 1]] = [orderList[itemIndex - 1], orderList[itemIndex]];
      onSettingsChange({ ...settings, [orderKey]: orderList });
    }
  };

  const handleMoveDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    const orderList = [...(settings[orderKey] || [])];
    const itemIndex = orderList.indexOf(sec.id);
    if (itemIndex !== -1 && itemIndex < orderList.length - 1) {
      [orderList[itemIndex], orderList[itemIndex + 1]] = [orderList[itemIndex + 1], orderList[itemIndex]];
      onSettingsChange({ ...settings, [orderKey]: orderList });
    }
  };

  return (
    <div className="flex items-center gap-3 w-full min-w-0 font-sans relative">
      {/* Visibility toggle */}
      <SectionToggle
        enabled={sec.enabled ?? true}
        onToggle={handleToggle}
      />

      {/* Clickable title (expands/collapses section) with inline rename via pencil icon */}
      {isEditingLabel ? (
        <input
          autoFocus
          className="
            flex-1 min-w-0 font-serif text-lg bg-transparent
            border-0 border-b border-[#C55221] text-[#1A1715]
            outline-none transition-colors py-0.5
          "
          value={(sec.sectionTitle || sec.title || `Custom Section ${index + 1}`) ?? ""}
          onChange={(e) => handleLabelChange(e.target.value)}
          onClick={(e) => { e.stopPropagation(); }}
          onBlur={() => setIsEditingLabel(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
              e.preventDefault();
              setIsEditingLabel(false);
            }
          }}
          placeholder="Section Title"
        />
      ) : (
        <div className="flex-1 min-w-0 flex items-center gap-2">
          <span className="font-serif text-lg text-[#1A1715] truncate py-0.5">
            {sec.sectionTitle || sec.title || `Custom Section ${index + 1}`}
          </span>
          <button
            type="button"
            title="Rename section"
            onClick={(e) => {
              e.stopPropagation();
              setIsEditingLabel(true);
            }}
            className="p-1 text-[#524C44]/50 hover:text-[#C55221] rounded-sm transition-colors cursor-pointer shrink-0"
          >
            <Edit2 size={12} />
          </button>
        </div>
      )}

      {/* Actions menu (⋮) */}
      <div className="relative shrink-0 select-none">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setIsMenuOpen(!isMenuOpen); }}
          className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-800 transition-all border border-transparent hover:border-slate-200 cursor-pointer h-7 w-7 flex items-center justify-center font-bold text-base"
          title="Actions Menu"
        >
          ⋮
        </button>

        {isMenuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setIsMenuOpen(false); }} />
            <div className="absolute right-0 mt-1 w-44 bg-[#FFFEFB] border border-slate-150 rounded-sm shadow-xl z-50 py-1 overflow-hidden">
              <button
                type="button"
                onClick={(e) => {
                  handleCollapseToggle(e);
                  setIsMenuOpen(false);
                }}
                className="w-full px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium text-left"
              >
                <Edit2 size={12} className="text-slate-400" />
                {accordionItem?.isExpanded ? 'Collapse Editor' : 'Edit (Expand)'}
              </button>
              
              <button
                type="button"
                onClick={(e) => {
                  handleDuplicate(e);
                  setIsMenuOpen(false);
                }}
                className="w-full px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium text-left"
              >
                <Copy size={12} className="text-slate-400" />
                Duplicate Section
              </button>

              <button
                type="button"
                onClick={(e) => {
                  handleMoveUp(e);
                  setIsMenuOpen(false);
                }}
                disabled={index === 0}
                className="w-full px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium text-left disabled:opacity-45 disabled:hover:bg-[#FFFEFB]"
              >
                <ArrowUp size={12} className="text-slate-400" />
                Move Up
              </button>

              <button
                type="button"
                onClick={(e) => {
                  handleMoveDown(e);
                  setIsMenuOpen(false);
                }}
                disabled={index === (settings[orderKey] || []).length - 1}
                className="w-full px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium text-left disabled:opacity-45 disabled:hover:bg-[#FFFEFB]"
              >
                <ArrowDown size={12} className="text-slate-400" />
                Move Down
              </button>

              <div className="border-t border-slate-100 my-1" />

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestDelete();
                  setIsMenuOpen(false);
                }}
                className="w-full px-4 py-2 text-xs text-red-600 hover:bg-red-50 flex items-center gap-2 font-medium text-left"
              >
                <Trash2 size={12} className="text-red-400" />
                Delete Section
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── ColorPaletteEditor ───────────────────────────────────────────────────────

function ColorPaletteEditor({ value, onChange }: { value: string; onChange: (val: string) => void }) {
  const colors = value
    ? value.split(',').map((s) => {
        const [color, name] = s.split(':');
        return { color: color || '#000000', name: name || '' };
      })
    : [];

  const update = (index: number, newColor: string, newName: string) => {
    const next = [...colors];
    next[index] = { color: newColor, name: newName };
    onChange(next.map((c) => `${c.color}:${c.name}`).join(','));
  };

  const add = () => {
    onChange([...colors, { color: '#000000', name: 'New Color' }].map((c) => `${c.color}:${c.name}`).join(','));
  };

  const remove = (index: number) => {
    onChange(colors.filter((_, i) => i !== index).map((c) => `${c.color}:${c.name}`).join(','));
  };

  return (
    <div className="space-y-3">
      {colors.map((c, i) => (
        <div key={i} className="flex gap-3 items-center">
          <input
            type="color"
            value={c.color || "#000000"}
            onChange={(e) => update(i, e.target.value, c.name)}
            className="w-8 h-8 rounded-full border-0 p-0 cursor-pointer"
          />
          <input
            type="text"
            value={c.name || ""}
            onChange={(e) => update(i, c.color, e.target.value)}
            placeholder="Color Name"
            className="flex-1 border-0 border-b border-[#D6D0C4] focus:border-[#C55221] outline-none pb-2 bg-transparent text-sm max-w-[200px]"
          />
          <button onClick={() => remove(i)} className="text-[#524C44]/75 hover:text-[#C55221] p-2 cursor-pointer">
            <Trash size={14} />
          </button>
        </div>
      ))}
      <button onClick={add} className="text-[10px] text-[#524C44] hover:text-[#1A1715] uppercase tracking-widest font-bold pt-2 cursor-pointer">
        + Add Color
      </button>
    </div>
  );
}

// ─── AddSectionModal ──────────────────────────────────────────────────────────

function AddSectionModal({ 
  isOpen, onClose, onAdd, sections, mediaLibrary, onMediaLibraryUpdate, onDeleteImage,
  cloudinaryCloudName, cloudinaryUploadPreset 
}: AddSectionModalProps) {
  const [sectionLabel, setSectionLabel] = useState('');
  const [header, setHeader] = useState('');
  const [description, setDescription] = useState('');
  const [alignment, setAlignment] = useState<'left' | 'center' | 'right' | 'justify'>('center');
  const [fontSize, setFontSize] = useState<'base' | 'lg' | 'xl' | '2xl'>('xl');
  const [image, setImage] = useState('');
  const [imageSize, setImageSize] = useState('full');
  const [blocks, setBlocks] = useState<any[]>([]);
  const [positionIndex, setPositionIndex] = useState<number>(sections.length);
  const [pendingDeleteBlockIdx, setPendingDeleteBlockIdx] = useState<number | null>(null);

  const addBlock = (type: string) => {
    setBlocks((prev) => [...prev, createBlock(type)]);
  };

  const removeBlock = (index: number) => {
    setBlocks((prev) => prev.filter((_, i) => i !== index));
    setPendingDeleteBlockIdx(null);
  };

  const updateBlock = (index: number, updates: any) =>
    setBlocks((prev) => prev.map((b, i) => (i === index ? { ...b, ...updates } : b)));

  useEffect(() => {
    if (isOpen) {
      setSectionLabel('');
      setHeader('');
      setDescription('');
      setAlignment('center');
      setFontSize('xl');
      setImage('');
      setBlocks([]);
      setPositionIndex(sections.length);
    }
  }, [isOpen, sections.length]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-[100] p-4 font-sans backdrop-blur-sm">
      <div className="bg-[#FFFEFB] rounded-sm border border-[#D6D0C4] shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-8 relative">
        <div className="flex justify-between items-center mb-6 sticky top-0 bg-[#FFFEFB] z-10 pb-4 border-b border-[#D6D0C4]/60">
          <h2 className="text-2xl font-serif text-[#1A1715]">Add New Section</h2>
          <button onClick={onClose} className="text-[#524C44]/75 hover:text-[#1A1715] transition-colors p-1 cursor-pointer">
            <X size={24} />
          </button>
        </div>

        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="text-[10px] uppercase tracking-widest text-[#1A1715] font-bold block mb-2">Section Label (Internal)</label>
              <input
                value={sectionLabel ?? ""}
                onChange={(e) => setSectionLabel(e.target.value)}
                placeholder="e.g. Travel Info"
                className="w-full border border-[#D6D0C4] p-3 rounded-lg bg-[#F8F6F1] focus:bg-[#FFFEFB] focus:outline-none focus:border-[#C55221] transition-colors"
                autoFocus
              />
              <p className="text-[10px] text-[#524C44]/75 mt-1 italic">Used for identifying this section in the admin panel.</p>
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-widest text-[#1A1715] font-bold block mb-2">Position</label>
              <select
                value={positionIndex}
                onChange={(e) => setPositionIndex(Number(e.target.value))}
                className="w-full border border-[#D6D0C4] p-3 rounded-lg bg-[#F8F6F1] focus:bg-[#FFFEFB] focus:outline-none focus:border-[#C55221] transition-colors"
              >
                <option value={0}>At the beginning (Top)</option>
                {sections.map((sec, i) => (
                  <option key={sec.id} value={i + 1}>After {sec.title}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="border-t border-[#D6D0C4]/60 pt-6 space-y-6">
            <h3 className="text-xs uppercase tracking-widest text-[#524C44] font-bold">Base Content</h3>
            <div className="grid grid-cols-1 gap-6">
              <div>
                <label className="text-[10px] uppercase tracking-widest text-[#1A1715] font-bold block mb-2">Section Header (Public)</label>
                <input
                  value={header || ""}
                  onChange={(e) => setHeader(e.target.value)}
                  placeholder="e.g. Travel & Transport"
                  className="w-full border border-[#D6D0C4] p-3 rounded-lg bg-[#F8F6F1] focus:bg-[#FFFEFB] focus:outline-none focus:border-[#C55221] transition-colors"
                />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-widest text-slate-500 font-bold block mb-2">Section Description (Rich Text)</label>
                <WysiwygEditor
                  id="add-section-description"
                  value={description}
                  onChange={(val) => setDescription(val)}
                  placeholder="Write a brief intro for this section..."
                  alignment={alignment}
                  onAlignmentChange={(val: any) => setAlignment(val)}
                  fontSize={fontSize}
                  onFontSizeChange={(val: any) => setFontSize(val)}
                />
              </div>
              <div className="bg-slate-50 p-4 rounded-sm border border-slate-100 space-y-4">
                <ImageUploadInput
                  label="Background Hero Image (Optional)"
                  value={image}
                  onChange={setImage}
                  mediaLibrary={mediaLibrary}
                  onMediaLibraryUpdate={onMediaLibraryUpdate} onDeleteImage={onDeleteImage}
                  cloudinaryCloudName={cloudinaryCloudName}
                  cloudinaryUploadPreset={cloudinaryUploadPreset}
                />
                
                {image && (
                  <div className="space-y-2">
                    <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Image Display Size</label>
                    <div className="flex gap-2">
                      {[
                        { label: 'Full', value: 'full' },
                        { label: 'Medium (70%)', value: 'medium' },
                        { label: 'Half (50%)', value: 'half' }
                      ].map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setImageSize(opt.value)}
                          className={`flex-1 py-2 text-[10px] uppercase tracking-widest font-bold border transition-all ${
                            imageSize === opt.value
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-[#FFFEFB] text-slate-400 border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-6">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
              <h3 className="text-xs uppercase tracking-widest text-slate-400 font-bold">Section Blocks</h3>
              <div className="flex flex-wrap gap-2">
                {(['heading', 'paragraph', 'image', 'gallery', 'carousel', 'ceremonyReception'] as const).map((type) => (
                  <Button key={type} onClick={() => addBlock(type)} variant="outline" size="sm" className="text-[10px] uppercase font-bold">
                    + {type === 'ceremonyReception' ? 'Ceremony & Reception' : type.charAt(0).toUpperCase() + type.slice(1)}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {blocks.map((block, index) => (
                <div key={block.id} className="p-4 border border-slate-200 rounded-sm bg-slate-50 relative group">
                  <div className="absolute top-2 right-2">
                    {pendingDeleteBlockIdx === index ? (
                      <div className="flex items-center gap-1 bg-[#FFFEFB] p-1 rounded-md shadow-sm border border-[#D6D0C4]">
                        <span className="text-[8px] uppercase font-bold text-[#C55221] px-1">Delete?</span>
                        <button 
                          onClick={() => removeBlock(index)}
                          className="px-1.5 py-0.5 bg-[#C55221] text-white text-[8px] uppercase font-bold rounded hover:bg-[#9F3E16] transition-colors cursor-pointer"
                        >Yes</button>
                        <button 
                          onClick={() => setPendingDeleteBlockIdx(null)}
                          className="px-1.5 py-0.5 bg-neutral-200 text-[#1A1715] text-[8px] uppercase font-bold rounded hover:bg-neutral-300 transition-colors cursor-pointer"
                        >No</button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setPendingDeleteBlockIdx(index)}
                        className="text-[#524C44]/75 hover:text-[#C55221] transition-colors p-1 cursor-pointer"
                      >
                        <Trash size={14} />
                      </button>
                    )}
                  </div>
                  <div className="space-y-3">
                    <span className="text-[10px] uppercase font-bold text-[#524C44]/75">{block.type}</span>
                    {block.type === 'heading' && (
                      <input value={block.text || ""} onChange={(e) => updateBlock(index, { text: e.target.value })} placeholder="Block Heading" className="w-full border-b border-[#D6D0C4] p-1 bg-transparent focus:outline-none focus:border-[#C55221]" />
                    )}
                    {block.type === 'paragraph' && (
                      <div className="space-y-1.5">
                        <WysiwygEditor 
                          id={`textarea-block-${index}`}
                          placeholder="Type paragraph text here..."
                          value={block.text || ""} 
                          onChange={(val) => updateBlock(index, { text: val })} 
                          alignment={block.alignment || 'left'}
                          onAlignmentChange={(val) => updateBlock(index, { alignment: val })}
                          fontSize={block.fontSize || 'base'}
                          onFontSizeChange={(val) => updateBlock(index, { fontSize: val })}
                        />
                      </div>
                    )}
                    {block.type === 'image' && (
                      <div className="space-y-4">
                        <select 
                          className="w-full border-b border-slate-200 p-2 bg-transparent outline-none text-sm" 
                          value={block.columns || 1} 
                          onChange={e => updateBlock(index, { columns: parseInt(e.target.value) })}
                        >
                          <option value="1">1 Column</option>
                          <option value="2">2 Columns</option>
                          <option value="3">3 Columns</option>
                        </select>
                        <MultiImageUploadInput 
                          label="Images" 
                          urls={block.images || []} 
                          onChange={urls => updateBlock(index, { images: urls })} 
                          mediaLibrary={mediaLibrary}
                          onMediaLibraryUpdate={onMediaLibraryUpdate} onDeleteImage={onDeleteImage}
                          cloudinaryCloudName={cloudinaryCloudName}
                          cloudinaryUploadPreset={cloudinaryUploadPreset}
                        />
                      </div>
                    )}
                    {block.type === 'gallery' && (
                      <div className="space-y-4">
                        <div className="space-y-2 bg-slate-50/50 p-4 border border-slate-150 rounded-sm">
                          <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Gallery Layout Columns</label>
                          <select 
                            className="w-full border border-slate-200 p-2.5 text-xs outline-none bg-[#FFFEFB] text-slate-700 rounded-sm focus:border-slate-400 focus:ring-1 focus:ring-slate-400 transition-all cursor-pointer"
                            value={block.columns || 3}
                            onChange={e => updateBlock(index, { columns: parseInt(e.target.value) })}
                          >
                            <option value="1">1 Column Grid</option>
                            <option value="2">2 Columns Masonry</option>
                            <option value="3">3 Columns Masonry (Default)</option>
                            <option value="4">4 Columns Masonry</option>
                          </select>
                        </div>
                        <MultiImageUploadInput 
                          label="Gallery Images" 
                          urls={block.images || []} 
                          onChange={urls => updateBlock(index, { images: urls })} 
                          mediaLibrary={mediaLibrary}
                          onMediaLibraryUpdate={onMediaLibraryUpdate} onDeleteImage={onDeleteImage}
                          cloudinaryCloudName={cloudinaryCloudName}
                          cloudinaryUploadPreset={cloudinaryUploadPreset}
                        />
                      </div>
                    )}
                    {block.type === 'carousel' && (
                      <div className="space-y-4">
                        <p className="text-[10px] text-slate-400 font-bold uppercase italic">Carousel items can be fully configured in the main editor after creating the section.</p>
                        <MultiImageUploadInput 
                          label="Initial Photos" 
                          urls={(block.items || []).map((it: any) => it.image).filter(Boolean)} 
                          onChange={urls => updateBlock(index, { items: urls.map(url => ({ image: url, name: '', role: '', description: '' })) })} 
                          mediaLibrary={mediaLibrary}
                          onMediaLibraryUpdate={onMediaLibraryUpdate} onDeleteImage={onDeleteImage}
                          cloudinaryCloudName={cloudinaryCloudName}
                          cloudinaryUploadPreset={cloudinaryUploadPreset}
                        />
                      </div>
                    )}

                    {block.type === 'ceremonyReception' && (
                      <div className="space-y-4">
                        {(['ceremony', 'reception'] as const).map((key) => (
                          <div key={key} className="border-t pt-4">
                            <h4 className="font-bold text-xs uppercase mb-3 capitalize text-slate-500">{key}</h4>
                            <div className="space-y-2">
                              <input placeholder="Name" value={(block[key].name) || ""} onChange={(e) => updateBlock(index, { [key]: { ...block[key], name: e.target.value } })} className="w-full border p-1 rounded-sm" />
                              <input placeholder="Time" value={(block[key].time) || ""} onChange={(e) => updateBlock(index, { [key]: { ...block[key], time: e.target.value } })} className="w-full border p-1 rounded-sm" />
                              <input placeholder="Address" value={(block[key].address) || ""} onChange={(e) => updateBlock(index, { [key]: { ...block[key], address: e.target.value } })} className="w-full border p-1 rounded-sm" />
                              <input placeholder="Google Maps URL" value={(block[key].mapUrl) || ""} onChange={(e) => updateBlock(index, { [key]: { ...block[key], mapUrl: e.target.value } })} className="w-full border p-1 rounded-sm" />
                              <ImageUploadInput label={`${key} Image`} value={block[key].image} onChange={(url: string) => updateBlock(index, { [key]: { ...block[key], image: url } })} mediaLibrary={mediaLibrary} onMediaLibraryUpdate={onMediaLibraryUpdate} onDeleteImage={onDeleteImage} cloudinaryCloudName={cloudinaryCloudName} cloudinaryUploadPreset={cloudinaryUploadPreset} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {blocks.length === 0 && (
                <div className="text-center py-8 border-2 border-dashed border-slate-100 rounded-sm">
                  <p className="text-xs text-slate-400">No blocks added yet. Use the buttons above to add initial content.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-10 border-t border-slate-100 pt-6">
          <Button variant="ghost" onClick={onClose} className="text-xs uppercase tracking-widest font-bold">Cancel</Button>
          <Button
            onClick={() => {
              onAdd({
                sectionLabel: sectionLabel || 'New Section',
                header,
                content: description,
                image,
                imageSize,
                position: positionIndex,
                blocks,
                alignment,
                fontSize,
              });
              onClose();
            }}
            className="text-xs uppercase tracking-widest font-bold bg-[#C55221] text-white hover:bg-[#9F3E16] px-8 py-6 rounded-sm transition-colors"
          >
            Create Section
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── ImportResultsModal ──────────────────────────────────────────────────────
function ImportResultsModal({ results, onClose }: { results: any, onClose: () => void }) {
  if (!results) return null;
  return (
    <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-[110] p-4 font-sans backdrop-blur-sm">
      <div className="bg-[#FFFEFB] rounded-sm border border-[#D6D0C4] shadow-2xl w-full max-w-md p-8 animate-in zoom-in duration-200">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-serif text-[#1A1715]">Import Summary</h2>
          <button onClick={onClose} className="text-[#524C44]/75 hover:text-[#1A1715] p-1 cursor-pointer"><X size={20} /></button>
        </div>
        
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#F8F6F1] p-4 rounded-sm border border-[#D6D0C4]">
              <p className="text-[10px] uppercase tracking-widest text-[#524C44] mb-1">Added</p>
              <p className="text-2xl font-serif text-emerald-700 tabular-nums">{results.added}</p>
            </div>
            <div className="bg-[#F8F6F1] p-4 rounded-sm border border-[#D6D0C4]">
              <p className="text-[10px] uppercase tracking-widest text-[#524C44] mb-1">Duplicates</p>
              <p className="text-2xl font-serif text-[#1A1715] tabular-nums">{results.duplicate}</p>
            </div>
          </div>

          {results.errors.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] uppercase tracking-widest text-[#C55221] font-bold flex items-center gap-2">
                <ShieldAlert size={14} /> {results.errors.length} Errors Found
              </p>
              <div className="max-h-32 overflow-y-auto border border-[#C55221]/20 rounded-sm bg-[#C55221]/5 p-3 text-xs text-[#C55221] space-y-1">
                {results.errors.map((err: string, i: number) => (
                  <p key={i} className="flex gap-2 text-left"><span>•</span> {err}</p>
                ))}
              </div>
            </div>
          )}

          <div className="pt-6 border-t border-[#D6D0C4]/60 flex justify-end">
            <Button onClick={onClose} className="bg-[#C55221] hover:bg-[#9F3E16] text-white uppercase tracking-widest font-bold text-xs px-8 py-5 rounded-sm">Close</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── CustomPageSectionRow ───────────────────────────────────────────────────
function CustomPageSectionRow({
  sec,
  secIdx,
  page,
  pageIdx,
  setCustomPages,
  pendingDeleteSection,
  setPendingDeleteSection,
  combinedMediaLibrary,
  addToMediaLibrary,
  deleteFromMediaLibrary,
  isFreeAccount,
  isBlockLimitReached,
  setIsUpgradeModalOpen,
  provided,
  weddingId,
  rsvpDeadlineDefault,
  expandSignal,
}: any) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // Always start collapsed on mount / page refresh (never persisted)
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    if (expandSignal && expandSignal.version > 0) {
      setIsExpanded(expandSignal.expanded);
    }
  }, [expandSignal?.version, expandSignal?.expanded]);

  const handleCollapseToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsExpanded((prev) => !prev);
  };

  const handleDuplicate = (e: React.MouseEvent) => {
    e.stopPropagation();
    const newId = `custom-sec-${Date.now()}`;
    const cloned = {
      ...sec,
      id: newId,
      title: `${sec.title || 'Section'} (Copy)`,
      isCollapsed: true,
    };
    setCustomPages((prev: any) => {
      const pages = [...prev];
      const secs = [...(page.customSections || [])];
      secs.splice(secIdx + 1, 0, cloned);
      pages[pageIdx] = { ...page, customSections: secs };
      return pages;
    });
  };

  const handleMoveUp = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (secIdx === 0) return;
    setCustomPages((prev: any) => {
      const pages = [...prev];
      const secs = [...(page.customSections || [])];
      [secs[secIdx], secs[secIdx - 1]] = [secs[secIdx - 1], secs[secIdx]];
      pages[pageIdx] = { ...page, customSections: secs };
      return pages;
    });
  };

  const handleMoveDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCustomPages((prev: any) => {
      const pages = [...prev];
      const secs = [...(page.customSections || [])];
      if (secIdx < secs.length - 1) {
        [secs[secIdx], secs[secIdx + 1]] = [secs[secIdx + 1], secs[secIdx]];
        pages[pageIdx] = { ...page, customSections: secs };
      }
      return pages;
    });
  };

  const totalSections = (page.customSections || []).length;
  const blockCount = Array.isArray(sec.blocks) ? sec.blocks.length : 0;

  return (
    <div
      ref={provided.innerRef}
      {...provided.draggableProps}
      className="border border-[#D6D0C4] rounded-sm bg-[#FFFEFB] transition-all hover:border-[#B8B0A2] relative"
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={() => setIsExpanded((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setIsExpanded((prev) => !prev);
          }
        }}
        className={`flex items-center justify-between px-4 py-3 bg-[#F8F6F1] hover:bg-[#EFECE5]/80 transition-colors cursor-pointer select-none font-sans ${
          isExpanded ? 'border-b border-[#D6D0C4] rounded-t-sm' : 'rounded-sm'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            {...provided.dragHandleProps}
            onClick={(e) => e.stopPropagation()}
            title="Drag to reorder"
            className="cursor-grab active:cursor-grabbing text-[#524C44]/40 hover:text-[#1A1715] transition-colors p-0.5 shrink-0"
          >
            <GripVertical size={15} />
          </div>
          <span className={`font-serif text-sm font-bold truncate ${sec.enabled === false ? 'text-[#524C44]/60 line-through' : 'text-[#1A1715]'}`}>
            {sec.title || `Section ${secIdx + 1}`}
          </span>
          <span className="hidden sm:inline-block font-mono text-[10px] uppercase tracking-wider text-[#524C44] bg-[#EFECE5] px-1.5 py-0.5 rounded-sm shrink-0">
            {blockCount === 1 ? '1 block' : `${blockCount} blocks`}
          </span>
          {sec.enabled === false && (
            <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#524C44]/75 shrink-0">
              <EyeOff size={11} />
              Hidden
            </span>
          )}
        </div>

        {/* Actions menu (⋮) + expand chevron */}
        <div className="flex items-center gap-1 font-sans shrink-0">
          <div className="relative select-none">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setIsMenuOpen(!isMenuOpen); }}
              className="p-1.5 hover:bg-[#D6D0C4]/50 rounded-sm text-[#524C44] hover:text-[#1A1715] transition-all cursor-pointer h-7 w-7 flex items-center justify-center font-bold text-base"
              title="Actions Menu"
            >
              ⋮
            </button>

            {isMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setIsMenuOpen(false); }} />
                <div className="absolute right-0 mt-1 w-44 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm shadow-lg z-50 py-1 overflow-hidden">
                  <button
                    type="button"
                    onClick={(e) => {
                      handleCollapseToggle(e);
                      setIsMenuOpen(false);
                    }}
                    className="w-full px-4 py-2 text-xs text-[#1A1715] hover:bg-[#F8F6F1] flex items-center gap-2 font-medium text-left cursor-pointer"
                  >
                    <Edit2 size={12} className="text-[#524C44]" />
                    {isExpanded ? 'Collapse Editor' : 'Expand Editor'}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      handleDuplicate(e);
                      setIsMenuOpen(false);
                    }}
                    className="w-full px-4 py-2 text-xs text-[#1A1715] hover:bg-[#F8F6F1] flex items-center gap-2 font-medium text-left cursor-pointer"
                  >
                    <Copy size={12} className="text-[#524C44]" />
                    Duplicate Section
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      handleMoveUp(e);
                      setIsMenuOpen(false);
                    }}
                    disabled={secIdx === 0}
                    className="w-full px-4 py-2 text-xs text-[#1A1715] hover:bg-[#F8F6F1] flex items-center gap-2 font-medium text-left disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp size={12} className="text-[#524C44]" />
                    Move Up
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      handleMoveDown(e);
                      setIsMenuOpen(false);
                    }}
                    disabled={secIdx === totalSections - 1}
                    className="w-full px-4 py-2 text-xs text-[#1A1715] hover:bg-[#F8F6F1] flex items-center gap-2 font-medium text-left disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown size={12} className="text-[#524C44]" />
                    Move Down
                  </button>

                  <div className="border-t border-[#EFECE5] my-1" />

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingDeleteSection({
                        type: 'custom-page',
                        sectionId: sec.id,
                        title: sec.title || `Section ${secIdx + 1}`,
                        pageIdx: pageIdx,
                        secIdx: secIdx
                      });
                      setIsMenuOpen(false);
                    }}
                    className="w-full px-4 py-2 text-xs text-red-600 hover:bg-red-50 flex items-center gap-2 font-medium text-left cursor-pointer"
                  >
                    <Trash2 size={12} className="text-red-500" />
                    Delete Section
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded((prev) => !prev);
            }}
            aria-label={isExpanded ? 'Collapse section' : 'Expand section'}
            aria-expanded={isExpanded}
            className="p-1 rounded-sm text-[#524C44] hover:text-[#1A1715] hover:bg-[#D6D0C4]/50 transition-colors cursor-pointer"
          >
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-5 bg-[#FFFEFB]">
          <CustomSectionEditor
            section={sec}
            onChange={(updated: any) => {
              setCustomPages((prev: any) => {
                const pages = [...prev];
                const secs = [...(page.customSections || [])];
                secs[secIdx] = updated;
                pages[pageIdx] = { ...page, customSections: secs };
                return pages;
              });
            }}
            mediaLibrary={combinedMediaLibrary}
            onMediaLibraryUpdate={addToMediaLibrary}
            onMediaLibraryDelete={deleteFromMediaLibrary}
            isFreeAccount={isFreeAccount}
            isBlockLimitReached={isBlockLimitReached}
            onUpgradeClick={() => setIsUpgradeModalOpen(true)}
            weddingId={weddingId}
            rsvpDeadlineDefault={rsvpDeadlineDefault}
          />
        </div>
      )}
    </div>
  );
}


const getGroupColors = (groupName: string) => {
  if (!groupName) return { text: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200', rawHex: '#64748b', lineBg: 'bg-slate-200' };
  
  const presets = [
    { text: 'text-indigo-600', bg: 'bg-indigo-50/70', border: 'border-indigo-100', rawHex: '#6366f1', lineBg: 'bg-indigo-200' },
    { text: 'text-emerald-600', bg: 'bg-emerald-50/70', border: 'border-emerald-100', rawHex: '#10b981', lineBg: 'bg-emerald-200' },
    { text: 'text-amber-600', bg: 'bg-amber-50/70', border: 'border-amber-100', rawHex: '#f59e0b', lineBg: 'bg-amber-200' },
    { text: 'text-rose-600', bg: 'bg-rose-50/70', border: 'border-rose-100', rawHex: '#f43f5e', lineBg: 'bg-rose-200' },
    { text: 'text-sky-600', bg: 'bg-sky-50/70', border: 'border-sky-100', rawHex: '#0ea5e9', lineBg: 'bg-sky-200' },
    { text: 'text-violet-600', bg: 'bg-violet-50/70', border: 'border-violet-100', rawHex: '#8b5cf6', lineBg: 'bg-violet-200' },
    { text: 'text-teal-600', bg: 'bg-teal-50/70', border: 'border-teal-100', rawHex: '#14b8a6', lineBg: 'bg-teal-200' },
    { text: 'text-pink-600', bg: 'bg-pink-50/70', border: 'border-pink-100', rawHex: '#ec4899', lineBg: 'bg-pink-200' },
  ];
  
  let hash = 0;
  for (let i = 0; i < groupName.length; i++) {
    hash = groupName.charCodeAt(i) + ((hash << 5) - hash);
  }
  return presets[Math.abs(hash) % presets.length];
};


// ─── Main Component ───────────────────────────────────────────────────────────

export function WebsiteSettings() {
  const { siteId } = useParams();
  const weddingId = siteId || 'main';
  const navigate = useNavigate();
  const { developerSettings, updateDeveloperSettings, loadingDeveloperSettings } = useDeveloperSettings();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    document.title = 'invitado Admin | Management Portal';
  }, []);

  const guestListFileInputRef = useRef<HTMLInputElement>(null);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rsvps, setRsvps] = useState<RSVP[]>([]);
  const { showError } = useErrorNotification();
  const [editingGuestId, setEditingGuestId] = useState<string | null>(null);
  const [selectedGuests, setSelectedGuests] = useState<string[]>([]);
  const [hoveredGroupName, setHoveredGroupName] = useState<string | null>(null);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupInputName, setGroupInputName] = useState("");
  const [deleteConfirmModalOpen, setDeleteConfirmModalOpen] = useState(false);
  const [successToastMessage, setSuccessToastMessage] = useState<string | null>(null);
  const [importResults, setImportResults] = useState<{
    total: number;
    added: number;
    skipped: number;
    duplicate: number;
    errors: string[];
  } | null>(null);

  useEffect(() => {
    if (successToastMessage) {
      const timer = setTimeout(() => {
        setSuccessToastMessage(null);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [successToastMessage]);

  const [activeTab, setActiveTab] = useState<'rsvps' | 'settings' | 'site-styles' | 'gift-tracker' | 'seating'>(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'rsvps' || tabParam === 'settings' || tabParam === 'site-styles' || tabParam === 'gift-tracker' || tabParam === 'seating') {
      return tabParam as any;
    }
    const saved = localStorage.getItem(`website_settings_active_tab_${weddingId || 'default'}`);
    if (saved === 'rsvps' || saved === 'settings' || saved === 'site-styles' || saved === 'gift-tracker' || saved === 'seating') {
      return saved as any;
    }
    return 'rsvps';
  });

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'rsvps' || tabParam === 'settings' || tabParam === 'site-styles' || tabParam === 'seating' || tabParam === 'gift-tracker') {
      setActiveTab(tabParam as any);
    }
  }, [searchParams]);

  useEffect(() => {
    localStorage.setItem(`website_settings_active_tab_${weddingId || 'default'}`, activeTab);
  }, [activeTab, weddingId]);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seatingSubTab, setSeatingSubTab] = useState<'map' | 'rsvps' | 'logs' | 'settings'>('map');
  const [deletingIds, setDeletingIds] = useState<string[]>([]);
  const [pageToDelete, setPageToDelete] = useState<any | null>(null);
  const [pendingDeleteSection, setPendingDeleteSection] = useState<any | null>(null);
  const [slugCopied, setSlugCopied] = useState(false);
  const [isDevSettingsExpanded, setIsDevSettingsExpanded] = useState(false);
  const [showDeleteSiteModal, setShowDeleteSiteModal] = useState(false);
  const [deleteSiteConfirmText, setDeleteSiteConfirmText] = useState('');
  const [sectionExpandSignal, setSectionExpandSignal] = useState<{ version: number; expanded: boolean }>({ version: 0, expanded: false });

  const [activeSettingsTab, setActiveSettingsTab] = useState(() => {
    const saved = localStorage.getItem(`website_settings_active_sub_tab_${weddingId || 'default'}`);
    return saved || 'Site Settings';
  });

  useEffect(() => {
    localStorage.setItem(`website_settings_active_sub_tab_${weddingId || 'default'}`, activeSettingsTab);
  }, [activeSettingsTab, weddingId]);
  const [addSectionModalConfig, setAddSectionModalConfig] = useState<{
    isOpen: boolean;
    tab: string;
    sections: { id: string; title: string }[];
    onAdd: (data: SectionData) => void;
  } | null>(null);

  const [isAddGuestModalOpen, setIsAddGuestModalOpen] = useState(false);
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newCompanionName, setNewCompanionName] = useState('');
  const [newGuestGroup, setNewGuestGroup] = useState('');
  const [newGuestTable, setNewGuestTable] = useState('');
  const [newGuestIsVip, setNewGuestIsVip] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [highlightedPlan, setHighlightedPlan] = useState<'standard' | 'premium' | null>(null);
  const [isPurchaseLimitModalOpen, setIsPurchaseLimitModalOpen] = useState(false);
  const [selectedLimitPackage, setSelectedLimitPackage] = useState<{ guests: number, price: number } | null>(null);

  // UPGRADE / CHECKOUT MODAL INDEPENDENT STATES
  const [promoCode, setPromoCode] = useState('');
  const [promoError, setPromoError] = useState('');
  const [promoDiscount, setPromoDiscount] = useState(0);

  // Debounced promo code validation
  useEffect(() => {
    const timer = setTimeout(() => {
      if (promoCode.trim()) {
        handleApplyPromo();
      } else {
        setPromoDiscount(0);
        setPromoError('');
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [promoCode]);

  const [checkoutPlan, setCheckoutPlan] = useState<'standard' | 'premium' | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<'options' | 'gcash' | 'free_confirm' | null>(null);
  const [checkoutProofUrl, setCheckoutProofUrl] = useState<string>('');
  const [checkoutRefNo, setCheckoutRefNo] = useState<string>('');
  const [isSubmittingCheckout, setIsSubmittingCheckout] = useState<boolean>(false);

  const [gcashQrUrl, setGcashQrUrl] = useState<string>('https://res.cloudinary.com/dmiv8rshm/image/upload/v1717088000/gcash_qr_dummy.png');
  const [gcashAccountName, setGcashAccountName] = useState<string>('WEDDING MANAGER SUPPORT');
  const [pricingData, setPricingData] = useState<any>(null);
  
  // Dynamic Pricing Settings loaded from globals/app_config
  const [price10Guests, setPrice10Guests] = useState<number>(80);
  const [price20Guests, setPrice20Guests] = useState<number>(150);
  const [price50Guests, setPrice50Guests] = useState<number>(300);
  const [price100Guests, setPrice100Guests] = useState<number>(500);
  const [weddingCapacityDoc, setWeddingCapacityDoc] = useState<any>(null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'yes' | 'no' | 'N/A' | 'Invalid'>('all');
  const [sortField, setSortField] = useState<'id' | 'name' | 'attendance' | 'group' | 'createdAt' | 'tableNo'>('name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [openTableMenu, setOpenTableMenu] = useState<{ guestId: string; top: number; left: number; openUpward: boolean } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [settings, setSettings] = useState<any>(DEFAULT_SETTINGS);

  const [initialSettings, setInitialSettings] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [isSettingsExpanded, setIsSettingsExpanded] = useState(false);
  const [isMainNavExpanded, setIsMainNavExpanded] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const pageTitleRef = useRef<HTMLInputElement>(null);
  const hasChanges = initialSettings !== null && initialSettings !== JSON.stringify(settings);

  const findRegistryBlock = () => {
    if (!settings) return null;

    // 1. Check in active customPages
    if (settings.customPages && Array.isArray(settings.customPages) && settings.customPages.length > 0) {
      for (const page of settings.customPages) {
        if (page.deletedAt || page.enabled === false) continue;
        if (page.customSections && Array.isArray(page.customSections)) {
          for (const sec of page.customSections) {
            if (sec.enabled === false) continue;
            if (sec.type === 'physicalGiftRegistry') return sec;
            if (sec.blocks && Array.isArray(sec.blocks)) {
              for (const b of sec.blocks) {
                if (b.enabled === false) continue;
                if (b.type === 'physicalGiftRegistry') return b;
              }
            }
          }
        }
      }
      return null;
    }

    // 2. Fallback for legacy sites without customPages
    const sectionKeys = [
      'giftsCustomSections',
      'rsvpCustomSections',
      'homeCustomSections',
      'storyCustomSections',
      'ceremonyCustomSections',
      'partyCustomSections',
      'attireCustomSections',
      'faqsCustomSections'
    ];

    for (const key of sectionKeys) {
      const list = settings[key];
      if (list && Array.isArray(list)) {
        for (const sec of list) {
          if (sec.enabled === false) continue;
          if (sec.type === 'physicalGiftRegistry') return sec;
          if (sec.blocks && Array.isArray(sec.blocks)) {
            for (const b of sec.blocks) {
              if (b.enabled === false) continue;
              if (b.type === 'physicalGiftRegistry') return b;
            }
          }
        }
      }
    }

    return null;
  };

  useEffect(() => {
    if (activeTab === 'gift-tracker' && !findRegistryBlock()) {
      setActiveTab('rsvps');
    }
  }, [activeTab, settings]);

  const harvestUserMedia = (settingsObj: any) => {
    const urls = new Set<string>();
    if (!settingsObj) return [];

    // Direct string image paths
    const directKeys = [
      'heroImage', 'storyImage', 'storyHeroImage', 'firstChapterImage', 
      'proposedImage', 'saidYesImage', 'sheSaidYesImage', 'buddiesImage', 
      'whenAndWhereImage', 'churchImage', 'venueImage', 'ceremonyExtraImage',
      'partyImage', 'wearImage', 'sponsorsAttireImage', 'guestsAttireImage',
      'giftsImage', 'faqsImage', 'rsvpImage', 'coupleLogo'
    ];
    directKeys.forEach(k => {
      if (typeof settingsObj[k] === 'string' && settingsObj[k].trim() !== '') {
        urls.add(settingsObj[k].trim());
      }
    });

    // Array of strings
    if (Array.isArray(settingsObj.buddiesGallery)) {
      settingsObj.buddiesGallery.forEach((u: any) => {
        if (typeof u === 'string' && u.trim() !== '') urls.add(u.trim());
      });
    }
    if (Array.isArray(settingsObj.digitalInvitationUrls)) {
      settingsObj.digitalInvitationUrls.forEach((u: any) => {
        if (typeof u === 'string' && u.trim() !== '') urls.add(u.trim());
      });
    }

    // weddingParty
    if (Array.isArray(settingsObj.weddingParty)) {
      settingsObj.weddingParty.forEach((m: any) => {
        if (m && typeof m.image === 'string' && m.image.trim() !== '') {
          urls.add(m.image.trim());
        }
      });
    }

    // Custom Pages and Sections
    if (Array.isArray(settingsObj.customPages)) {
      settingsObj.customPages.forEach((p: any) => {
        if (p && Array.isArray(p.customSections)) {
          p.customSections.forEach((s: any) => {
            if (!s) return;
            if (typeof s.image === 'string' && s.image.trim() !== '') {
              urls.add(s.image.trim());
            }
            if (Array.isArray(s.blocks)) {
              s.blocks.forEach((b: any) => {
                if (!b) return;
                // Carousel / Gallery / Image blocks
                const itemsList = b.items || b.images || [];
                if (Array.isArray(itemsList)) {
                  itemsList.forEach((item: any) => {
                    if (typeof item === 'string' && item.trim() !== '') {
                      urls.add(item.trim());
                    } else if (item && typeof item === 'object') {
                      const itemUrl = item.image || item.url;
                      if (typeof itemUrl === 'string' && itemUrl.trim() !== '') {
                        urls.add(itemUrl.trim());
                      }
                    }
                  });
                }
                // whatToWear blocks
                if (typeof b.heroImage === 'string' && b.heroImage.trim() !== '') {
                  urls.add(b.heroImage.trim());
                }
                if (b.sponsorData && typeof b.sponsorData.image === 'string' && b.sponsorData.image.trim() !== '') {
                  urls.add(b.sponsorData.image.trim());
                }
                if (b.guestData && typeof b.guestData.image === 'string' && b.guestData.image.trim() !== '') {
                  urls.add(b.guestData.image.trim());
                }
                // Ceremony / Reception blocks
                if (b.ceremony && typeof b.ceremony.image === 'string' && b.ceremony.image.trim() !== '') {
                  urls.add(b.ceremony.image.trim());
                }
                if (b.reception && typeof b.reception.image === 'string' && b.reception.image.trim() !== '') {
                  urls.add(b.reception.image.trim());
                }
              });
            }
          });
        }
      });
    }

    return Array.from(urls).filter(u => u.startsWith('http://') || u.startsWith('https://') || u.startsWith('data:image'));
  };

  const devMedia = (developerSettings?.mediaLibraryEnabled && Array.isArray(developerSettings?.mediaLibrary))
    ? developerSettings.mediaLibrary
    : [];

  const globalDevMedia = (pricingData?.globalMediaLibraryVisible && Array.isArray(pricingData?.globalMediaLibrary))
    ? pricingData.globalMediaLibrary
    : [];

  const harvestedMedia = harvestUserMedia(settings);

  const combinedMediaLibrary = Array.from(new Set([
    ...TEMPLATE_1_IMAGES, 
    ...globalDevMedia,
    ...devMedia,
    ...(settings.mediaLibrary || []),
    ...harvestedMedia
  ]));

  // ─── Delete helpers ───────────────────────────────────────────────────────

  const requestDeleteSection = useCallback((orderKey: string, sectionId: string, sectionTitle: string) => {
    setPendingDeleteSection({
      type: 'section',
      orderKey,
      sectionId,
      title: sectionTitle
    });
  }, []);

  const cancelDeleteSection = useCallback(() => setPendingDeleteSection(null), []);

  const confirmDeleteSection = useCallback(
    (orderKey: string, sectionId: string, customSectionsKey?: string) => {
      setSettings((prev: any) => {
        const next: any = {
          ...prev,
          [orderKey]: (prev[orderKey] || []).filter((id: string) => id !== sectionId),
        };
        if (customSectionsKey) {
          next[customSectionsKey] = (prev[customSectionsKey] || []).filter(
            (s: any) => s.id !== sectionId
          );
        }
        return next;
      });
      setPendingDeleteSection(null);
    },
    []
  );

  // ─── Auth ─────────────────────────────────────────────────────────────────

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      // Immediately authorize if signed in to prevent sync delays.
      // The Firestore Security Rules will handle the actual permission enforcement.
      setIsAdmin(!!u);
      if (u) {
        // Explicitly check for superadmin to enable all powers
        syncUserProfile(u).then(profile => {
          if (profile?.role === 'superadmin') {
            setIsAdmin(true); // Redundant but safe
          }
        });
      }
      setLoading(false);
    });
    return () => unsub();
  }, [weddingId]);

  // Fetch User Profile for role-based limits
  useEffect(() => {
    if (user?.uid) {
      const unsub = onSnapshot(doc(db, 'users', user.uid), (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data());
        }
      });
      return () => unsub();
    }
  }, [user]);

  // Fetch Event Document for per-event active guest capacity package
  useEffect(() => {
    if (!weddingId) return;
    const unsub = onSnapshot(doc(db, 'weddings', weddingId), (snap) => {
      if (snap.exists()) {
        setWeddingCapacityDoc(snap.data());
      } else {
        setWeddingCapacityDoc(null);
      }
    });
    return () => unsub();
  }, [weddingId]);

  // Fetch subscription plans
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'plans'), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setPlans(data);
    });
    return () => unsub();
  }, []);

  // Load dynamic app config settings
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'globals', 'app_config'), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setPricingData(data);
        if (data.price10Guests !== undefined) {
          setPrice10Guests(Number(data.price10Guests));
        }
        if (data.price20Guests !== undefined) {
          setPrice20Guests(Number(data.price20Guests));
        }
        if (data.price50Guests !== undefined) {
          setPrice50Guests(Number(data.price50Guests));
        }
        if (data.price100Guests !== undefined) {
          setPrice100Guests(Number(data.price100Guests));
        }
        if (data.gcashQrCodeUrl) {
          setGcashQrUrl(data.gcashQrCodeUrl);
        }
        if (data.gcashAccountHolder) {
          setGcashAccountName(data.gcashAccountHolder);
        }
      }
    });
    return () => unsub();
  }, []);

  const handleApplyPromo = async () => {
    setPromoError('');
    if (!promoCode.trim()) return;
    try {
      const queryCode = promoCode.toUpperCase().trim().replace(/\s+/g, ' ');
      if (pricingData?.promotions && pricingData.promotions.code && pricingData.promotions.code.toUpperCase().trim().replace(/\s+/g, ' ') === queryCode) {
        const pData = pricingData.promotions;
        const nowStr = new Date().toISOString().split('T')[0];
        
        let expiry = pData.expiry;
        if (expiry && expiry.includes('/')) {
          const [d, m, y] = expiry.split('/');
          expiry = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
        }

        if (expiry && nowStr > expiry) {
          setPromoError('This promo code has expired.');
          setPromoDiscount(0);
        } else {
          const discount = Number(pData.discount) || 0;
          setPromoDiscount(discount);
          setPromoError('');
          alert(`Promo code Applied! Enjoy your ${discount}% discount on standard & premium plans.`);
        }
        return;
      }

      const pDoc = await getDoc(doc(db, 'promos', queryCode));
      if (pDoc.exists() && pDoc.data().enabled) {
        const pData = pDoc.data();
        const nowStr = new Date().toISOString();
        if (pData.expiryDate && nowStr > pData.expiryDate) {
          setPromoError('This promo code has expired.');
          setPromoDiscount(0);
        } else {
          const discount = pData.discount || 0;
          setPromoDiscount(discount);
          setPromoError('');
          alert(`Promo code Applied! Enjoy your ${discount}% discount.`);
        }
      } else {
        setPromoError('Invalid coupon / promo code.');
        setPromoDiscount(0);
      }
    } catch (err) {
      console.error('Promo validation error:', err);
      setPromoError('Invalid coupon / promo code.');
      setPromoDiscount(0);
    }
  };

  const handleUpgradeToPlan = (planSelected: 'standard' | 'premium') => {
    const basePrice = pricingData?.pricingTiers?.[planSelected]?.price || (planSelected === 'standard' ? 750 : 1299);
    const tierDisc = pricingData?.pricingTiers?.[planSelected]?.discount || 0;
    const finalPrice = Math.max(0, Math.round(basePrice * (1 - tierDisc / 100) * (1 - promoDiscount / 100)));

    setCheckoutPlan(planSelected);
    setCheckoutProofUrl('');
    setCheckoutRefNo('');
    
    if (finalPrice <= 0) {
      setCheckoutStep('free_confirm');
    } else {
      setCheckoutStep('options');
    }
  };

  const handleCompleteCheckout = async (method: 'messenger' | 'gcash' | 'free_confirm') => {
    if (!user || !checkoutPlan) return;

    const basePrice = pricingData?.pricingTiers?.[checkoutPlan]?.price || (checkoutPlan === 'standard' ? 750 : 1299);
    const tierDisc = pricingData?.pricingTiers?.[checkoutPlan]?.discount || 0;
    const finalPrice = Math.max(0, Math.round(basePrice * (1 - tierDisc / 100) * (1 - promoDiscount / 100)));

    if (method === 'free_confirm') {
      setIsSubmittingCheckout(true);
      try {
        const result: any = await zeroAmountUpgradeHybrid({
          planSelected: checkoutPlan,
          promoCode,
        });

        if (result?.pendingReview) {
          alert(`Your 100% promotional upgrade request to ${checkoutPlan.toUpperCase()} has been submitted for quick admin verification.`);
        } else {
          alert(`Congratulations! Your promotional license upgrade to ${checkoutPlan.toUpperCase()} was successful.`);

          // Update userProfile state locally within WebsiteSettings for immediate visual sync
          if (userProfile) {
            setUserProfile({
              ...userProfile,
              role: checkoutPlan,
              planId: checkoutPlan,
              maxPax: checkoutPlan === 'standard' ? 100 : (checkoutPlan === 'premium' ? 5000 : 30)
            });
          }
        }

        setCheckoutPlan(null);
        setCheckoutStep(null);
        setCheckoutProofUrl('');
        setCheckoutRefNo('');
        setIsUpgradeModalOpen(false);
      } catch (err: any) {
        console.error('Promotional upgrade failed:', err);
        alert(err.message || 'Verification failed. Please try again or check your promo code.');
      } finally {
        setIsSubmittingCheckout(false);
      }
      return;
    }

    if (method === 'messenger') {
      const currentPlan = (userProfile?.planId || userProfile?.role || 'basic').toString().toUpperCase();
      const targetPlan = checkoutPlan.toUpperCase();
      const message = `Hello Admin, I would like to pay for a Subscription Plan Upgrade from ${currentPlan} to ${targetPlan} for ₱${finalPrice} PHP${promoCode ? ` (Promo Code: ${promoCode.toUpperCase()})` : ''}.\n\nItem: ${targetPlan} Plan Upgrade\nAmount: ₱${finalPrice} PHP\nEmail: ${user.email || 'N/A'}\nUser ID: ${user.uid}`;
      window.open(`https://m.me/977746092094010?text=${encodeURIComponent(message)}`, '_blank');
      setCheckoutPlan(null);
      setCheckoutStep(null);
      return;
    }

    if (method === 'gcash') {
      if (!checkoutProofUrl) {
        alert('Please upload your payment proof screenshot.');
        return;
      }
      if (!checkoutRefNo.trim()) {
        alert('Please enter your GCash reference number.');
        return;
      }

      setIsSubmittingCheckout(true);
      try {
        const idempotencyKey = `plan-${(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)).replace(/[^a-zA-Z0-9_\-]/g, '')}`;
        await createPlanOrderHybrid({
          planId: 'standard',
          paymentMethod: 'gcash',
          referenceNo: checkoutRefNo.trim(),
          paymentProofUrl: checkoutProofUrl.trim(),
          promoCode: promoCode?.trim() || undefined,
          idempotencyKey,
        });

        alert('Your upgrade payment request has been submitted! Our admin will review and approve it shortly.');
        setCheckoutPlan(null);
        setCheckoutStep(null);
        setCheckoutProofUrl('');
        setCheckoutRefNo('');
        setIsUpgradeModalOpen(false);
      } catch (err: any) {
        console.error('Failed to submit upgrade payment reference:', err);
        alert(err?.message || 'Failed to submit. Please try again.');
      } finally {
        setIsSubmittingCheckout(false);
      }
    }
  };

  // Handle ESC key to close Upgrade Limit modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsUpgradeModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const guestLimit = getEventMaxPax(userProfile, weddingCapacityDoc, plans);
  const isLimitReached = rsvps.length >= guestLimit;

  const isFreeAccount = !userProfile || userProfile?.role === 'free';
  const activeCustomPagesCount = (settings.customPages || []).filter((p: any) => !p.deletedAt).length;
  const isPageLimitReached = isFreeAccount && activeCustomPagesCount >= 7;

  const totalSections = ((settings.customPages || []).reduce((acc: number, p: any) => acc + (p.customSections?.length || 0), 0)) + 
    (['homeCustomSections', 'storyCustomSections', 'ceremonyCustomSections', 'partyCustomSections', 'attireCustomSections', 'giftsCustomSections', 'faqsCustomSections', 'rsvpCustomSections']
      .reduce((acc, key) => acc + (settings[key]?.length || 0), 0));
  const isSectionLimitReached = isFreeAccount && totalSections >= 7;

  const totalBlocks = (settings.customPages || []).reduce((acc: number, p: any) => {
    return acc + (p.customSections || []).reduce((acc2: number, s: any) => acc2 + (s.blocks?.length || 0), 0);
  }, 0) + [
    'homeCustomSections', 'storyCustomSections', 'ceremonyCustomSections', 
    'partyCustomSections', 'attireCustomSections', 'giftsCustomSections', 
    'faqsCustomSections', 'rsvpCustomSections'
  ].reduce((acc, key) => {
    return acc + (settings[key] || []).reduce((acc2: number, s: any) => acc2 + (s.blocks?.length || 0), 0);
  }, 0);
  const isBlockLimitReached = isFreeAccount && totalBlocks >= 7;

  // ─── Settings fetch ───────────────────────────────────────────────────────

  useEffect(() => {
    if (loading) return;
    const fetchSettings = async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', weddingId));
        if (!snap.exists()) {
          setInitialSettings(JSON.stringify(settings));
          return;
        }
        const data = snap.data();

// ✅ One-time patch: if existing doc has no ownerId, fix it immediately
// Only patch if current user is not a superadmin or if the site is genuinely orphan
const currentlyIsSuperAdmin = isSuperAdmin(user?.email, user?.uid);
if (user?.uid && !data.ownerId && !currentlyIsSuperAdmin) {
  try {
    await setDoc(doc(db, 'settings', weddingId), {
      ownerId: user.uid,
      userId: user.uid,
    }, { merge: true });
    console.log('[Fix] Patched missing ownerId on settings doc:', weddingId);
  } catch (patchErr) {
    console.warn('[Fix] Could not patch ownerId:', patchErr);
  }
}
        
        let mediaLibrary: string[] = [];
        if (user?.uid) {
          try {
            // Find all wedding IDs owned by this user
            const q = query(collection(db, 'weddings'), where('ownerId', '==', user.uid));
            const weddingsSnap = await getDocs(q);
            const weddingIds = weddingsSnap.docs.map(wDoc => wDoc.id);
            if (!weddingIds.includes(weddingId)) {
              weddingIds.push(weddingId);
            }
            
            // Fetch media libraries from all these weddings in parallel
            const mediaPromises = weddingIds.map(wId => getDoc(doc(db, 'settings', `media_${wId}`)));
            const mediaSnaps = await Promise.all(mediaPromises);
            
            const urlsSet = new Set<string>();
            mediaSnaps.forEach(mSnap => {
              if (mSnap.exists()) {
                const urls = mSnap.data().urls || [];
                urls.forEach((url: string) => urlsSet.add(url));
              }
            });

            // Also fetch global user media library (most reliable source for all history)
            const globalMediaSnap = await getDoc(doc(db, 'settings', `media_global_${user.uid}`));
            if (globalMediaSnap.exists()) {
              const globalUrls = globalMediaSnap.data().urls || [];
              globalUrls.forEach((u: string) => urlsSet.add(u));
            }

            mediaLibrary = Array.from(urlsSet);
          } catch (queryErr) {
            console.error("Error querying owner's other websites' media:", queryErr);
            const mediaSnap = await getDoc(doc(db, 'settings', `media_${weddingId}`));
            mediaLibrary = mediaSnap.exists() ? mediaSnap.data().urls || [] : [];
          }
        } else {
          const mediaSnap = await getDoc(doc(db, 'settings', `media_${weddingId}`));
          mediaLibrary = mediaSnap.exists() ? mediaSnap.data().urls || [] : [];
        }

        const guestsSnap = await getDoc(doc(db, 'settings', `guests_${weddingId}`));
        const guestList: string = guestsSnap.exists() ? guestsSnap.data().content || '' : '';

        setSettings((prev: any) => {
          const next = {
            ...DEFAULT_SETTINGS,
            ...prev,
            ...data,
            templateId: data.templateId || prev.templateId || DEFAULT_SETTINGS.templateId,
            mediaLibrary,
            guestList,
            weddingParty: (data.weddingParty || []).map((m: any, i: number) => ({
              ...m,
              id: m.id || `member-${Date.now()}-${i}`,
            })),
            faqs: (data.faqs || []).map((f: any, i: number) => ({
              ...f,
              id: f.id || `faq-${Date.now()}-${i}`,
            })),
          };

          if ((next.templateId === 'template-1' || !next.templateId) && (!next.customPages || next.customPages.length === 0)) {
            next.customPages = getTemplate1DefaultPages(next);
          }
          
          setInitialSettings(JSON.stringify(next));
          return next;
        });
      } catch (err) {
        console.error("Fetch settings error:", err);
        setInitialSettings(JSON.stringify(settings));
      }
    };
    fetchSettings();
  }, [isAdmin, user, weddingId, loading]);

  // ─── RSVP listener ───────────────────────────────────────────────────────

  useEffect(() => {
    if (loading) return;
    
    // Support both document ID and legacy slug-based identification
    const rsvpQuery = settings.slug && settings.slug !== weddingId
      ? query(collection(db, 'rsvps'), or(where('weddingId', '==', weddingId), where('weddingId', '==', settings.slug)))
      : query(collection(db, 'rsvps'), where('weddingId', '==', weddingId));

    const unsub = onSnapshot(rsvpQuery, (snap) => {
      console.log(`RSVP Snapshot update: ${snap.size} documents found for site: ${weddingId}`);
      const data = snap.docs.map((d) => {
        const docData = d.data();
        return { 
          id: d.id, 
          ...docData,
          // Handle potential missing fields
          attendance: docData.attendance || 'N/A',
          name: docData.name || 'Anonymous',
          createdAt: docData.createdAt
        };
      }) as RSVP[];
      
      // Robust sorting that handles missing or invalid Timestamps
      data.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt?.seconds ? a.createdAt.seconds * 1000 : 0);
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt?.seconds ? b.createdAt.seconds * 1000 : 0);
        return timeB - timeA;
      });

      console.log("RSVP data processed:", data.length, "items");
      setRsvps(data);
    }, (error) => {
      console.error("RSVP Listener failed:", error);
      try {
        handleFirestoreError(error, OperationType.LIST, 'rsvps');
      } catch (e) {
        console.error("Secondary error handler failed:", e);
      }
    });
    return () => unsub();
  }, [isAdmin, weddingId, settings.slug, loading]);

  // ─── settingsTabs logic ───────────────────────────────────────────────────

  const customPageTabs = [ ...(settings.customPages || []).filter((p: any) => !p.deletedAt).map((p: any) => `page::${p.id}`)];
  customPageTabs.push('__add_page__');

  const settingsTabs = ['Site Settings', ...customPageTabs];

  // Helper to handle adding a new page
  const handleAddNewPage = () => {
    const newPage = {
      id: `page-${Date.now()}`,
      title: 'New Page',
      slug: `new-page-${Date.now().toString().slice(-4)}`,
      enabled: true,
      showInNav: true,
      isHome: (settings.customPages || []).filter((p: any) => !p.deletedAt).length === 0,
      customSections: [],
    };
    const updatedPages = [...(settings.customPages || []), newPage];
    const newSettings = { ...settings, customPages: updatedPages };
    setSettings(newSettings);
    setActiveSettingsTab(`page::${newPage.id}`);
    
    // Smooth scroll and focus
    setTimeout(() => {
      pageTitleRef.current?.focus();
      pageTitleRef.current?.select();
    }, 100);
  };

  const handleDeletePage = (page: any) => {
    setSettings((prev: any) => {
      const updatedPages = (prev.customPages || []).map((p: any) => 
        p.id === page.id ? { ...p, deletedAt: new Date().toISOString() } : p
      );
      const next = { ...prev, customPages: updatedPages };
      return next;
    });
    setPageToDelete(null);
    if (activeSettingsTab === `page::${page.id}`) {
        setActiveSettingsTab('Site');
    }
  };

  const handleRestorePage = (pageId: string) => {
    setSettings((prev: any) => {
      const updatedPages = (prev.customPages || []).map((p: any) => {
        if (p.id === pageId) {
          const { deletedAt, ...rest } = p;
          return rest;
        }
        return p;
      });
      const next = { ...prev, customPages: updatedPages };
      return next;
    });
  };

  const handleEmptyDeletedPages = () => {
    setSettings((prev: any) => {
      const updatedPages = (prev.customPages || []).filter((p: any) => !p.deletedAt);
      const next = { ...prev, customPages: updatedPages };
      return next;
    });
  };

  const [isDeletedPagesExpanded, setIsDeletedPagesExpanded] = useState(false);

  const renderTabButton = (tab: string) => (
    <button
      key={tab}
      onClick={() => {
        if (tab === '__add_page__') {
          if (isPageLimitReached) {
            setIsUpgradeModalOpen(true);
          } else {
            handleAddNewPage();
          }
        } else {
          setActiveSettingsTab(tab);
          setActiveTab('settings');
        }
      }}
      className={`w-full px-4 py-2.5 text-left text-[9px] uppercase tracking-[0.2em] font-bold rounded-lg transition-all cursor-pointer ${
        tab === '__add_page__'
          ? 'text-[#C55221] hover:text-white hover:bg-[#C55221] border border-dashed border-[#C55221]/40 hover:border-[#C55221]'
          : activeTab === 'settings' && activeSettingsTab === tab
            ? 'text-[#C55221] bg-[#C55221]/10'
            : 'text-[#1A1715]/70 hover:text-[#1A1715] hover:bg-[#EFECE5]'
      }`}
    >
      {getTabLabel(tab)}
    </button>
  );

  // Reset tab when templateId changes so we always land on a valid tab
  useEffect(() => {
    if (settingsTabs && !settingsTabs.includes(activeSettingsTab)) {
      setActiveSettingsTab(settingsTabs[0] || 'General');
    }
  }, [settings.templateId]);

  // Helper to get display label for a tab
  const getTabLabel = (tab: string) => {
    if (tab === 'Site Settings') return 'Site';
    if (tab === '__add_page__') return 'Add Page';
    if (tab.startsWith('page::')) {
      const pageId = tab.replace('page::', '');
      const page = (settings.customPages || []).find((p: any) => p.id === pageId);
      return page?.title || 'Untitled';
    }
    return tab;
  };

  // Helper to get the custom page object for a page tab
  const getPageForTab = (tab: string) => {
    if (!tab.startsWith('page::')) return null;
    const pageId = tab.replace('page::', '');
    return (settings.customPages || []).find((p: any) => p.id === pageId) || null;
  };

  // ─── openAddSectionModal ──────────────────────────────────────────────────

  const openAddSectionModal = (
    prefix: string,
    customSectionsKey: string,
    orderKey: string,
    defaultOrder: string[],
    defaultLabels: Record<string, string>
  ) => {
    const customSections = settings[customSectionsKey] || [];
    const labels: Record<string, string> = { ...defaultLabels };
    customSections.forEach((sec: any) => {
      labels[sec.id] = sec.sectionTitle || sec.title || 'Custom Section';
    });
    const currentOrder = settings[orderKey] || defaultOrder;
    const sections = currentOrder.map((id: string) => ({ id, title: labels[id] || id }));

    setAddSectionModalConfig({
      isOpen: true,
      tab: prefix,
      sections,
      onAdd: (data) => {
        const newId = `custom-${prefix.toLowerCase()}-${Date.now()}`;
        const newSection = {
          id: newId,
          title: data.header,
          sectionTitle: data.sectionLabel,
          image: data.image,
          imageSize: data.imageSize || 'full',
          content: data.content,
          alignment: data.alignment || 'center',
          fontSize: data.fontSize || 'xl',
          isCollapsed: true,
          enabled: true,
          blocks: data.blocks,
        };
        const newOrder = [...currentOrder];
        newOrder.splice(data.position, 0, newId);
        setSettings((prev: any) => ({
          ...prev,
          [customSectionsKey]: [...(prev[customSectionsKey] || []), newSection],
          [orderKey]: newOrder,
        }));
      },
    });
  };

  // ─── Save ─────────────────────────────────────────────────────────────────

  const saveSettingsFast = async (settingsToSave: any) => {
  setSavingSettings(true);
  try {
    const { mediaLibrary, guestList, ...mainSettingsRaw } = settingsToSave;
    const mainSettings = Object.fromEntries(
      Object.entries(mainSettingsRaw).filter(([_, v]) => v !== undefined)
    );

    // ✅ CRITICAL: Always stamp ownerId and userId on every write
    // Without this, Firestore rules can't verify ownership and will deny the write.
    // If the current user is a superadmin, we preserve the existing ownerId.
    const isActuallyAdmin = isSuperAdmin(user?.email, user?.uid);
    if (user?.uid) {
      if (!isActuallyAdmin || !mainSettings.ownerId) {
        mainSettings.ownerId = user.uid;
        mainSettings.userId = user.uid;
      }
    }

    // Prepare metadata for the weddings collection (used by dashboard)
    const weddingMetadata: any = {
      updatedAt: serverTimestamp(),
      ...(user?.uid && (!isActuallyAdmin || !mainSettings.ownerId) && { ownerId: user.uid }), 
    };

    if (settingsToSave.coupleNames) weddingMetadata.coupleNames = settingsToSave.coupleNames;
    if (settingsToSave.slug) weddingMetadata.slug = settingsToSave.slug;

    // Derive hero image if not explicitly set
    let derivedHeroImage = settingsToSave.heroImage;
    if (!derivedHeroImage) {
      if (settingsToSave.homeSection?.image) {
        derivedHeroImage = settingsToSave.homeSection.image;
      }
    }
    if (!derivedHeroImage && settingsToSave.customPages?.length > 0) {
      const homePage = settingsToSave.customPages.find((p: any) => p.isHome) || settingsToSave.customPages[0];
      if (homePage?.customSections) {
        for (const section of homePage.customSections) {
          if (section.image) { 
            derivedHeroImage = section.image; 
            break; 
          }
          if (section.blocks) {
            for (const block of section.blocks) {
              if (block.type === 'image' && block.images?.[0]) { 
                derivedHeroImage = block.images[0]; 
                break; 
              }
              if ((block.type === 'gallery' || block.type === 'carousel') && block.images?.[0]) { 
                derivedHeroImage = block.images[0]; 
                break; 
              }
              if (block.type === 'ceremonyReception') {
                if (block.ceremony?.image) { derivedHeroImage = block.ceremony.image; break; }
                if (block.reception?.image) { derivedHeroImage = block.reception.image; break; }
              }
            }
          }
          if (derivedHeroImage) break;
        }
      }
    }

    weddingMetadata.heroImage = derivedHeroImage || "";
    if (settingsToSave.coverImage !== undefined) {
      weddingMetadata.coverImage = settingsToSave.coverImage || "";
    }
    if (settingsToSave.weddingDate) weddingMetadata.weddingDate = settingsToSave.weddingDate;
    if (settingsToSave.isPublished !== undefined) weddingMetadata.isPublished = settingsToSave.isPublished;
    if (settingsToSave.templateId) weddingMetadata.templateId = settingsToSave.templateId;

    if (weddingId.startsWith('preview-')) {
      if (!weddingMetadata.ownerId) weddingMetadata.ownerId = 'system_template';
      if (!weddingMetadata.templateId) weddingMetadata.templateId = 'template-1';
      if (weddingMetadata.isPublished === undefined) weddingMetadata.isPublished = true;
    }

    // Find all wedding IDs owned by this user to keep media libraries synchronized
    let ownerWeddingIds = [weddingId];
    if (user?.uid) {
      try {
        const q = query(collection(db, 'weddings'), where('ownerId', '==', user.uid));
        const weddingsSnap = await getDocs(q);
        const ids = weddingsSnap.docs.map(wDoc => wDoc.id);
        ids.forEach((id: string) => {
          if (!ownerWeddingIds.includes(id)) ownerWeddingIds.push(id);
        });
      } catch (err) {
        console.error("Error querying owner's weddings for media sync:", err);
      }
    }

    const mediaPromises = ownerWeddingIds.map(wId =>
      setDoc(doc(db, 'settings', `media_${wId}`), {
        urls: mediaLibrary || [],
        ...(user?.uid && (!isActuallyAdmin || !mainSettings.ownerId) && { ownerId: user.uid }), // ✅ Stamp conditionally
      }, { merge: true })
    );

    await Promise.all([
      setDoc(doc(db, 'settings', weddingId), mainSettings, { merge: true }),
      ...mediaPromises,
      setDoc(doc(db, 'settings', `guests_${weddingId}`), {
        content: guestList || '',
        ...(user?.uid && (!isActuallyAdmin || !mainSettings.ownerId) && { ownerId: user.uid }), // ✅ Stamp conditionally
      }, { merge: true }),
      setDoc(doc(db, 'weddings', weddingId), weddingMetadata, { merge: true }).catch(err => {
        console.warn("Could not sync to weddings collection (might not exist yet):", err);
      })
    ]);

    setInitialSettings(JSON.stringify(settingsToSave));
  } catch (err) {
    console.error('Auto-save failed:', err);
    try {
      handleFirestoreError(err, OperationType.WRITE, `settings/${weddingId}`);
    } catch (e: any) {
      showError(e.message);
    }
  } finally {
    setSavingSettings(false);
  }
};


  // ── Auto-save helper for blank canvas page edits ──────────────────────────
  // Wraps setSettings + debounced saves to Firestore so live site updates.

const setCustomPages = React.useCallback((updater: (prev: any[]) => any[]) => {
  setSettings((prev: any) => {
    const updatedPages = updater(prev.customPages || []);
    return { ...prev, customPages: updatedPages };
  });
}, []);

  // ─── RSVP handlers ────────────────────────────────────────────────────────

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      if (error.code === 'auth/popup-blocked' || error.code === 'auth/popup-closed-by-user') {
        await signInWithRedirect(auth, googleProvider);
      } else {
        alert('Login failed: ' + (error.message || 'Unknown error'));
      }
    }
  };

  const parseFirstAndLastName = (fullName: string) => {
    const trimmed = (fullName || "").trim();
    if (trimmed.includes(",")) {
      const parts = trimmed.split(",");
      const lastName = parts[0].trim();
      const firstName = parts.slice(1).join(",").trim();
      return { firstName, lastName };
    } else {
      const parts = trimmed.split(/\s+/);
      if (parts.length === 0) {
        return { firstName: "", lastName: "" };
      }
      if (parts.length === 1) {
        return { firstName: parts[0], lastName: "" };
      }
      const firstName = parts[0];
      const lastName = parts.slice(1).join(" ");
      return { firstName, lastName };
    }
  };

  const exportRSVPs = () => {
    const rows: {
      "Guest ID": string;
      "First Name": string;
      "Last name": string;
      "Companion Name": string;
      "Attendance": string;
      "Message": string;
    }[] = [];

    // All guests (flat)
    const allGuests = [...rsvps].sort((a, b) => {
      const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : (a.createdAt?.seconds ? a.createdAt.seconds * 1000 : 0);
      const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : (b.createdAt?.seconds ? b.createdAt.seconds * 1000 : 0);
      return timeB - timeA;
    });

    allGuests.forEach(guest => {
      const { firstName, lastName } = parseFirstAndLastName(guest.name);
      
      let companionInfo = "";
      if (guest.isPlusOne) {
          companionInfo = guest.companionOf || "";
      } else {
         // Find companions
         const comp = rsvps.filter(c => c.isPlusOne && c.companionOf === guest.name);
         companionInfo = comp.map(c => c.name).join(", ");
      }

      rows.push({
        "Guest ID": guestIdMap[guest.id] || "",
        "First Name": firstName,
        "Last name": lastName,
        "Companion Name": companionInfo || "",
        "Attendance": guest.attendance || "N/A",
        "Message": guest.message || ""
      });
    });

    
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'RSVPs');
    XLSX.writeFile(workbook, `rsvps-export-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const downloadImportTemplate = () => {
    const data = [
      {
        "First Name": "John",
        "Last name": "Doe",
        "Companion Name (optional)": "Baby Ama"
      }
    ];
    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Guest Template');
    XLSX.writeFile(workbook, 'guest_list_template.xlsx');
  };

  const importGuestList = async (file: File) => {
    try {
      if (isLimitReached) {
        setIsPurchaseLimitModalOpen(true);
        return;
      }

      setSavingSettings(true);
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
      
      if (rows.length <= 1) {
        alert("The imported file is empty or missing data.");
        setSavingSettings(false);
        return;
      }

      const headers = rows[0].map(h => String(h || "").trim().toLowerCase());
      const firstNameIdx = headers.findIndex(h => h.includes("first name") || h === "first" || h === "firstname");
      const lastNameIdx = headers.findIndex(h => h.includes("last name") || h === "last" || h === "lastname");
      const companionIdx = headers.findIndex(h => h.includes("companion"));

      const finalFirstNameIdx = firstNameIdx !== -1 ? firstNameIdx : 0;
      const finalLastNameIdx = lastNameIdx !== -1 ? lastNameIdx : 1;
      const finalCompanionIdx = companionIdx !== -1 ? companionIdx : 2;

      const guestsToImport: { first: string; last: string; companion?: string }[] = [];

      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0) continue;
        const first = String(row[finalFirstNameIdx] || "").trim();
        const last = String(row[finalLastNameIdx] || "").trim();
        const companion = finalCompanionIdx < row.length ? String(row[finalCompanionIdx] || "").trim() : "";

        if (first || last) {
          guestsToImport.push({ first, last, companion });
        }
      }

      if (guestsToImport.length === 0) {
        alert("No valid guests found in File. Make sure 'First Name' and 'Last name' columns are populated.");
        setSavingSettings(false);
        return;
      }

      // Calculate potential new guests count (guest + companion)
      const potentialNewGuests = guestsToImport.reduce((acc, curr) => acc + (curr.companion ? 2 : 1), 0);
      if (rsvps.length + potentialNewGuests > guestLimit) {
        setIsPurchaseLimitModalOpen(true);
        setSavingSettings(false);
        return;
      }

      let currentLines = settings?.guestList 
        ? settings.guestList.split(/\r?\n/).map(l => l.trim()).filter(Boolean) 
        : [];

      let importedCount = 0;
      let partyCreatedCount = 0;
      let duplicateCount = 0;
      let errorList: string[] = [];

      // Submit atomically to backend so concurrent/bulk imports can never exceed event capacity
      if (!user) {
        alert('You must be signed in to import guests.');
        setSavingSettings(false);
        return;
      }

      if (!weddingId) {
        alert('Wedding ID missing.');
        setSavingSettings(false);
        return;
      }

      try {
        const apiData = await hostAddGuestsHybrid({
          weddingId,
          guests: guestsToImport.map((item) => ({
            firstName: item.first,
            lastName: item.last,
            companionName: item.companion || undefined,
          })),
        });
        importedCount = apiData.importedCount || 0;
        duplicateCount = apiData.duplicateCount || 0;
        partyCreatedCount = (apiData.created || []).length;
        for (const item of guestsToImport) {
          const mainFullName = `${item.first} ${item.last}`.trim();
          if (mainFullName && !currentLines.some(l => l.toLowerCase() === mainFullName.toLowerCase())) {
            currentLines.push(mainFullName);
          }
          if (item.companion && !currentLines.some(l => l.toLowerCase() === item.companion!.trim().toLowerCase())) {
            currentLines.push(item.companion.trim());
          }
        }
      } catch (importErr: any) {
        if (importErr?.code === 'GUEST_LIMIT_REACHED') {
          setIsPurchaseLimitModalOpen(true);
          setSavingSettings(false);
          return;
        }
        errorList.push(importErr?.message || 'Import rejected by server.');
      }

      const nextSettings = { ...settings, guestList: currentLines.join('\n') };
      setSettings(nextSettings);
      await setDoc(doc(db, 'settings', `guests_${weddingId}`), { content: currentLines.join('\n') }, { merge: true });

      setImportResults({
        total: guestsToImport.length,
        added: importedCount,
        skipped: 0,
        duplicate: duplicateCount,
        errors: errorList
      });
    } catch (err: any) {
      console.error(err);
      alert("Failed to import: " + (err?.message || err));
    } finally {
      setSavingSettings(false);
    }
  };

  const removeNameFromGuestList = (guestListStr: string, nameToRemove: string): string => {
    const normTarget = nameToRemove.trim().toLowerCase().replace(/\s+/g, " ");
    const lines = guestListStr.split(/\r?\n/);
    const updatedLines = lines.map(line => {
      // Split the line into individual segments by delimiters
      const segments = line.split(/[,&+]|\band\b/i).map(s => s.trim()).filter(Boolean);
      
      // Filter segments by matching with the target name
      const remainingSegments = segments.filter(seg => {
        const normSeg = seg.trim().toLowerCase().replace(/\s+/g, " ");
        return normSeg !== normTarget;
      });
      
      if (remainingSegments.length === 0) {
        return "";
      }
      
      // Reconstruct the line preserving a standard delimiter
      let delimiter = " & ";
      if (line.includes(" and ")) delimiter = " and ";
      else if (line.includes(" , ")) delimiter = " , ";
      else if (line.includes(",")) delimiter = ", ";
      else if (line.includes(" + ")) delimiter = " + ";
      else if (line.includes("+")) delimiter = " + ";
      else if (line.includes("&")) delimiter = " & ";
      
      return remainingSegments.filter(Boolean).join(delimiter);
    }).filter(Boolean);
    
    return updatedLines.join("\n");
  };

  const updateNameInGuestList = (guestListStr: string, oldName: string, newName: string): string => {
    const normTarget = oldName.trim().toLowerCase().replace(/\s+/g, " ");
    const lines = guestListStr.split(/\r?\n/);
    const updatedLines = lines.map(line => {
      const segments = line.split(/[,&+]|\band\b/i).map(s => s.trim()).filter(Boolean);
      const updatedSegments = segments.map(seg => {
        const normSeg = seg.trim().toLowerCase().replace(/\s+/g, " ");
        if (normSeg === normTarget) {
          return newName.trim();
        }
        return seg;
      });
      
      let delimiter = " & ";
      if (line.includes(" and ")) delimiter = " and ";
      else if (line.includes(" , ")) delimiter = " , ";
      else if (line.includes(",")) delimiter = ", ";
      else if (line.includes(" + ")) delimiter = " + ";
      else if (line.includes("+")) delimiter = " + ";
      else if (line.includes("&")) delimiter = " & ";
      
      return updatedSegments.filter(Boolean).join(delimiter);
    }).filter(Boolean);
    
    return updatedLines.join("\n");
  };

  const handleDeleteRSVP = async (id: string) => {
    try {
      setConfirmDeleteId(null);
      // Optimistically hide the guest instantly
      setDeletingIds(prev => [...prev, id]);

      const targetRsvp = rsvps.find(r => r.id === id);
      const nameToDelete = targetRsvp?.name;

      if (weddingId) {
        await deleteRsvpWithCounterHybrid(id, weddingId);
      } else {
        await deleteDoc(doc(db, 'rsvps', id));
      }

      const postDeletePromises: Promise<any>[] = [];

      // Fetch and delete plus-one companion RSVPs from Firestore as well
      if (nameToDelete) {
        const companions = rsvps.filter((c) => c.isPlusOne && c.companionOf === nameToDelete);
        for (const comp of companions) {
          setDeletingIds(prev => {
            if (!prev.includes(comp.id)) {
              return [...prev, comp.id];
            }
            return prev;
          });
          if (weddingId) {
            await deleteRsvpWithCounterHybrid(comp.id, weddingId);
          } else {
            postDeletePromises.push(deleteDoc(doc(db, 'rsvps', comp.id)));
          }
        }

        // Clean up settings.guestList immediately
        if (settings?.guestList) {
          const updatedGuestList = removeNameFromGuestList(settings.guestList, nameToDelete);
          const nextSettings = { ...settings, guestList: updatedGuestList };
          setSettings(nextSettings);
          postDeletePromises.push(setDoc(doc(db, 'settings', `guests_${weddingId}`), { content: updatedGuestList }, { merge: true }));
        }
      }

      if (postDeletePromises.length > 0) {
        await Promise.all(postDeletePromises);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `rsvps/${id}`);
    } finally {
      // Remove from deletingIds check inside state block after deletion completed
      setDeletingIds(prev => prev.filter(x => x !== id));
    }
  };

  const openGroupModal = () => {
    if (selectedGuests.length === 0) return;
    
    // Check if any of the selected guests has a group name already
    const guestWithGroup = selectedGuests.map(id => rsvps.find(g => g.id === id))
                                        .find(g => g && g.group && g.group.trim() !== "");
    
    if (guestWithGroup) {
      setGroupInputName(guestWithGroup.group!);
    } else {
      const firstId = selectedGuests[0];
      const guest = rsvps.find(g => g.id === firstId);
      if (guest) {
        const { lastName } = parseFirstAndLastName(guest.name);
        setGroupInputName(lastName ? `Group - ${lastName}` : "New Guest Group");
      } else {
        setGroupInputName("New Guest Group");
      }
    }
    setGroupModalOpen(true);
  };

  const handleQuickAssignGroup = async (rsvpId: string, groupName: string) => {
    const trimmed = groupName.trim();
    try {
      const updatePromises: Promise<any>[] = [];
      updatePromises.push(updateDoc(doc(db, 'rsvps', rsvpId), { group: trimmed }));
      const target = rsvps.find(r => r.id === rsvpId);
      const updatedIds = new Set<string>([rsvpId]);
      if (target) {
        const comps = rsvps.filter(r => r.isPlusOne && (r.companionOf === target.name || r.id.startsWith(target.id)));
        for (const c of comps) {
          updatedIds.add(c.id);
          updatePromises.push(updateDoc(doc(db, 'rsvps', c.id), { group: trimmed }));
        }
      }
      await Promise.all(updatePromises);
      setRsvps(prev => prev.map(r => updatedIds.has(r.id) ? { ...r, group: trimmed } : r));
      setSuccessToastMessage(trimmed ? `Guest assigned to "${trimmed}".` : "Guest removed from group.");
    } catch (error) {
      console.error(error);
      handleFirestoreError(error, OperationType.UPDATE, `rsvps/${rsvpId}`);
    }
  };

  const submitGroupSelectedGuests = async () => {
    if (selectedGuests.length === 0) return;
    const trimmedGroup = groupInputName.trim();
    if (!trimmedGroup) {
      alert("Please enter a group name.");
      return;
    }
    try {
      setSavingSettings(true);
      const updatePromises: Promise<any>[] = [];
      const updatedIds = new Set<string>(selectedGuests);

      for (const id of selectedGuests) {
        updatePromises.push(updateDoc(doc(db, 'rsvps', id), { group: trimmedGroup }));
        
        // Also update any companions belonging to this guest
        const targetRsvp = rsvps.find(r => r.id === id);
        if (targetRsvp) {
          const comps = rsvps.filter(r => r.isPlusOne && (r.companionOf === targetRsvp.name || r.id.startsWith(targetRsvp.id)));
          for (const c of comps) {
            updatedIds.add(c.id);
            updatePromises.push(updateDoc(doc(db, 'rsvps', c.id), { group: trimmedGroup }));
          }
        }
      }

      await Promise.all(updatePromises);
      setRsvps(prev => prev.map(r => updatedIds.has(r.id) ? { ...r, group: trimmedGroup } : r));

      const count = selectedGuests.length;
      setSelectedGuests([]);
      setGroupModalOpen(false);
      setSuccessToastMessage(`Successfully grouped ${count} guest${count > 1 ? 's' : ''} under "${trimmedGroup}".`);
    } catch (error) {
      console.error(error);
      alert("Failed to group guests.");
    } finally {
      setSavingSettings(false);
    }
  };

  const submitDeleteSelectedGuests = async () => {
    if (selectedGuests.length === 0) return;
    try {
      setSavingSettings(true);
      const idsToDelete = [...selectedGuests];
      
      // Clear selection and close confirmation instantly
      setSelectedGuests([]);
      setDeleteConfirmModalOpen(false);

      // Optimistically hide all targeted guests instantly
      setDeletingIds(prev => [...prev, ...idsToDelete]);

      let currentGuestList = settings?.guestList || '';
      const deletePromises: Promise<any>[] = [];

      for (const id of idsToDelete) {
        const targetRsvp = rsvps.find(r => r.id === id);
        if (targetRsvp) {
          const nameToDelete = targetRsvp.name;

          if (weddingId) {
            await deleteRsvpWithCounterHybrid(id, weddingId);
          } else {
            deletePromises.push(deleteDoc(doc(db, 'rsvps', id)));
          }

          const companions = rsvps.filter((c) => c.isPlusOne && c.companionOf === nameToDelete);
          for (const comp of companions) {
            setDeletingIds(prev => {
              if (!prev.includes(comp.id)) {
                return [...prev, comp.id];
              }
              return prev;
            });
            if (weddingId) {
              await deleteRsvpWithCounterHybrid(comp.id, weddingId);
            } else {
              deletePromises.push(deleteDoc(doc(db, 'rsvps', comp.id)));
            }
          }

          if (nameToDelete && currentGuestList) {
            currentGuestList = removeNameFromGuestList(currentGuestList, nameToDelete);
          }
        }
      }

      const nextSettings = { ...settings, guestList: currentGuestList };
      setSettings(nextSettings);

      deletePromises.push(setDoc(doc(db, 'settings', `guests_${weddingId}`), { content: currentGuestList }, { merge: true }));

      await Promise.all(deletePromises);

      setSuccessToastMessage(`Successfully deleted ${idsToDelete.length} selected guests and their companions.`);
    } catch (error) {
      console.error(error);
      alert("Failed to delete selected guests.");
    } finally {
      setDeletingIds([]);
      setSavingSettings(false);
    }
  };

  const handleUngroupSelectedGuests = async () => {
    if (selectedGuests.length === 0) return;
    try {
      setSavingSettings(true);
      const updatePromises: Promise<any>[] = [];
      const updatedIds = new Set<string>(selectedGuests);
      for (const id of selectedGuests) {
        updatePromises.push(updateDoc(doc(db, 'rsvps', id), { group: "" }));
        const target = rsvps.find(r => r.id === id);
        if (target) {
          const comps = rsvps.filter(r => r.isPlusOne && (r.companionOf === target.name || r.id.startsWith(target.id)));
          for (const c of comps) {
            updatedIds.add(c.id);
            updatePromises.push(updateDoc(doc(db, 'rsvps', c.id), { group: "" }));
          }
        }
      }
      await Promise.all(updatePromises);
      setRsvps(prev => prev.map(r => updatedIds.has(r.id) ? { ...r, group: "" } : r));
      const count = selectedGuests.length;
      setSelectedGuests([]);
      setSuccessToastMessage(`Successfully ungrouped ${count} guest${count > 1 ? 's' : ''}.`);
    } catch (error) {
      console.error(error);
      alert("Failed to ungroup guests.");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleAttendance = async (id: string, current: 'yes' | 'no' | 'N/A') => {
    try {
      const next = current === 'yes' ? 'no' : current === 'no' ? 'N/A' : 'yes';
      await updateDoc(doc(db, 'rsvps', id), { attendance: next });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rsvps/${id}`);
    }
  };

  const handleToggleEventStatus = async (id: string, current: 'Present' | 'Pending') => {
    try {
      const next = current === 'Present' ? 'Pending' : 'Present';
      const nextCheckIn = next === 'Present';
      await updateDoc(doc(db, 'rsvps', id), {
        isCheckIn: nextCheckIn,
        checkInTime: nextCheckIn ? serverTimestamp() : null,
        eventStatus: next,
      });
      setRsvps(prev => prev.map(r => r.id === id ? { ...r, isCheckIn: nextCheckIn, eventStatus: next } : r));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rsvps/${id}`);
    }
  };

  const handleUpdateName = async (rsvp: RSVP, newName: string) => {
    try {
      await updateDoc(doc(db, 'rsvps', rsvp.id), { 
        name: newName,
        normalizedName: newName.toLowerCase().trim().replace(/\s+/g, " ")
      });

      if (settings?.guestList) {
        const updatedGuestList = updateNameInGuestList(settings.guestList, rsvp.name, newName);
        const nextSettings = { ...settings, guestList: updatedGuestList };
        setSettings(nextSettings);
        await setDoc(doc(db, 'settings', `guests_${weddingId}`), { content: updatedGuestList }, { merge: true });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rsvps/${rsvp.id}`);
    }
  };

  const handleUpdateGuest = async (rsvp: any, fieldsToUpdate: { name: string; group?: string; placement?: string; isVip?: boolean; companionName?: string; companionId?: string }) => {
    try {
      const updateData: any = {
        name: fieldsToUpdate.name,
        normalizedName: fieldsToUpdate.name.toLowerCase().trim().replace(/\s+/g, " ")
      };
      
      if (fieldsToUpdate.group !== undefined) {
        updateData.group = fieldsToUpdate.group;
        const companions = rsvps.filter(r => r.isPlusOne && (r.companionOf === rsvp.name || r.companionOf === fieldsToUpdate.name || r.id.startsWith(rsvp.id)));
        for (const comp of companions) {
          await updateDoc(doc(db, 'rsvps', comp.id), { group: fieldsToUpdate.group });
        }
      }
      
      if (fieldsToUpdate.placement !== undefined) {
        updateData.placement = fieldsToUpdate.placement;
      }

      if (fieldsToUpdate.isVip !== undefined) {
        updateData.isVip = fieldsToUpdate.isVip;
      }

      await updateDoc(doc(db, 'rsvps', rsvp.id), updateData);

      if (fieldsToUpdate.companionId && fieldsToUpdate.companionName !== undefined) {
        await updateDoc(doc(db, 'rsvps', fieldsToUpdate.companionId), {
          name: fieldsToUpdate.companionName,
          normalizedName: fieldsToUpdate.companionName.toLowerCase().trim().replace(/\s+/g, " "),
          companionOf: fieldsToUpdate.name
        });
      }

      if (settings?.guestList && rsvp.name !== fieldsToUpdate.name) {
        const updatedGuestList = updateNameInGuestList(settings.guestList, rsvp.name, fieldsToUpdate.name);
        const nextSettings = { ...settings, guestList: updatedGuestList };
        setSettings(nextSettings);
        await setDoc(doc(db, 'settings', `guests_${weddingId}`), { content: updatedGuestList }, { merge: true });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rsvps/${rsvp.id}`);
    }
  };

  const handleSaveInlineEdit = async (rsvp: any) => {
    setEditingGuestId(null);
    const mainGuest = rsvps.find(r => r.id === rsvp.id);
    if (!mainGuest) return;
    
    const fieldsToUpdate: any = {
      name: mainGuest.name,
      group: mainGuest.group || '',
      tableNo: mainGuest.tableNo || '',
      placement: mainGuest.placement || '',
      isVip: mainGuest.isVip || false,
    };
    
    // Save/update/delete companions list
    const previousCompanions = rsvps.filter(r => r.isPlusOne && r.companionOf === rsvp.name);
    const currentCompanions = mainGuest.companionsList || [];
    const currentCompanionIds = currentCompanions.map((c: any) => c.id);
    const companionsToDelete = previousCompanions.filter(p => !currentCompanionIds.includes(p.id));
    
    // Delete companions no longer present
    for (const comp of companionsToDelete) {
      try {
        if (weddingId) {
          await deleteRsvpWithCounterHybrid(comp.id, weddingId);
        } else {
          await deleteDoc(doc(db, 'rsvps', comp.id));
        }
      } catch (err) {
        console.error("Failed to delete companion document:", comp.id, err);
      }
    }

    // Create or update companions
    for (const comp of currentCompanions) {
      if (comp.id && comp.id.startsWith('temp-comp-')) {
        if (weddingId && comp.name?.trim()) {
          try {
            const added = await hostAddGuestsHybrid({
              weddingId,
              guests: [
                {
                  name: comp.name.trim(),
                  group: mainGuest.group || '',
                  attendance: comp.attendance || 'N/A',
                },
              ],
            });
            if (added?.created?.[0]?.id) {
              await updateDoc(doc(db, 'rsvps', added.created[0].id), {
                isPlusOne: true,
                companionOf: mainGuest.name,
              });
            }
          } catch (err: any) {
            if (err?.code === 'GUEST_LIMIT_REACHED') {
              setIsPurchaseLimitModalOpen(true);
            } else {
              console.error("Failed to create new companion:", comp.name, err);
            }
          }
        }
      } else if (comp.id) {
        // Update existing companion name and companionOf/group in case it changed
        try {
          await updateDoc(doc(db, 'rsvps', comp.id), {
            name: comp.name,
            normalizedName: comp.name.toLowerCase().replace(/\s+/g, " "),
            companionOf: mainGuest.name,
            group: mainGuest.group || ''
          });
        } catch (err) {
          console.error("Failed to update companion:", comp.id, err);
        }
      }
    }
    
    await handleUpdateGuest(rsvp, fieldsToUpdate);
  };

  const handleToggleApproved = async (id: string, current: boolean | undefined) => {
    try {
      let updateData: any;
      if (current === true) updateData = { approved: false, attendance: 'Invalid' }; // Approved -> Disapproved
      else if (current === false) updateData = { approved: deleteField(), attendance: 'N/A' }; // Disapproved -> Pending
      else updateData = { approved: true, attendance: 'N/A' }; // Pending -> Approved
      
      await updateDoc(doc(db, 'rsvps', id), updateData);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rsvps/${id}`);
    }
  };

  const handleFullSiteDeletion = async () => {
    try {
      setSavingSettings(true);
      console.log("Starting full site deletion for:", weddingId);
      
      // 1. Delete RSVPs
      const rsvpSnap = await getDocs(query(collection(db, 'rsvps'), where('weddingId', '==', weddingId)));
      if (!rsvpSnap.empty) {
        await Promise.all(rsvpSnap.docs.map(d => deleteDoc(d.ref)));
      }

      // 2. Delete Settings Extensions
      await Promise.all([
        deleteDoc(doc(db, 'settings', `media_${weddingId}`)),
        deleteDoc(doc(db, 'settings', `guests_${weddingId}`))
      ]);

      // 3. Delete Main Settings
      await deleteDoc(doc(db, 'settings', weddingId));

      // 4. Finally delete the wedding document
      await deleteDoc(doc(db, 'weddings', weddingId));

      alert("Wedding website and all associated data have been permanently deleted.");
      const redirectPath = isSuperAdmin(user?.email, user?.uid) ? '/superadmin' : '/dashboard';
      navigate(redirectPath);
    } catch (err: any) {
      console.error("Full site deletion failed:", err);
      alert(`Failed to delete website. Error: ${err?.message || 'Permission denied'}`);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddManualRSVP = async () => {
    if (!newFirstName || !newLastName) return alert('First and Last name are required');

    if (isLimitReached) {
      setIsPurchaseLimitModalOpen(true);
      return;
    }

    const trimmedName = `${newFirstName.trim()} ${newLastName.trim()}`;
    const normInput = trimmedName.trim().toLowerCase().replace(/\s+/g, " ");
    const parts = trimmedName.trim().split(/\s+/);
    const swappedName = parts.length === 2 ? `${parts[1]} ${parts[0]}`.toLowerCase().replace(/\s+/g, " ") : null;

    // Check if duplicate exists case-insensitively in local rsvps state (matching current wedding)
    const existsInRsvps = rsvps.some(r => {
      const rn = r.name.trim().toLowerCase().replace(/\s+/g, " ");
      return rn === normInput || (swappedName && rn === swappedName);
    });

    if (existsInRsvps) {
      alert(`A guest named "${trimmedName}" or similar is already on your RSVP or Guest List.`);
      return;
    }

    // Also check settings.guestList
    if (settings?.guestList) {
      const lines = settings.guestList.split(/\r?\n/).map(l => l.trim().toLowerCase().replace(/\s+/g, " "));
      let existsInGuestList = false;
      for (const line of lines) {
        const namesInLine = line.split(/[,&+]|\band\b/i).map(n => n.trim()).filter(Boolean);
        if (namesInLine.includes(normInput) || (swappedName && namesInLine.includes(swappedName))) {
          existsInGuestList = true;
          break;
        }
      }
      if (existsInGuestList) {
        alert(`A guest named "${trimmedName}" or similar is already on your Guest List.`);
        return;
      }
    }

    try {
      setSavingSettings(true);
      if (!user) {
        alert('You must be signed in to add guests.');
        return;
      }

      const effectiveGroup = newGuestGroup.trim() || (newCompanionName.trim() ? trimmedName : "");
      const cleanTable = newGuestTable.trim();

      if (!weddingId) throw new Error('Wedding ID missing.');

      try {
        await hostAddGuestsHybrid({
          weddingId,
          guests: [
            {
              firstName: newFirstName.trim(),
              lastName: newLastName.trim(),
              companionName: newCompanionName.trim() || undefined,
              group: effectiveGroup || undefined,
              tableNo: cleanTable || undefined,
              isVip: newGuestIsVip || cleanTable.startsWith('vip_'),
              attendance: 'N/A',
            },
          ],
        });
      } catch (addErr: any) {
        if (addErr?.code === 'GUEST_LIMIT_REACHED') {
          setIsPurchaseLimitModalOpen(true);
          return;
        }
        throw addErr;
      }

      let currentLines = settings?.guestList 
        ? settings.guestList.split(/\r?\n/).map((l: string) => l.trim()).filter(Boolean) 
        : [];
      if (!currentLines.some((l: string) => l.toLowerCase() === trimmedName.toLowerCase())) {
        currentLines.push(trimmedName);
      }
      if (newCompanionName.trim() && !currentLines.some((l: string) => l.toLowerCase() === newCompanionName.trim().toLowerCase())) {
        currentLines.push(newCompanionName.trim());
      }

      const updatedGuestList = currentLines.join('\n');
      const nextSettings = { ...settings, guestList: updatedGuestList };
      setSettings(nextSettings);
      await setDoc(doc(db, 'settings', `guests_${weddingId}`), { content: updatedGuestList }, { merge: true });

      setNewFirstName('');
      setNewLastName('');
      setNewCompanionName('');
      setNewGuestGroup('');
      setNewGuestTable('');
      setNewGuestIsVip(false);
      setIsAddGuestModalOpen(false);
      setSuccessToastMessage(`Successfully added "${trimmedName}" ${newCompanionName.trim() ? 'and companion ' : ''}to guest list.`);
    } catch (error: any) {
      alert(error?.message || 'Failed to add guest.');
    } finally {
      setSavingSettings(false);
    }
  };

  const addToMediaLibrary = (url: string) => {
    if (!url) return;
    setSettings((prev: any) => {
      const currentMedia = prev.mediaLibrary || [];
      if (currentMedia.includes(url)) return prev;
      const nextMedia = [...currentMedia, url];

      // Auto-save this new media library url directly to Firestore so it is persisted instantly
      if (user?.uid) {
        // 1. Wedding-specific media library
        setDoc(doc(db, 'settings', `media_${weddingId}`), {
          urls: nextMedia,
          ownerId: user.uid
        }, { merge: true }).catch(err => console.error("Error auto-saving uploaded image to media collection:", err));
        
        // 2. Global user media library (ensures all uploaded images are visible everywhere for this user)
        const globalMediaRef = doc(db, 'settings', `media_global_${user.uid}`);
        getDoc(globalMediaRef).then(snap => {
          const existing = snap.exists() ? (snap.data().urls || []) : [];
          if (!existing.includes(url)) {
            setDoc(globalMediaRef, {
              urls: [...existing, url],
              ownerId: user.uid,
              updatedAt: new Date()
            }, { merge: true });
          }
        }).catch(err => console.warn("Failed to sync global media:", err));
      }

      return { ...prev, mediaLibrary: nextMedia };
    });
  };

  const deleteFromMediaLibrary = async (url: string) => {
    // 1. Instantly remove from local settings state so UI updates
    setSettings((prev: any) => {
      const filtered = (prev.mediaLibrary || []).filter((u: string) => u !== url);

      // Auto-save this media library removal directly to Firestore
      if (user?.uid) {
        // Remove from wedding-specific media
        setDoc(doc(db, 'settings', `media_${weddingId}`), {
          urls: filtered,
          ownerId: user.uid
        }, { merge: true }).catch(err => console.error("Error auto-saving media deletion to Firestore:", err));
        
        // Also remove from global user media library
        const globalMediaRef = doc(db, 'settings', `media_global_${user.uid}`);
        getDoc(globalMediaRef).then(snap => {
          if (snap.exists()) {
            const existing = snap.data().urls || [];
            const next = existing.filter((u: string) => u !== url);
            setDoc(globalMediaRef, { urls: next }, { merge: true });
          }
        }).catch(err => console.warn("Failed to remove from global media:", err));
      }

      return { ...prev, mediaLibrary: filtered };
    });

    // 2. Effort deletion from Firebase Storage if it's a firebase storage link
    if (url.includes('firebasestorage.googleapis.com')) {
      try {
        const decodedUrl = decodeURIComponent(url);
        const parts = decodedUrl.split('/o/');
        if (parts.length > 1) {
          const filePathWithParams = parts[1];
          const filePath = filePathWithParams.split('?')[0]; // extracts e.g. "uploads/xyz.jpg"
          const fileRef = storageRef(storage, filePath);
          await deleteObject(fileRef);
          console.log("Deleted from Firebase Storage successfully:", filePath);
        }
      } catch (err) {
        console.error("Firebase Storage deletion failed:", err);
      }
    }

    // 3. For Cloudinary, remove from local list is enough logic since it is an unsigned public upload.
    // If the user wants a full clean, we print a notice and log, but as we don't have private API keys for Cloudinary configured, we perform best-effort.
    if (url.includes('res.cloudinary.com')) {
      console.log("Cloudinary image reference being deleted from library database:", url);
    }
  };

  const onPartyDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const items = Array.from(settings.weddingParty);
    const [moved] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, moved);
    setSettings((prev: any) => ({ ...prev, weddingParty: items }));
  };

  const onFaqDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const items = Array.from(settings.faqs || []);
    const [moved] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, moved);
    setSettings((prev: any) => ({ ...prev, faqs: items }));
  };

  const onCustomPageDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    
    // Split into active and deleted
    const activePages = (settings.customPages || []).filter((p: any) => !p.deletedAt);
    const deletedPages = (settings.customPages || []).filter((p: any) => p.deletedAt);
    
    // Reorder active pages
    const items = Array.from(activePages);
    const [moved] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, moved);
    
    // Recombine - keep deleted pages at the end
    const reordered = [...items, ...deletedPages];

    setSettings((prev: any) => {
      const next = { ...prev, customPages: reordered };
      return next;
    });
  };

  // ─── buildCustomSections ──────────────────────────────────────────────────

  const buildCustomSections = (customSectionsKey: string, orderKey: string) => {
    return (settings[customSectionsKey] || []).reduce((acc: any, sec: any, index: number) => {
      acc[sec.id] = {
        id: sec.id,
        title: (
          <CustomSectionTitleRow
            orderKey={orderKey}
            sec={sec}
            index={index}
            customSectionsKey={customSectionsKey}
            settings={settings}
            onSettingsChange={setSettings}
            pendingDelete={pendingDeleteSection}
            onRequestDelete={() => requestDeleteSection(orderKey, sec.id, sec.sectionTitle || sec.title || 'Custom Section')}
            onConfirmDelete={() => confirmDeleteSection(orderKey, sec.id, customSectionsKey)}
            onCancelDelete={cancelDeleteSection}
          />
        ),
        content: (
          <CustomSectionEditor
            section={sec}
            onChange={(updatedSec: any) => {
              const updatedList = [...settings[customSectionsKey]];
              updatedList[index] = updatedSec;
              setSettings((prev: any) => ({ ...prev, [customSectionsKey]: updatedList }));
            }}
            mediaLibrary={combinedMediaLibrary}
            onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary}
            onMediaLibraryDelete={deleteFromMediaLibrary}
            isFreeAccount={isFreeAccount}
            isBlockLimitReached={isBlockLimitReached}
            onUpgradeClick={() => setIsUpgradeModalOpen(true)}
            weddingId={weddingId}
            rsvpDeadlineDefault={settings.rsvpDeadline}
          />
        ),
      };
      return acc;
    }, {});
  };

  // ─── makeSectionTitle — DRY factory for all built-in section title rows ───
  // Every section gets: toggle + editable label + delete. No exceptions.

  const makeSectionTitle = (
    orderKey: string,
    sectionId: string,
    labelKey: string,
    defaultLabel: string,
    enabledKey: string,
    customSectionsKey?: string
  ) => (
    <SectionTitleRow
      orderKey={orderKey}
      sectionId={sectionId}
      labelValue={settings[labelKey] || defaultLabel}
      onLabelChange={(val) => setSettings((p: any) => ({ ...p, [labelKey]: val }))}
      toggleEnabled={settings[enabledKey] ?? true}
      onToggle={() => setSettings((p: any) => ({ ...p, [enabledKey]: !(p[enabledKey] ?? true) }))}
      pendingDelete={pendingDeleteSection}
      onRequestDelete={() => requestDeleteSection(orderKey, sectionId, settings[labelKey] || defaultLabel)}
      onConfirmDelete={() => confirmDeleteSection(orderKey, sectionId, customSectionsKey)}
      onCancelDelete={cancelDeleteSection}
    />
  );


  // ─── Derived values ───────────────────────────────────────────────────────

  const getEffectiveAttendance = (guest: any): 'yes' | 'no' | 'N/A' | 'Invalid' => {
    if (guest.isPlusOne && guest.approved === false) return 'Invalid';
    return guest.attendance || 'N/A';
  };

  const attendingCount = rsvps.filter((r) => r.attendance === 'yes' && !deletingIds.includes(r.id)).length;

  const getCreatedTime = (guest: any) => {
    if (!guest.createdAt) return 0;
    if (guest.createdAt.toMillis) return guest.createdAt.toMillis();
    if (guest.createdAt.seconds) return guest.createdAt.seconds * 1000;
    return new Date(guest.createdAt).getTime() || 0;
  };

  const sortedByTime = [...rsvps].sort((a, b) => {
    return getCreatedTime(a) - getCreatedTime(b);
  });

  const guestIdMap: Record<string, string> = {};
  sortedByTime.forEach((r, idx) => {
    if (r.id.startsWith("Guest-")) {
      guestIdMap[r.id] = r.id.split("_")[0];
    } else {
      const num = String(idx + 1).padStart(3, '0');
      guestIdMap[r.id] = `Guest-${num}`;
    }
  });

  // Flat list of all guests grouped by main guest, with calculated companion details
  const rawGroups = rsvps
    .filter((r) => !r.isPlusOne && !deletingIds.includes(r.id))
    .map((mainGuest) => {
      const companions = rsvps.filter((c) => c.isPlusOne && (c.companionOf === mainGuest.name || c.companionOf === `${mainGuest.name} Group`) && !deletingIds.includes(c.id));
      return {
        main: {
          ...mainGuest,
          isCompanion: false,
          primaryGuestName: '',
          companionsCount: companions.length,
          companionsList: companions,
        },
        companions: companions.map((c) => ({
          ...c,
          isCompanion: true,
          primaryGuestName: mainGuest.name,
          group: mainGuest.group || '',
        })),
      };
    });

  // Include orphaned plus-ones just in case as separate groups
  const linkedPlusOneIds = rawGroups.flatMap((g) => g.companions.map((c) => c.id));
  const orphanedPlusOnes = rsvps
    .filter((r) => r.isPlusOne && !deletingIds.includes(r.id) && !linkedPlusOneIds.includes(r.id))
    .map((c) => ({
      main: {
        ...c,
        isCompanion: true,
        primaryGuestName: c.companionOf || 'Unknown',
        group: '',
        companionsCount: 0,
        companionsList: [] as any[],
      },
      companions: [] as any[],
    }));

  const allGroups = [...rawGroups, ...orphanedPlusOnes];

  // Group these hosts by their .group name so guests in the same group are always kept together!
  type GroupBucket = {
    groupName: string;
    items: typeof allGroups;
  };

  const groupBuckets: Record<string, typeof allGroups> = {};
  let ungroupedCounter = 0;

  allGroups.forEach((item) => {
    const belongsToGroup = item.main.group && item.main.group.trim() !== "";
    const gName = belongsToGroup 
      ? item.main.group.trim() 
      : `_ungrouped_${item.main.id || ungroupedCounter++}`;
    if (!groupBuckets[gName]) {
      groupBuckets[gName] = [];
    }
    groupBuckets[gName].push(item);
  });

  const bucketsList: GroupBucket[] = Object.keys(groupBuckets).map((gName) => ({
    groupName: gName,
    items: groupBuckets[gName],
  }));

  // Internal sorting inside each group bucket (e.g. alphabetical by main guest name)
  bucketsList.forEach((bucket) => {
    bucket.items.sort((a, b) => (a.main.name || '').localeCompare(b.main.name || ''));
  });

  // Helper filter function for a single guest row
  const checkMatchesFilters = (g: any) => {
    const sQuery = searchQuery.trim().toLowerCase();
    
    // Accurate name & details matching:
    const matchesSearch = !sQuery || 
      (g.name || '').toLowerCase().includes(sQuery) ||
      (g.primaryGuestName && g.primaryGuestName.toLowerCase().includes(sQuery)) ||
      (g.group && g.group.toLowerCase().includes(sQuery)) ||
      (guestIdMap[g.id] && guestIdMap[g.id].toLowerCase().includes(sQuery));
      
    if (!matchesSearch) return false;

    // Accurate status filtering
    if (filterStatus === 'all') return true;
    if (filterStatus === 'yes') return getEffectiveAttendance(g) === 'yes';
    if (filterStatus === 'N/A') return getEffectiveAttendance(g) === 'N/A';
    return getEffectiveAttendance(g) === filterStatus;
  };

  // Sort buckets by comparing the first item's main guest details in each bucket
  const sortedBuckets = [...bucketsList].sort((a, b) => {
    const mainA = a.items[0]?.main;
    const mainB = b.items[0]?.main;
    if (!mainA) return 1;
    if (!mainB) return -1;
    let comp = 0;
    if (sortField === 'name') {
      comp = (mainA.name || '').localeCompare(mainB.name || '');
    } else if (sortField === 'id') {
      const idA = guestIdMap[mainA.id] || '';
      const idB = guestIdMap[mainB.id] || '';
      comp = idA.localeCompare(idB);
    } else if (sortField === 'attendance') {
      const attA = getEffectiveAttendance(mainA);
      const attB = getEffectiveAttendance(mainB);
      comp = attA.localeCompare(attB);
    } else if (sortField === 'group') {
      const gA = mainA.group || '';
      const gB = mainB.group || '';
      comp = gA.localeCompare(gB);
    } else if (sortField === 'tableNo') {
      const tA = mainA.tableNo || mainA.placement || '';
      const tB = mainB.tableNo || mainB.placement || '';
      if (!tA && tB) comp = 1;
      else if (tA && !tB) comp = -1;
      else comp = formatTableLabel(tA).localeCompare(formatTableLabel(tB), undefined, { numeric: true });
    } else if (sortField === 'createdAt') {
      comp = getCreatedTime(mainA) - getCreatedTime(mainB);
    }
    return sortDirection === 'asc' ? comp : -comp;
  });

  // Re-flatten by preserving sorted buckets, then their main guests (companions are embedded)
  const resultingFlattenedGuests: any[] = [];
  sortedBuckets.forEach((bucket) => {
    bucket.items.forEach((item) => {
      const mainMatches = checkMatchesFilters(item.main);
      const matchedCompanions = item.companions.filter((c) => checkMatchesFilters(c));
      const companionMatch = item.companions.some((c) => (c.name || '').toLowerCase().includes(searchQuery.trim().toLowerCase()));
      
      if (mainMatches || matchedCompanions.length > 0 || companionMatch) {
        resultingFlattenedGuests.push({
          ...item.main,
          companionsList: item.companions,
        });
      }
    });
  });

  const flattenedGuestList = resultingFlattenedGuests;
  const filteredRsvps = flattenedGuestList;

  const normalizeTableKey = (rawTable?: string, isVip?: boolean): string => {
    const clean = (rawTable || '').trim();
    if (!clean) return '';
    if (clean.startsWith('vip_') || clean.startsWith('reg_')) return clean;
    return isVip ? `vip_${clean}` : `reg_${clean}`;
  };

  const formatTableLabel = (key: string) => {
    if (!key) return "Unassigned";
    if (key.startsWith("vip_")) return `VIP Table ${key.substring(4)}`;
    if (key.startsWith("reg_")) return `Table ${key.substring(4)}`;
    if (/^\d+$/.test(key)) return `Table ${key}`;
    return key;
  };

  const tableSeatStats = useMemo(() => {
    const configs = settings?.tableConfigs || {};
    const statsMap: Record<string, { seated: number; capacity: number; isVip: boolean; isFull: boolean }> = {};

    Object.entries(configs).forEach(([rawKey, val]: [string, any]) => {
      const normKey = normalizeTableKey(rawKey, val?.isVip);
      if (!normKey) return;
      statsMap[normKey] = {
        seated: 0,
        capacity: Number(val?.capacity) > 0 ? Number(val.capacity) : 8,
        isVip: normKey.startsWith('vip_') || Boolean(val?.isVip),
        isFull: false,
      };
    });

    rsvps.forEach((r) => {
      const raw = r.tableNo || r.placement || '';
      const normKey = normalizeTableKey(raw, r.isVip);
      if (!normKey) return;
      if (!statsMap[normKey]) {
        statsMap[normKey] = {
          seated: 0,
          capacity: 8,
          isVip: normKey.startsWith('vip_'),
          isFull: false,
        };
      }
      statsMap[normKey].seated += 1;
    });

    Object.values(statsMap).forEach((entry) => {
      entry.isFull = entry.seated >= entry.capacity;
    });

    return statsMap;
  }, [settings?.tableConfigs, rsvps]);

  const availableTables = useMemo(() => {
    return Object.keys(tableSeatStats).sort((a, b) => {
      const aIsVip = a.startsWith('vip_');
      const bIsVip = b.startsWith('vip_');
      if (aIsVip && !bIsVip) return -1;
      if (!aIsVip && bIsVip) return 1;
      return formatTableLabel(a).localeCompare(formatTableLabel(b), undefined, { numeric: true });
    });
  }, [tableSeatStats]);

  const handleAssignTableInline = async (guestId: string, newTableKey: string) => {
    try {
      const cleanKey = newTableKey.trim();
      const targetGuest = rsvps.find(r => r.id === guestId);
      const currentNormKey = normalizeTableKey(targetGuest?.tableNo || targetGuest?.placement, targetGuest?.isVip);

      if (cleanKey && cleanKey !== currentNormKey) {
        const stats = tableSeatStats[cleanKey];
        if (stats && stats.seated >= stats.capacity) {
          showError(`${formatTableLabel(cleanKey)} is full (${stats.seated}/${stats.capacity} seats). Unseat a guest or increase seat capacity first.`);
          return;
        }
      }

      const docRef = doc(db, 'rsvps', guestId);
      const updateData: any = {
        tableNo: cleanKey || deleteField(),
        placement: cleanKey || deleteField(),
        updatedAt: serverTimestamp()
      };
      if (cleanKey && cleanKey.startsWith('vip_')) {
        updateData.isVip = true;
      }
      await updateDoc(docRef, updateData);
      setRsvps(prev => prev.map(r => r.id === guestId ? {
        ...r,
        tableNo: cleanKey || undefined,
        placement: cleanKey || undefined,
        ...(cleanKey.startsWith('vip_') ? { isVip: true } : {})
      } : r));
      setOpenTableMenu(null);
    } catch (err) {
      console.error("Error assigning table inline:", err);
    }
  };

  const handleGroupInline = async (guestId: string, newGroup: string) => {
    try {
      const docRef = doc(db, 'rsvps', guestId);
      const cleanGroup = newGroup.trim();
      await updateDoc(docRef, {
        group: cleanGroup || deleteField(),
        updatedAt: serverTimestamp()
      });
      setRsvps(prev => prev.map(r => r.id === guestId ? { ...r, group: cleanGroup || undefined } : r));
    } catch (err) {
      console.error("Error updating group inline:", err);
    }
  };

  const handleToggleVipInline = async (guestId: string, currentIsVip: boolean) => {
    try {
      const docRef = doc(db, 'rsvps', guestId);
      const nextVip = !currentIsVip;
      await updateDoc(docRef, {
        isVip: nextVip,
        updatedAt: serverTimestamp()
      });
      setRsvps(prev => prev.map(r => r.id === guestId ? { ...r, isVip: nextVip } : r));
    } catch (err) {
      console.error("Error toggling VIP inline:", err);
    }
  };

  const handleBulkToggleVip = async () => {
    if (selectedGuests.length === 0) return;
    const allSelectedAreVip = selectedGuests.every(id => {
      const g = rsvps.find(r => r.id === id);
      return !!g?.isVip;
    });
    const nextVip = !allSelectedAreVip;
    try {
      await Promise.all(
        selectedGuests.map(id =>
          updateDoc(doc(db, 'rsvps', id), {
            isVip: nextVip,
            updatedAt: serverTimestamp()
          })
        )
      );
      setRsvps(prev => prev.map(r => selectedGuests.includes(r.id) ? { ...r, isVip: nextVip } : r));
      setSuccessToastMessage(nextVip ? `Tagged ${selectedGuests.length} guest(s) as VIP.` : `Removed VIP tag from ${selectedGuests.length} guest(s).`);
    } catch (err) {
      console.error("Error bulk toggling VIP:", err);
    }
  };


  if (loading || !initialSettings) {
    return <LoadingFallback />;
  }

  return (
    <div className="min-h-screen bg-[#F8F6F1] flex flex-col">
      {/* MOBILE HEADER */}
      <div className="lg:hidden flex items-center justify-between px-6 py-4 bg-[#FFFEFB] border-b border-[#D6D0C4] sticky top-0 z-[110]">
        <div className="flex items-center gap-3">
          <Heart className="w-5 h-5 text-[#C55221] fill-[#C55221]/15" />
          <span className="font-serif text-lg text-[#1A1715] tracking-tight">Portal</span>
          {savingSettings && (
             <div className="flex items-center gap-1.5 text-[10px] text-[#1A1715] font-sans font-medium uppercase tracking-widest ml-2">
                <Loader2 className="animate-spin w-3 h-3 text-[#C55221]" />
                <span>Saving...</span>
             </div>
          )}
        </div>
        <button 
          onClick={() => setIsMobileSidebarOpen(true)}
          className="p-2 -mr-2 text-[#1A1715] hover:text-[#1A1715] active:bg-[#EFECE5] transition-colors rounded-lg"
        >
          <Menu size={24} />
        </button>
      </div>

      <AnimatePresence>
        {isMobileSidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileSidebarOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[120] lg:hidden"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-y-0 left-0 w-80 bg-[#FFFEFB] border-r border-[#D6D0C4] shadow-2xl z-[130] lg:hidden flex flex-col p-8 overflow-y-auto"
            >
               <div className="flex items-center justify-between mb-10">
                 <div className="flex items-center gap-2">
                    <Heart className="w-5 h-5 text-[#C55221] fill-[#C55221]/15" />
                    <span className="font-display-impeccable font-bold text-xl text-[#1A1715]">Portal</span>
                 </div>
                 <button onClick={() => setIsMobileSidebarOpen(false)} className="p-2 text-[#524C44]/75 hover:text-[#1A1715]">
                    <X size={20} />
                 </button>
               </div>
               
               {/* SAME SIDEBAR CONTENTS */}
               <div className="space-y-10 flex-1">
                  <Link 
                    to={isSuperAdmin(user?.email, user?.uid) ? "/superadmin" : "/dashboard"} 
                    onClick={() => setIsMobileSidebarOpen(false)}
                    className="inline-flex items-center text-[10px] uppercase tracking-[0.2em] font-bold text-slate-400 hover:text-slate-900 transition-colors"
                  >
                    <ChevronUp className="-rotate-90 w-3 h-3 mr-1" />
                    {isSuperAdmin(user?.email, user?.uid) ? "Control Panel" : "Dashboard"}
                  </Link>
                  
                  <div className="flex flex-col gap-2">
                    {weddingId !== 'preview-template' && (
                      <div className="flex flex-col gap-1">
                        <button
                          onClick={() => { 
                            setActiveTab('rsvps'); 
                            setIsMobileSidebarOpen(false);
                          }}
                          className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group ${activeTab === 'rsvps' ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-950'}`}
                        >
                          <div className="flex items-center gap-2">
                            <Users size={14} className={activeTab === 'rsvps' ? 'text-white' : 'text-slate-400 group-hover:text-slate-700'} />
                            <span>Guest List</span>
                          </div>
                        </button>

                        <button
                          onClick={() => { 
                            setActiveTab('seating'); 
                            setIsMobileSidebarOpen(false);
                          }}
                          className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group ${activeTab === 'seating' ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-950'}`}
                        >
                          <div className="flex items-center gap-2">
                            <MapPin size={14} className={activeTab === 'seating' ? 'text-white' : 'text-slate-400 group-hover:text-slate-700'} />
                            <span>Table Seating</span>
                          </div>
                        </button>
                      </div>
                    )}

                    {findRegistryBlock() && (
                      <div className="flex flex-col gap-1 mt-2">
                        <button
                          onClick={() => { 
                            setActiveTab('gift-tracker'); 
                            setIsMobileSidebarOpen(false);
                          }}
                          className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group ${activeTab === 'gift-tracker' ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-950'}`}
                        >
                          <div className="flex items-center gap-2">
                            <Gift size={14} className={activeTab === 'gift-tracker' ? 'text-white' : 'text-slate-400 group-hover:text-slate-700'} />
                            <span>Gift Tracker</span>
                          </div>
                        </button>
                      </div>
                    )}

                    <div className="pt-4 pb-2">
                      <span className="text-[10px] uppercase tracking-[0.25em] font-extrabold text-slate-450 px-5">Pages</span>
                    </div>

                    <div className="flex flex-col gap-1">
                      <button
                        onClick={() => { 
                          setActiveTab('settings'); 
                          setActiveSettingsTab('Site Settings');
                          setIsMobileSidebarOpen(false);
                        }}
                        className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group ${activeTab === 'settings' && activeSettingsTab === 'Site Settings' ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-950'}`}
                      >
                        <div className="flex items-center gap-2">
                          <SettingsIcon size={14} className={activeTab === 'settings' && activeSettingsTab === 'Site Settings' ? 'text-white' : 'text-slate-400 group-hover:text-slate-700'} />
                          <span>Site Settings</span>
                        </div>
                      </button>
                    </div>

                    <div className="flex flex-col gap-1">
                      <button
                        onClick={() => { 
                          setActiveTab('site-styles'); 
                          setIsMobileSidebarOpen(false);
                        }}
                        className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group ${activeTab === 'site-styles' ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-950'}`}
                      >
                        <div className="flex items-center gap-2">
                          <Paintbrush size={14} className={activeTab === 'site-styles' ? 'text-white' : 'text-slate-400 group-hover:text-slate-700'} />
                          <span>Site Styles</span>
                        </div>
                      </button>
                    </div>


                  </div>
               </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col lg:flex-row">

      {/* ── Sidebar (Desktop) ── */}
      <div className="hidden lg:flex w-80 bg-[#FFFEFB] border-r border-[#D6D0C4] min-h-screen sticky top-0 p-10 flex-col justify-between shrink-0">
        <div className="space-y-10">
          <Link 
            to={isSuperAdmin(user?.email, user?.uid) ? "/superadmin" : "/dashboard"} 
            className="inline-flex items-center text-[10px] uppercase tracking-[0.2em] font-bold text-[#524C44]/75 hover:text-[#C55221] transition-colors"
          >
            <ChevronUp className="-rotate-90 w-3 h-3 mr-1" />
            {isSuperAdmin(user?.email, user?.uid) ? "Back to Control Panel" : "Back to Dashboard"}
          </Link>
          <div className="space-y-2">
            <h1 className="font-display-impeccable font-bold text-3xl text-[#1A1715] tracking-tight">
              Management Portal
            </h1>
          </div>

          <div className="flex flex-col gap-2">
            {weddingId !== 'preview-template' && (
              <div className="flex flex-col gap-1">
                <button
                  onClick={() => { 
                    setActiveTab('rsvps'); 
                    setIsSettingsExpanded(false); 
                  }}
                  className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group cursor-pointer ${activeTab === 'rsvps' ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-[#1A1715] hover:bg-[#EFECE5] hover:text-[#C55221]'}`}
                >
                  <div className="flex items-center gap-2">
                    <Users size={14} className={activeTab === 'rsvps' ? 'text-white' : 'text-[#524C44]/75 group-hover:text-[#C55221]'} />
                    <span>Guest List</span>
                  </div>
                </button>
              </div>
            )}

            {weddingId !== 'preview-template' && (
              <div className="flex flex-col gap-1">
                <button
                  onClick={() => { 
                    setActiveTab('seating'); 
                    setIsMobileSidebarOpen(false);
                    setIsSettingsExpanded(false);
                  }}
                  className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group cursor-pointer ${activeTab === 'seating' ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-[#1A1715] hover:bg-[#EFECE5] hover:text-[#C55221]'}`}
                >
                  <div className="flex items-center gap-2">
                    <MapPin size={14} className={activeTab === 'seating' ? 'text-white' : 'text-[#524C44]/75 group-hover:text-[#C55221]'} />
                    <span>Table Seating</span>
                  </div>
                </button>
              </div>
            )}

            {findRegistryBlock() && (
              <div className="flex flex-col gap-1 mt-2">
                <button
                  onClick={() => { 
                    setActiveTab('gift-tracker'); 
                    setIsSettingsExpanded(false);
                  }}
                  className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group cursor-pointer ${activeTab === 'gift-tracker' ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-[#1A1715] hover:bg-[#EFECE5] hover:text-[#C55221]'}`}
                >
                  <div className="flex items-center gap-2">
                    <Gift size={14} className={activeTab === 'gift-tracker' ? 'text-white' : 'text-[#524C44]/75 group-hover:text-[#C55221]'} />
                    <span>Gift Tracker</span>
                  </div>
                </button>
              </div>
            )}

            <div className="pt-4 pb-2">
              <span className="text-[10px] uppercase tracking-[0.25em] font-extrabold text-[#524C44]/75 px-5">Pages</span>
            </div>

            <div className="flex flex-col gap-1">
              <button
                onClick={() => { 
                  setActiveTab('settings'); 
                  setActiveSettingsTab('Site Settings');
                }}
                className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group cursor-pointer ${activeTab === 'settings' && activeSettingsTab === 'Site Settings' ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-[#1A1715] hover:bg-[#EFECE5] hover:text-[#C55221]'}`}
              >
                <div className="flex items-center gap-2">
                  <SettingsIcon size={14} className={activeTab === 'settings' && activeSettingsTab === 'Site Settings' ? 'text-white' : 'text-[#524C44]/75 group-hover:text-[#C55221]'} />
                  <span>Site Settings</span>
                </div>
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <button
                onClick={() => { 
                  setActiveTab('site-styles'); 
                }}
                className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group cursor-pointer ${activeTab === 'site-styles' ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-[#1A1715] hover:bg-[#EFECE5] hover:text-[#C55221]'}`}
              >
                <div className="flex items-center gap-2">
                  <Paintbrush size={14} className={activeTab === 'site-styles' ? 'text-white' : 'text-[#524C44]/75 group-hover:text-[#C55221]'} />
                  <span>Site Styles</span>
                </div>
              </button>
            </div>


            
            {/* Main Navigation Separate Group */}
            <div className="mt-2 flex flex-col gap-1">
              <button 
                onClick={() => {
                  setActiveTab('settings');
                  // If clicking the group, we want to select first relevant child if not already on one
                  const isAlreadyOnNavTab = activeSettingsTab.startsWith('page::');
                  
                  if (!isAlreadyOnNavTab) {
                    const firstPage = (settings.customPages || []).find((p: any) => !p.deletedAt);
                    if (firstPage) {
                      setActiveSettingsTab(`page::${firstPage.id}`);
                    } else {
                      setActiveSettingsTab('Site Settings');
                    }
                  }
                }}
                className={`w-full px-5 py-3.5 text-left text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm transition-all border border-transparent flex items-center justify-between group cursor-pointer ${activeTab === 'settings' && activeSettingsTab.startsWith('page::') ? 'bg-[#C55221] text-white shadow-md shadow-[#C55221]/20' : 'text-[#1A1715] hover:bg-[#EFECE5] hover:text-[#C55221]'}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="truncate">Main Navigation</span>
                  {settings.singlePageMode && (
                    <span
                      title="Single-Page Mode Active"
                      className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[8px] tracking-wider uppercase shrink-0 ${
                        activeTab === 'settings' && activeSettingsTab.startsWith('page::')
                          ? 'bg-white/20 text-white'
                          : 'bg-[#C55221]/10 text-[#C55221]'
                      }`}
                    >
                      1-Page
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isPageLimitReached) {
                        setIsUpgradeModalOpen(true);
                      } else {
                        handleAddNewPage();
                      }
                    }}
                    title={isPageLimitReached ? "Add Page (Reached 7 Pages Limit)" : "Add Page"}
                    className={`p-1 rounded-sm transition-colors ${activeTab === 'settings' && activeSettingsTab.startsWith('page::') ? 'hover:bg-white/20' : 'hover:bg-[#D6D0C4]/60'} cursor-pointer`}
                  >
                    <Plus size={14} className={isPageLimitReached ? (activeTab === 'settings' && activeSettingsTab.startsWith('page::') ? "text-white" : "text-[#C55221]") : ""} />
                  </div>
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsMainNavExpanded(!isMainNavExpanded);
                    }}
                    className={`p-1 rounded-sm transition-colors ${activeTab === 'settings' && activeSettingsTab.startsWith('page::') ? 'hover:bg-white/20' : 'hover:bg-[#D6D0C4]/60'}`}
                  >
                    <ChevronDown size={14} className={`transition-transform duration-300 ${isMainNavExpanded ? 'rotate-180' : ''}`} />
                  </div>
                </div>
              </button>

              <motion.div
                initial={false}
                animate={{ height: isMainNavExpanded ? 'auto' : 0, opacity: isMainNavExpanded ? 1 : 0 }}
                className="overflow-hidden ml-3 pl-3 border-l border-[#D6D0C4]"
              >
                <div className="py-2 flex flex-col gap-1">
                  {/* Draggable Custom Pages */}
                  <DragDropContext onDragEnd={onCustomPageDragEnd}>
                    <Droppable droppableId="customPages">
                      {(provided) => (
                        <div {...provided.droppableProps} ref={provided.innerRef} className="flex flex-col gap-1">
                          {(settings.customPages || []).filter((p: any) => !p.deletedAt).map((page: any, index: number) => {
                            const DraggableAny = Draggable as any;
                            const isActivePage = activeTab === 'settings' && activeSettingsTab === `page::${page.id}`;
                            const isHiddenOrDraft = page.enabled === false || page.showInNav === false;
                            const secCount = Array.isArray(page.customSections) ? page.customSections.length : 0;
                            return (
                              <DraggableAny key={page.id} draggableId={page.id} index={index}>
                                {(provided: any) => (
                                  <div
                                    ref={provided.innerRef}
                                    {...provided.draggableProps}
                                    className={`flex items-center group gap-1 rounded-sm pr-1 transition-colors ${
                                      isActivePage ? 'bg-[#C55221]/10' : 'hover:bg-[#EFECE5]'
                                    }`}
                                  >
                                    <div
                                      {...provided.dragHandleProps}
                                      title="Drag to reorder"
                                      className="shrink-0 pl-1.5 py-2 text-[#524C44]/35 group-hover:text-[#524C44] transition-colors cursor-grab active:cursor-grabbing"
                                    >
                                      <GripVertical size={12} />
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveSettingsTab(`page::${page.id}`);
                                        setActiveTab('settings');
                                      }}
                                      className={`flex-1 min-w-0 py-2 px-1.5 text-left flex items-center gap-1.5 cursor-pointer ${
                                        isActivePage ? 'text-[#C55221]' : isHiddenOrDraft ? 'text-[#524C44]/65' : 'text-[#1A1715]'
                                      }`}
                                    >
                                      {page.isHome && (
                                        <span title="Home page" className="shrink-0 inline-flex">
                                          <Home size={11} className="text-[#C55221]" />
                                        </span>
                                      )}
                                      <span className="font-mono text-[10px] uppercase tracking-[0.14em] font-bold truncate">
                                        {page.title || 'Untitled'}
                                      </span>
                                      {isHiddenOrDraft && (
                                        <span title={page.enabled === false ? 'Draft / Offline' : 'Hidden from menu'} className="shrink-0 inline-flex">
                                          <EyeOff size={10} className="text-[#524C44]/60" />
                                        </span>
                                      )}
                                    </button>
                                    <span className="font-mono text-[9px] text-[#524C44]/60 group-hover:hidden pr-1.5 shrink-0 tabular-nums">
                                      {secCount}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPageToDelete(page);
                                      }}
                                      className="hidden group-hover:flex p-1 text-[#524C44] hover:text-red-600 hover:bg-red-50 rounded-sm transition-colors cursor-pointer shrink-0"
                                      title="Delete Page"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                )}
                              </DraggableAny>
                            );
                          })}
                          {provided.placeholder}
                        </div>
                      )}
                    </Droppable>
                  </DragDropContext>
                </div>
              </motion.div>
            </div>
          </div>

            {/* Deleted Pages Separate Group */}
            {(() => {
              const deletedPages = (settings.customPages || []).filter((p: any) => p.deletedAt);
              if (deletedPages.length === 0) return null;

              return (
                <div className="mt-4 pt-3 border-t border-[#D6D0C4]/60">
                  <div className="flex items-center justify-between px-4 mb-1.5 group">
                    <button
                      type="button"
                      onClick={() => setIsDeletedPagesExpanded(!isDeletedPagesExpanded)}
                      className="flex items-center gap-2 cursor-pointer text-[#524C44] hover:text-[#1A1715] transition-colors"
                    >
                      <Trash2 size={11} />
                      <span className="font-mono text-[10px] uppercase tracking-[0.16em] font-bold">
                        Deleted ({deletedPages.length})
                      </span>
                    </button>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEmptyDeletedPages();
                        }}
                        title="Empty Trash"
                        className="p-1 hover:bg-red-50 rounded-sm text-[#524C44]/70 hover:text-red-600 transition-colors cursor-pointer"
                      >
                        <Trash size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsDeletedPagesExpanded(!isDeletedPagesExpanded);
                        }}
                        className="p-1 hover:bg-[#EFECE5] rounded-sm text-[#524C44]/70 hover:text-[#1A1715] transition-colors cursor-pointer"
                      >
                        {isDeletedPagesExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>

                  <motion.div
                    initial={false}
                    animate={{ height: isDeletedPagesExpanded ? 'auto' : 0, opacity: isDeletedPagesExpanded ? 1 : 0 }}
                    className="overflow-hidden ml-3 pl-3 border-l border-[#D6D0C4]"
                  >
                    <div className="flex flex-col gap-1 py-1">
                      {deletedPages.map((page: any) => (
                        <div key={page.id} className="flex items-center justify-between group px-2 py-1.5 rounded-sm hover:bg-[#EFECE5] transition-colors">
                          <span className="font-mono text-[9px] uppercase tracking-[0.14em] font-bold text-[#524C44]/60 line-through truncate">
                            {page.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRestorePage(page.id)}
                            className="p-1 hover:bg-[#C55221]/10 text-[#C55221] rounded-sm transition-colors cursor-pointer shrink-0 opacity-75 group-hover:opacity-100"
                            title="Restore Page"
                          >
                            <RotateCcw size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                </div>
              );
            })()}
          </div>


            <div className="pt-8 mt-auto border-t border-[#D6D0C4]/60 flex flex-col items-start px-5">
              <div className="flex items-center gap-4 mb-6">
                <div 
                  onClick={() => navigate(isSuperAdmin(user?.email, user?.uid) ? '/superadmin' : '/dashboard')}
                  title={user?.email || 'Account Settings'}
                  className="group cursor-pointer w-10 h-10 rounded-full border border-[#D6D0C4] hover:border-[#C55221] transition-all overflow-hidden bg-[#FFFEFB] shadow-sm flex items-center justify-center shrink-0"
                >
                  {user?.photoURL ? (
                    <img src={user.photoURL} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white font-bold text-base bg-[#C55221] font-serif">
                      {user?.email?.[0].toUpperCase() || 'U'}
                    </div>
                  )}
                </div>

                <a
                  href="https://m.me/977746092094010"
                  target="_blank"
                  rel="noreferrer"
                  title="Contact Support"
                  className="w-10 h-10 rounded-lg border border-[#D6D0C4] hover:border-[#C55221] hover:bg-[#C55221]/5 transition-all flex items-center justify-center text-[#1A1715] hover:text-[#C55221] shadow-sm bg-[#FFFEFB] group shrink-0"
                >
                  <HelpCircle size={18} className="group-hover:scale-110 transition-transform" />
                </a>
              </div>

              <div className="h-2" />
          </div>
        </div>

        <div className="flex-1 p-8 md:p-12 overflow-y-auto min-h-screen bg-[#F8F6F1]">
          {successToastMessage && (
            <div className="max-w-6xl mx-auto mb-6">
              <div className="bg-emerald-50 border border-emerald-200/75 text-emerald-800 p-4 rounded-sm flex items-center justify-between shadow-xs animate-fade-in">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span className="text-sm font-medium">{successToastMessage}</span>
                </div>
                <button onClick={() => setSuccessToastMessage(null)} className="text-emerald-500 hover:text-emerald-700 p-1">
                  <X size={16} />
                </button>
              </div>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="max-w-6xl mx-auto"
            >
              {activeTab === 'site-styles' ? (
                <div className="bg-[#FFFEFB] p-5 md:p-8 shadow-2xs border border-[#D6D0C4] rounded-lg">
                  <SiteStylesEditor
                    settings={settings}
                    setSettings={setSettings}
                    isFreeAccount={isFreeAccount}
                    onUpgradeClick={() => setIsUpgradeModalOpen(true)}
                    onSave={(next) => saveSettingsFast(next)}
                    isSaving={savingSettings}
                  />
                </div>
          ) : activeTab === 'gift-tracker' ? (
            <div className="bg-[#FFFEFB] p-8 md:p-12 shadow-2xs border border-[#D6D0C4] rounded-sm">
              <div className="w-auto space-y-12">
                <div className="pb-8 border-b border-[#D6D0C4]/60">
                  <h2 className="font-display-impeccable font-bold text-3xl text-[#1A1715] flex items-center gap-3">
                    <Gift className="text-[#C55221]" size={28} />
                    Couple's Gift Tracker & Purchases
                  </h2>
                  <p className="text-[#524C44] mt-2">View and manage physical gift claims and purchases from your wedding guests.</p>
                </div>
                {(() => {
                  const registryBlock = findRegistryBlock();
                  if (!registryBlock) {
                    return (
                      <div className="p-8 text-center bg-[#F8F6F1] border border-dashed border-[#D6D0C4] rounded-sm">
                        <p className="text-sm text-[#524C44] italic">Please add a Physical Gift Registry block to one of your pages to start tracking guest purchases.</p>
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-6">
                      <GiftClaimManager weddingId={weddingId || 'main'} blockItems={registryBlock.items || []} />
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : activeTab === 'rsvps' ? (
            <div className="space-y-12">
              {isLimitReached && (
                <motion.div 
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-[#C55221]/5 border border-[#C55221]/25 rounded-sm p-4 text-[#1A1715] text-sm flex items-center justify-between shadow-2xs"
                >
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-5 h-5 text-[#C55221] shrink-0" />
                    <span>
                      You have reached your guest limit for your current plan.{" "}
                      <button 
                        onClick={() => {
                          setIsPurchaseLimitModalOpen(true);
                        }} 
                        className="font-bold underline text-[#C55221] hover:text-[#1A1715] transition-colors cursor-pointer inline border-none bg-transparent p-0"
                      >
                        Click here
                      </button>{" "}
                      to increase your guest limit.
                    </span>
                  </div>
                </motion.div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6">
                {(() => {
                  const total = rsvps.filter(r => !r.isPlusOne || r.approved).length;
                  const attending = rsvps.filter((r) => r.attendance === 'yes').length;
                  const declined = rsvps.filter((r) => r.attendance === 'no').length;
                  const pending = rsvps.filter((r) => r.attendance === 'N/A').length;
                  return (
                    <>
                      <StatCard icon={<Users className="w-5 h-5" />} label="Total Guests" value={total} colorScheme="blue" />
                      <StatCard icon={<CheckCircle2 className="w-5 h-5" />} label="Attending" value={attending} percentage={total > 0 ? Math.round((attending / total) * 100) : 0} colorScheme="emerald" />
                      <StatCard icon={<XCircle className="w-5 h-5" />} label="Declined" value={declined} percentage={total > 0 ? Math.round((declined / total) * 100) : 0} colorScheme="rose" />
                      <StatCard icon={<HelpCircle className="w-5 h-5" />} label="No Response" value={pending} percentage={total > 0 ? Math.round((pending / total) * 100) : 0} colorScheme="slate" />
                    </>
                  );
                })()}
              </div>

              <div className="bg-[#FFFEFB] border border-[#D6D0C4] shadow-2xs rounded-sm overflow-hidden">
                  {/* HEADER & CONTROL ACTIONS */}
                  <div className="p-6 border-b border-[#D6D0C4]/60 flex items-center justify-between flex-wrap gap-4">
                    <div className="flex items-center gap-3">
                      <h2 className="font-display-impeccable font-bold text-xl text-[#1A1715] tracking-tight">Guest List</h2>
                      {(deletingIds.length > 0 || savingSettings) && (
                        <div className="flex items-center gap-1.5 text-xs text-[#524C44] font-sans font-medium">
                          <Loader2 className="animate-spin w-3.5 h-3.5 text-[#C55221]" />
                          <span>Processing...</span>
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      <Button onClick={downloadImportTemplate} variant="outline" className="text-[10px] uppercase tracking-widest font-bold border-[#D6D0C4] text-[#1A1715] hover:border-[#C55221] hover:text-[#C55221]">Download Template</Button>
                      <Button 
                        onClick={() => {
                          if (isLimitReached) {
                            setIsPurchaseLimitModalOpen(true);
                          } else {
                            guestListFileInputRef.current?.click();
                          }
                        }} 
                        variant="outline" 
                        className="text-[10px] uppercase tracking-widest font-bold border-[#D6D0C4] text-[#1A1715] hover:border-[#C55221] hover:text-[#C55221]"
                      >
                        Import Guests
                      </Button>
                      <input type="file" ref={guestListFileInputRef} onChange={(e) => { if (e.target.files?.[0]) importGuestList(e.target.files[0]); e.target.value = ''; }} className="hidden" />
                      <Button onClick={exportRSVPs} variant="outline" className="text-[10px] uppercase tracking-widest font-bold border-[#D6D0C4] text-[#1A1715] hover:border-[#C55221] hover:text-[#C55221]">Export RSVPs</Button>
                    </div>
                  </div>

                  {/* HIGH-FIDELITY SEARCH BAR & PILL TABS SWITCHER */}
                  <div className="flex flex-col md:flex-row items-center justify-between gap-4 p-6 bg-[#FFFEFB] border-b border-[#D6D0C4]/60">
                    <div className="relative flex-1 w-full">
                      <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-[#524C44]/75 w-4 h-4" />
                      <input 
                        type="text" 
                        placeholder="SEARCH REGISTRY..." 
                        className="w-full pl-11 pr-4 py-3 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-xs font-semibold tracking-wider text-[#1A1715] placeholder-neutral-400 focus:bg-[#FFFEFB] focus:border-[#C55221] transition-all outline-none"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                    
                    <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0 w-full md:w-auto">
                      <div className="bg-[#EFECE5] p-1 rounded-full flex gap-1 items-center border border-[#D6D0C4] w-full sm:w-auto justify-center">
                        {([
                          { key: 'all', label: 'All' },
                          { key: 'yes', label: 'Present' },
                          { key: 'N/A', label: 'Pending' },
                        ] as const).map((item) => (
                          <button 
                            key={item.key} 
                            onClick={() => setFilterStatus(item.key)} 
                            className={`px-6 py-2 text-[10px] uppercase tracking-widest font-bold rounded-full transition-all cursor-pointer ${
                              filterStatus === item.key 
                                ? 'bg-[#C55221] text-white shadow-xs' 
                                : 'text-[#1A1715] hover:text-[#C55221]'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                      
                      <Button 
                        onClick={() => setIsAddGuestModalOpen(true)} 
                        className="bg-[#C55221] text-white hover:bg-[#9F3E16] px-6 py-2.5 rounded-sm text-[10px] font-bold uppercase tracking-widest transition-all h-[42px] flex items-center justify-center gap-2 shadow-sm w-full sm:w-auto cursor-pointer"
                      >
                        <Plus size={14} />
                        Add Guest
                      </Button>
                    </div>
                  </div>

                  <div className="overflow-x-auto max-h-[600px] overflow-y-auto guest-list-scroll-container border-b border-[#D6D0C4]/60">
                    {/* DESKTOP TABLE */}
                    <table className="w-full text-left relative hidden lg:table">
                      <thead className="sticky top-0 bg-[#F8F6F1] border-b border-[#D6D0C4] z-10">
                        <tr className="text-[#524C44] uppercase tracking-widest text-[9px] font-bold">
                          <th className="p-3 px-4 w-12 text-center select-none">
                            <input 
                              type="checkbox"
                              className="accent-[#C55221] rounded-sm cursor-pointer"
                              checked={filteredRsvps.length > 0 && selectedGuests.length === filteredRsvps.length}
                              onChange={(e) => setSelectedGuests(e.target.checked ? filteredRsvps.map(r => r.id) : [])}
                            />
                          </th>
                          <th 
                            onClick={() => {
                              if (sortField === 'name') {
                                setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
                              } else {
                                setSortField('name');
                                setSortDirection('asc');
                              }
                            }}
                            className="p-3 px-4 cursor-pointer hover:bg-[#EFECE5] hover:text-neutral-900 transition-all select-none group"
                          >
                            <div className="flex items-center gap-1.5">
                              <span>Name</span>
                              <span className="shrink-0">
                                {sortField === 'name' ? (
                                  sortDirection === 'asc' ? <ArrowUp size={11} className="text-[#C55221]" /> : <ArrowDown size={11} className="text-[#C55221]" />
                                ) : (
                                  <ChevronUp size={11} className="text-neutral-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                                )}
                              </span>
                            </div>
                          </th>

                          <th 
                            onClick={() => {
                              if (sortField === 'tableNo') {
                                setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
                              } else {
                                setSortField('tableNo');
                                setSortDirection('asc');
                              }
                            }}
                            className="p-3 px-4 min-w-[165px] cursor-pointer hover:bg-[#EFECE5] hover:text-neutral-900 transition-all select-none group"
                          >
                            <div className="flex items-center gap-1.5">
                              <span>Table Seating</span>
                              <span className="shrink-0">
                                {sortField === 'tableNo' ? (
                                  sortDirection === 'asc' ? <ArrowUp size={11} className="text-[#C55221]" /> : <ArrowDown size={11} className="text-[#C55221]" />
                                ) : (
                                  <ChevronUp size={11} className="text-neutral-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                                )}
                              </span>
                            </div>
                          </th>
                          <th className="p-3 px-4 min-w-[130px]">Seat Status</th>

                          <th 
                            onClick={() => {
                              if (sortField === 'attendance') {
                                setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
                              } else {
                                setSortField('attendance');
                                setSortDirection('asc');
                              }
                            }}
                            className="p-3 px-4 cursor-pointer hover:bg-[#EFECE5] hover:text-neutral-900 transition-all select-none group"
                          >
                            <div className="flex items-center gap-1.5">
                              <span>RSVP Status</span>
                              <span className="shrink-0">
                                {sortField === 'attendance' ? (
                                  sortDirection === 'asc' ? <ArrowUp size={11} className="text-[#C55221]" /> : <ArrowDown size={11} className="text-[#C55221]" />
                                ) : (
                                  <ChevronUp size={11} className="text-neutral-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                                )}
                              </span>
                            </div>
                          </th>
                          <th className="p-3 px-4 text-right select-none w-[120px]">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {flattenedGuestList.map((rsvp: any, idx: number) => {
                          const splitName = (() => {
                            const nameStr = rsvp.name || '';
                            const parts = nameStr.split(',');
                            if (parts.length >= 2) {
                              return {
                                lastName: parts[0].trim(),
                                firstName: parts.slice(1).join(',').trim()
                              };
                            }
                            const words = nameStr.trim().split(/\s+/);
                            if (words.length >= 2) {
                              return {
                                lastName: words.slice(1).join(' ').trim(),
                                firstName: words[0].trim()
                              };
                            }
                            return {
                              lastName: nameStr,
                              firstName: ''
                            };
                          })();

                          const hasGroup = rsvp.group && rsvp.group.trim() !== "";
                          const groupColors = getGroupColors(rsvp.group);
                          const isHoveredGroup = hasGroup && rsvp.group === hoveredGroupName;
                          
                          const prevRsvp = idx > 0 ? flattenedGuestList[idx - 1] : null;
                          const nextRsvp = idx < flattenedGuestList.length - 1 ? flattenedGuestList[idx + 1] : null;

                          const isSameGroupAsPrev = hasGroup && prevRsvp && prevRsvp.group === rsvp.group;
                          const isSameGroupAsNext = hasGroup && nextRsvp && nextRsvp.group === rsvp.group;

                          return (
                            <tr 
                              key={rsvp.id} 
                              onMouseEnter={() => hasGroup && setHoveredGroupName(rsvp.group)}
                              onMouseLeave={() => setHoveredGroupName(null)}
                              className={`transition-all duration-150 ${
                                isHoveredGroup 
                                  ? 'bg-slate-100/90 shadow-xs' 
                                  : hasGroup 
                                  ? `${groupColors.bg} hover:bg-slate-100/60` 
                                  : 'hover:bg-slate-50/50'
                              } ${isSameGroupAsPrev ? 'border-t-0' : 'border-t border-slate-200/50'} border-b border-slate-200/50`}
                              style={hasGroup ? { borderLeft: `4px solid ${groupColors.rawHex}` } : {}}
                            >
                              {/* 1. CHECKBOX */}
                              <td className="p-3 px-4 text-center">
                                <input 
                                  type="checkbox"
                                  className="accent-[#C55221] rounded-sm cursor-pointer"
                                  checked={selectedGuests.includes(rsvp.id)}
                                  onChange={(e) => setSelectedGuests(prev => e.target.checked ? [...prev, rsvp.id] : prev.filter(id => id !== rsvp.id))}
                                />
                              </td>
                              
                              {/* 2. AVATAR + NAME */}
                              <td className="p-3 px-4 font-medium text-slate-900 whitespace-nowrap relative">
                                {editingGuestId === rsvp.id ? (
                                  <div className="flex flex-col gap-2">
                                    {/* Name inputs in a single pill */}
                                    <div className="inline-flex items-center gap-1 bg-[#FFFEFB] border border-slate-200 shadow-sm rounded-full px-4 py-1.5 w-fit">
                                      <input 
                                        value={splitName.lastName} 
                                        placeholder="LAST NAME"
                                        onChange={(e) => {
                                          const val = e.target.value.toUpperCase();
                                          const updatedRsvps = rsvps.map(r => r.id === rsvp.id ? {...r, name: splitName.firstName ? `${val}, ${splitName.firstName}` : val} : r);
                                          setRsvps(updatedRsvps);
                                        }}
                                        className="bg-transparent border-none text-[11px] font-bold text-slate-900 tracking-wide uppercase text-center focus:outline-none w-24 placeholder:text-slate-300 placeholder:font-semibold"
                                      />
                                      <span className="text-slate-300 font-bold font-mono text-xs">,</span>
                                      <input 
                                        value={splitName.firstName} 
                                        placeholder="FIRST NAME"
                                        onChange={(e) => {
                                          const val = e.target.value.toUpperCase();
                                          const updatedRsvps = rsvps.map(r => r.id === rsvp.id ? {...r, name: val ? `${splitName.lastName}, ${val}` : splitName.lastName} : r);
                                          setRsvps(updatedRsvps);
                                        }}
                                        className="bg-transparent border-none text-[11px] font-bold text-slate-900 tracking-wide uppercase text-center focus:outline-none w-24 placeholder:text-slate-300 placeholder:font-semibold"
                                      />
                                    </div>
                                    {/* Companion input under Name Pill */}
                                    <input 
                                      value={
                                        rsvp.companionsList && rsvp.companionsList.length > 0 
                                          ? rsvp.companionsList.map((c: any) => c.name).join(', ') 
                                          : ''
                                      } 
                                      placeholder="COMPANION (USE (,) TO SEPARATE)"
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const companionNames = val.split(',').map((name: string) => name.trim()).filter(Boolean);
                                        const updatedCompanions = companionNames.map((name, idx) => {
                                          const existingComp = rsvp.companionsList?.[idx];
                                          return {
                                            id: existingComp?.id || `temp-comp-${idx}-${Date.now()}`,
                                            name: name,
                                            isPlusOne: true,
                                            approved: existingComp?.approved !== undefined ? existingComp.approved : true,
                                            attendance: existingComp?.attendance || 'N/A'
                                          };
                                        });
                                        const updatedRsvps = rsvps.map(r => r.id === rsvp.id ? { ...r, companionsList: updatedCompanions } : r);
                                        setRsvps(updatedRsvps);
                                      }}
                                      className="bg-[#FFFEFB] border border-slate-200 shadow-sm rounded-full px-4 py-1.5 text-[10px] font-bold text-slate-800 placeholder:text-slate-400 focus:border-slate-300 outline-none w-full max-w-[280px] uppercase tracking-wider"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setRsvps(prev => prev.map(r => r.id === rsvp.id ? { ...r, isVip: !r.isVip } : r))}
                                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border transition-colors cursor-pointer w-fit ${
                                        rsvp.isVip
                                          ? 'bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100'
                                          : 'bg-[#FFFEFB] text-slate-500 border-slate-200 hover:bg-slate-50 hover:text-slate-700'
                                      }`}
                                    >
                                      <Crown size={12} className={rsvp.isVip ? 'text-amber-500 fill-amber-400/25' : 'text-slate-400'} />
                                      <span>{rsvp.isVip ? 'VIP Guest' : 'Tag as VIP'}</span>
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-3">
                                    {/* Avatar */}
                                    <div className="relative inline-flex items-center justify-center shrink-0 w-8 h-8">
                                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold select-none ${getAvatarBg(rsvp.name)}`}>
                                        {getInitials(rsvp.name)}
                                      </div>
                                      {hasGroup && (
                                        <span 
                                          className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-white shadow-sm transition-all"
                                          style={{ backgroundColor: groupColors.rawHex }}
                                          title={`Group: ${rsvp.group}`}
                                        />
                                      )}
                                    </div>
                                    
                                    {/* Name Text */}
                                    <div className="flex-1 min-w-0">
                                      <div className="flex flex-col">
                                        <div className="flex items-center gap-1.5 flex-nowrap overflow-visible relative">
                                          <span className="text-slate-900 font-bold text-[10px] tracking-tight uppercase whitespace-nowrap truncate max-w-[120px]" title={rsvp.name}>
                                            {splitName.firstName 
                                              ? `${splitName.lastName}, ${splitName.firstName}` 
                                              : splitName.lastName}
                                          </span>
                                          {rsvp.isVip && (
                                            <span
                                              className="inline-flex items-center text-amber-500 shrink-0"
                                              title="VIP Guest"
                                            >
                                              <Crown size={13} className="fill-amber-400/25" />
                                            </span>
                                          )}
                                        {rsvp.companionsList && rsvp.companionsList.length > 0 && (
                                          <div className="relative group inline-block shrink-0">
                                            <span className="text-sky-500 text-[10px] hover:scale-110 transition-transform cursor-pointer">
                                              👥
                                            </span>
                                            {/* Contiguous interactive tooltip wrapper */}
                                            <div className="absolute bottom-[100%] left-1/2 -translate-x-1/2 pb-2 w-64 invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-all duration-200 z-50">
                                              <div className="bg-slate-950/95 backdrop-blur-md border border-slate-800 text-white text-[10px] rounded-sm p-3 shadow-2xl font-sans normal-case pointer-events-auto">
                                                <div className="font-bold border-b border-slate-800/80 pb-1.5 mb-2 uppercase tracking-wider text-[9px] text-slate-400">
                                                  Companions / Plus Ones
                                                </div>
                                                <div className="space-y-2">
                                                  {rsvp.companionsList.map((comp: any) => (
                                                    <div key={comp.id} className="flex items-center justify-between gap-3 border-b border-slate-900 last:border-0 pb-1.5 last:pb-0">
                                                      <span className="font-semibold text-slate-200 truncate max-w-[110px]">{comp.name}</span>
                                                      <div className="flex items-center gap-1.5 shrink-0">
                                                        <span className={`text-[8px] px-1.5 py-0.5 rounded-md uppercase font-extrabold tracking-wider ${
                                                          comp.attendance === 'yes' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : comp.attendance === 'no' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'bg-slate-800 text-slate-400'
                                                        }`}>
                                                          {comp.attendance === 'yes' ? 'Attending' : comp.attendance === 'no' ? 'Declined' : 'No Response'}
                                                        </span>
                                                        <button 
                                                          onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleToggleApproved(comp.id, comp.approved);
                                                          }}
                                                          className={`px-1.5 py-0.5 text-[8px] font-bold uppercase rounded-md border transition-all cursor-pointer ${
                                                            comp.approved === true 
                                                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20' 
                                                              : comp.approved === false 
                                                              ? 'bg-rose-500/10 text-rose-400 border-rose-500/20 hover:bg-rose-500/20' 
                                                              : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700/80'
                                                          }`}
                                                          title="Click to toggle approval status"
                                                        >
                                                          {comp.approved === true ? 'Approved' : comp.approved === false ? 'Declined' : 'Pending'}
                                                        </button>
                                                      </div>
                                                    </div>
                                                  ))}
                                                </div>
                                                <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-1 border-4 border-transparent border-t-slate-950/95"></div>
                                              </div>
                                            </div>
                                          </div>
                                        )}
                                        </div>

                                      </div>
                                    </div>
                                  </div>
                                )}
                              </td>
                              

                               {/* 4. TABLE SEATING */}
                              <td className="p-3 px-4 relative">
                                {(() => {
                                  const rawAssigned = rsvp.tableNo || rsvp.placement || '';
                                  const assignedKey = normalizeTableKey(rawAssigned, rsvp.isVip);
                                  const assignedStats = assignedKey ? tableSeatStats[assignedKey] : null;
                                  const isVipAssigned = assignedKey ? (assignedKey.startsWith('vip_') || Boolean(assignedStats?.isVip)) : false;
                                  const isDeclined = rsvp.attendance === 'no';
                                  const isMenuOpen = openTableMenu?.guestId === rsvp.id;

                                  return (
                                    <div className="relative inline-block">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          if (isMenuOpen) {
                                            setOpenTableMenu(null);
                                            return;
                                          }
                                          const rect = e.currentTarget.getBoundingClientRect();
                                          const spaceBelow = window.innerHeight - rect.bottom;
                                          const openUpward = spaceBelow < 260 && rect.top > 260;
                                          setOpenTableMenu({
                                            guestId: rsvp.id,
                                            top: openUpward ? rect.top - 6 : rect.bottom + 6,
                                            left: Math.max(12, Math.min(rect.left, window.innerWidth - 268)),
                                            openUpward,
                                          });
                                        }}
                                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold tracking-wider border transition-colors cursor-pointer whitespace-nowrap ${
                                          assignedKey
                                            ? isVipAssigned
                                              ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100/80'
                                              : 'bg-[#F8F6F1] text-[#1A1715] border-[#D6D0C4] hover:bg-[#EFECE5] hover:border-[#C55221]/50'
                                            : isDeclined
                                            ? 'bg-transparent text-[#524C44]/50 border-transparent hover:border-[#D6D0C4] hover:text-[#524C44]'
                                            : 'bg-[#FFFEFB] text-[#524C44] border-dashed border-[#D6D0C4] hover:border-[#C55221] hover:text-[#C55221]'
                                        }`}
                                        title={assignedKey ? `${formatTableLabel(assignedKey)} (${assignedStats ? `${assignedStats.seated}/${assignedStats.capacity} seats` : 'Assigned'})` : 'Assign guest to a table'}
                                      >
                                        {assignedKey ? (
                                          <>
                                            {isVipAssigned ? (
                                              <Crown size={11} className="text-amber-600 shrink-0" />
                                            ) : (
                                              <MapPin size={11} className="text-[#C55221] shrink-0" />
                                            )}
                                            <span className="uppercase">{formatTableLabel(assignedKey)}</span>
                                            {assignedStats && (
                                              <span className="font-mono text-[9px] opacity-75 tabular-nums">
                                                ({assignedStats.seated}/{assignedStats.capacity})
                                              </span>
                                            )}
                                          </>
                                        ) : isDeclined ? (
                                          <span className="font-mono text-[10px]">—</span>
                                        ) : (
                                          <>
                                            <Plus size={10} className="shrink-0" />
                                            <span className="uppercase">Assign Table</span>
                                          </>
                                        )}
                                        <ChevronDown size={11} className={`opacity-60 shrink-0 transition-transform ${isMenuOpen ? 'rotate-180' : ''}`} />
                                      </button>

                                      {isMenuOpen && openTableMenu && (
                                        <>
                                          <div
                                            className="fixed inset-0 z-[115] bg-transparent"
                                            onClick={() => setOpenTableMenu(null)}
                                          />
                                          <div
                                            style={
                                              openTableMenu.openUpward
                                                ? { bottom: window.innerHeight - openTableMenu.top, left: openTableMenu.left }
                                                : { top: openTableMenu.top, left: openTableMenu.left }
                                            }
                                            className="fixed w-64 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm shadow-xl py-1.5 z-[120] max-h-64 overflow-y-auto"
                                          >
                                            <div className="px-3 py-1.5 border-b border-[#D6D0C4]/60 flex items-center justify-between">
                                              <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#524C44]">
                                                Select Table
                                              </span>
                                              {assignedKey && (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    if (editingGuestId === rsvp.id) {
                                                      setRsvps(prev => prev.map(r => r.id === rsvp.id ? { ...r, tableNo: '', placement: '' } : r));
                                                      setOpenTableMenu(null);
                                                    } else {
                                                      handleAssignTableInline(rsvp.id, '');
                                                    }
                                                  }}
                                                  className="font-mono text-[9px] font-bold uppercase text-[#C55221] hover:underline border-none bg-transparent cursor-pointer"
                                                >
                                                  Unassign
                                                </button>
                                              )}
                                            </div>

                                            {availableTables.length === 0 ? (
                                              <div className="px-3 py-3 text-[11px] text-[#524C44] italic">
                                                No tables configured yet. Add tables in Table Seating.
                                              </div>
                                            ) : (
                                              availableTables.map((tKey) => {
                                                const stats = tableSeatStats[tKey];
                                                const isCurrent = assignedKey === tKey;
                                                const isFullForGuest = Boolean(stats && stats.isFull && !isCurrent);
                                                const isVipOption = tKey.startsWith('vip_') || Boolean(stats?.isVip);

                                                return (
                                                  <button
                                                    key={tKey}
                                                    type="button"
                                                    disabled={isFullForGuest}
                                                    onClick={() => {
                                                      if (editingGuestId === rsvp.id) {
                                                        setRsvps(prev => prev.map(r => r.id === rsvp.id ? {
                                                          ...r,
                                                          tableNo: tKey,
                                                          placement: tKey,
                                                          ...(tKey.startsWith('vip_') ? { isVip: true } : {})
                                                        } : r));
                                                        setOpenTableMenu(null);
                                                      } else {
                                                        handleAssignTableInline(rsvp.id, tKey);
                                                      }
                                                    }}
                                                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 border-none transition-colors ${
                                                      isFullForGuest
                                                        ? 'bg-transparent text-[#524C44]/45 cursor-not-allowed'
                                                        : isCurrent
                                                        ? 'bg-[#C55221]/10 text-[#C55221] font-bold cursor-pointer'
                                                        : 'bg-transparent text-[#1A1715] hover:bg-[#F8F6F1] cursor-pointer'
                                                    }`}
                                                  >
                                                    <span className="flex items-center gap-2 min-w-0">
                                                      {isVipOption ? (
                                                        <Crown size={12} className={isFullForGuest ? 'text-amber-600/40 shrink-0' : 'text-amber-600 shrink-0'} />
                                                      ) : (
                                                        <MapPin size={12} className={isFullForGuest ? 'text-[#524C44]/40 shrink-0' : 'text-[#C55221] shrink-0'} />
                                                      )}
                                                      <span className="truncate font-semibold">{formatTableLabel(tKey)}</span>
                                                      {isCurrent && <Check size={12} className="text-[#C55221] shrink-0" />}
                                                    </span>
                                                    <span className={`font-mono text-[10px] tabular-nums shrink-0 ${
                                                      isFullForGuest
                                                        ? 'text-red-600 font-bold uppercase'
                                                        : 'text-[#524C44]'
                                                    }`}>
                                                      {stats ? (isFullForGuest ? `Full (${stats.seated}/${stats.capacity})` : `${stats.seated}/${stats.capacity}`) : ''}
                                                    </span>
                                                  </button>
                                                );
                                              })
                                            )}
                                          </div>
                                        </>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>

                              {/* 5. SEAT FINDER CHECK-IN STATUS */}
                              <td className="p-3 px-4">
                                {(() => {
                                  const isPresent = typeof rsvp.isCheckIn === 'boolean' ? rsvp.isCheckIn : rsvp.eventStatus === 'Present';
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleEventStatus(rsvp.id, isPresent ? 'Present' : 'Pending')}
                                      title={isPresent ? 'Seat Status: Present — click to mark Pending' : 'Seat Status: Pending — click to mark Present'}
                                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[9px] font-bold uppercase tracking-wider border transition-colors cursor-pointer ${
                                        isPresent
                                          ? 'border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                                          : 'border-neutral-300 text-[#1A1715] bg-[#F8F6F1] hover:bg-[#EFECE5]'
                                      }`}
                                    >
                                      {isPresent ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                                      <span>{isPresent ? 'Present' : 'Pending'}</span>
                                    </button>
                                  );
                                })()}
                              </td>
                              {/* 7. RSVP STATUS */}
                              <td className="p-3 px-4">
                                <button
                                  onClick={() => handleToggleAttendance(rsvp.id, (rsvp.attendance || 'N/A') as 'yes' | 'no' | 'N/A')}
                                  className={`rounded-full px-3 py-0.5 text-[9px] font-bold uppercase tracking-wider border transition-colors cursor-pointer ${
                                    rsvp.attendance === 'yes' 
                                      ? 'border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100' 
                                      : rsvp.attendance === 'no' 
                                      ? 'border-[#C55221]/40 text-[#C55221] bg-[#C55221]/10 hover:bg-[#C55221]/15' 
                                      : 'border-neutral-300 text-[#1A1715] bg-[#F8F6F1] hover:bg-[#EFECE5]'
                                  }`}
                                >
                                  {rsvp.attendance === 'yes' ? 'YES' : rsvp.attendance === 'no' ? 'NO' : 'PENDING'}
                                </button>
                              </td>
                              
                              {/* 8. ACTION */}
                              <td className="p-3 px-4 text-right">
                                {confirmDeleteId === rsvp.id ? (
                                  <div className="flex items-center justify-end gap-1.5">
                                    <span className="text-[9px] text-[#C55221] font-bold uppercase tracking-wider">Delete?</span>
                                    <button onClick={() => handleDeleteRSVP(rsvp.id)} className="px-2 py-0.5 bg-[#C55221] text-white text-[9px] font-bold rounded hover:bg-[#9F3E16] cursor-pointer">Yes</button>
                                    <button onClick={() => setConfirmDeleteId(null)} className="px-2 py-0.5 bg-neutral-200 text-[#1A1715] text-[9px] font-bold rounded hover:bg-neutral-300 cursor-pointer">No</button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-end gap-1.5">
                                    {editingGuestId === rsvp.id ? (
                                      <div className="flex items-center justify-end gap-2 pl-2 border-l border-[#D6D0C4]">
                                        <button 
                                          onClick={() => handleSaveInlineEdit(rsvp)} 
                                          className="p-2 text-emerald-700 hover:text-emerald-800 bg-[#FFFEFB] border border-[#D6D0C4] hover:border-emerald-300 rounded-full hover:bg-emerald-50 transition-all shadow-sm flex items-center justify-center cursor-pointer"
                                          title="Save Changes"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                        </button>
                                        <button 
                                          onClick={() => setEditingGuestId(null)} 
                                          className="p-2 text-[#524C44] hover:text-[#C55221] bg-[#FFFEFB] border border-[#D6D0C4] hover:border-[#C55221]/40 rounded-full hover:bg-[#C55221]/10 transition-all shadow-sm flex items-center justify-center cursor-pointer"
                                          title="Cancel Editing"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ) : (
                                      <>
                                        <button 
                                          onClick={() => setEditingGuestId(rsvp.id)} 
                                          className="p-1.5 text-[#524C44]/75 hover:text-[#1A1715] transition-colors rounded-full hover:bg-[#EFECE5] cursor-pointer"
                                          title="Edit Guest"
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </button>
                                        <button 
                                          onClick={() => setConfirmDeleteId(rsvp.id)} 
                                          className="p-1.5 text-[#524C44]/75 hover:text-[#C55221] transition-colors rounded-full hover:bg-[#C55221]/10 cursor-pointer"
                                          title="Delete Guest"
                                        >
                                          <Trash className="w-3.5 h-3.5" />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    {/* MOBILE/TABLET CARDS */}
                    <div className="lg:hidden divide-y divide-slate-100 bg-[#FFFEFB]">
                      {flattenedGuestList.map((rsvp: any, idx: number) => {
                        const hasGroup = rsvp.group && rsvp.group.trim() !== "";
                        const groupColors = getGroupColors(rsvp.group);
                        const isHoveredGroup = hasGroup && rsvp.group === hoveredGroupName;
                        
                        const prevRsvp = idx > 0 ? flattenedGuestList[idx - 1] : null;
                        const nextRsvp = idx < flattenedGuestList.length - 1 ? flattenedGuestList[idx + 1] : null;

                        const isSameGroupAsPrev = hasGroup && prevRsvp && prevRsvp.group === rsvp.group;
                        const isSameGroupAsNext = hasGroup && nextRsvp && nextRsvp.group === rsvp.group;

                        return (
                          <div 
                            key={rsvp.id} 
                            className={`p-5 space-y-4 rounded-sm border transition-all ${
                              hasGroup 
                                ? `${groupColors.bg} ${groupColors.border}` 
                                : 'bg-[#FFFEFB] border-slate-100/80 shadow-xs'
                            }`}
                            style={hasGroup ? { borderLeft: `4px solid ${groupColors.rawHex}` } : {}}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-3">
                                <input 
                                  type="checkbox"
                                  className="mt-1 accent-slate-900 rounded-sm cursor-pointer"
                                  checked={selectedGuests.includes(rsvp.id)}
                                  onChange={(e) => setSelectedGuests(prev => e.target.checked ? [...prev, rsvp.id] : prev.filter(id => id !== rsvp.id))}
                                />
                                <div className="flex items-start gap-4">
                                  <div className="relative inline-flex items-center justify-center shrink-0 w-11 h-11">
                                    <div className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-xs ${getAvatarBg(rsvp.name)}`}>
                                      {getInitials(rsvp.name)}
                                    </div>
                                    {hasGroup && (
                                      <span 
                                        className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-white shadow-sm"
                                        style={{ backgroundColor: groupColors.rawHex }}
                                        title={`Group: ${rsvp.group}`}
                                      />
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    {editingGuestId === rsvp.id ? (
                                      <div className="flex flex-col gap-2">
                                        <input 
                                          value={rsvp.name} 
                                          onChange={(e) => {
                                            const updatedRsvps = rsvps.map(r => r.id === rsvp.id ? {...r, name: e.target.value} : r);
                                            setRsvps(updatedRsvps);
                                          }}
                                          className="bg-[#FFFEFB] border border-slate-200 rounded px-2 py-1 font-bold text-slate-900 text-sm focus:border-slate-850 outline-none w-full"
                                          autoFocus
                                        />
                                        <button
                                          type="button"
                                          onClick={() => setRsvps(prev => prev.map(r => r.id === rsvp.id ? { ...r, isVip: !r.isVip } : r))}
                                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border transition-colors cursor-pointer w-fit ${
                                            rsvp.isVip
                                              ? 'bg-amber-50 text-amber-700 border-amber-300'
                                              : 'bg-[#FFFEFB] text-slate-500 border-slate-200'
                                          }`}
                                        >
                                          <Crown size={12} className={rsvp.isVip ? 'text-amber-500 fill-amber-400/25' : 'text-slate-400'} />
                                          <span>{rsvp.isVip ? 'VIP Guest' : 'Tag as VIP'}</span>
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="flex flex-col gap-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="text-sm text-slate-900 font-bold uppercase">
                                            {(() => {
                                              const nameStr = rsvp.name || '';
                                              const parts = nameStr.split(',');
                                              if (parts.length >= 2) {
                                                return `${parts[0].trim()}, ${parts.slice(1).join(',').trim()}`;
                                              }
                                              const words = nameStr.trim().split(/\s+/);
                                              if (words.length >= 2) {
                                                return `${words.slice(1).join(' ').trim()}, ${words[0].trim()}`;
                                              }
                                              return nameStr;
                                            })()}
                                          </span>
                                          {rsvp.isVip && (
                                            <span className="inline-flex items-center text-amber-500 shrink-0" title="VIP Guest">
                                              <Crown size={14} className="fill-amber-400/25" />
                                            </span>
                                          )}
                                          {rsvp.companionsList && rsvp.companionsList.length > 0 && (
                                            <span className="text-sky-500 text-xs">👥</span>
                                          )}
                                        </div>
                                        {hasGroup && (
                                          <div 
                                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[9px] font-bold tracking-wide w-fit mt-0.5"
                                            style={{ 
                                              backgroundColor: groupColors.bg, 
                                              borderColor: groupColors.border,
                                              color: groupColors.rawHex
                                            }}
                                          >
                                            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: groupColors.rawHex }} />
                                            <span className="truncate max-w-[140px]">{rsvp.group}</span>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>

                          {/* Companion / Plus One list inside card */}
                          {rsvp.companionsList && rsvp.companionsList.length > 0 && (
                            <div className="bg-slate-50/60 p-3 rounded-sm border border-slate-100/80 space-y-2">
                              <span className="text-[9px] text-slate-400 font-bold uppercase tracking-widest block">Companions:</span>
                              {rsvp.companionsList.map((comp: any) => (
                                <div key={comp.id} className="flex items-center justify-between gap-2 text-xs">
                                  {editingGuestId === rsvp.id ? (
                                    <input 
                                      value={comp.name} 
                                      onChange={(e) => {
                                        const updatedRsvps = rsvps.map(r => r.id === comp.id ? {...r, name: e.target.value} : r);
                                        setRsvps(updatedRsvps);
                                      }}
                                      className="bg-[#FFFEFB] border border-slate-200 rounded px-2 py-0.5 font-medium text-slate-800 text-xs focus:border-slate-800 outline-none w-1/2"
                                    />
                                  ) : (
                                    <span className="font-semibold text-slate-700">{comp.name}</span>
                                  )}
                                  <div className="flex items-center gap-1.5">
                                    <span className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded ${comp.attendance === 'yes' ? 'bg-green-50 text-green-600' : 'bg-slate-100 text-slate-450'}`}>
                                      {comp.attendance === 'yes' ? 'Yes' : 'Pending'}
                                    </span>
                                    <button 
                                      onClick={() => handleToggleApproved(comp.id, comp.approved)}
                                      className={`px-1.5 py-0.5 text-[8px] font-bold uppercase rounded border ${comp.approved === true ? 'bg-green-50 text-green-600 border-green-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}
                                    >
                                      {comp.approved === true ? 'Approved' : 'Pending'}
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Status and Action bar inside card */}
                          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                            <div className="flex gap-2 flex-wrap">
                              <button
                                onClick={() => handleToggleAttendance(rsvp.id, (rsvp.attendance || 'N/A') as 'yes' | 'no' | 'N/A')}
                                className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider border ${
                                  rsvp.attendance === 'yes' 
                                    ? 'border-[#12b76a] text-[#12b76a] bg-emerald-50/20' 
                                    : 'border-slate-350 text-slate-500 bg-slate-50'
                                }`}
                              >
                                RSVP: {rsvp.attendance === 'yes' ? 'YES' : rsvp.attendance === 'no' ? 'NO' : 'PENDING'}
                              </button>
                              {(() => {
                                const isPresent = typeof rsvp.isCheckIn === 'boolean' ? rsvp.isCheckIn : rsvp.eventStatus === 'Present';
                                return (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleEventStatus(rsvp.id, isPresent ? 'Present' : 'Pending')}
                                    className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider border inline-flex items-center gap-1 cursor-pointer ${
                                      isPresent
                                        ? 'border-[#12b76a] text-[#12b76a] bg-emerald-50/30'
                                        : 'border-slate-300 text-slate-500 bg-slate-50'
                                    }`}
                                  >
                                    {isPresent ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                                    <span>Seat Status: {isPresent ? 'Present' : 'Pending'}</span>
                                  </button>
                                );
                              })()}
                              {(() => {
                                const assignedKey = normalizeTableKey(rsvp.tableNo || rsvp.placement, rsvp.isVip);
                                const assignedStats = assignedKey ? tableSeatStats[assignedKey] : null;
                                const isVipTable = assignedKey ? (assignedKey.startsWith('vip_') || Boolean(assignedStats?.isVip)) : false;
                                return (
                                  <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider border inline-flex items-center gap-1 ${
                                    assignedKey
                                      ? isVipTable
                                        ? 'border-amber-300 text-amber-800 bg-amber-50'
                                        : 'border-[#D6D0C4] text-[#1A1715] bg-[#F8F6F1]'
                                      : 'border-dashed border-[#D6D0C4] text-[#524C44] bg-[#FFFEFB]'
                                  }`}>
                                    {isVipTable ? <Crown size={11} className="text-amber-600" /> : <MapPin size={11} className={assignedKey ? 'text-[#C55221]' : 'text-[#524C44]/60'} />}
                                    <span>{assignedKey ? formatTableLabel(assignedKey) : 'Unassigned'}</span>
                                  </span>
                                );
                              })()}
                            </div>
                            
                            <div className="flex items-center gap-1.5">
                              {editingGuestId === rsvp.id ? (
                                <button onClick={() => handleSaveInlineEdit(rsvp)} className="p-2 text-emerald-700 hover:text-emerald-800 bg-emerald-50 rounded-full cursor-pointer">
                                  <Check className="w-4 h-4" />
                                </button>
                              ) : (
                                <button onClick={() => setEditingGuestId(rsvp.id)} className="p-2 text-[#524C44] hover:text-[#1A1715] bg-[#EFECE5] rounded-full cursor-pointer">
                                  <Edit2 className="w-4 h-4" />
                                </button>
                              )}
                              <button onClick={() => setConfirmDeleteId(rsvp.id)} className="p-2 text-[#524C44] hover:text-[#C55221] bg-[#EFECE5] rounded-full cursor-pointer">
                                <Trash className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    </div>

                    {flattenedGuestList.length === 0 && (
                      <div className="p-16 text-center flex flex-col items-center justify-center">
                        <div className="w-16 h-16 rounded-full bg-[#EFECE5] flex items-center justify-center text-[#524C44]/75 mb-4 border border-[#D6D0C4]">
                          <Users size={28} />
                        </div>
                        <p className="text-[#1A1715] font-medium text-sm">No Guests Found</p>
                        <p className="text-[#524C44] text-xs mt-1 max-w-xs mx-auto">There are no guests matching the active filters or your guest list is currently empty.</p>
                      </div>
                    )}
                  </div>
                </div>
            </div>
          ) : activeTab === 'seating' ? (
            /* ══ SEATING TAB ══ */
            <div className="bg-[#FFFEFB] p-6 md:p-10 shadow-2xs border border-[#D6D0C4] rounded-sm">
              <SeatingManager 
                rsvps={rsvps} 
                setRsvps={setRsvps} 
                weddingId={weddingId || 'main'} 
                settings={settings} 
              />
            </div>

          ) : (
            /* ══ SETTINGS TAB ══ */
            <div className="bg-[#FFFEFB] p-6 md:p-10 shadow-2xs border border-[#D6D0C4] rounded-sm">
              <div className="w-auto space-y-8">
                {/* Compact eyebrow instead of duplicate large title */}
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[#524C44]">
                  <SettingsIcon size={13} className="text-[#C55221]" />
                  <span>Website Content</span>
                  <span className="text-[#D6D0C4]">/</span>
                  <span className="text-[#1A1715] font-bold">
                    {activeSettingsTab === 'Site Settings' ? 'Site Settings' : getTabLabel(activeSettingsTab)}
                  </span>
                </div>

                {/* Mobile tab strip */}
                <div className="flex md:hidden bg-[#EFECE5] p-1 rounded-sm overflow-x-auto gap-1 border border-[#D6D0C4]/60">
                  {settingsTabs.map((tab) => (
                    <button key={tab} onClick={() => {
                      if (tab === '__add_page__') {
                        if (isPageLimitReached) {
                          setIsUpgradeModalOpen(true);
                          return;
                        }
                        const newPage = {
                          id: `page-${Date.now()}`,
                          title: 'New Page',
                          slug: `page-${Date.now()}`,
                          enabled: true,
                          showInNav: true,
                          isHome: (settings.customPages || []).length === 0,
                          customSections: [],
                        };
                        const mobileNewSettings = { ...settings, customPages: [...(settings.customPages || []), newPage] };
                        setSettings(mobileNewSettings);
                        setActiveSettingsTab(`page::${newPage.id}`);
                        saveSettingsFast(mobileNewSettings);
                      } else {
                        setActiveSettingsTab(tab);
                      }
                    }}
                      className={`px-4 py-2 font-mono text-[10px] uppercase tracking-widest font-bold rounded-sm whitespace-nowrap transition-colors cursor-pointer ${activeSettingsTab === tab ? 'bg-[#C55221] text-white' : tab === '__add_page__' ? 'text-[#C55221] border border-dashed border-[#C55221]/40' : 'text-[#1A1715] hover:text-[#C55221]'}`}
                    >
                      {getTabLabel(tab)}
                    </button>
                  ))}
                </div>

                {/* ── WEBSITE SETTINGS ── */}
                {activeSettingsTab === 'Site Settings' && (() => {
                  const currentSlug = settings.slug || 'my-wedding';
                  const fullSiteUrl = getPublicSiteUrl(`/w/${currentSlug}`);
                  const currentStatus: 'draft' | 'live' | 'maintenance' = settings.maintenanceModeEnabled
                    ? 'maintenance'
                    : settings.isPublished
                      ? 'live'
                      : 'draft';
                  const initialsText = settings.coupleNames
                    ? settings.coupleNames.split(' & ').map((n: string) => n.trim()[0] || '').filter(Boolean).join(' & ')
                    : 'J & M';

                  return (
                  <div className="space-y-8">
                    {/* Header + Quick-jump strip */}
                    <div className="pb-6 border-b border-[#D6D0C4] flex flex-col gap-5">
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <div>
                          <h2 className="font-display-impeccable font-bold text-3xl text-[#1A1715] tracking-tight">
                            Site Settings
                          </h2>
                          <p className="text-[#524C44] text-sm mt-1">
                            Manage your couple identity, URL, navigation layout, invitations, and live visibility.
                          </p>
                        </div>
                        <span className={`inline-flex items-center gap-2 self-start sm:self-auto px-3 py-1.5 rounded-sm border font-mono text-[10px] uppercase tracking-wider font-bold ${
                          currentStatus === 'live'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : currentStatus === 'maintenance'
                              ? 'bg-amber-50 border-amber-200 text-amber-800'
                              : 'bg-[#EFECE5] border-[#D6D0C4] text-[#524C44]'
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${
                            currentStatus === 'live'
                              ? 'bg-emerald-600'
                              : currentStatus === 'maintenance'
                                ? 'bg-amber-600'
                                : 'bg-[#524C44]/60'
                          }`} />
                          {currentStatus === 'live' ? 'Live' : currentStatus === 'maintenance' ? 'Maintenance' : 'Draft'}
                        </span>
                      </div>

                      <nav className="flex flex-wrap gap-2">
                        {[
                          { href: '#ss-identity', label: 'Couple Details' },
                          { href: '#ss-navigation', label: 'Navigation' },
                          { href: '#ss-invitations', label: 'Invitations' },
                          { href: '#ss-visibility', label: 'Visibility' },
                          ...(isSuperAdmin(user?.email, user?.uid) ? [{ href: '#ss-developer', label: 'Developer' }] : []),
                          { href: '#ss-danger', label: 'Danger Zone' },
                        ].map((item) => (
                          <a
                            key={item.href}
                            href={item.href}
                            className="font-mono text-[10px] uppercase tracking-wider font-semibold px-3 py-1.5 rounded-sm border border-[#D6D0C4] bg-[#F8F6F1] text-[#524C44] hover:text-[#C55221] hover:border-[#C55221]/50 transition-colors"
                          >
                            {item.label}
                          </a>
                        ))}
                      </nav>
                    </div>

                    <div className="divide-y divide-[#D6D0C4]/70">
                      {/* 1. Couple Details — 2-column row */}
                      <section id="ss-identity" className="py-8 first:pt-2 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 scroll-mt-24">
                        <div className="lg:col-span-4 space-y-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-sm bg-[#C55221]/10 flex items-center justify-center text-[#C55221] shrink-0">
                              <Heart size={16} />
                            </div>
                            <h3 className="font-serif text-lg font-bold text-[#1A1715]">Couple Details</h3>
                          </div>
                          <p className="text-[#524C44] text-xs leading-relaxed">
                            Set your display title, public wedding URL, and choose between a text mark or uploaded logo.
                          </p>
                        </div>

                        <div className="lg:col-span-8 bg-[#FFFEFB] p-6 border border-[#D6D0C4] rounded-sm space-y-6">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                            <div className="space-y-2">
                              <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                                Couple Name / Title
                              </label>
                              <input
                                className="w-full rounded-sm border border-[#D6D0C4] bg-[#F8F6F1]/50 px-3.5 py-2.5 text-sm text-[#1A1715] focus:bg-[#FFFEFB] focus:outline-none focus:ring-2 focus:ring-[#C55221]/15 focus:border-[#C55221] transition-all"
                                value={settings.coupleNames || ''}
                                onChange={(e) => setSettings((p: any) => ({ ...p, coupleNames: e.target.value }))}
                                placeholder="John & Mary"
                              />
                              <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  className="w-3.5 h-3.5 rounded-sm border-[#D6D0C4] accent-[#C55221] cursor-pointer"
                                  checked={!!settings.showInitials}
                                  onChange={(e) => setSettings((p: any) => ({ ...p, showInitials: e.target.checked }))}
                                />
                                <span className="font-mono text-[10px] uppercase tracking-wider text-[#524C44] font-semibold">
                                  Show initials only ({initialsText || 'J & M'})
                                </span>
                              </label>
                            </div>

                            <div className="space-y-2">
                              <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                                Website URL / Slug
                              </label>
                              <div className="flex items-stretch border border-[#D6D0C4] rounded-sm bg-[#F8F6F1]/50 focus-within:bg-[#FFFEFB] focus-within:border-[#C55221] focus-within:ring-2 focus-within:ring-[#C55221]/15 transition-all overflow-hidden">
                                <span className="flex items-center px-3 bg-[#EFECE5] border-r border-[#D6D0C4] font-mono text-xs text-[#524C44] shrink-0">
                                  /w/
                                </span>
                                <input
                                  className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-sm font-mono text-[#1A1715] outline-none"
                                  value={settings.slug || ''}
                                  onChange={(e) => setSettings((p: any) => ({ ...p, slug: e.target.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') }))}
                                  placeholder="my-wedding"
                                />
                              </div>
                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(fullSiteUrl);
                                    setSlugCopied(true);
                                    setTimeout(() => setSlugCopied(false), 1800);
                                  }}
                                  className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider font-semibold text-[#524C44] hover:text-[#C55221] transition-colors cursor-pointer"
                                >
                                  {slugCopied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                                  {slugCopied ? 'Copied!' : 'Copy Link'}
                                </button>
                                <span className="text-[#D6D0C4]">·</span>
                                <a
                                  href={fullSiteUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider font-semibold text-[#524C44] hover:text-[#C55221] transition-colors"
                                >
                                  <ExternalLink size={11} />
                                  Open Site
                                </a>
                              </div>
                            </div>
                          </div>

                          <div className="pt-5 border-t border-[#EFECE5] space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div>
                                <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                                  Couple Logo Strategy
                                </label>
                                <p className="text-[11px] text-[#524C44]/80 mt-0.5">
                                  Display styled text or upload your own monogram image.
                                </p>
                              </div>
                              <div className="flex bg-[#EFECE5] p-1 rounded-sm self-start sm:self-auto border border-[#D6D0C4]">
                                {[
                                  { label: 'Text Brand', value: 'text' },
                                  { label: 'Image Logo', value: 'image' }
                                ].map((opt) => (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => setSettings((p: any) => ({ ...p, logoType: opt.value }))}
                                    className={`px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-wider font-bold rounded-sm transition-all cursor-pointer ${
                                      (settings.logoType || 'text') === opt.value
                                        ? 'bg-[#FFFEFB] text-[#1A1715] shadow-xs'
                                        : 'text-[#524C44] hover:text-[#1A1715]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Live mini header preview */}
                            <div className="p-4 rounded-sm bg-[#F8F6F1] border border-[#D6D0C4]/80 flex items-center justify-between gap-4">
                              <span className="font-mono text-[9px] uppercase tracking-widest text-[#524C44]/80 font-bold shrink-0">
                                Header Preview
                              </span>
                              <div className="flex items-center justify-center min-h-[36px] flex-1">
                                {(settings.logoType === 'image' && settings.coupleLogo) ? (
                                  <img src={settings.coupleLogo} alt="Couple logo preview" className="max-h-9 w-auto object-contain" />
                                ) : (
                                  <span className="font-serif text-lg font-bold text-[#1A1715] tracking-wide">
                                    {settings.showInitials && settings.coupleNames
                                      ? initialsText
                                      : (settings.coupleNames || 'John & Mary')}
                                  </span>
                                )}
                              </div>
                              <span className="font-mono text-[9px] uppercase tracking-widest text-[#524C44]/60 hidden sm:inline shrink-0">
                                {settings.logoType === 'image' ? 'Image' : settings.showInitials ? 'Initials' : 'Text'}
                              </span>
                            </div>

                            {/* Only show uploader when Image Logo is selected */}
                            {settings.logoType === 'image' && (
                              <div className="p-4 rounded-sm bg-[#F8F6F1] border border-[#D6D0C4]">
                                <ImageUploadInput
                                  label="Upload Monogram or Logo"
                                  value={settings.coupleLogo}
                                  onChange={(url: string) => setSettings((p: any) => ({ ...p, coupleLogo: url }))}
                                  mediaLibrary={combinedMediaLibrary}
                                  onMediaLibraryUpdate={addToMediaLibrary}
                                  onDeleteImage={deleteFromMediaLibrary}
                                  isLocked={isFreeAccount}
                                  onUpgradeClick={() => setIsUpgradeModalOpen(true)}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      </section>

                      {/* 2. Navigation Menu — 2-column row */}
                      <section id="ss-navigation" className="py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 scroll-mt-24">
                        <div className="lg:col-span-4 space-y-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-sm bg-[#C55221]/10 text-[#C55221] flex items-center justify-center shrink-0">
                              <Layout size={16} />
                            </div>
                            <h3 className="font-serif text-lg font-bold text-[#1A1715]">Navigation Menu</h3>
                          </div>
                          <p className="text-[#524C44] text-xs leading-relaxed">
                            Choose between multi-page routes or a single scrollable page, and configure how your header links appear.
                          </p>
                        </div>

                        <div className="lg:col-span-8 bg-[#FFFEFB] p-6 border border-[#D6D0C4] rounded-sm space-y-6">
                          <div className="space-y-3 pb-6 border-b border-[#EFECE5]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                                Website Layout Mode
                              </label>
                              <span className="font-mono text-[10px] uppercase tracking-wider text-[#524C44]/80">
                                {settings.singlePageMode ? 'Single Scrollable Page' : 'Separate Pages'}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {[
                                {
                                  value: false,
                                  label: 'Multi-Page Website',
                                  desc: 'Each menu link opens its own dedicated page URL.',
                                },
                                {
                                  value: true,
                                  label: 'Single-Page Website',
                                  desc: 'All published pages stack on one page with smooth scrolling.',
                                },
                              ].map((opt) => {
                                const active = Boolean(settings.singlePageMode) === opt.value;
                                return (
                                  <button
                                    key={String(opt.value)}
                                    type="button"
                                    onClick={() => setSettings((p: any) => ({ ...p, singlePageMode: opt.value }))}
                                    className={`p-3.5 rounded-sm border text-left transition-all cursor-pointer flex items-start gap-3 ${
                                      active
                                        ? 'border-[#C55221] bg-[#C55221]/5 text-[#1A1715]'
                                        : 'border-[#D6D0C4] bg-[#F8F6F1]/60 text-[#524C44] hover:border-[#1A1715]/40'
                                    }`}
                                  >
                                    {/* Mini wireframe */}
                                    <div className={`w-11 h-11 rounded-sm border p-1.5 flex flex-col justify-between shrink-0 bg-[#FFFEFB] ${
                                      active ? 'border-[#C55221]/50' : 'border-[#D6D0C4]'
                                    }`}>
                                      <div className="flex items-center gap-0.5">
                                        <span className={`h-1 w-2.5 rounded-[1px] ${active ? 'bg-[#C55221]' : 'bg-[#1A1715]'}`} />
                                        <span className="h-1 w-1.5 bg-[#D6D0C4] rounded-[1px]" />
                                        <span className="h-1 w-1.5 bg-[#D6D0C4] rounded-[1px]" />
                                      </div>
                                      {opt.value ? (
                                        <div className="space-y-1">
                                          <span className={`block h-1.5 w-full rounded-[1px] ${active ? 'bg-[#C55221]/70' : 'bg-[#D6D0C4]'}`} />
                                          <span className={`block h-1.5 w-full rounded-[1px] ${active ? 'bg-[#C55221]/40' : 'bg-[#EFECE5]'}`} />
                                          <span className={`block h-1.5 w-full rounded-[1px] ${active ? 'bg-[#C55221]/25' : 'bg-[#D6D0C4]/70'}`} />
                                        </div>
                                      ) : (
                                        <div className="grid grid-cols-2 gap-1">
                                          <span className={`block h-5 rounded-[1px] ${active ? 'bg-[#C55221]/70' : 'bg-[#D6D0C4]'}`} />
                                          <span className={`block h-5 rounded-[1px] border ${active ? 'border-[#C55221]/40 bg-[#C55221]/10' : 'border-[#D6D0C4] bg-[#F8F6F1]'}`} />
                                        </div>
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className={`font-mono text-[10px] uppercase tracking-widest font-bold ${active ? 'text-[#C55221]' : 'text-[#1A1715]'}`}>
                                        {opt.label}
                                      </div>
                                      <p className="text-[11px] text-[#524C44] mt-1 leading-snug">
                                        {opt.desc}
                                      </p>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>

                            <div className="pt-4 mt-2 border-t border-[#EFECE5] flex items-center justify-between gap-4">
                              <div>
                                <label className="text-xs font-bold text-[#1A1715] block">Right-Side Dot Navigation</label>
                                <p className="text-xs text-[#524C44] mt-0.5">
                                  Show vertical dots on the right edge to jump between content sections on each page (Multi-Page) or between pages (Single-Page).
                                </p>
                              </div>
                              <SectionToggle
                                enabled={settings.singlePageDotNav !== false}
                                onToggle={() => setSettings((p: any) => ({ ...p, singlePageDotNav: !(p.singlePageDotNav !== false) }))}
                              />
                            </div>
                          </div>

                          <div className="space-y-3">
                            <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                              NavBar Menu Position (Desktop)
                            </label>
                            <div className="grid grid-cols-3 gap-3">
                              {[
                                { label: 'Left', value: 'left' },
                                { label: 'Center', value: 'center' },
                                { label: 'Right', value: 'right' }
                              ].map((opt) => {
                                const active = (settings.navAlignment || 'center') === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => setSettings((p: any) => ({ ...p, navAlignment: opt.value }))}
                                    className={`p-3 rounded-sm border transition-all cursor-pointer flex flex-col items-center gap-2.5 ${
                                      active
                                        ? 'border-[#C55221] bg-[#C55221]/5 text-[#C55221]'
                                        : 'border-[#D6D0C4] bg-[#F8F6F1]/60 text-[#524C44] hover:border-[#1A1715]/40'
                                    }`}
                                  >
                                    {/* Mini wireframe header */}
                                    <div className={`w-full h-8 rounded-sm border px-2 flex items-center ${
                                      active ? 'border-[#C55221]/40 bg-[#FFFEFB]' : 'border-[#D6D0C4] bg-[#FFFEFB]'
                                    } ${
                                      opt.value === 'left'
                                        ? 'justify-between'
                                        : opt.value === 'center'
                                          ? 'justify-center gap-2'
                                          : 'justify-between flex-row-reverse'
                                    }`}>
                                      <span className={`h-2 w-5 rounded-[1px] ${active ? 'bg-[#C55221]' : 'bg-[#1A1715]'}`} />
                                      <div className="flex items-center gap-1">
                                        <span className="h-1 w-3 bg-[#D6D0C4] rounded-[1px]" />
                                        <span className="h-1 w-3 bg-[#D6D0C4] rounded-[1px]" />
                                        <span className="h-1 w-3 bg-[#D6D0C4] rounded-[1px]" />
                                      </div>
                                    </div>
                                    <span className="font-mono text-[10px] uppercase tracking-widest font-bold">
                                      Align {opt.label}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="pt-5 border-t border-[#EFECE5] flex items-center justify-between gap-4">
                            <div>
                              <label className="text-xs font-bold text-[#1A1715] block">Sticky Header Navigation</label>
                              <p className="text-xs text-[#524C44] mt-0.5">Keep the menu pinned to the top of the screen while scrolling.</p>
                            </div>
                            <SectionToggle
                              enabled={settings.navSticky !== false}
                              onToggle={() => setSettings((p: any) => ({ ...p, navSticky: !(settings.navSticky !== false) }))}
                            />
                          </div>
                        </div>
                      </section>

                      {/* 3. Interactions & Invitations — 2-column row */}
                      <section id="ss-invitations" className="py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 scroll-mt-24">
                        <div className="lg:col-span-4 space-y-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-sm bg-[#EFECE5] text-[#1A1715] border border-[#D6D0C4] flex items-center justify-center shrink-0">
                              <Mail size={16} />
                            </div>
                            <h3 className="font-serif text-lg font-bold text-[#1A1715]">Interactions & Invitations</h3>
                          </div>
                          <p className="text-[#524C44] text-xs leading-relaxed">
                            Control invitation buttons and attach downloadable cards or gallery images for guests.
                          </p>
                        </div>

                        <div className="lg:col-span-8 bg-[#FFFEFB] p-6 border border-[#D6D0C4] rounded-sm space-y-5">
                          <div className="flex items-center justify-between gap-4">
                            <div>
                              <label className="text-xs font-bold text-[#1A1715] block">Show "View Invitation" Action</label>
                              <p className="text-xs text-[#524C44] mt-0.5">Display a direct button to open your digital invitation layout.</p>
                            </div>
                            <SectionToggle
                              enabled={settings.enableViewInvitation !== false}
                              onToggle={() => setSettings((p: any) => ({ ...p, enableViewInvitation: !(settings.enableViewInvitation !== false) }))}
                            />
                          </div>

                          <div className="pt-5 border-t border-[#EFECE5] space-y-4">
                            <div className="flex items-center justify-between gap-4">
                              <div>
                                <label className="text-xs font-bold text-[#1A1715] block">Digital Invitation Modal & Gallery</label>
                                <p className="text-xs text-[#524C44] mt-0.5">Showcase invitation cards inside a responsive lightbox gallery.</p>
                              </div>
                              <SectionToggle
                                enabled={settings.enableDigitalInvitation}
                                onToggle={() => setSettings((p: any) => ({ ...p, enableDigitalInvitation: !p.enableDigitalInvitation }))}
                              />
                            </div>

                            <AnimatePresence>
                              {settings.enableDigitalInvitation && (
                                <motion.div
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, height: 0 }}
                                  className="overflow-hidden"
                                >
                                  <div className="bg-[#F8F6F1] p-5 border border-[#D6D0C4] rounded-sm space-y-5 mt-2">
                                    <MultiImageUploadInput
                                      label="Gallery Cards"
                                      urls={settings.digitalInvitationUrls || []}
                                      onChange={(urls) => setSettings((p: any) => ({ ...p, digitalInvitationUrls: urls }))}
                                      mediaLibrary={combinedMediaLibrary}
                                      onMediaLibraryUpdate={addToMediaLibrary}
                                      onDeleteImage={deleteFromMediaLibrary}
                                    />
                                    <div className="pt-4 border-t border-[#D6D0C4]/70">
                                      <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block mb-2">
                                        Legacy / PDF Attachment Link (Optional)
                                      </label>
                                      <input
                                        placeholder="https://your-invitation-link.com"
                                        className="w-full rounded-sm border border-[#D6D0C4] bg-[#FFFEFB] px-3.5 py-2.5 text-sm text-[#1A1715] focus:outline-none focus:ring-2 focus:ring-[#C55221]/15 focus:border-[#C55221] transition-all"
                                        value={settings.digitalInvitationUrl || ""}
                                        onChange={e => setSettings((p: any) => ({ ...p, digitalInvitationUrl: e.target.value }))}
                                      />
                                      <p className="text-[11px] text-[#524C44]/80 mt-1.5">Used as a fallback or secondary download link if provided.</p>
                                    </div>
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      </section>

                      {/* 4. Visibility & Status — 3-state selector */}
                      <section id="ss-visibility" className="py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 scroll-mt-24">
                        <div className="lg:col-span-4 space-y-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-sm bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                              <Globe size={16} />
                            </div>
                            <h3 className="font-serif text-lg font-bold text-[#1A1715]">Visibility & Status</h3>
                          </div>
                          <p className="text-[#524C44] text-xs leading-relaxed">
                            Switch instantly between Draft, Live, or Maintenance mode. Changes save immediately.
                          </p>
                        </div>

                        <div className="lg:col-span-8 bg-[#FFFEFB] p-6 border border-[#D6D0C4] rounded-sm space-y-5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {([
                              {
                                id: 'draft',
                                label: 'Draft',
                                desc: 'Offline to visitors',
                                dot: 'bg-[#524C44]/60',
                                activeCls: 'border-[#1A1715] bg-[#EFECE5]/60 text-[#1A1715]',
                                update: { isPublished: false, maintenanceModeEnabled: false },
                              },
                              {
                                id: 'live',
                                label: 'Live',
                                desc: 'Published & visible',
                                dot: 'bg-emerald-600',
                                activeCls: 'border-emerald-600 bg-emerald-50/70 text-emerald-900',
                                update: { isPublished: true, maintenanceModeEnabled: false },
                              },
                              {
                                id: 'maintenance',
                                label: 'Maintenance',
                                desc: 'Custom hold screen',
                                dot: 'bg-amber-600',
                                activeCls: 'border-amber-600 bg-amber-50/70 text-amber-900',
                                update: { isPublished: true, maintenanceModeEnabled: true },
                              },
                            ] as const).map((opt) => {
                              const selected = currentStatus === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    const next = { ...settings, ...opt.update };
                                    setSettings(next);
                                    saveSettingsFast(next);
                                  }}
                                  className={`p-4 rounded-sm border text-left transition-all cursor-pointer ${
                                    selected
                                      ? opt.activeCls
                                      : 'border-[#D6D0C4] bg-[#F8F6F1]/50 text-[#524C44] hover:border-[#1A1715]/40'
                                  }`}
                                >
                                  <div className="flex items-center justify-between mb-1.5">
                                    <span className="font-mono text-[11px] uppercase tracking-wider font-bold">
                                      {opt.label}
                                    </span>
                                    <span className={`w-2.5 h-2.5 rounded-full ${selected ? opt.dot : 'bg-[#D6D0C4]'}`} />
                                  </div>
                                  <p className="text-[11px] opacity-80">{opt.desc}</p>
                                </button>
                              );
                            })}
                          </div>

                          <AnimatePresence>
                            {settings.maintenanceModeEnabled && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                className="space-y-2 pt-2 overflow-hidden"
                              >
                                <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                                  Maintenance Message Banner
                                </label>
                                <textarea
                                  className="w-full rounded-sm border border-[#D6D0C4] p-3.5 min-h-[96px] bg-[#F8F6F1]/50 text-[#1A1715] text-sm outline-none focus:bg-[#FFFEFB] focus:ring-2 focus:ring-[#C55221]/15 focus:border-[#C55221] transition-all"
                                  value={settings.maintenanceMessage || 'This wedding website is currently under maintenance. Please check back again later.'}
                                  onChange={(e) => setSettings((p: any) => ({ ...p, maintenanceMessage: e.target.value }))}
                                />
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </section>

                      {/* 5. Developer Settings (Superadmin only — collapsible, collapsed by default) */}
                      {isSuperAdmin(user?.email, user?.uid) && (
                        <section id="ss-developer" className="py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 scroll-mt-24">
                          <div className="lg:col-span-4 space-y-2">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-sm bg-[#EFECE5] border border-[#D6D0C4] flex items-center justify-center text-[#1A1715] shrink-0">
                                <Code2 size={16} />
                              </div>
                              <h3 className="font-serif text-lg font-bold text-[#1A1715]">Developer Settings</h3>
                            </div>
                            <p className="text-[#524C44] text-xs leading-relaxed">
                              Optional Cloudinary upload presets and shared developer media library URLs.
                            </p>
                          </div>

                          <div className="lg:col-span-8 bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setIsDevSettingsExpanded((prev) => !prev)}
                              aria-expanded={isDevSettingsExpanded}
                              className="w-full px-6 py-4 bg-[#F8F6F1] hover:bg-[#EFECE5]/80 transition-colors flex items-center justify-between cursor-pointer"
                            >
                              <span className="font-mono text-[10px] uppercase tracking-widest font-bold text-[#1A1715]">
                                {isDevSettingsExpanded ? 'Hide Advanced Configuration' : 'Configure Cloud Storage & Media Library'}
                              </span>
                              <ChevronDown size={16} className={`text-[#524C44] transition-transform duration-200 ${isDevSettingsExpanded ? 'rotate-180' : ''}`} />
                            </button>

                            {isDevSettingsExpanded && (
                              <div className="p-6 border-t border-[#D6D0C4] space-y-5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                                  <div className="space-y-2">
                                    <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                                      Cloudinary Cloud Name
                                    </label>
                                    <input
                                      placeholder="Optional (e.g. dgonynapn)"
                                      className="w-full rounded-sm border border-[#D6D0C4] bg-[#F8F6F1]/50 px-3.5 py-2.5 text-sm text-[#1A1715] focus:bg-[#FFFEFB] focus:outline-none focus:ring-2 focus:ring-[#C55221]/15 focus:border-[#C55221] transition-all"
                                      value={developerSettings.cloudinaryCloudName || ''}
                                      onChange={(e) => updateDeveloperSettings({ cloudinaryCloudName: e.target.value })}
                                    />
                                  </div>
                                  <div className="space-y-2">
                                    <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                                      Cloudinary Upload Preset
                                    </label>
                                    <input
                                      placeholder="Optional (e.g. rl_presetupload)"
                                      className="w-full rounded-sm border border-[#D6D0C4] bg-[#F8F6F1]/50 px-3.5 py-2.5 text-sm text-[#1A1715] focus:bg-[#FFFEFB] focus:outline-none focus:ring-2 focus:ring-[#C55221]/15 focus:border-[#C55221] transition-all"
                                      value={developerSettings.cloudinaryUploadPreset || ''}
                                      onChange={(e) => updateDeveloperSettings({ cloudinaryUploadPreset: e.target.value })}
                                    />
                                  </div>
                                </div>
                                <p className="text-[11px] text-[#524C44]/80 italic">
                                  Create an unsigned upload preset in Cloudinary under Settings &rarr; Upload &rarr; Upload presets.
                                </p>

                                <div className="pt-4 border-t border-[#EFECE5] space-y-4">
                                  <div className="flex items-center justify-between gap-4">
                                    <div>
                                      <label className="text-xs font-bold text-[#1A1715] block">
                                        Enable Developer Media Library
                                      </label>
                                      <p className="text-xs text-[#524C44] mt-0.5">Inject dynamic media URLs into upload modals.</p>
                                    </div>
                                    <SectionToggle
                                      enabled={!!developerSettings.mediaLibraryEnabled}
                                      onToggle={() => updateDeveloperSettings({ mediaLibraryEnabled: !developerSettings.mediaLibraryEnabled })}
                                    />
                                  </div>

                                  <AnimatePresence>
                                    {developerSettings.mediaLibraryEnabled && (
                                      <motion.div
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        className="space-y-2 pt-1 overflow-hidden"
                                      >
                                        <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                                          Developer Media Assets (one URL per line)
                                        </label>
                                        <textarea
                                          value={Array.isArray(developerSettings.mediaLibrary) ? developerSettings.mediaLibrary.join('\n') : ''}
                                          onChange={(e) => {
                                            const urls = e.target.value.split('\n').map(s => s.trim()).filter(Boolean);
                                            updateDeveloperSettings({ mediaLibrary: urls });
                                          }}
                                          className="w-full border border-[#D6D0C4] p-3.5 text-xs font-mono bg-[#F8F6F1]/50 text-[#1A1715] rounded-sm outline-none focus:bg-[#FFFEFB] focus:ring-2 focus:ring-[#C55221]/15 focus:border-[#C55221] h-32"
                                          placeholder="https://example.com/image1.jpg&#10;https://example.com/image2.png"
                                        />
                                      </motion.div>
                                    )}
                                  </AnimatePresence>
                                </div>
                              </div>
                            )}
                          </div>
                        </section>
                      )}

                      {/* 6. Danger Zone — Distinct destructive red */}
                      <section id="ss-danger" className="pt-8 pb-2 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 scroll-mt-24">
                        <div className="lg:col-span-4 space-y-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-sm bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shrink-0">
                              <ShieldAlert size={16} />
                            </div>
                            <h3 className="font-serif text-lg font-bold text-red-700">Danger Zone</h3>
                          </div>
                          <p className="text-[#524C44] text-xs leading-relaxed">
                            Permanent, irreversible actions affecting your entire wedding website.
                          </p>
                        </div>

                        <div className="lg:col-span-8 bg-red-50/40 p-6 border border-red-200 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                          <div className="max-w-md">
                            <h4 className="font-mono text-[11px] font-bold text-red-800 uppercase tracking-wider">
                              Permanently Delete Wedding Website
                            </h4>
                            <p className="text-xs text-[#524C44] mt-1.5 leading-relaxed">
                              Deletes this website configuration, custom assets, guest RSVPs, seating plans, and registry claims. This cannot be undone.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteSiteConfirmText('');
                              setShowDeleteSiteModal(true);
                            }}
                            className="bg-red-600 hover:bg-red-700 text-white rounded-sm py-3 px-5 font-mono text-[10px] uppercase tracking-widest font-bold transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                          >
                            Delete Website
                          </button>
                        </div>
                      </section>
                    </div>
                  </div>
                  );
                })()}

                {/* ── HOME ── */}
                {activeSettingsTab === 'Home' && (
                  <div className="space-y-4">
                    <div className="flex justify-between mb-4 border-b border-slate-100 pb-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 rounded-sm accent-slate-900" checked={settings.homeEnabled !== false} onChange={(e) => setSettings((p: any) => ({ ...p, homeEnabled: e.target.checked }))} />
                        <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Enable Home Page</span>
                      </label>
                      <Button onClick={() => isSectionLimitReached ? (setHighlightedPlan('standard'), setIsUpgradeModalOpen(true)) : openAddSectionModal('Home', 'homeCustomSections', 'homeOrder', ['main'], { main: settings.homeSectionTitle || 'Section 1: Main Content' })} variant="outline" size="sm" className="text-[10px] uppercase tracking-widest font-bold">{isSectionLimitReached ? '+ Add Section 🔒' : '+ Add Section'}</Button>
                    </div>
                    <DraggableSectionList
                      order={settings.homeOrder || ['main']}
                      onOrderChange={(newOrder: string[]) => setSettings((p: any) => ({ ...p, homeOrder: newOrder }))}
                      sections={{
                        main: {
                          id: 'main',
                          title: makeSectionTitle('homeOrder', 'main', 'homeSectionTitle', 'Section 1: Main Content', 'homeMainEnabled'),
                          content: (
                            <div className="space-y-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-[#524C44] font-bold">Couple Names</label><input className="w-full border-0 border-b border-[#D6D0C4] focus:border-[#C55221] outline-none pb-2 bg-transparent" value={settings.coupleNames || ''} onChange={(e) => setSettings((p: any) => ({ ...p, coupleNames: e.target.value }))} /></div>
                                <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-[#524C44] font-bold">Wedding Date</label><input type="date" className="w-full border-0 border-b border-[#D6D0C4] focus:border-[#C55221] outline-none pb-2 bg-transparent" value={settings.weddingDate || ''} onChange={(e) => setSettings((p: any) => ({ ...p, weddingDate: e.target.value }))} /></div>
                                <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-[#524C44] font-bold">URL Slug</label><input placeholder="john-and-mary" className="w-full border-0 border-b border-[#D6D0C4] focus:border-[#C55221] outline-none pb-2 bg-transparent" value={settings.slug || ''} onChange={(e) => setSettings((p: any) => ({ ...p, slug: e.target.value.toLowerCase().replace(/\s+/g, '-') }))} /></div>
                               <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-[#524C44] font-bold">Header Title</label><input className="w-full border-0 border-b border-[#D6D0C4] focus:border-[#C55221] outline-none pb-2 bg-transparent" value={settings.titleHeader || ''} onChange={(e) => setSettings((p: any) => ({ ...p, titleHeader: e.target.value }))} /></div>
                              </div>
                              <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-[#524C44] font-bold">Subtitle</label><input className="w-full border-0 border-b border-[#D6D0C4] focus:border-[#C55221] outline-none pb-2 bg-transparent" value={settings.homeSubtitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, homeSubtitle: e.target.value }))} /></div>
                              <ImageUploadInput label="Hero Image" value={settings.heroImage} onChange={(url: string) => setSettings((p: any) => ({ ...p, heroImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                              
                              {settings.heroImage && (
                                <div className="space-y-4 pt-2">
                                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Hero Image Display Size</label>
                                  <div className="flex gap-2">
                                    {[
                                      { label: 'Full', value: 'full' },
                                      { label: 'Medium (70%)', value: 'medium' },
                                      { label: 'Half (50%)', value: 'half' }
                                    ].map((opt) => (
                                      <button
                                        key={opt.value}
                                        type="button"
                                        onClick={() => setSettings((p: any) => ({ ...p, heroImageSize: opt.value }))}
                                        className={`flex-1 py-3 text-[10px] uppercase tracking-widest font-bold border transition-all ${
                                          (settings.heroImageSize || 'full') === opt.value
                                            ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                                            : 'bg-[#FFFEFB] text-slate-400 border-slate-200 hover:border-slate-400'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                              
                              <div className="border-t border-slate-100 pt-4 mt-4 space-y-4">
                                <label className="flex items-center gap-2 cursor-pointer">
                                  <input type="checkbox" className="w-4 h-4 rounded-sm" checked={settings.enableDigitalInvitation || false} onChange={(e) => setSettings((p: any) => ({ ...p, enableDigitalInvitation: e.target.checked }))} />
                                  <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Add Digital Invitation (PDF or Image URL)</span>
                                </label>
                                {settings.enableDigitalInvitation && (
                                  <div className="space-y-4">
                                    <MultiImageUploadInput 
                                      label="Digital Invitation Images (Carousel)" 
                                      urls={settings.digitalInvitationUrls || []} 
                                      onChange={(urls: string[]) => setSettings((p: any) => ({ ...p, digitalInvitationUrls: urls }))} 
                                      mediaLibrary={settings.mediaLibrary} 
                                      onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} 
                                    />
                                    <ImageUploadInput 
                                      label="OR Digital Invitation Link (PDF / Single Image)" 
                                      value={settings.digitalInvitationUrl || ''} 
                                      onChange={(url: string) => setSettings((p: any) => ({ ...p, digitalInvitationUrl: url }))} 
                                      mediaLibrary={settings.mediaLibrary} 
                                      onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} 
                                    />
                                  </div>
                                )}
                              </div>
                            </div>
                          ),
                        },
                        ...buildCustomSections('homeCustomSections', 'homeOrder'),
                      }}
                    />
                  </div>
                )}

                {/* ── STORY ── */}
                {activeSettingsTab === 'Story' && (
                  <div className="space-y-4">
                    <div className="flex justify-between mb-4 border-b border-slate-100 pb-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 rounded-sm accent-slate-900" checked={settings.storyEnabled !== false} onChange={(e) => setSettings((p: any) => ({ ...p, storyEnabled: e.target.checked }))} />
                        <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Enable Story Page</span>
                      </label>
                      <Button onClick={() => isSectionLimitReached ? (setHighlightedPlan('standard'), setIsUpgradeModalOpen(true)) : openAddSectionModal('Story', 'storyCustomSections', 'storyOrder', ['story', 'buddies', 'parallax'], { story: 'Section 1: Story Section', buddies: 'Section 2: Buddies Section', parallax: 'Section 3: Parallax Sections' })} variant="outline" size="sm" className="text-[10px] uppercase tracking-widest font-bold">{isSectionLimitReached ? '+ Add Section 🔒' : '+ Add Section'}</Button>
                    </div>
                    <DraggableSectionList
                      order={settings.storyOrder || ['story', 'buddies', 'parallax']}
                      onOrderChange={(newOrder: string[]) => setSettings((p: any) => ({ ...p, storyOrder: newOrder }))}
                      sections={{
                        story: {
                          id: 'story',
                          title: makeSectionTitle('storyOrder', 'story', 'storySectionTitle', 'Section 1: Story Section', 'storyEnabled'),
                          content: (
                            <div className="space-y-4">
                              <div className="space-y-1"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Section Header</label><input placeholder="Our Story" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.storyTitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, storyTitle: e.target.value }))} /></div>
                              <ImageUploadInput label="Story Hero Image" value={settings.storyImage} onChange={(url: string) => setSettings((p: any) => ({ ...p, storyImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                            </div>
                          ),
                        },
                        buddies: {
                          id: 'buddies',
                          title: makeSectionTitle('storyOrder', 'buddies', 'buddiesSectionTitle', 'Section 2: Buddies Section', 'buddiesEnabled'),
                          content: (
                            <div className="space-y-4">
                              <div className="space-y-1"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Buddies Title</label><input placeholder="Our Buddies" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.buddiesTitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, buddiesTitle: e.target.value }))} /></div>
                              <MultiImageUploadInput label="Buddies Images" urls={settings.buddiesGallery || []} onChange={(urls: string[]) => setSettings((p: any) => ({ ...p, buddiesGallery: urls }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                            </div>
                          ),
                        },
                        parallax: {
                          id: 'parallax',
                          title: makeSectionTitle('storyOrder', 'parallax', 'parallaxSectionTitle', 'Section 3: Parallax Sections', 'parallaxEnabled'),
                          content: (
                            <div className="space-y-4">
                              <div className="space-y-4 p-4 border border-slate-100 rounded-sm">
                                <h5 className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Parallax 1</h5>
                                <input placeholder="He Proposed" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.proposedTitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, proposedTitle: e.target.value }))} />
                                <ImageUploadInput label="Image" value={settings.proposedImage} onChange={(url: string) => setSettings((p: any) => ({ ...p, proposedImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                              </div>
                              <div className="space-y-4 p-4 border border-slate-100 rounded-sm">
                                <h5 className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Parallax 2</h5>
                                <input placeholder="She Said Yes!" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.saidYesTitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, saidYesTitle: e.target.value }))} />
                                <ImageUploadInput label="Image" value={settings.saidYesImage} onChange={(url: string) => setSettings((p: any) => ({ ...p, saidYesImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                              </div>
                            </div>
                          ),
                        },
                        ...buildCustomSections('storyCustomSections', 'storyOrder'),
                      }}
                    />
                  </div>
                )}

                {/* ── CEREMONY ── */}
                {activeSettingsTab === 'Ceremony' && (
                  <div className="space-y-4">
                    <div className="flex justify-between mb-4 border-b border-slate-100 pb-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 rounded-sm accent-slate-900" checked={settings.ceremonyEnabled !== false} onChange={(e) => setSettings((p: any) => ({ ...p, ceremonyEnabled: e.target.checked }))} />
                        <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Enable Ceremony Page</span>
                      </label>
                      <Button onClick={() => isSectionLimitReached ? (setHighlightedPlan('standard'), setIsUpgradeModalOpen(true)) : openAddSectionModal('Ceremony', 'ceremonyCustomSections', 'ceremonyOrder', ['general', 'ceremony', 'reception', 'extra'], { general: 'Section 1: General Content', ceremony: 'Section 2: Ceremony Details', reception: 'Section 3: Reception Details', extra: 'Extra Section' })} variant="outline" size="sm" className="text-[10px] uppercase tracking-widest font-bold">{isSectionLimitReached ? '+ Add Section 🔒' : '+ Add Section'}</Button>
                    </div>
                    <DraggableSectionList
                      order={settings.ceremonyOrder || ['general', 'ceremony', 'reception', 'extra']}
                      onOrderChange={(newOrder: string[]) => setSettings((p: any) => ({ ...p, ceremonyOrder: newOrder }))}
                      sections={{
                        general: {
                          id: 'general',
                          title: makeSectionTitle('ceremonyOrder', 'general', 'ceremonySectionTitle', 'Section 1: General Content', 'ceremonyGeneralEnabled'),
                          content: (
                            <div className="space-y-4">
                              <div className="space-y-1"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Title Header</label><input placeholder="When & Where" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.whenWhereTitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, whenWhereTitle: e.target.value }))} /></div>
                                <div className="space-y-1"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Wedding Date</label><input type="date" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.weddingDate || ''} onChange={(e) => setSettings((p: any) => ({ ...p, weddingDate: e.target.value }))} /></div>
                              <ImageUploadInput label="Hero Image" value={settings.whenAndWhereImage || ''} onChange={(url: string) => setSettings((p: any) => ({ ...p, whenAndWhereImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                            </div>
                          ),
                        },
                        ceremony: {
                          id: 'ceremony',
                          title: makeSectionTitle('ceremonyOrder', 'ceremony', 'ceremonyDetailsSectionTitle', 'Section 2: Ceremony Details', 'ceremonyDetailsEnabled'),
                          content: (
                            <div className="space-y-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Church Name</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.churchName || ''} onChange={(e) => setSettings((p: any) => ({ ...p, churchName: e.target.value }))} /></div>
                                <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Church Time</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.churchTime || ''} onChange={(e) => setSettings((p: any) => ({ ...p, churchTime: e.target.value }))} /></div>
                                <div className="space-y-2 md:col-span-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Church Address</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.churchAddress || ''} onChange={(e) => setSettings((p: any) => ({ ...p, churchAddress: e.target.value }))} /></div>
                              </div>
                              <ImageUploadInput label="Image" value={settings.churchImage} onChange={(url: string) => setSettings((p: any) => ({ ...p, churchImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                            </div>
                          ),
                        },
                        reception: {
                          id: 'reception',
                          title: makeSectionTitle('ceremonyOrder', 'reception', 'receptionDetailsSectionTitle', 'Section 3: Reception Details', 'receptionDetailsEnabled'),
                          content: (
                            <div className="space-y-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Venue Name</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.venueName || ''} onChange={(e) => setSettings((p: any) => ({ ...p, venueName: e.target.value }))} /></div>
                                <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Venue Time</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.venueTime || ''} onChange={(e) => setSettings((p: any) => ({ ...p, venueTime: e.target.value }))} /></div>
                                <div className="space-y-2 md:col-span-2"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Venue Address</label><input className="w-full border-b border-slate-200 outline-none pb-1 bg-transparent" value={settings.venueAddress || ''} onChange={(e) => setSettings((p: any) => ({ ...p, venueAddress: e.target.value }))} /></div>
                              </div>
                              <ImageUploadInput label="Image" value={settings.venueImage} onChange={(url: string) => setSettings((p: any) => ({ ...p, venueImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                            </div>
                          ),
                        },
                        extra: {
                          id: 'extra',
                          title: makeSectionTitle('ceremonyOrder', 'extra', 'ceremonyExtraTitle', 'Extra Section', 'ceremonyExtraEnabled'),
                          content: (
                            <div className="space-y-4">
                              <ImageUploadInput label="Hero Image" value={settings.ceremonyExtraImage} onChange={(url: string) => setSettings((p: any) => ({ ...p, ceremonyExtraImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                            </div>
                          ),
                        },
                        ...buildCustomSections('ceremonyCustomSections', 'ceremonyOrder'),
                      }}
                    />
                  </div>
                )}

                {/* ── PARTY ── */}
                {activeSettingsTab === 'Party' && (
                  <div className="space-y-4">
                    <div className="flex justify-between mb-4 border-b border-slate-100 pb-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 rounded-sm accent-slate-900" checked={settings.partyEnabled !== false} onChange={(e) => setSettings((p: any) => ({ ...p, partyEnabled: e.target.checked }))} />
                        <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Enable Party Page</span>
                      </label>
                      <Button onClick={() => isSectionLimitReached ? (setHighlightedPlan('standard'), setIsUpgradeModalOpen(true)) : openAddSectionModal('Party', 'partyCustomSections', 'partyOrder', ['content', 'members', 'imageOptions'], { content: 'Section 1: Wedding Party', members: 'Section 2: Wedding Party Members', imageOptions: 'Section 3: Image Shape' })} variant="outline" size="sm" className="text-[10px] uppercase tracking-widest font-bold">{isSectionLimitReached ? '+ Add Section 🔒' : '+ Add Section'}</Button>
                    </div>
                    <DraggableSectionList
                      order={settings.partyOrder || ['content', 'members', 'imageOptions']}
                      onOrderChange={(newOrder: string[]) => setSettings((p: any) => ({ ...p, partyOrder: newOrder }))}
                      sections={{
                        content: {
                          id: 'content',
                          title: makeSectionTitle('partyOrder', 'content', 'partySectionTitle', 'Section 1: Wedding Party', 'partyEnabled'),
                          content: (
                            <div className="space-y-4 bg-slate-50/50 p-6 border border-slate-100 rounded-sm">
                              <div className="space-y-1"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Title Header</label><input placeholder="Party Title" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.partyTitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, partyTitle: e.target.value }))} /></div>
                              <ImageUploadInput label="Hero Image" value={settings.partyImage || ''} onChange={(url: string) => setSettings((p: any) => ({ ...p, partyImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                              <textarea placeholder="Wedding Party Text" className="w-full p-2 border-b border-slate-100 bg-transparent min-h-[60px]" value={settings.weddingPartyText || ''} onChange={(e) => setSettings((p: any) => ({ ...p, weddingPartyText: e.target.value }))} />
                            </div>
                          ),
                        },
                        members: {
                          id: 'members',
                          title: makeSectionTitle('partyOrder', 'members', 'partyMembersSectionTitle', 'Section 2: Wedding Party Members', 'partyMembersEnabled'),
                          content: (
                            <div className="space-y-4 pt-4 border-t border-slate-100">
                              <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block pt-2">Wedding Party Members (Drag to Reorder)</label>
                              <DragDropContext onDragEnd={onPartyDragEnd}>
                                <Droppable droppableId="wedding-party">
                                  {(provided) => (
                                    <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-4">
                                      {(settings.weddingParty || []).map((member: any, index: number) => (
                                        // @ts-ignore
                                        <Draggable key={member.id || index.toString()} draggableId={member.id || index.toString()} index={index}>
                                          {(provided) => (
                                            <div ref={provided.innerRef} {...provided.draggableProps} className="flex flex-col p-6 border border-slate-200 rounded-sm bg-[#FFFEFB] relative group shadow-sm mb-4">
                                              <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-50">
                                                <div {...provided.dragHandleProps} className="flex items-center gap-2 text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing">
                                                  <GripVertical size={18} />
                                                  <span className="text-[10px] uppercase font-bold tracking-widest text-slate-400">Member #{index + 1}</span>
                                                </div>
                                                <InlineDeleteConfirm
                                                  id={`member-${member.id || index}`}
                                                  pendingDelete={pendingDeleteSection}
                                                  onRequest={() => setPendingDeleteSection(`member-${member.id || index}`)}
                                                  onConfirm={() => {
                                                    setSettings((prev: any) => ({ ...prev, weddingParty: prev.weddingParty.filter((_: any, i: number) => i !== index) }));
                                                    setPendingDeleteSection(null);
                                                  }}
                                                  onCancel={cancelDeleteSection}
                                                />
                                              </div>
                                              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                                <ImageUploadInput label="Member Photograph" value={member.image || ''} onChange={(url: string) => { const u = [...settings.weddingParty]; u[index].image = url; setSettings((p: any) => ({ ...p, weddingParty: u })); }} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                                                <div className="space-y-6">
                                                  <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">Full Name</label><input placeholder="e.g. Michael Smith" className="w-full border-b border-[#D6D0C4] p-2 bg-transparent outline-none focus:border-[#C55221]" value={member.name || ''} onChange={(e) => { const u = [...settings.weddingParty]; u[index].name = e.target.value; setSettings((p: any) => ({ ...p, weddingParty: u })); }} /></div>
                                                  <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">Role / Title</label><input placeholder="e.g. Best Man" className="w-full border-b border-[#D6D0C4] p-2 bg-transparent outline-none focus:border-[#C55221]" value={member.role || ''} onChange={(e) => { const u = [...settings.weddingParty]; u[index].role = e.target.value; setSettings((p: any) => ({ ...p, weddingParty: u })); }} /></div>
                                                  <div className="space-y-2"><label className="text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">Short Description</label><textarea placeholder="A short blurb..." className="w-full border border-[#D6D0C4] p-3 bg-[#F8F6F1] min-h-[100px] outline-none rounded-lg text-sm text-[#1A1715] focus:bg-[#FFFEFB] focus:border-[#C55221]" value={member.description || ''} onChange={(e) => { const u = [...settings.weddingParty]; u[index].description = e.target.value; setSettings((p: any) => ({ ...p, weddingParty: u })); }} /></div>
                                                </div>
                                              </div>
                                            </div>
                                          )}
                                        </Draggable>
                                      ))}
                                      {provided.placeholder}
                                    </div>
                                  )}
                                </Droppable>
                              </DragDropContext>
                              <button onClick={() => setSettings((p: any) => ({ ...p, weddingParty: [...(p.weddingParty || []), { id: `member-${Date.now()}`, name: '', role: '', description: '', image: '' }] }))} className="text-xs uppercase tracking-widest text-white bg-slate-900 px-4 py-2 rounded-sm">+ Add Member</button>
                            </div>
                          ),
                        },
                        imageOptions: {
                          id: 'imageOptions',
                          title: makeSectionTitle('partyOrder', 'imageOptions', 'partyImageOptionsTitle', 'Section 3: Image Shape', 'partyImageOptionsEnabled'),
                          content: (
                            <div className="space-y-4 pt-4 border-t border-slate-100">
                              <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Entourage Image Shape</label>
                              <div className="flex gap-4">
                                <label className="flex items-center gap-2 cursor-pointer text-xs uppercase tracking-widest text-slate-600 font-bold">
                                  <input type="radio" value="portrait" className="accent-slate-900" checked={settings.weddingPartyImageShape === 'portrait' || !settings.weddingPartyImageShape} onChange={(e) => setSettings((p: any) => ({ ...p, weddingPartyImageShape: 'portrait' }))} />
                                  Portrait (3:4)
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer text-xs uppercase tracking-widest text-slate-600 font-bold">
                                  <input type="radio" value="square" className="accent-slate-900" checked={settings.weddingPartyImageShape === 'square'} onChange={(e) => setSettings((p: any) => ({ ...p, weddingPartyImageShape: 'square' }))} />
                                  Square (1:1)
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer text-xs uppercase tracking-widest text-slate-600 font-bold">
                                  <input type="radio" value="circle" className="accent-slate-900" checked={settings.weddingPartyImageShape === 'circle'} onChange={(e) => setSettings((p: any) => ({ ...p, weddingPartyImageShape: 'circle' }))} />
                                  Circle
                                </label>
                              </div>
                            </div>
                          )
                        },
                        ...buildCustomSections('partyCustomSections', 'partyOrder'),
                      }}
                    />
                  </div>
                )}

                {/* ── ATTIRE ── */}
                {activeSettingsTab === 'Attire' && (
                  <div className="space-y-4">
                    <div className="flex justify-between mb-4 border-b border-slate-100 pb-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 rounded-sm accent-slate-900" checked={settings.attireEnabled !== false} onChange={(e) => setSettings((p: any) => ({ ...p, attireEnabled: e.target.checked }))} />
                        <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Enable Attire Page</span>
                      </label>
                      <Button onClick={() => isSectionLimitReached ? (setHighlightedPlan('standard'), setIsUpgradeModalOpen(true)) : openAddSectionModal('Attire', 'attireCustomSections', 'attireOrder', ['attire'], { attire: 'Section 1: Attire Content' })} variant="outline" size="sm" className="text-[10px] uppercase tracking-widest font-bold">{isSectionLimitReached ? '+ Add Section 🔒' : '+ Add Section'}</Button>
                    </div>
                    <DraggableSectionList
                      order={settings.attireOrder || ['attire']}
                      onOrderChange={(newOrder: string[]) => setSettings((p: any) => ({ ...p, attireOrder: newOrder }))}
                      sections={{
                        attire: {
                          id: 'attire',
                          title: makeSectionTitle('attireOrder', 'attire', 'attireSectionTitle', 'Section 1: Attire Content', 'attireSectionEnabled'),
                          content: (
                            <div className="space-y-4 bg-slate-50/50 p-6 border border-slate-100 rounded-sm">
                              <div className="space-y-1"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Title Header</label><input placeholder="Wear Title" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.wearTitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, wearTitle: e.target.value }))} /></div>
                              <ImageUploadInput label="Hero Image" value={settings.wearImage || ''} onChange={(url: string) => setSettings((p: any) => ({ ...p, wearImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-4 bg-[#FFFEFB] p-4 border border-slate-100 rounded-sm">
                                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Sponsors Column</label>
                                  <div className="space-y-1">
                                    <label className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Column Title</label>
                                    <input placeholder="Sponsors" className="w-full border-b border-slate-100 p-2 bg-transparent text-sm" value={settings.sponsorsAttireTitle || ''} onChange={(e) => { const next = { ...settings, sponsorsAttireTitle: e.target.value }; setSettings(next); saveSettingsFast(next); }} />
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Description</label>
                                    <textarea placeholder="Sponsors Attire Text" className="w-full p-2 border-b border-slate-100 bg-transparent min-h-[60px] text-sm" value={settings.sponsorsAttire || ''} onChange={(e) => { const next = { ...settings, sponsorsAttire: e.target.value }; setSettings(next); saveSettingsFast(next); }} />
                                  </div>
                                  <ColorPaletteEditor value={settings.sponsorsAttireColors || ''} onChange={(val) => { const next = { ...settings, sponsorsAttireColors: val }; setSettings(next); saveSettingsFast(next); }} />
                                  <ImageUploadInput label="Sponsors Attire Image" value={settings.sponsorsAttireImage || ''} onChange={(url: string) => { const next = { ...settings, sponsorsAttireImage: url }; setSettings(next); saveSettingsFast(next); }} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                                </div>
                                <div className="space-y-4 bg-[#FFFEFB] p-4 border border-slate-100 rounded-sm">
                                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Guests Column</label>
                                  <div className="space-y-1">
                                    <label className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Column Title</label>
                                    <input placeholder="Guests" className="w-full border-b border-slate-100 p-2 bg-transparent text-sm" value={settings.guestsAttireTitle || ''} onChange={(e) => { const next = { ...settings, guestsAttireTitle: e.target.value }; setSettings(next); saveSettingsFast(next); }} />
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Description</label>
                                    <textarea placeholder="Guests Attire Text" className="w-full p-2 border-b border-slate-100 bg-transparent min-h-[60px] text-sm" value={settings.guestsAttire || ''} onChange={(e) => { const next = { ...settings, guestsAttire: e.target.value }; setSettings(next); saveSettingsFast(next); }} />
                                  </div>
                                  <ColorPaletteEditor value={settings.guestsAttireColors || ''} onChange={(val) => { const next = { ...settings, guestsAttireColors: val }; setSettings(next); saveSettingsFast(next); }} />
                                  <ImageUploadInput label="Guests Attire Image" value={settings.guestsAttireImage || ''} onChange={(url: string) => { const next = { ...settings, guestsAttireImage: url }; setSettings(next); saveSettingsFast(next); }} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                                </div>
                              </div>
                            </div>
                          ),
                        },
                        ...buildCustomSections('attireCustomSections', 'attireOrder'),
                      }}
                    />
                  </div>
                )}

                {/* ── GIFTS ── */}
                {activeSettingsTab === 'Gifts' && (
                  <div className="space-y-4">
                    <div className="flex justify-between mb-4 border-b border-slate-100 pb-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 rounded-sm accent-slate-900" checked={settings.giftsEnabled !== false} onChange={(e) => setSettings((p: any) => ({ ...p, giftsEnabled: e.target.checked }))} />
                        <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Enable Gifts Page</span>
                      </label>
                      <Button onClick={() => isSectionLimitReached ? (setHighlightedPlan('standard'), setIsUpgradeModalOpen(true)) : openAddSectionModal('Gifts', 'giftsCustomSections', 'giftsOrder', ['gifts'], { gifts: 'Section 1: Gifts Content' })} variant="outline" size="sm" className="text-[10px] uppercase tracking-widest font-bold">{isSectionLimitReached ? '+ Add Section 🔒' : '+ Add Section'}</Button>
                    </div>
                    <DraggableSectionList
                      order={settings.giftsOrder || ['gifts']}
                      onOrderChange={(newOrder: string[]) => setSettings((p: any) => ({ ...p, giftsOrder: newOrder }))}
                      sections={{
                        gifts: {
                          id: 'gifts',
                          title: makeSectionTitle('giftsOrder', 'gifts', 'giftsSectionTitle', 'Section 1: Gifts Content', 'giftsSectionEnabled'),
                          content: (
                            <div className="space-y-4 bg-slate-50/50 p-6 border border-slate-100 rounded-sm">
                              <div className="space-y-1"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Title Header</label><input placeholder="Gifts Title" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.giftsTitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, giftsTitle: e.target.value }))} /></div>
                              <textarea placeholder="Gifts Text" className="w-full p-2 border-b border-slate-100 bg-transparent min-h-[60px]" value={settings.giftsText || ''} onChange={(e) => setSettings((p: any) => ({ ...p, giftsText: e.target.value }))} />
                              <ImageUploadInput label="Hero Image" value={settings.giftsImage || ''} onChange={(url: string) => setSettings((p: any) => ({ ...p, giftsImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                            </div>
                          ),
                        },
                        ...buildCustomSections('giftsCustomSections', 'giftsOrder'),
                      }}
                    />
                  </div>
                )}

                {/* ── FAQs ── */}
                {activeSettingsTab === 'FAQs' && (
                  <div className="space-y-4">
                    <div className="flex justify-between mb-4 border-b border-slate-100 pb-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 rounded-sm accent-slate-900" checked={settings.faqsEnabled !== false} onChange={(e) => setSettings((p: any) => ({ ...p, faqsEnabled: e.target.checked }))} />
                        <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Enable FAQs Page</span>
                      </label>
                      <Button onClick={() => isSectionLimitReached ? (setHighlightedPlan('standard'), setIsUpgradeModalOpen(true)) : openAddSectionModal('FAQs', 'faqsCustomSections', 'faqsOrder', ['faqs', 'faqs-list'], { faqs: 'Section 1: FAQs Content', 'faqs-list': 'Section 2: Manage FAQs' })} variant="outline" size="sm" className="text-[10px] uppercase tracking-widest font-bold">{isSectionLimitReached ? '+ Add Section 🔒' : '+ Add Section'}</Button>
                    </div>
                    <DraggableSectionList
                      order={settings.faqsOrder || ['faqs', 'faqs-list']}
                      onOrderChange={(newOrder: string[]) => setSettings((p: any) => ({ ...p, faqsOrder: newOrder }))}
                      sections={{
                        faqs: {
                          id: 'faqs',
                          title: makeSectionTitle('faqsOrder', 'faqs', 'faqsSectionTitle', 'Section 1: FAQs Content', 'faqsContentEnabled'),
                          content: (
                            <div className="space-y-4 bg-slate-50/50 p-6 border border-slate-100 rounded-sm">
                              <div className="space-y-1"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Title Header</label><input placeholder="FAQs Title" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.faqsTitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, faqsTitle: e.target.value }))} /></div>
                              <ImageUploadInput label="Hero Image" value={settings.faqsImage || ''} onChange={(url: string) => setSettings((p: any) => ({ ...p, faqsImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                            </div>
                          ),
                        },
                        'faqs-list': {
                          id: 'faqs-list',
                          title: makeSectionTitle('faqsOrder', 'faqs-list', 'faqsListSectionTitle', 'Section 2: Manage FAQs', 'faqsListEnabled'),
                          content: (
                            <div className="space-y-4">
                              <div className="flex items-center justify-between">
                                <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Questions List</label>
                                <button onClick={() => {
                                  const defaults = [
                                    { question: 'Guest Policy', answer: 'To ensure an intimate and comfortable celebration, only guests specifically named on the invitation will be accommodated. Plus ones are subject to the couple’s approval. We kindly ask for your understanding in respecting our guest list and seating arrangements.' },
                                    { question: 'What time should I arrive?', answer: 'The ceremony will begin promptly at 3:00 PM. We kindly recommend arriving at least 30 minutes early to allow time for seating and to enjoy the pre-ceremony ambiance.' },
                                    { question: 'Is there a dress code?', answer: 'Yes! Please refer to our “What to Wear” page for detailed guidelines on the Formal/Semi-Formal attire for sponsors and guests.' },
                                    { question: 'Is there parking available?', answer: 'Yes, parking spaces will be available at the ceremony/venue for guests’ convenience.' },
                                    { question: 'What should I bring?', answer: 'Please bring your mobile phone for QR code scanning at the reception entrance, along with a valid ID for verification upon entering the subdivision. This will help ensure a smooth check-in process.' },
                                    { question: 'Can I bring a plus one?', answer: 'Due to limited seating capacity, we are only able to accommodate guests who are listed on the invitation. Plus ones are subject to the couple’s approval. We truly appreciate your understanding.' },
                                    { question: 'Are kids welcome?', answer: 'While we adore your little ones, our wedding will be an adults-only celebration so everyone can fully relax and enjoy the evening.' },
                                    { question: 'Will the ceremony and reception be held at the same venue?', answer: 'The ceremony and reception will be held at separate venues. Please refer to the “When & Where” section for complete details and directions.' },
                                    { question: 'What time does the reception start?', answer: 'The reception will begin at 5:00 PM. Guests are encouraged to proceed to the reception venue after the ceremony.' },
                                    { question: 'Will transportation be provided between venues?', answer: 'Yes, transportation from the church to the reception venue will be available; however, seating is limited to 15 guests only.' },
                                    { question: 'Can I take photos during the ceremony?', answer: 'We kindly ask that guests refrain from taking photos during the ceremony and keep their phones on silent. We want everyone to be fully present with us in this special moment.' },
                                    { question: 'What happens if I arrive late?', answer: 'We kindly encourage guests to arrive on time, as the ceremony will begin promptly as scheduled. Late arrivals may be asked to wait for an appropriate moment before being seated to avoid disrupting the ceremony. If you think you may not make it to the ceremony on time, you may proceed directly to the reception venue, which will begin at 5:00 PM.' },
                                    { question: 'How do I RSVP?', answer: 'Please RSVP through our website or by following the instructions provided in your invitation. Kindly respond on or before the indicated date.' }
                                  ].map((f, i) => ({ ...f, id: `faq-${Date.now()}-${i}` }));
                                  setSettings((p: any) => ({ ...p, faqs: defaults }));
                                }} className="text-[10px] uppercase tracking-widest font-bold text-[#C55221] hover:text-[#1A1715] transition-colors cursor-pointer">Load Examples</button>
                              </div>
                              {settings.faqs && (
                                <DragDropContext onDragEnd={onFaqDragEnd}>
                                  <Droppable droppableId="faqs-list-inner">
                                    {(provided) => (
                                      <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-3">
                                        {settings.faqs.map((faq: any, index: number) => (
                                          // @ts-ignore
                                          <Draggable key={faq.id || index.toString()} draggableId={faq.id || index.toString()} index={index}>
                                            {(provided) => (
                                              <div ref={provided.innerRef} {...provided.draggableProps} className="flex items-start gap-3 p-4 border border-[#D6D0C4] rounded-sm bg-[#F8F6F1]/60 group">
                                                <div {...provided.dragHandleProps} className="mt-2 text-neutral-300 hover:text-[#1A1715] cursor-grab active:cursor-grabbing"><GripVertical size={20} /></div>
                                                <div className="flex-1 flex flex-col gap-2">
                                                  <input placeholder="Question" className="p-2 border-b border-[#D6D0C4] focus:border-[#C55221] outline-none bg-transparent w-full font-medium" value={faq.question || ''} onChange={(e) => { const u = [...settings.faqs]; u[index].question = e.target.value; setSettings((p: any) => ({ ...p, faqs: u })); }} />
                                                  <textarea placeholder="Answer" className="p-2 border-b border-[#D6D0C4] focus:border-[#C55221] outline-none bg-transparent w-full text-[#1A1715] min-h-[80px]" value={faq.answer || ''} onChange={(e) => { const u = [...settings.faqs]; u[index].answer = e.target.value; setSettings((p: any) => ({ ...p, faqs: u })); }} />
                                                  <div className="flex justify-end mt-2">
                                                    <button onClick={() => setSettings((p: any) => ({ ...p, faqs: p.faqs.filter((_: any, i: number) => i !== index) }))} className="text-[#C55221] text-xs px-2 py-1 hover:bg-[#C55221]/10 rounded-md uppercase tracking-wider font-bold cursor-pointer">Remove</button>
                                                  </div>
                                                </div>
                                              </div>
                                            )}
                                          </Draggable>
                                        ))}
                                        {provided.placeholder}
                                      </div>
                                    )}
                                  </Droppable>
                                </DragDropContext>
                              )}
                              <button onClick={() => setSettings((p: any) => ({ ...p, faqs: [...(p.faqs || []), { id: `faq-${Date.now()}`, question: '', answer: '' }] }))} className="text-xs uppercase tracking-widest text-white bg-slate-900 px-4 py-2 rounded-sm">+ Add FAQ</button>
                            </div>
                          ),
                        },
                        ...buildCustomSections('faqsCustomSections', 'faqsOrder'),
                      }}
                    />
                  </div>
                )}

                {/* ── RSVP ── */}
                {activeSettingsTab === 'RSVP' && (
                  <div className="space-y-4">
                    <div className="flex justify-between mb-4 border-b border-slate-100 pb-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 rounded-sm accent-slate-900" checked={settings.rsvpEnabled !== false} onChange={(e) => setSettings((p: any) => ({ ...p, rsvpEnabled: e.target.checked }))} />
                        <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Enable RSVP Page</span>
                      </label>
                      <Button onClick={() => isSectionLimitReached ? setIsUpgradeModalOpen(true) : openAddSectionModal('RSVP', 'rsvpCustomSections', 'rsvpOrder', ['rsvp', 'rsvp-form'], { rsvp: 'Section 1: RSVP Content', 'rsvp-form': 'Section 2: RSVP Form Settings' })} variant="outline" size="sm" className="text-[10px] uppercase tracking-widest font-bold">{isSectionLimitReached ? '+ Add Section 🔒' : '+ Add Section'}</Button>
                    </div>
                    <DraggableSectionList
                      order={settings.rsvpOrder || ['rsvp', 'rsvp-form']}
                      onOrderChange={(newOrder: string[]) => setSettings((p: any) => ({ ...p, rsvpOrder: newOrder }))}
                      sections={{
                        rsvp: {
                          id: 'rsvp',
                          title: makeSectionTitle('rsvpOrder', 'rsvp', 'rsvpSectionTitle', 'Section 1: RSVP Content', 'rsvpContentEnabled'),
                          content: (
                            <div className="space-y-4 bg-slate-50/50 p-6 border border-slate-100 rounded-sm">
                              <div className="space-y-1"><label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Title Header</label><input placeholder="RSVP Title" className="w-full border-b border-slate-100 p-2 bg-transparent" value={settings.rsvpPageTitle || ''} onChange={(e) => setSettings((p: any) => ({ ...p, rsvpPageTitle: e.target.value }))} /></div>
                              <div className="space-y-2 mt-1">
                                <div className="flex items-center justify-between">
                                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Description</label>
                                  
                                  {/* Aligns and Font size select grouped neatly */}
                                  <div className="flex items-center gap-2">
                                    <div className="flex bg-[#FFFEFB] rounded-lg border border-slate-200 p-0.5 shadow-2xs">
                                      {(["left", "center", "right", "justify"] as const).map(alignOpt => (
                                        <button
                                          key={alignOpt}
                                          type="button"
                                          onClick={() => setSettings((p: any) => ({ ...p, rsvpDescriptionAlignment: alignOpt }))}
                                          className={`p-1 text-[9px] uppercase tracking-wider font-bold transition-all rounded-sm px-2 cursor-pointer ${
                                            (settings.rsvpDescriptionAlignment || "center") === alignOpt ? "bg-slate-900 text-white" : "hover:bg-slate-50 text-slate-500"
                                          }`}
                                        >
                                          {alignOpt}
                                        </button>
                                      ))}
                                    </div>

                                    <div className="flex bg-[#FFFEFB] rounded-lg border border-slate-200 p-0.5 shadow-2xs">
                                      {(["base", "lg", "xl", "2xl"] as const).map(sizeOpt => (
                                        <button
                                          key={sizeOpt}
                                          type="button"
                                          onClick={() => setSettings((p: any) => ({ ...p, rsvpDescriptionFontSize: sizeOpt }))}
                                          className={`p-1 text-[8px] uppercase tracking-wider font-semibold transition-all rounded-sm px-2 cursor-pointer ${
                                            (settings.rsvpDescriptionFontSize || "base") === sizeOpt ? "bg-[#C55221] text-white" : "hover:bg-[#EFECE5] text-[#1A1715]"
                                          }`}
                                        >
                                          {sizeOpt}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                </div>

                                <WysiwygEditor 
                                  id="rsvp-settings-description"
                                  placeholder="We can't wait to share our special day with you..." 
                                  value={settings.rsvpDescription || ""} 
                                  onChange={(val) => setSettings((p: any) => ({ ...p, rsvpDescription: val }))} 
                                />
                              </div>
                              <ImageUploadInput label="Hero Image" value={settings.rsvpImage || ''} onChange={(url: string) => setSettings((p: any) => ({ ...p, rsvpImage: url }))} mediaLibrary={combinedMediaLibrary} onMediaLibraryUpdate={addToMediaLibrary} onDeleteImage={deleteFromMediaLibrary} />
                            </div>
                          ),
                        },
                        'rsvp-form': {
                          id: 'rsvp-form',
                          title: makeSectionTitle('rsvpOrder', 'rsvp-form', 'rsvpFormSectionTitle', 'Section 2: RSVP Form Settings', 'rsvpFormEnabled'),
                          content: (
                            <div className="space-y-4">
                              <div className="flex items-center justify-between py-2 border-b border-slate-100 pb-3">
                                <div className="flex flex-col">
                                  <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Floating RSVP Button</span>
                                  <span className="text-[10px] text-slate-400">Enable/Disable the floating RSVP button across pages</span>
                                </div>
                                <SectionToggle 
                                  enabled={settings.floatingRsvpEnabled !== false} 
                                  onToggle={() => {
                                    const next = { ...settings, floatingRsvpEnabled: settings.floatingRsvpEnabled === false ? true : false };
                                    setSettings(next);
                                    saveSettingsFast(next);
                                  }} 
                                />
                              </div>

                              <div className="flex items-center justify-between py-2">
                                <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Show Custom QR CODE</span>
                                <SectionToggle 
                                  enabled={settings.enableRsvpQrCode === true || settings.enableRsvpQrCode === 'true'} 
                                  onToggle={() => {
                                    const isQrCurrentlyEnabled = settings.enableRsvpQrCode === true || settings.enableRsvpQrCode === 'true';
                                    const next = { ...settings, enableRsvpQrCode: !isQrCurrentlyEnabled };
                                    setSettings(next);
                                    saveSettingsFast(next);
                                  }} 
                                />
                              </div>
                              {(settings.enableRsvpQrCode === true || settings.enableRsvpQrCode === 'true') && (
                                <div className="space-y-1 pt-2 animate-in fade-in slide-in-from-top-1 duration-300">
                                  <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">QR Code Link / Data</label>
                                  <input 
                                    placeholder="https://your-custom-rsvp-link.com" 
                                    className="w-full border-b border-slate-100 p-2" 
                                    value={settings.rsvpQrCodeLink || ''} 
                                    onChange={(e) => {
                                      const next = { ...settings, rsvpQrCodeLink: e.target.value };
                                      setSettings(next);
                                      saveSettingsFast(next);
                                    }} 
                                  />
                                </div>
                              )}

                              <div className="space-y-6 pt-4 border-t border-slate-100 mt-4">
                                <div className="flex items-center justify-between py-2">
                                  <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Embed External RSVP Form (Iframe)</span>
                                  <SectionToggle 
                                    enabled={settings.useExternalRsvpIframe === true || settings.useExternalRsvpIframe === 'true'} 
                                    onToggle={() => {
                                      const isIframeCurrentlyEnabled = settings.useExternalRsvpIframe === true || settings.useExternalRsvpIframe === 'true';
                                      const next = { ...settings, useExternalRsvpIframe: !isIframeCurrentlyEnabled };
                                      setSettings(next);
                                      saveSettingsFast(next);
                                    }} 
                                  />
                                </div>
                                {(settings.useExternalRsvpIframe === true || settings.useExternalRsvpIframe === 'true') && (
                                  <div className="space-y-2">
                                    <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Iframe URL</label>
                                    <input 
                                      placeholder="https://docs.google.com/forms/d/.../viewform?embedded=true" 
                                      className="w-full border-b border-slate-100 p-2 text-sm" 
                                      value={settings.rsvpIframeUrl || ''} 
                                      onChange={(e) => {
                                        const next = { ...settings, rsvpIframeUrl: e.target.value };
                                        setSettings(next);
                                        saveSettingsFast(next);
                                      }}
                                    />
                                    <p className="text-[9px] text-slate-400">Paste your Google Forms, Typeform, or other form embed URL here.</p>
                                  </div>
                                )}
                              </div>
                            </div>
                          ),
                        },
                        ...buildCustomSections('rsvpCustomSections', 'rsvpOrder'),
                      }}
                    />
                  </div>
                )}


                {/* ── PER-PAGE TAB ── */}
                {activeSettingsTab.startsWith('page::') && (() => {
                  const page = getPageForTab(activeSettingsTab);
                  if (!page) return null;
                  const pageIdx = (settings.customPages || []).findIndex((p: any) => p.id === page.id);
                  const pageUrl = getPublicSiteUrl(`/w/${settings.slug || 'my-wedding'}${page.isHome ? '' : `/${page.slug || ''}`}`);
                  const sectionsList = page.customSections || [];
                  const addSectionToPage = () => {
                    if (isSectionLimitReached) {
                      setIsUpgradeModalOpen(true);
                      return;
                    }
                    const newSec = {
                      id: `sec-${Date.now()}`,
                      title: 'New Section',
                      content: '',
                      enabled: true,
                      isCollapsed: true,
                      blocks: [],
                    };
                    setCustomPages((prev) => {
                      const pages = [...prev];
                      pages[pageIdx] = { ...page, customSections: [...(page.customSections || []), newSec] };
                      return pages;
                    });
                  };

                  return (
                    <div className="space-y-6">
                      {/* Layout Mode Quick Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-sm border border-[#D6D0C4] bg-[#FFFEFB]">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] uppercase tracking-widest font-bold text-[#1A1715]">
                              Single-Page Website Mode
                            </span>
                            <span className={`px-1.5 py-0.5 rounded-sm font-mono text-[9px] uppercase tracking-wider font-bold ${
                              settings.singlePageMode
                                ? 'bg-[#C55221]/10 text-[#C55221]'
                                : 'bg-[#EFECE5] text-[#524C44]'
                            }`}>
                              {settings.singlePageMode ? 'On' : 'Off'}
                            </span>
                          </div>
                          <p className="text-xs text-[#524C44] mt-0.5">
                            {settings.singlePageMode
                              ? 'Published pages stack vertically from top to bottom in your Main Navigation order with smooth anchor links.'
                              : 'Pages open separately. Turn this on anytime to combine all published pages into one scrollable website.'}
                          </p>
                        </div>
                        <SectionToggle
                          enabled={Boolean(settings.singlePageMode)}
                          onToggle={() => setSettings((p: any) => ({ ...p, singlePageMode: !p.singlePageMode }))}
                        />
                      </div>

                      {/* Page Header Card */}
                      <div className="bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm p-5 md:p-6 space-y-5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                          <div className="space-y-1.5">
                            <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                              Page Title (Menu Label)
                            </label>
                            <input
                              ref={pageTitleRef}
                              className="w-full rounded-sm border border-[#D6D0C4] bg-[#FFFEFB] px-3.5 py-2.5 text-sm font-serif font-bold text-[#1A1715] focus:outline-none focus:border-[#C55221] focus:ring-2 focus:ring-[#C55221]/15 transition-all"
                              value={page.title || ''}
                              onChange={(e) => {
                                setSettings(prev => {
                                  const pages = [...(prev.customPages || [])];
                                  pages[pageIdx] = { ...page, title: e.target.value };
                                  return { ...prev, customPages: pages };
                                });
                              }}
                              placeholder="Page title"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <label className="font-mono text-[10px] uppercase tracking-widest text-[#524C44] font-bold block">
                                URL Slug
                              </label>
                              <a
                                href={pageUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider font-semibold text-[#524C44] hover:text-[#C55221] transition-colors"
                              >
                                <ExternalLink size={11} />
                                Open Page
                              </a>
                            </div>
                            <div className="flex items-stretch border border-[#D6D0C4] rounded-sm bg-[#FFFEFB] focus-within:border-[#C55221] focus-within:ring-2 focus-within:ring-[#C55221]/15 transition-all overflow-hidden">
                              <span className="flex items-center px-3 bg-[#EFECE5] border-r border-[#D6D0C4] font-mono text-xs text-[#524C44] shrink-0">
                                /
                              </span>
                              <input
                                className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-sm font-mono text-[#1A1715] outline-none"
                                value={page.slug || ''}
                                onChange={(e) => {
                                  setSettings(prev => {
                                    const pages = [...(prev.customPages || [])];
                                    pages[pageIdx] = { ...page, slug: e.target.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') };
                                    return { ...prev, customPages: pages };
                                  });
                                }}
                                placeholder="page-slug"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="pt-4 border-t border-[#D6D0C4]/70 flex flex-wrap items-center justify-between gap-4">
                          <div className="flex flex-wrap items-center gap-5">
                            <label className="flex items-center gap-2.5 cursor-pointer select-none">
                              <button
                                type="button"
                                onClick={() => {
                                  setSettings(prev => {
                                    const pages = (prev.customPages || []).map((p: any, i: number) => ({ ...p, isHome: i === pageIdx }));
                                    return { ...prev, customPages: pages };
                                  });
                                }}
                                className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${page.isHome ? 'bg-[#C55221]' : 'bg-neutral-300'}`}
                              >
                                <div className={`w-4 h-4 rounded-full bg-[#FFFEFB] shadow-xs transition-transform ${page.isHome ? 'translate-x-4' : 'translate-x-0'}`} />
                              </button>
                              <span className="font-mono text-[10px] uppercase tracking-wider font-bold text-[#1A1715]">
                                Set as Home
                              </span>
                            </label>

                            <label className="flex items-center gap-2.5 cursor-pointer select-none">
                              <button
                                type="button"
                                onClick={() => {
                                  setSettings(prev => {
                                    const pages = [...(prev.customPages || [])];
                                    pages[pageIdx] = { ...page, showInNav: !(page.showInNav ?? true) };
                                    return { ...prev, customPages: pages };
                                  });
                                }}
                                className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${(page.showInNav ?? true) ? 'bg-emerald-600' : 'bg-neutral-300'}`}
                              >
                                <div className={`w-4 h-4 rounded-full bg-[#FFFEFB] shadow-xs transition-transform ${(page.showInNav ?? true) ? 'translate-x-4' : 'translate-x-0'}`} />
                              </button>
                              <span className="font-mono text-[10px] uppercase tracking-wider font-bold text-[#1A1715]">
                                Show in Menu
                              </span>
                            </label>

                            <label className="flex items-center gap-2.5 cursor-pointer select-none">
                              <button
                                type="button"
                                onClick={() => {
                                  setSettings(prev => {
                                    const pages = [...(prev.customPages || [])];
                                    pages[pageIdx] = { ...page, enabled: !(page.enabled ?? true) };
                                    return { ...prev, customPages: pages };
                                  });
                                }}
                                className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${(page.enabled ?? true) ? 'bg-emerald-600' : 'bg-neutral-300'}`}
                              >
                                <div className={`w-4 h-4 rounded-full bg-[#FFFEFB] shadow-xs transition-transform ${(page.enabled ?? true) ? 'translate-x-4' : 'translate-x-0'}`} />
                              </button>
                              <span className="font-mono text-[10px] uppercase tracking-wider font-bold text-[#1A1715]">
                                Published
                              </span>
                            </label>
                          </div>

                          <button
                            type="button"
                            onClick={() => setPageToDelete(page)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-red-200 bg-red-50/70 hover:bg-red-100 text-red-700 font-mono text-[10px] uppercase tracking-wider font-bold transition-colors cursor-pointer"
                          >
                            <Trash2 size={12} />
                            Delete Page
                          </button>
                        </div>
                      </div>

                      {/* Sections */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                          <h4 className="font-mono text-[10px] uppercase tracking-widest font-bold text-[#524C44]">
                            Sections ({sectionsList.length}) · Drag to Reorder
                          </h4>
                          {sectionsList.length > 0 && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSectionExpandSignal((prev) => ({ version: prev.version + 1, expanded: true }))}
                                className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#524C44] hover:text-[#C55221] transition-colors cursor-pointer"
                              >
                                Expand All
                              </button>
                              <span className="text-[#D6D0C4]">·</span>
                              <button
                                type="button"
                                onClick={() => setSectionExpandSignal((prev) => ({ version: prev.version + 1, expanded: false }))}
                                className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#524C44] hover:text-[#C55221] transition-colors cursor-pointer"
                              >
                                Collapse All
                              </button>
                            </div>
                          )}
                        </div>

                        {sectionsList.length === 0 ? (
                          <div className="border border-dashed border-[#D6D0C4] bg-[#F8F6F1]/60 rounded-sm py-12 px-6 text-center space-y-3">
                            <p className="font-serif text-lg font-bold text-[#1A1715]">No sections on this page yet</p>
                            <p className="text-xs text-[#524C44] max-w-sm mx-auto">
                              Add your first section to start building content, photos, RSVP blocks, or schedules for this page.
                            </p>
                            <button
                              type="button"
                              onClick={addSectionToPage}
                              className="inline-flex items-center gap-1.5 mt-2 bg-[#C55221] hover:bg-[#9F3E16] text-white font-mono text-[10px] uppercase tracking-widest font-bold px-5 py-2.5 rounded-sm transition-colors cursor-pointer"
                            >
                              <Plus size={13} />
                              {isSectionLimitReached ? 'Add First Section 🔒' : 'Add First Section'}
                            </button>
                          </div>
                        ) : (
                          <>
                            <DragDropContext onDragEnd={(result: DropResult) => {
                              if (!result.destination) return;
                              const secs = [...sectionsList];
                              const [removed] = secs.splice(result.source.index, 1);
                              secs.splice(result.destination.index, 0, removed);
                              setCustomPages((prev) => {
                                const pages = [...prev];
                                pages[pageIdx] = { ...page, customSections: secs };
                                return pages;
                              });
                            }}>
                              <Droppable droppableId="custom-page-sections">
                                {(provided) => (
                                  <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-3">
                                    {sectionsList.map((sec: any, secIdx: number) => {
                                      const DraggableAny = Draggable as any;
                                      return (
                                        <DraggableAny key={sec.id} draggableId={sec.id} index={secIdx}>
                                          {(provided: any) => (
                                            <CustomPageSectionRow
                                              sec={sec}
                                              secIdx={secIdx}
                                              page={page}
                                              pageIdx={pageIdx}
                                              setCustomPages={setCustomPages}
                                              pendingDeleteSection={pendingDeleteSection}
                                              setPendingDeleteSection={setPendingDeleteSection}
                                              combinedMediaLibrary={combinedMediaLibrary}
                                              addToMediaLibrary={addToMediaLibrary}
                                              deleteFromMediaLibrary={deleteFromMediaLibrary}
                                              isFreeAccount={isFreeAccount}
                                              isBlockLimitReached={isBlockLimitReached}
                                              setIsUpgradeModalOpen={setIsUpgradeModalOpen}
                                              provided={provided}
                                              weddingId={weddingId}
                                              rsvpDeadlineDefault={settings.rsvpDeadline}
                                              expandSignal={sectionExpandSignal}
                                            />
                                          )}
                                        </DraggableAny>
                                      );
                                    })}
                                    {provided.placeholder}
                                  </div>
                                )}
                              </Droppable>
                            </DragDropContext>

                            <button
                              type="button"
                              onClick={addSectionToPage}
                              className="w-full border border-dashed border-[#D6D0C4] hover:border-[#C55221] bg-[#F8F6F1]/50 hover:bg-[#C55221]/5 rounded-sm py-3 font-mono text-[10px] uppercase tracking-widest font-bold text-[#1A1715] hover:text-[#C55221] transition-colors cursor-pointer"
                            >
                              {isSectionLimitReached ? '+ Add Section 🔒' : '+ Add Section'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()}


              </div>

              <div className="h-24" />
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {addSectionModalConfig && (
        <AddSectionModal
          isOpen={addSectionModalConfig.isOpen}
          onClose={() => setAddSectionModalConfig((prev) => prev ? { ...prev, isOpen: false } : null)}
          sections={addSectionModalConfig.sections}
          onAdd={addSectionModalConfig.onAdd}
          mediaLibrary={combinedMediaLibrary}
          onMediaLibraryUpdate={addToMediaLibrary}
          onDeleteImage={deleteFromMediaLibrary}
          cloudinaryCloudName={settings.cloudinaryCloudName}
          cloudinaryUploadPreset={settings.cloudinaryUploadPreset}
        />
      )}

      {/* Delete Page Confirmation Modal */}
      <AnimatePresence>
        {pageToDelete && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-slate-900/65 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 10 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="bg-[#FFFEFB] max-w-sm w-full p-8 rounded-sm shadow-2xl relative overflow-hidden"
            >
              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center text-red-500 shrink-0">
                  <Trash2 size={24} />
                </div>
                <div>
                  <h3 className="font-display-impeccable font-bold text-xl text-slate-900 leading-none mb-1">Delete Page</h3>
                  <p className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">Action Required</p>
                </div>
              </div>
              
              <p className="text-slate-500 text-sm mb-8 leading-relaxed">
                Deleted pages are no longer available and will be permanently deleted in 30 days.
              </p>
              
              <div className="flex gap-3">
                <button
                  onClick={() => setPageToDelete(null)}
                  className="flex-1 px-4 py-3 border border-slate-100 text-slate-500 rounded-sm uppercase tracking-widest text-[9px] font-black hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDeletePage(pageToDelete)}
                  className="flex-1 px-4 py-3 bg-red-600 text-white rounded-sm uppercase tracking-widest text-[9px] font-black hover:bg-red-700 transition-colors"
                >
                  Confirm
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Delete Full Wedding Website Confirmation Modal */}
        {showDeleteSiteModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-[#1A1715]/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="bg-[#FFFEFB] border border-[#D6D0C4] max-w-md w-full p-7 rounded-sm shadow-2xl text-left space-y-5"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-sm bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shrink-0">
                  <ShieldAlert size={22} />
                </div>
                <div>
                  <h3 className="font-display-impeccable font-bold text-xl text-[#1A1715] leading-tight">
                    Delete Wedding Website
                  </h3>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-red-600 font-bold">
                    Permanent Action
                  </p>
                </div>
              </div>

              <p className="text-sm text-[#524C44] leading-relaxed">
                This will permanently delete your wedding website, all custom pages, media assets, guest RSVPs, seating plans, and registry claims. This cannot be undone.
              </p>

              <div className="space-y-2">
                <label className="font-mono text-[10px] uppercase tracking-wider text-[#524C44] font-bold block">
                  Type <span className="text-red-700">DELETE</span> to confirm
                </label>
                <input
                  type="text"
                  value={deleteSiteConfirmText}
                  onChange={(e) => setDeleteSiteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="w-full rounded-sm border border-[#D6D0C4] bg-[#F8F6F1]/50 px-3.5 py-2.5 text-sm font-mono text-[#1A1715] focus:bg-[#FFFEFB] focus:outline-none focus:border-red-500 transition-colors"
                />
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowDeleteSiteModal(false)}
                  className="flex-1 px-4 py-2.5 border border-[#D6D0C4] text-[#1A1715] rounded-sm font-mono uppercase tracking-widest text-[10px] font-bold hover:bg-[#EFECE5] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleteSiteConfirmText.trim().toUpperCase() !== 'DELETE'}
                  onClick={() => {
                    setShowDeleteSiteModal(false);
                    handleFullSiteDeletion();
                  }}
                  className="flex-1 px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-sm font-mono uppercase tracking-widest text-[10px] font-bold transition-colors cursor-pointer"
                >
                  Delete Permanently
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Delete Section Confirmation Modal */}
        {pendingDeleteSection && typeof pendingDeleteSection === 'object' && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-slate-900/65 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 10 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="bg-[#FFFEFB] max-w-sm w-full p-8 rounded-sm shadow-2xl relative overflow-hidden text-left"
            >
              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center text-red-500 shrink-0">
                  <Trash2 size={24} />
                </div>
                <div>
                  <h3 className="font-display-impeccable font-bold text-xl text-slate-900 leading-none mb-1">Delete Section</h3>
                  <p className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">Action Required</p>
                </div>
              </div>
              
              <p className="text-slate-500 text-sm mb-8 leading-relaxed">
                Are you sure you want to delete <span className="font-semibold text-slate-900">"{pendingDeleteSection?.title || 'this section'}"</span>? This will permanently remove this section and all of its content.
              </p>
              
              <div className="flex gap-3">
                <button
                  onClick={() => setPendingDeleteSection(null)}
                  className="flex-1 px-4 py-3 border border-slate-100 text-slate-400 rounded-sm uppercase tracking-widest text-[9px] font-black hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (!pendingDeleteSection) return;
                    const { type, sectionId, orderKey, customSectionsKey, pageIdx, secIdx } = pendingDeleteSection;
                    if (type === 'custom-page') {
                      if (pageIdx !== undefined && secIdx !== undefined) {
                        setCustomPages((prev: any) => {
                          const pages = [...prev];
                          const pageItem = pages[pageIdx];
                          if (pageItem) {
                            const secs = (pageItem.customSections || []).filter((_: any, i: number) => i !== secIdx);
                            pages[pageIdx] = { ...pageItem, customSections: secs };
                          }
                          return pages;
                        });
                      }
                    } else if (type === 'section') {
                      if (orderKey) {
                        confirmDeleteSection(orderKey, sectionId, customSectionsKey);
                      }
                    }
                    setPendingDeleteSection(null);
                  }}
                  className="flex-1 px-4 py-3 bg-[#C55221] text-white rounded-sm uppercase tracking-widest text-[9px] font-black hover:bg-[#9F3E16] transition-colors cursor-pointer"
                >
                  Confirm Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Add Guest Modal */}
        {isAddGuestModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={() => setIsAddGuestModalOpen(false)} />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="relative w-full max-w-md bg-[#FFFEFB] border border-[#D6D0C4] rounded-sm shadow-2xl overflow-hidden"
            >
              <div className="p-6 border-b border-[#D6D0C4]/60 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-[#1A1715]">Add New Guest</h3>
                  <p className="text-xs text-[#524C44] mt-1">Enter the details of the guest you'd like to add.</p>
                </div>
                <button onClick={() => setIsAddGuestModalOpen(false)} className="p-2 text-[#524C44]/75 hover:text-[#1A1715] hover:bg-[#EFECE5] rounded-full transition-colors cursor-pointer">
                  <X size={18} />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#1A1715] uppercase tracking-wider">First Name *</label>
                    <input 
                      autoFocus
                      type="text"
                      className="w-full p-2.5 border border-[#D6D0C4] rounded-lg text-sm bg-[#F8F6F1] focus:bg-[#FFFEFB] focus:border-[#C55221] transition-all outline-none"
                      placeholder="John"
                      value={newFirstName}
                      onChange={(e) => setNewFirstName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#1A1715] uppercase tracking-wider">Last Name *</label>
                    <input 
                      type="text"
                      className="w-full p-2.5 border border-[#D6D0C4] rounded-lg text-sm bg-[#F8F6F1] focus:bg-[#FFFEFB] focus:border-[#C55221] transition-all outline-none"
                      placeholder="Doe"
                      value={newLastName}
                      onChange={(e) => setNewLastName(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-[#1A1715] uppercase tracking-wider">Companion or Plus One (Optional)</label>
                  <div className="relative">
                    <Users size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#524C44]/75" />
                    <input 
                      type="text"
                      className="w-full pl-9 pr-4 py-2.5 border border-[#D6D0C4] rounded-lg text-sm bg-[#F8F6F1] focus:bg-[#FFFEFB] focus:border-[#C55221] transition-all outline-none"
                      placeholder="Jane Doe"
                      value={newCompanionName}
                      onChange={(e) => setNewCompanionName(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#1A1715] uppercase tracking-wider">Group / Category</label>
                    <select
                      value={newGuestGroup}
                      onChange={(e) => setNewGuestGroup(e.target.value)}
                      className="w-full p-2.5 border border-[#D6D0C4] rounded-lg text-xs bg-[#F8F6F1] focus:bg-[#FFFEFB] focus:border-[#C55221] transition-all outline-none cursor-pointer"
                    >
                      <option value="">Select Group</option>
                      <option value="Bride's Family">Bride's Family</option>
                      <option value="Bride's Friends">Bride's Friends</option>
                      <option value="Groom's Family">Groom's Family</option>
                      <option value="Groom's Friends">Groom's Friends</option>
                      <option value="Entourage / Bridal Party">Entourage / Bridal Party</option>
                      <option value="VIP Guests">VIP Guests</option>
                      <option value="Colleagues">Colleagues</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#1A1715] uppercase tracking-wider">Table Seating</label>
                    <select
                      value={newGuestTable}
                      onChange={(e) => setNewGuestTable(e.target.value)}
                      className="w-full p-2.5 border border-[#D6D0C4] rounded-lg text-xs bg-[#F8F6F1] focus:bg-[#FFFEFB] focus:border-[#C55221] transition-all outline-none cursor-pointer"
                    >
                      <option value="">Unassigned</option>
                      {availableTables.map(tKey => {
                        const stats = tableSeatStats[tKey];
                        const isFull = Boolean(stats?.isFull);
                        return (
                          <option key={tKey} value={tKey} disabled={isFull}>
                            {formatTableLabel(tKey)}{stats ? ` (${stats.seated}/${stats.capacity}${isFull ? ' - FULL' : ''})` : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                <div className="pt-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input 
                      type="checkbox"
                      checked={newGuestIsVip}
                      onChange={(e) => setNewGuestIsVip(e.target.checked)}
                      className="w-4 h-4 accent-[#C55221] rounded cursor-pointer"
                    />
                    <span className="text-xs font-bold text-[#1A1715] flex items-center gap-1.5">
                      <Crown size={14} className="text-[#C55221] shrink-0" />
                      <span>Mark as VIP Guest</span>
                    </span>
                  </label>
                </div>
              </div>

              <div className="p-6 bg-[#F8F6F1] border-t border-[#D6D0C4]/60 flex items-center justify-end gap-3">
                <Button 
                  variant="ghost" 
                  onClick={() => setIsAddGuestModalOpen(false)}
                  className="text-[#1A1715] hover:text-[#1A1715] hover:bg-neutral-200/70 font-bold text-xs uppercase tracking-widest"
                >
                  Cancel
                </Button>
                <Button 
                  onClick={handleAddManualRSVP}
                  disabled={!newFirstName.trim() || !newLastName.trim()}
                  className="bg-[#C55221] text-white hover:bg-[#9F3E16] px-6 font-bold text-xs uppercase tracking-widest disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  Add Guest
                </Button>
              </div>
            </motion.div>
          </div>
        )}

        {groupModalOpen && (
          <div className="fixed inset-0 z-[999] flex items-center justify-center p-6 bg-black/65 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 10 }}
              className="bg-[#FFFEFB] border border-[#D6D0C4] max-w-md w-full p-8 rounded-sm shadow-2xl relative overflow-hidden font-sans"
            >
              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 rounded-full bg-[#C55221]/10 flex items-center justify-center text-[#C55221] shrink-0">
                  <Users size={24} />
                </div>
                <div>
                  <h3 className="font-display-impeccable font-bold text-xl text-[#1A1715] leading-none mb-1">Group Selected Guests</h3>
                  <p className="text-[9px] uppercase tracking-widest text-[#524C44] font-bold">Group {selectedGuests.length} Guests</p>
                </div>
              </div>

              <div className="space-y-4 mb-6">
                <p className="text-[#1A1715] text-xs leading-relaxed">
                  Grouping these guests links their RSVPs together. When they RSVP on the website, they will see and respond for their entire group party automatically.
                </p>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-wider text-[#1A1715] block mb-1.5">Group Name / Party identifier</label>
                  <input
                    type="text"
                    value={groupInputName}
                    onChange={(e) => setGroupInputName(e.target.value)}
                    placeholder="e.g., Party of Hamor"
                    className="w-full bg-[#F8F6F1] border border-[#D6D0C4] focus:border-[#C55221] focus:bg-[#FFFEFB] outline-none rounded-sm py-2.5 px-3.5 text-sm text-[#1A1715] transition-all font-sans"
                  />
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setGroupModalOpen(false)}
                  className="flex-1 px-4 py-3 border border-[#D6D0C4] text-[#1A1715] rounded-sm uppercase tracking-widest text-[9px] font-black hover:bg-[#F8F6F1] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={submitGroupSelectedGuests}
                  className="flex-1 px-4 py-3 bg-[#C55221] hover:bg-[#9F3E16] text-white rounded-sm uppercase tracking-widest text-[9px] font-black transition-colors cursor-pointer"
                >
                  Group Selected
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {deleteConfirmModalOpen && (
          <div className="fixed inset-0 z-[999] flex items-center justify-center p-6 bg-black/65 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 10 }}
              className="bg-[#FFFEFB] border border-[#D6D0C4] max-w-md w-full p-8 rounded-sm shadow-2xl relative overflow-hidden font-sans"
            >
              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 rounded-full bg-[#C55221]/10 flex items-center justify-center text-[#C55221] shrink-0">
                  <Trash2 size={24} />
                </div>
                <div>
                  <h3 className="font-display-impeccable font-bold text-xl text-[#1A1715] leading-none mb-1">Delete Selected Guests</h3>
                  <p className="text-[9px] uppercase tracking-widest text-[#524C44] font-bold">Remove {selectedGuests.length} Guests</p>
                </div>
              </div>

              <p className="text-[#1A1715] text-xs mb-6 leading-relaxed">
                Are you sure you want to delete the <strong>{selectedGuests.length} selected guests</strong> and their registered companion records? This action is permanent and cannot be undone.
              </p>

              <div className="flex gap-3">
                <button
                  onClick={() => setDeleteConfirmModalOpen(false)}
                  className="flex-1 px-4 py-3 border border-[#D6D0C4] text-[#1A1715] rounded-sm uppercase tracking-widest text-[9px] font-black hover:bg-[#F8F6F1] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={submitDeleteSelectedGuests}
                  className="flex-1 px-4 py-3 bg-[#C55221] hover:bg-[#9F3E16] text-white rounded-sm uppercase tracking-widest text-[9px] font-black transition-colors cursor-pointer"
                >
                  Remove Guests
                </button>
              </div>
            </motion.div>
          </div>
        )}


      </AnimatePresence>

      {/* Global Unified Floating Actions Bar */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-3 bg-white/95 backdrop-blur-md border border-[#D6D0C4] shadow-2xl px-5 py-3 rounded-full transition-all duration-300 max-w-[95vw] sm:max-w-max overflow-x-auto overflow-y-hidden no-scrollbar">
        {selectedGuests.length > 0 ? (
          <>
            <button
              onClick={openGroupModal}
              className="bg-[#FFFEFB] hover:bg-[#EFECE5] text-[#1A1715] border border-[#D6D0C4] rounded-full py-2.5 px-4 font-sans text-[10px] font-black tracking-widest uppercase flex items-center gap-2 transition-all active:scale-95 cursor-pointer h-auto"
            >
              <Users size={12} className="text-[#1A1715] shrink-0" />
              <span>
                {selectedGuests.every(id => {
                  const g = rsvps.find(r => r.id === id);
                  return !!(g && g.group && g.group.trim() !== "");
                }) ? "Edit Group" : "Group Guests"} ({selectedGuests.length})
              </span>
            </button>
            <button
              onClick={handleBulkToggleVip}
              className="bg-[#FFFEFB] hover:bg-[#C55221]/10 text-[#1A1715] border border-[#D6D0C4] hover:border-[#C55221]/40 rounded-full py-2.5 px-4 font-sans text-[10px] font-black tracking-widest uppercase flex items-center gap-2 transition-all active:scale-95 cursor-pointer h-auto"
            >
              <Crown size={12} className="text-[#C55221] shrink-0" />
              <span>
                {selectedGuests.every(id => {
                  const g = rsvps.find(r => r.id === id);
                  return !!g?.isVip;
                }) ? "Remove VIP" : "Tag VIP"} ({selectedGuests.length})
              </span>
            </button>
            <button
              onClick={() => setSelectedGuests([])}
              className="bg-[#FFFEFB] hover:bg-[#EFECE5] text-[#1A1715] border border-[#D6D0C4] rounded-full py-2.5 px-4 font-sans text-[10px] font-black tracking-widest uppercase flex items-center gap-2 transition-all active:scale-95 cursor-pointer h-auto"
            >
              <X size={12} className="text-[#1A1715] shrink-0" />
              <span>Unselect</span>
            </button>
            
            {selectedGuests.some(id => {
              const g = rsvps.find(r => r.id === id);
              return !!(g && g.group && g.group.trim() !== "");
            }) && (
              <button
                onClick={handleUngroupSelectedGuests}
                className="bg-[#FFFEFB] hover:bg-[#EFECE5] text-[#1A1715] border border-[#D6D0C4] rounded-full py-2.5 px-4 font-sans text-[10px] font-black tracking-widest uppercase flex items-center gap-2 transition-all active:scale-95 cursor-pointer h-auto"
              >
                <UserMinus size={12} className="text-[#1A1715] shrink-0" />
                <span>Ungroup</span>
              </button>
            )}
            <button
              onClick={() => setDeleteConfirmModalOpen(true)}
              className="bg-[#C55221] hover:bg-[#9F3E16] text-white rounded-full py-2.5 px-4 font-sans text-[10px] font-black tracking-widest uppercase flex items-center gap-2 transition-all active:scale-95 cursor-pointer h-auto shadow-md"
            >
              <Trash2 size={12} className="text-white/90 shrink-0" />
              <span>Remove {selectedGuests.length} Selected</span>
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-4 bg-[#F8F6F1] p-1 rounded-full border border-[#D6D0C4] mr-2">
              <span className="text-[9px] uppercase tracking-[0.2em] font-black text-[#1A1715] pl-4 py-1">Publish Site</span>
              <SectionToggle
                enabled={settings.isPublished}
                onToggle={() => {
                  const next = { ...settings, isPublished: !settings.isPublished };
                  setSettings(next);
                  saveSettingsFast(next);
                }}
              />
            </div>

            <button 
              type="button"
              onClick={() => {
                const targetSlug = weddingId === 'preview-template-1' 
                  ? 'preview-template-1' 
                  : ((weddingId && weddingId.startsWith('preview-')) ? weddingId : (settings.slug || weddingId));
                
                const updated = { ...settings, isPublished: true };
                setSettings(updated);
                try {
                  localStorage.setItem(`saved_settings_${weddingId}`, JSON.stringify(updated));
                  if (updated.slug) {
                    localStorage.setItem(`saved_settings_${updated.slug}`, JSON.stringify(updated));
                  }
                } catch (e) {}
                saveSettingsFast(updated);
                
                navigate(`/site/${targetSlug}/home`);
              }}
              className="bg-[#EFECE5] hover:bg-[#C55221] text-[#1A1715] hover:text-white border border-[#D6D0C4] hover:border-[#C55221] px-5 py-3 rounded-full text-[10px] uppercase tracking-widest font-black transition-all flex items-center gap-2 select-none whitespace-nowrap h-auto cursor-pointer"
              title="View live wedding website in preview"
            >
              <Globe className="w-3.5 h-3.5" /> View Live Site
            </button>

<Button
  onClick={() => {
    if (hasChanges) {
      saveSettingsFast(settings);
    }
  }}
  disabled={savingSettings || !hasChanges}
  className={`rounded-full flex items-center justify-center gap-2 uppercase tracking-widest text-[10px] font-black transition-all px-5 py-3 h-auto border-none shadow-md ${
    hasChanges 
      ? 'bg-[#C55221] text-white hover:bg-[#9F3E16] hover:scale-[1.02] active:scale-95 cursor-pointer' 
      : 'bg-[#EFECE5] text-[#524C44]/75 cursor-not-allowed shadow-none'
  }`}
>
  {savingSettings ? (
    <><Loader2 size={14} className="animate-spin" /> Saving...</>
  ) : !hasChanges ? (
    <><CheckCircle2 size={14} className="text-emerald-600" /> Saved</>
  ) : (
    <><Save size={14} /> Save Changes</>
  )}
</Button>
          </>
        )}
      </div>

      <ImportResultsModal 
        results={importResults} 
        onClose={() => setImportResults(null)} 
      />

      <AnimatePresence>
        {isUpgradeModalOpen && (
          <div 
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[250] flex items-center justify-center p-4 overflow-y-auto"
            onClick={(e) => { if (e.target === e.currentTarget) { setIsUpgradeModalOpen(false); setHighlightedPlan(null); } }}
          >
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#F8F6F1] border border-[#D6D0C4] shadow-2xl rounded-sm w-full max-w-4xl p-6 md:p-10 relative overflow-hidden font-sans my-8"
            >
              <button
                onClick={() => { setIsUpgradeModalOpen(false); setHighlightedPlan(null); }}
                className="absolute top-5 right-5 p-2 bg-[#FFFEFB] hover:bg-[#EFECE5] border border-[#D6D0C4] rounded-full text-[#524C44] hover:text-[#1A1715] cursor-pointer flex items-center justify-center"
              >
                <X size={18} />
              </button>

              <div className="text-center max-w-2xl mx-auto mb-10">
                <p className="text-[10px] uppercase tracking-[0.34em] font-extrabold text-[#C55221] mb-2 leading-none">Transparent Pricing</p>
                <h2 className="font-display-impeccable font-bold text-3xl md:text-4xl text-[#1A1715] font-normal">Upgrade Your License</h2>
                <p className="text-xs text-[#1A1715] font-light mt-3 leading-relaxed">
                  No monthly subscriptions, no hidden cancellation fees. Upgrade your single digital license today.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch max-w-3xl mx-auto">
                {/* Basic / Free */}
                <div className="bg-[#FFFEFB] border border-[#D6D0C4] p-8 flex flex-col justify-between rounded-sm">
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-xs uppercase font-extrabold tracking-widest text-[#524C44]">Free Plan</h3>
                      <div className="mt-4 flex items-baseline">
                        <span className="text-4xl font-extrabold text-[#1A1715] tabular-nums">₱0</span>
                        <span className="text-xs text-[#524C44] font-medium ml-1">/ forever</span>
                      </div>
                      <p className="mt-3 text-[11px] text-[#524C44] font-medium leading-relaxed font-sans">{PLAN_FEATURES.free.summary}</p>
                    </div>
                    <ul className="space-y-3 pt-6 border-t border-[#D6D0C4]/60">
                      {PLAN_FEATURES.free.features.map(f => (
                        <li key={f} className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-[#524C44]/75 mt-0.5 shrink-0" />
                          <span className="text-[11px] text-[#1A1715] font-medium">{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-8">
                     <div className="w-full bg-[#EFECE5] border border-[#D6D0C4] text-[#524C44] py-3.5 text-[9px] uppercase font-black tracking-widest text-center rounded-sm">
                        {userProfile?.role === 'free' || !userProfile?.role ? 'Active Account' : 'Free Tier'}
                     </div>
                  </div>
                </div>

                {/* Standard */}
                <div className={`bg-[#FFFEFB] p-8 flex flex-col justify-between relative shadow-xl z-10 transition-all duration-300 rounded-sm ${highlightedPlan === 'standard' ? 'border-2 border-[#C55221] ring-4 ring-[#C55221]/15' : 'border-2 border-[#C55221]/70'}`}>
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#C55221] text-white text-[9px] uppercase tracking-widest font-black px-4 py-1 rounded-sm">
                    Most Popular
                  </div>
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-xs uppercase font-extrabold tracking-widest text-[#C55221]">Standard Plan</h3>
                      <div className="mt-4 flex items-baseline flex-wrap gap-2">
                        {((pricingData?.pricingTiers?.standard?.discount || 0) > 0 || promoDiscount > 0) ? (
                          <>
                            <span className="text-4xl font-extrabold text-[#1A1715] tabular-nums">₱{Math.round((pricingData?.pricingTiers?.standard?.price || 750) * (1 - (pricingData?.pricingTiers?.standard?.discount || 0) / 100) * (1 - promoDiscount / 100))}</span>
                            <span className="text-sm font-bold text-emerald-700 font-sans tabular-nums">(-{Math.round((1 - (1 - (pricingData?.pricingTiers?.standard?.discount || 0) / 100) * (1 - promoDiscount / 100)) * 100)}%)</span>
                            <span className="text-sm font-medium text-[#524C44]/75 line-through font-sans tabular-nums">₱{pricingData?.pricingTiers?.standard?.price || 750}</span>
                          </>
                        ) : (
                          <span className="text-4xl font-extrabold text-[#1A1715] tabular-nums">₱{pricingData?.pricingTiers?.standard?.price || 750}</span>
                        )}
                      </div>
                      <p className="mt-3 text-[11px] text-[#524C44] font-medium font-sans leading-relaxed">{PLAN_FEATURES.standard.summary}</p>
                    </div>
                    <ul className="space-y-3 pt-6 border-t border-[#D6D0C4]/60">
                      {PLAN_FEATURES.standard.features.map(f => (
                        <li key={f} className="flex items-start gap-2.5">
                          <Check className="w-4 h-4 text-[#C55221] mt-0.5 shrink-0" />
                          <span className="text-[11px] text-[#1A1715] font-medium">{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-8 space-y-4">
                    <div className="space-y-2">
                       <div className="flex gap-2">
                         <input
                           type="text"
                           placeholder="PROMOCODE"
                           value={promoCode}
                           onChange={e => setPromoCode(e.target.value)}
                           className="h-11 w-full border border-[#D6D0C4] px-4 text-sm font-bold uppercase tracking-widest outline-none focus:border-[#C55221] transition-colors bg-[#FFFEFB] rounded-sm"
                         />
                       </div>
                       {promoError && (
                         <p className="text-[10px] text-[#C55221] font-bold uppercase tracking-wider mt-1">{promoError}</p>
                       )}
                       {promoDiscount > 0 && !promoError && (
                         <p className="text-[10px] text-emerald-700 font-bold uppercase tracking-wider mt-1">✓ Promo Code Applied (-{promoDiscount}%)</p>
                       )}
                    </div>
                    {userProfile?.role === 'standard' ? (
                      <div className="w-full bg-[#F8F6F1] border border-[#D6D0C4] text-[#524C44]/75 py-3.5 text-[9px] uppercase font-black tracking-widest text-center rounded-sm">
                        Active Account
                      </div>
                    ) : (
                      <button 
                        onClick={() => handleUpgradeToPlan('standard')}
                        className="w-full bg-[#C55221] border-2 border-[#C55221] text-white py-3.5 text-[10px] uppercase font-black tracking-[0.2em] hover:bg-[#9F3E16] hover:border-[#9F3E16] transition-all shadow-md flex items-center justify-center gap-2 rounded-sm cursor-pointer font-sans"
                      >
                        UPGRADE TO STANDARD
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CHECKOUT POP UP MODAL */}
      <AnimatePresence>
        {checkoutPlan && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!isSubmittingCheckout) {
                  setCheckoutPlan(null);
                  setCheckoutStep(null);
                }
              }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#FFFEFB] w-full max-w-md relative z-[310] p-8 shadow-2xl rounded-sm overflow-hidden font-sans"
            >
              {checkoutStep === 'free_confirm' ? (
                <>
                  <div className="text-center mb-6">
                    <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-6">
                      <Check className="w-8 h-8 text-emerald-600" />
                    </div>
                    <h3 className="font-display-impeccable font-bold text-2xl text-slate-900 mb-2">Claim Free Promotion</h3>
                    <p className="text-xs text-slate-500 font-light leading-relaxed">
                      You are about to activate your upgraded <span className="font-bold text-slate-900">{checkoutPlan === 'standard' ? 'Standard' : 'Premium'} Tier</span> license for free.
                    </p>
                  </div>

                  <div className="space-y-4 mb-8">
                    <div className="p-4 bg-emerald-50/50 border border-emerald-150 rounded-sm flex items-center justify-between text-xs">
                       <div className="text-left font-sans">
                         <p className="text-[10px] uppercase font-bold tracking-widest text-emerald-600">Applied Promo Code</p>
                         <p className="text-xs font-extrabold text-emerald-950 uppercase tracking-widest font-mono mt-1">{promoCode.trim().toUpperCase()}</p>
                       </div>
                       <div className="text-right font-sans">
                         <p className="text-2xl font-black text-emerald-700">
                           ₱0.00
                         </p>
                         <p className="text-[9px] uppercase font-bold text-emerald-500 tracking-widest">
                           100% OFF CODE
                         </p>
                       </div>
                    </div>

                    <div className="p-4 bg-[#F8F6F1] border border-[#D6D0C4] rounded-sm text-left border-dashed">
                      <p className="text-[10px] uppercase font-bold text-[#1A1715] tracking-widest">Authenticity Guaranteed</p>
                      <p className="text-[10px] text-[#524C44] font-light leading-relaxed mt-1">
                        Original Price: <span className="line-through tabular-nums">₱{checkoutPlan === 'standard' ? '750' : '1,299'}.00</span>.<br/>
                        A fully active, verified 100% discount promotion will be loaded. GCash screenshots or admin manual approvals are not required.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 font-sans">
                    <button
                      onClick={() => handleCompleteCheckout('free_confirm')}
                      disabled={isSubmittingCheckout}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-4 text-[10px] uppercase font-black tracking-widest transition-all flex items-center justify-center gap-2 rounded-lg cursor-pointer border-none"
                    >
                      {isSubmittingCheckout ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Proceed Upgrade'}
                    </button>
                    <button
                      onClick={() => {
                        setCheckoutPlan(null);
                        setCheckoutStep(null);
                      }}
                      disabled={isSubmittingCheckout}
                      className="w-full bg-[#FFFEFB] text-[#524C44] py-3 text-[10px] uppercase font-extrabold tracking-widest hover:text-[#1A1715] transition-all rounded-lg border-none cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              ) : checkoutStep === 'options' ? (
                <>
                  <div className="text-center mb-8">
                    <div className="w-16 h-16 bg-[#C55221]/10 rounded-full flex items-center justify-center mx-auto mb-6">
                      <CreditCard className="w-8 h-8 text-[#C55221]" />
                    </div>
                    <h3 className="font-display-impeccable font-bold text-2xl text-[#1A1715] mb-2">Upgrade to {checkoutPlan === 'standard' ? 'Standard' : 'Premium'}</h3>
                    <p className="text-sm text-[#524C44] font-light leading-relaxed">
                      Choose your preferred payment method below to activate premium features.
                    </p>
                  </div>

                  <div className="space-y-4 mb-8">
                    <div className="bg-[#F8F6F1] p-6 rounded-sm border border-[#D6D0C4] mb-2 font-sans">
                      <div className="flex justify-between items-center mb-4">
                        <span className="text-xs uppercase font-bold text-[#524C44]">Order Summary</span>
                        <span className="bg-[#C55221]/10 text-[#C55221] text-[10px] uppercase font-black px-3 py-1 rounded-full">
                          {checkoutPlan === 'standard' ? 'Standard' : 'Premium'}
                        </span>
                      </div>
                      <div className="space-y-3">
                        <div className="flex justify-between text-sm">
                          <span className="text-slate-500">Original Price</span>
                          <span className="text-slate-900 font-medium line-through decoration-slate-300">₱{pricingData?.pricingTiers?.[checkoutPlan as any]?.price || (checkoutPlan === 'standard' ? 750 : 1299)}</span>
                        </div>
                        {(pricingData?.pricingTiers?.[checkoutPlan as any]?.discount || 0) > 0 && (
                          <div className="flex justify-between text-sm text-green-600 font-medium bg-green-50/50 px-2 py-1 rounded-md">
                            <span>Tier Discount</span>
                            <span>-{pricingData?.pricingTiers?.[checkoutPlan as any]?.discount || 0}%</span>
                          </div>
                        )}
                        {promoDiscount > 0 && (
                          <div className="flex justify-between text-sm text-emerald-600 font-medium bg-emerald-50/50 px-2 py-1 rounded-md">
                            <span>Promo Discount</span>
                            <span>-{promoDiscount}%</span>
                          </div>
                        )}
                        <div className="flex justify-between items-center pt-4 border-t border-slate-100">
                          <span className="text-base font-bold text-slate-900">Total Charged</span>
                          <span className="text-2xl font-black text-slate-950">
                            ₱{Math.max(0, Math.round((pricingData?.pricingTiers?.[checkoutPlan as any]?.price || (checkoutPlan === 'standard' ? 750 : 1299)) * (1 - (pricingData?.pricingTiers?.[checkoutPlan as any]?.discount || 0) / 100) * (1 - promoDiscount / 100)))}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* ALWAYS DISPLAY THE APPLIED PROMO CODE */}
                    <div className="p-4 bg-emerald-50/50 border border-emerald-150 rounded-sm flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-600 uppercase tracking-wider text-[10px] font-sans">Applied Promo Code:</span>
                      {promoDiscount > 0 ? (
                        <span className="font-extrabold text-emerald-700 bg-emerald-100/60 px-2 py-0.5 rounded tracking-widest uppercase font-mono">
                          {promoCode.trim().toUpperCase() || 'PROMO'} (-{promoDiscount}%)
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-400 uppercase text-[10px] font-sans">None</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      onClick={() => handleCompleteCheckout('messenger')}
                      className="w-full bg-[#0084FF] text-white py-4 text-[10px] uppercase font-extrabold tracking-widest hover:bg-[#0073e6] transition-all flex items-center justify-center gap-2 rounded-lg cursor-pointer border-none animate-in fade-in zoom-in duration-200 font-sans"
                    >
                      Buy via Messenger
                    </button>
                    <button
                      onClick={() => setCheckoutStep('gcash')}
                      className="w-full bg-[#0055EE] text-white py-4 text-[10px] uppercase font-extrabold tracking-widest hover:bg-[#0044cc] transition-all flex items-center justify-center gap-2 rounded-lg cursor-pointer border-none animate-in fade-in zoom-in duration-200 font-sans"
                    >
                      Buy Direct Via Gcash
                    </button>
                    <button
                      onClick={() => {
                        setCheckoutPlan(null);
                        setCheckoutStep(null);
                      }}
                      className="w-full bg-[#FFFEFB] text-slate-400 py-3 text-[10px] uppercase font-extrabold tracking-widest hover:text-slate-600 transition-all mt-2 cursor-pointer border-none font-sans"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-center mb-6">
                    <h3 className="font-display-impeccable font-bold text-2xl text-slate-900 mb-2">Direct GCASH Payment</h3>
                    <p className="text-xs text-slate-500 font-light leading-relaxed font-sans">
                      Scan the QR code and pay exactly <span className="font-bold text-slate-900 font-sans">₱{Math.max(0, Math.round((pricingData?.pricingTiers?.[checkoutPlan as any]?.price || (checkoutPlan === 'standard' ? 750 : 1299)) * (1 - (pricingData?.pricingTiers?.[checkoutPlan as any]?.discount || 0) / 100) * (1 - promoDiscount / 100)))}.00</span>
                    </p>
                  </div>

                  <div className="flex flex-col items-center gap-6 mb-6">
                    <div className="w-56 h-56 bg-[#FFFEFB] border border-slate-200 p-2 overflow-hidden flex items-center justify-center rounded-sm shadow-sm">
                      <img 
                        src={gcashQrUrl} 
                        alt="GCASH QR" 
                        className="w-full h-full object-contain"
                        onError={(e) => {
                          e.currentTarget.src = "https://res.cloudinary.com/dmiv8rshm/image/upload/v1717088000/gcash_qr_dummy.png";
                        }}
                      />
                    </div>
                    
                    <div className="w-full space-y-4 text-left">
                      <div className="p-4 bg-[#C55221]/5 border border-[#C55221]/20 rounded-sm text-center">
                        <p className="text-[10px] uppercase font-bold text-[#C55221] tracking-widest mb-1 font-sans">Account Holder</p>
                        <p className="text-sm font-bold text-[#1A1715] uppercase font-sans text-center w-full block">{gcashAccountName}</p>
                      </div>

                      {promoDiscount > 0 && (
                        <div className="py-2.5 px-4 bg-emerald-50 border border-emerald-200 rounded-lg text-center flex items-center justify-between text-xs">
                          <span className="font-medium text-[#1A1715] text-[10px] uppercase tracking-wider font-sans">Promo Applied:</span>
                          <span className="font-bold text-emerald-700 font-mono tracking-widest uppercase">{promoCode.toUpperCase()} (-{promoDiscount}%)</span>
                        </div>
                      )}

                      <div className="space-y-2">
                        <label className="text-[10px] uppercase tracking-widest font-bold text-[#524C44] block mb-1 font-sans">Reference Number</label>
                        <input
                          type="text"
                          required
                          placeholder="Enter 13-digit Reference Number"
                          className="w-full border border-[#D6D0C4] p-3.5 text-sm font-medium text-[#1A1715] focus:border-[#C55221] outline-none transition-colors bg-[#F8F6F1] rounded-lg font-sans"
                          value={checkoutRefNo}
                          onChange={(e) => setCheckoutRefNo(e.target.value)}
                        />
                      </div>

                      <div className="space-y-2 font-sans">
                        <ImageUploadInput 
                          label="Payment Proof (Screenshot)"
                          value={checkoutProofUrl}
                          onChange={(url) => setCheckoutProofUrl(url)}
                          onlyUpload={true}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      onClick={() => handleCompleteCheckout('gcash')}
                      disabled={isSubmittingCheckout || !checkoutProofUrl || !checkoutRefNo.trim()}
                      className="w-full bg-[#C55221] text-white py-4 text-[10px] uppercase font-extrabold tracking-widest hover:bg-[#9F3E16] transition-all flex items-center justify-center gap-2 disabled:opacity-50 rounded-lg border-none cursor-pointer font-sans"
                    >
                      {isSubmittingCheckout ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Submit Payment Request'}
                    </button>
                    <button
                      onClick={() => setCheckoutStep('options')}
                      disabled={isSubmittingCheckout}
                      className="w-full bg-[#FFFEFB] text-[#524C44] py-3 text-[10px] uppercase font-extrabold tracking-widest hover:text-[#1A1715] transition-all rounded-lg border-none cursor-pointer font-sans"
                    >
                      Back
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PURCHASE LIMIT MODAL (Server-Verified, Per-Event, Idempotent) */}
      <CapacityUpgradeModal
        isOpen={isPurchaseLimitModalOpen}
        onClose={() => setIsPurchaseLimitModalOpen(false)}
        weddingId={weddingId}
        coupleNames={settings?.coupleNames}
        userEmail={user?.email}
      />

      {savingSettings && (
        <div className="fixed inset-0 bg-white/70 backdrop-blur-[2px] z-[200] flex flex-col items-center justify-center animate-in fade-in duration-300">
          <div className="flex flex-col items-center gap-4 bg-[#FFFEFB] p-10 rounded-sm shadow-2xl border border-[#D6D0C4] scale-105">
            <Loader2 className="w-12 h-12 text-[#C55221] animate-spin" />
            <div className="text-center">
              <p className="text-[10px] uppercase tracking-[0.3em] font-extrabold text-[#1A1715]">Processing</p>
              <p className="text-[11px] uppercase tracking-widest text-[#524C44] mt-2 font-medium">Updating guest data...</p>
            </div>
          </div>
        </div>
      )}
      <FloatingMessengerButton />
    </div>
  </div>
</div>
  );
}