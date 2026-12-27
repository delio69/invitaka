import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { ImageUploadInput } from '@/components/ImageUploadInput';
import { MultiImageUploadInput } from '@/components/MultiImageUploadInput';
import { WysiwygEditor } from '@/components/WysiwygEditor';
import { Button } from '@/components/ui/button';
import { collection, query, where, onSnapshot, deleteDoc, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import { 
  Trash, ChevronUp, ChevronDown, GripVertical, Lock, Pencil, Plus, X as CloseIcon,
  Bold, Italic, Underline, Link as LinkIcon, List, ListOrdered, AlignLeft, AlignCenter, AlignRight, 
  AlignJustify, Sparkles, Image as ImageIcon, Layers, Eye, Smartphone, HelpCircle, FileText, CheckCircle
} from 'lucide-react';

import { SECTION_THEMES } from '@/lib/settings';

const CATEGORY_ROLE_MAP: Record<string, string[]> = {
  "Principal Sponsors": ["Principal Sponsor"],
  "Secondary Sponsors": ["Veil Sponsor", "Candle Sponsor", "Cord Sponsor"],
  "Bearer": ["Ring Bearer", "Bible Bearer", "Banner Bearer", "Coin Bearer"],
  "Flower Girls": ["Flower Girl"],
  "Wedding Party": ["Best Man", "Maid of Honor", "Groomsman", "Bridesmaid"]
};
const CATEGORIES = Object.keys(CATEGORY_ROLE_MAP);

// Active Live Countdown Component inside the builder preview
const CountdownPreview = ({ targetDate }: { targetDate: string }) => {
  const [timeLeft, setTimeLeft] = React.useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });

  React.useEffect(() => {
    const calculateTime = () => {
      const now = new Date().getTime();
      const target = targetDate ? new Date(targetDate).getTime() : new Date().getTime() + 1000 * 60 * 60 * 240; // default 10 days
      const diff = target - now;
      
      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 });
        return;
      }
      
      setTimeLeft({
        days: Math.floor(diff / (1000 * 60 * 60 * 24)),
        hours: Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
        minutes: Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)),
        seconds: Math.floor((diff % (1000 * 60)) / 1000),
      });
    };
    
    calculateTime();
    const timer = setInterval(calculateTime, 1000);
    return () => clearInterval(timer);
  }, [targetDate]);

  return (
    <div className="grid grid-cols-4 gap-2 text-center my-4 max-w-[280px] mx-auto select-none">
      {Object.entries(timeLeft).map(([unit, val]) => (
        <div key={unit} className="relative flex flex-col items-center justify-center bg-white border border-slate-100 p-2.5 rounded-xl shadow-[0_4px_12px_rgba(0,0,0,0.02)] overflow-hidden group">
          <div className="text-lg font-serif font-semibold text-slate-800 tracking-tight">{val.toString().padStart(2, '0')}</div>
          <div className="text-[7.5px] uppercase tracking-widest text-slate-400 font-extrabold mt-0.5">{unit}</div>
          <div className="absolute inset-x-0 bottom-0 h-[2px] bg-amber-500 opacity-40" />
        </div>
      ))}
    </div>
  );
};

// Interactive Live FAQ Accordion inside the builder preview
const FaqAccordionPreview = ({ items }: { items: any[] }) => {
  const [openIndex, setOpenIndex] = React.useState<number | null>(0);

  if (!items || items.length === 0) {
    return <div className="text-xs text-slate-400 italic text-center py-4 bg-slate-50 rounded-xl">No FAQ Questions Defined</div>;
  }

  return (
    <div className="space-y-1.5 mt-2 max-w-sm mx-auto">
      {items.map((item, idx) => (
        <div key={idx} className="border border-slate-100 rounded-lg overflow-hidden bg-white shadow-2xs transition-all text-left">
          <button
            type="button"
            onClick={() => setOpenIndex(openIndex === idx ? null : idx)}
            className="w-full text-left px-3.5 py-2.5 flex items-center justify-between font-serif text-xs font-bold text-slate-800 hover:bg-slate-50/80 transition-colors"
          >
            <span>{item.question || "Untitled Question"}</span>
            <ChevronDown size={12} className={`text-slate-400 transition-transform ${openIndex === idx ? 'rotate-180' : ''}`} />
          </button>
          
          {openIndex === idx && (
            <div className="px-3.5 pb-2.5 pt-1 text-[11px] text-slate-500 leading-relaxed border-t border-slate-50 bg-slate-50/10 font-sans">
              {item.answer || "Answer details will appear here..."}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

const ColorPaletteEditor = ({ colorsString, onChange }: { colorsString: string, onChange: (str: string) => void }) => {
    const colors = colorsString ? colorsString.split(',').map(s => {
        const [color, name] = s.split(':');
        return { color, name: name || color };
    }) : [];

    const addColor = () => onChange(colorsString ? `${colorsString},#FFFFFF:New` : "#FFFFFF:New");
    const removeColor = (idx: number) => onChange(colors.filter((_, i) => i !== idx).map(c => `${c.color}:${c.name}`).join(','));
    const updateColor = (idx: number, field: 'color' | 'name', val: string) => {
        const newColors = [...colors];
        newColors[idx][field] = val;
        onChange(newColors.map(c => `${c.color}:${c.name}`).join(','));
    };

    return (
        <div className="space-y-2">
            <label className="text-[10px] uppercase tracking-widest text-slate-500 font-bold block">Style Color Palette</label>
            <div className="grid grid-cols-1 gap-2">
                {colors.map((c, idx) => (
                    <div key={idx} className="flex gap-2 items-center bg-slate-50/85 p-2 rounded-xl border border-slate-100">
                        <input type="color" className="p-0 border border-slate-200 w-8 h-8 rounded-lg cursor-pointer shrink-0" value={c.color} onChange={e => updateColor(idx, 'color', e.target.value)} />
                        <input className="flex-grow border-b border-transparent hover:border-slate-200 focus:border-slate-900 px-1 py-0.5 text-xs bg-transparent outline-none font-medium text-slate-700" value={c.name || ''} onChange={e => updateColor(idx, 'name', e.target.value)} />
                        <Button type="button" variant="ghost" size="icon" className="h-7 w-7 rounded-lg" onClick={() => removeColor(idx)}><Trash size={12} className="text-red-500"/></Button>
                    </div>
                ))}
                <Button type="button" onClick={addColor} variant="outline" size="sm" className="w-full text-[10px] uppercase tracking-widest font-bold border-dashed hover:bg-slate-50 rounded-xl h-9">+ Add Color Tag</Button>
            </div>
        </div>
    )
};

const Switch = ({ enabled, onToggle }: { enabled: boolean, onToggle: () => void }) => (
  <button
    type="button"
    onClick={(e) => { e.stopPropagation(); onToggle(); }}
    className={`relative shrink-0 inline-flex h-5 w-10 items-center rounded-full transition-colors duration-200 focus:outline-none ${enabled ? 'bg-orange-500' : 'bg-slate-300'}`}
  >
    <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform duration-200 shadow-sm ${enabled ? 'translate-x-6' : 'translate-x-0.5'}`} />
  </button>
);

import { SortableGrid } from './SortableGrid';

export function CustomSectionEditor({ section, onChange, mediaLibrary, onMediaLibraryUpdate, onMediaLibraryDelete, cloudinaryCloudName, cloudinaryUploadPreset, isFreeAccount = false, isBlockLimitReached = false, onUpgradeClick, weddingId, rsvpDeadlineDefault }: any) {
  const [editingItem, setEditingItem] = React.useState<{blockIndex: number, itemIndex: number, item: any} | null>(null);
  const [localItem, setLocalItem] = React.useState<any>(null);
  const [isAddBlockModalOpen, setIsAddBlockModalOpen] = React.useState(false);
  const [pendingDeleteBlockIdx, setPendingDeleteBlockIdx] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (editingItem) {
      let item = { ...editingItem.item };
      if (item.name === undefined) item.name = '';
      if (item.image === undefined) item.image = '';
      if (item.description === undefined) item.description = '';
      if (item.role === undefined) item.role = '';
      if (item.category === undefined) item.category = '';
      
      if (!item.category && item.group) {
        item.category = item.group;
      }
      
      if (!item.category && item.role) {
        for (const [cat, roles] of Object.entries(CATEGORY_ROLE_MAP)) {
          if (roles.includes(item.role)) {
            item.category = cat;
            break;
          }
        }
      }
      setLocalItem(item);
    } else {
      setLocalItem(null);
    }
  }, [editingItem]);

  const saveEditedItem = () => {
    if (!editingItem || !localItem) return;
    const { blockIndex, itemIndex } = editingItem;
    
    const block = section.blocks[blockIndex];
    const currentItems = block.items || (block.images ? block.images.map((img: any) => typeof img === 'string' ? { image: img } : img) : []);
    let newItems = [...currentItems];
    
    if (itemIndex === -1) {
      newItems.push(localItem);
    } else {
      newItems[itemIndex] = localItem;
    }
    
    handleBlockChange(blockIndex, { items: newItems, images: newItems });
    setEditingItem(null);
  };

  const isBlockLocked = (block: any) => {
    return isFreeAccount && (block.id?.startsWith('b-') || section.id?.startsWith('sec-'));
  };

  const handleBlockChange = (blockIndex: number, updates: any) => {
    const newBlocks = [...(section.blocks || [])];
    newBlocks[blockIndex] = { ...newBlocks[blockIndex], ...updates };
    onChange({ ...section, blocks: newBlocks });
  };

  const handleBlockDelete = (blockIndex: number) => {
    const newBlocks = (section.blocks || []).filter((_: any, i: number) => i !== blockIndex);
    onChange({ ...section, blocks: newBlocks });
    setPendingDeleteBlockIdx(null);
  };

  const formatText = (tagOpen: string, tagClose: string, elementId: string) => {
    const txt = document.getElementById(elementId) as HTMLTextAreaElement;
    if (!txt) return;
    const s = txt.selectionStart;
    const e = txt.selectionEnd;
    const val = txt.value;
    const sel = val.substring(s, e);
    const rep = `${tagOpen}${sel || ""}${tagClose}`;
    const newVal = val.substring(0, s) + rep + val.substring(e);
    
    if (elementId === `section-desc-${section.id}`) {
      onChange({ ...section, content: newVal });
    } else if (elementId.startsWith('textarea-b-')) {
      const bIndex = parseInt(elementId.replace('textarea-b-', ''), 10);
      if (!isNaN(bIndex)) {
        handleBlockChange(bIndex, { text: newVal });
      }
    }
    
    setTimeout(() => {
      txt.focus();
      txt.setSelectionRange(s + tagOpen.length, s + tagOpen.length + (sel ? sel.length : 0));
    }, 50);
  };

  // Convert alignment and sizes for rendering inside the Live Canvas preview
  const getAlignmentClass = (alignOpt: string) => {
    if (alignOpt === 'left') return 'text-left';
    if (alignOpt === 'right') return 'text-right';
    if (alignOpt === 'justify') return 'text-justify';
    return 'text-center';
  };

  const getFontSizeClass = (sizeOpt: string) => {
    if (sizeOpt === 'base') return 'text-[13px]';
    if (sizeOpt === 'lg') return 'text-[15px]';
    if (sizeOpt === 'xl') return 'text-[18px] md:text-[20px] font-light leading-relaxed';
    if (sizeOpt === '2xl') return 'text-[22px] md:text-[24px] font-serif tracking-normal leading-relaxed';
    return 'text-[16px]';
  };

  return (
    <div className="space-y-6">
      
      {/* Centered content editor without Live Canvas */}
      <div className="w-auto mx-auto space-y-6 w-full">
        
        {/* CARDS CONFIGURATION */}
        <div className="space-y-5 bg-white rounded-2xl border border-slate-200/70 p-5 shadow-xs">
            {/* Header section editing */}
            <div className="space-y-1.5">
              <label className="text-[10px] uppercase tracking-widest text-slate-500 font-bold block">Section Header Title</label>
              <input 
                placeholder="Section Title Header (e.g., Entourage, Our Story, RSVP)" 
                className="w-full border-b border-slate-200 p-2.5 bg-transparent focus:border-orange-500 outline-none transition-colors font-serif text-lg text-slate-850" 
                value={section.title || ""} 
                onChange={e => onChange({ ...section, title: e.target.value || "" })} 
              />
            </div>

            {/* RICH TEXT EDITOR BOX FOR SECTION DESCRIPTION */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] uppercase tracking-widest text-slate-500 font-bold block">Intro Content (Rich Text)</label>
                <div className="flex gap-1 bg-slate-50 p-1 rounded-lg border border-slate-100">
                  {[
                    { val: 'left', icon: <AlignLeft size={14} /> },
                    { val: 'center', icon: <AlignCenter size={14} /> },
                    { val: 'right', icon: <AlignRight size={14} /> },
                    { val: 'justify', icon: <AlignJustify size={14} /> }
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => onChange({ ...section, alignment: opt.val, titleAlignment: opt.val === 'justify' ? 'left' : opt.val })}
                      className={`p-1.5 rounded-md transition-all ${
                        (section.alignment || 'center') === opt.val
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-400 hover:text-slate-600'
                      }`}
                    >
                      {opt.icon}
                    </button>
                  ))}
                </div>
              </div>
              <WysiwygEditor 
                id={`section-desc-${section.id}`}
                value={section.content || ""}
                onChange={(val) => onChange({ ...section, content: val })}
                placeholder="Tell your custom story, details, dress codes or message here..."
                fontSize={section.fontSize}
                onFontSizeChange={(val) => onChange({ ...section, fontSize: val })}
              />
            </div>

            {/* Multimedia controls */}
            <div className="space-y-4 pt-1.5">
              <ImageUploadInput 
                label="Background Cover" 
                value={section.image} 
                onChange={(url: any) => onChange({ ...section, image: url })} 
                mediaLibrary={mediaLibrary}
                onMediaLibraryUpdate={onMediaLibraryUpdate}
                onDeleteImage={onMediaLibraryDelete}
                cloudinaryCloudName={cloudinaryCloudName}
                cloudinaryUploadPreset={cloudinaryUploadPreset}
              />

              {section.image && (
                <div className="bg-slate-50 p-4 border border-slate-150/70 rounded-xl space-y-3.5">
                  <span className="text-[10px] uppercase tracking-widest text-slate-500 font-bold block">Background Section Styling</span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Full Page', value: 'full' },
                      { label: 'Boxed Size', value: 'medium' },
                      { label: 'Split Page', value: 'half' }
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChange({ ...section, imageSize: opt.value })}
                        className={`py-2 text-[10px] uppercase tracking-widest font-bold border transition-all rounded-lg h-10 ${
                          (section.imageSize || 'full') === opt.value
                            ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                            : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t border-slate-200/60">
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase tracking-widest text-slate-600 font-bold">Enable Parallax Effect</span>
                      <span className="text-[9px] text-slate-400">Animate background image on scroll</span>
                    </div>
                    <Switch
                      enabled={section.disableParallax !== true}
                      onToggle={() => onChange({ ...section, disableParallax: section.disableParallax === true ? false : true })}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* DRAGGABLE BLOCKS ACCORDION AREA */}
          <div className="p-5 bg-white rounded-2xl border border-slate-200/70 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold tracking-wide text-slate-800">Builder Blocks</h4>
                <p className="text-[11px] text-slate-400">Add interactive elements like FAQs, registries, dress guide inside this section.</p>
              </div>
              <span className="text-[9px] font-bold text-slate-400 bg-slate-50 px-2.5 py-1 rounded-full uppercase tracking-wider border border-slate-100">{(section.blocks || []).length} Blocks</span>
            </div>

            <div className="space-y-3 mt-4">
              {(section.blocks || []).map((block: any, bIndex: number) => {
                const locked = isBlockLocked(block);
                return (
                  <div 
                    key={block.id || bIndex} 
                    draggable={!locked}
                    onDragStart={(e) => {
                      if (locked) {
                        e.preventDefault();
                        return;
                      }
                      e.dataTransfer.setData("text/plain", bIndex.toString());
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      if (locked) {
                        e.preventDefault();
                        return;
                      }
                      e.preventDefault();
                      const sourceIdx = parseInt(e.dataTransfer.getData("text/plain"), 10);
                      if (isNaN(sourceIdx) || sourceIdx === bIndex) return;
                      const newBlocks = Array.from(section.blocks || []);
                      const [removed] = newBlocks.splice(sourceIdx, 1);
                      newBlocks.splice(bIndex, 0, removed);
                      onChange({ ...section, blocks: newBlocks });
                    }}
                    className={`relative p-4 border rounded-xl bg-slate-50/50 shadow-2xs hover:bg-slate-50 transition-colors border-slate-150/70 group`}
                  >
                    {/* Block Title & Controls Row */}
                    <div className="flex justify-between items-center mb-3">
                      <div className="flex items-center gap-2">
                        <div className="flex flex-col gap-0.5">
                          <button 
                            type="button"
                            disabled={bIndex === 0 || locked}
                            onClick={() => {
                              if (locked) return;
                              const blocks = [...(section.blocks || [])];
                              [blocks[bIndex], blocks[bIndex-1]] = [blocks[bIndex-1], blocks[bIndex]];
                              onChange({ ...section, blocks });
                            }}
                            className="p-1 hover:bg-slate-200 rounded-md disabled:opacity-30 disabled:hover:bg-transparent"
                          >
                            <ChevronUp size={12} className="text-slate-500" />
                          </button>
                          <button 
                            type="button"
                            disabled={bIndex === (section.blocks || []).length - 1 || locked}
                            onClick={() => {
                              if (locked) return;
                              const blocks = [...(section.blocks || [])];
                              [blocks[bIndex], blocks[bIndex+1]] = [blocks[bIndex+1], blocks[bIndex]];
                              onChange({ ...section, blocks });
                            }}
                            className="p-1 hover:bg-slate-200 rounded-md disabled:opacity-30 disabled:hover:bg-transparent"
                          >
                            <ChevronDown size={12} className="text-slate-500" />
                          </button>
                        </div>
                        
                        {!locked && <GripVertical size={13} className="text-slate-400 cursor-grab active:cursor-grabbing hover:text-slate-600" />}
                        <span className="text-[10px] uppercase font-bold text-slate-600 tracking-wider">
                          {block.type === 'heading' ? 'Heading ✦' : block.type === 'paragraph' ? 'Paragraph ✦' : block.type === 'gallery' ? 'Gallery ✦' : block.type === 'carousel' ? 'Carousel Slide ✦' : block.type === 'entourage' ? 'Guest Entourage ✦' : block.type === 'ceremonyReception' ? 'Ceremony Map ✦' : block.type === 'countdown' ? 'Countdown Block ✦' : block.type === 'faq' ? 'FAQ Accordion ✦' : block.type === 'rsvpForm' ? 'RSVP Registry ✦' : block.type === 'whatToWear' ? 'Attire Guidelines ✦' : block.type === 'ourStory' ? 'Our Story ✦' : block.type === 'video' ? 'Save-the-Date Video ✦' : block.type === 'timeline' ? 'Timeline ✦' : block.type === 'giftRegistry' ? 'Cash Registry ✦' : block.type === 'physicalGiftRegistry' ? 'Gift Registry ✦' : block.type === 'weddingHashtag' ? 'Wedding Hashtag ✦' : block.type === 'travelGuide' ? 'Travel Guide ✦' : block.type === 'contactInfo' ? 'Contact Details ✦' : block.type === 'announcements' ? 'Announcements ✦' : block.type === 'transportation' ? 'Transportation ✦' : block.type === 'customMonogram' ? 'Animated Monogram ✦' : block.type === 'threeImages' ? '3 Edge to Edge Images ✦' : 'Picture ✦'}
                        </span>
                        
                        {locked && (
                          <span className="text-[8px] uppercase font-extrabold tracking-wider text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md flex items-center gap-1 border border-amber-200">
                            🔒 Upgrade to unlock
                          </span>
                        )}
                      </div>

                      {/* Delete logic */}
                      {pendingDeleteBlockIdx === bIndex ? (
                        <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-150">
                          <span className="text-[9px] uppercase font-bold text-orange-600 px-1">Delete item?</span>
                          <button 
                            type="button"
                            onClick={() => handleBlockDelete(bIndex)}
                            className="px-2 py-1 bg-red-600 font-bold text-white text-[9px] uppercase rounded-md hover:bg-red-700 transition"
                          >
                            Yes
                          </button>
                          <button 
                            type="button"
                            onClick={() => setPendingDeleteBlockIdx(null)}
                            className="px-2 py-1 bg-slate-200 font-bold text-slate-700 text-[9px] uppercase rounded-md hover:bg-slate-350 transition"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button 
                          type="button" 
                          onClick={() => setPendingDeleteBlockIdx(bIndex)} 
                          className="text-slate-400 hover:text-red-500 p-1.5 rounded-lg hover:bg-red-50 hover:border-red-100 transition flex items-center justify-center opacity-0 group-hover:opacity-100"
                          title="Delete Block"
                        >
                          <Trash size={12} />
                        </button>
                      )}
                    </div>
                  
                  {/* Dynamic inputs based on Block Types */}
                  {block.type === 'heading' && (
                    <div className="space-y-2 mt-1">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Heading Alignment</label>
                        <div className="flex gap-1 bg-white/50 p-1 rounded-lg border border-slate-150">
                          {[
                            { val: 'left', icon: <AlignLeft size={13} /> },
                            { val: 'center', icon: <AlignCenter size={13} /> },
                            { val: 'right', icon: <AlignRight size={13} /> }
                          ].map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => handleBlockChange(bIndex, { alignment: opt.val })}
                              className={`p-1.5 rounded-md transition-all ${
                                (block.alignment || section.titleAlignment || 'center') === opt.val
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-400 hover:text-slate-600'
                              }`}
                            >
                              {opt.icon}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input 
                        placeholder="e.g., How they met, Special Details, Schedule..." 
                        className="w-full border-b border-transparent hover:border-slate-200 focus:border-slate-800 p-2 bg-transparent outline-none font-serif text-base text-slate-850" 
                        value={block.text || ""} 
                        onChange={e => handleBlockChange(bIndex, { text: e.target.value || "" })} 
                      />
                    </div>
                  )}
                  
                  {block.type === 'paragraph' && (
                    <div className="space-y-2 mt-1">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Paragraph Content (Rich Text)</label>
                        <div className="flex gap-1 bg-white/50 p-1 rounded-lg border border-slate-150">
                          {[
                            { val: 'left', icon: <AlignLeft size={13} /> },
                            { val: 'center', icon: <AlignCenter size={13} /> },
                            { val: 'right', icon: <AlignRight size={13} /> },
                            { val: 'justify', icon: <AlignJustify size={13} /> }
                          ].map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => handleBlockChange(bIndex, { alignment: opt.val })}
                              className={`p-1.5 rounded-md transition-all ${
                                (block.alignment || section.titleAlignment || 'center') === opt.val
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-400 hover:text-slate-600'
                              }`}
                            >
                              {opt.icon}
                            </button>
                          ))}
                        </div>
                      </div>
                      <WysiwygEditor 
                        id={`textarea-b-${bIndex}`}
                        placeholder="Type paragraph text here..." 
                        value={block.text || ""} 
                        onChange={(val) => handleBlockChange(bIndex, { text: val })} 
                        fontSize={block.fontSize}
                        onFontSizeChange={(val) => handleBlockChange(bIndex, { fontSize: val })}
                      />
                    </div>
                  )}

                  {block.type === 'countdown' && (
                    <div className="space-y-2 pt-1.5">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Countdown Alignment</label>
                        <div className="flex gap-1 bg-white/50 p-1 rounded-lg border border-slate-150">
                          {[
                            { val: 'left', icon: <AlignLeft size={13} /> },
                            { val: 'center', icon: <AlignCenter size={13} /> },
                            { val: 'right', icon: <AlignRight size={13} /> }
                          ].map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => handleBlockChange(bIndex, { alignment: opt.val })}
                              className={`p-1.5 rounded-md transition-all ${
                                (block.alignment || 'center') === opt.val
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-400 hover:text-slate-600'
                              }`}
                            >
                              {opt.icon}
                            </button>
                          ))}
                        </div>
                      </div>
                      <span className="text-[10px] uppercase tracking-widest text-slate-500 font-bold block">Date of Wedding Event</span>
                      <input
                        type="datetime-local"
                        value={block.date || ""}
                        onChange={e => handleBlockChange(bIndex, { date: e.target.value })}
                        className="w-full border p-2 text-xs mb-3 rounded-lg outline-none focus:border-slate-400 bg-slate-50/50"
                      />
                      <span className="text-[10px] uppercase tracking-widest text-slate-500 font-bold block">Section Title</span>
                      <input
                        type="text"
                        value={block.title || ""}
                        onChange={e => handleBlockChange(bIndex, { title: e.target.value })}
                        className="w-full border p-2 text-xs mb-3 rounded-lg outline-none focus:border-slate-400 bg-slate-50/50"
                        placeholder="e.g., The Big Day"
                      />
                      <span className="text-[10px] uppercase tracking-widest text-slate-500 font-bold block">Description</span>
                      <textarea
                        value={block.paragraph || ""}
                        onChange={e => handleBlockChange(bIndex, { paragraph: e.target.value })}
                        className="w-full border p-2 text-xs rounded-lg outline-none focus:border-slate-400 bg-slate-50/50 min-h-[60px]"
                        placeholder="e.g., We can't wait to celebrate with you!"
                      />
                    </div>
                  )}

                  {block.type === 'rsvpForm' && (
                    <div className="space-y-3.5 pt-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">RSVP Alignment</label>
                        <div className="flex gap-1 bg-white/50 p-1 rounded-lg border border-slate-150">
                          {[
                            { val: 'left', icon: <AlignLeft size={13} /> },
                            { val: 'center', icon: <AlignCenter size={13} /> },
                            { val: 'right', icon: <AlignRight size={13} /> }
                          ].map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => handleBlockChange(bIndex, { alignment: opt.val })}
                              className={`p-1.5 rounded-md transition-all ${
                                (block.alignment || 'center') === opt.val
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-400 hover:text-slate-600'
                              }`}
                            >
                              {opt.icon}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-bold block">Form Header Title</label>
                        <input 
                          placeholder="Will you be joining us?" 
                          className="w-full border-b border-slate-150 p-2 text-xs bg-transparent outline-none focus:border-orange-400" 
                          value={block.title || ""} 
                          onChange={e => handleBlockChange(bIndex, { title: e.target.value })} 
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-bold block">Instructional Text</label>
                        <input 
                          placeholder="Please let us know by..." 
                          className="w-full border-b border-slate-150 p-2 text-xs bg-transparent outline-none focus:border-orange-400" 
                          value={block.description || ""} 
                          onChange={e => handleBlockChange(bIndex, { description: e.target.value })} 
                        />
                      </div>
                      <div className="space-y-1.5 pt-2 border-t border-slate-100">
                        <label className="text-[9px] uppercase tracking-widest text-slate-600 font-bold block">RSVP Deadline</label>
                        <p className="text-[9px] text-slate-400 leading-relaxed">
                          Specify the final reply objective date. This date appears dynamically on the main RSVP form and initializes the countdown timer.
                        </p>
                        <input
                          type="date"
                          value={block.rsvpDeadline !== undefined ? block.rsvpDeadline : (rsvpDeadlineDefault || "")}
                          onChange={e => handleBlockChange(bIndex, { rsvpDeadline: e.target.value })}
                          className="w-full bg-slate-50 border border-slate-200 focus:border-orange-400 focus:bg-white outline-none rounded-xl py-2 px-3 text-xs text-slate-800 transition-all font-sans"
                        />
                      </div>
                      <div className="space-y-1.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-[9px] uppercase tracking-widest text-slate-600 font-bold">Show Custom QR CODE</span>
                        <Switch 
                          enabled={block.enableRsvpQrCode === true} 
                          onToggle={() => handleBlockChange(bIndex, { enableRsvpQrCode: !block.enableRsvpQrCode })} 
                        />
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                        <div className="flex flex-col">
                          <span className="text-[9px] uppercase tracking-widest text-slate-600 font-bold">Floating RSVP Button</span>
                          <span className="text-[8px] text-slate-400">Show button across all template sections/pages</span>
                        </div>
                        <Switch 
                          enabled={block.floatingRsvpEnabled !== false} 
                          onToggle={() => handleBlockChange(bIndex, { floatingRsvpEnabled: block.floatingRsvpEnabled === false ? true : false })} 
                        />
                      </div>
                      
                      {block.enableRsvpQrCode && (
                        <div className="space-y-1.5 pt-2 animate-in fade-in slide-in-from-top-1 duration-300">
                          <label className="text-[9px] uppercase tracking-widest text-slate-400 font-bold block">QR Destination URL</label>
                          <input 
                            type="url"
                            placeholder="https://your-custom-rsvp-link.com" 
                            className="w-full border-b border-slate-200 p-2 text-xs bg-transparent outline-none focus:border-orange-400" 
                            value={block.rsvpQrCodeLink || ""} 
                            onChange={e => handleBlockChange(bIndex, { rsvpQrCodeLink: e.target.value })} 
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {block.type === 'faq' && (
                    <div className="space-y-3.5 pt-1.5">
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">FAQ Header Alignment</label>
                        <div className="flex gap-1 bg-white/50 p-1 rounded-lg border border-slate-150">
                          {[
                            { val: 'left', icon: <AlignLeft size={13} /> },
                            { val: 'center', icon: <AlignCenter size={13} /> },
                            { val: 'right', icon: <AlignRight size={13} /> }
                          ].map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => handleBlockChange(bIndex, { alignment: opt.val })}
                              className={`p-1.5 rounded-md transition-all ${
                                (block.alignment || 'center') === opt.val
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-400 hover:text-slate-600'
                              }`}
                            >
                              {opt.icon}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3 bg-white p-3 border border-slate-150 rounded-xl shadow-3xs">
                        <div className="space-y-1">
                          <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Title</label>
                          <input 
                            placeholder="FAQ Header" 
                            className="w-full border-b border-slate-200 p-1 text-xs font-semibold bg-transparent outline-none focus:border-orange-400" 
                            value={block.title || ""} 
                            onChange={e => handleBlockChange(bIndex, { title: e.target.value })} 
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Subtext</label>
                          <input 
                            placeholder="RSVP Description" 
                            className="w-full border-b border-slate-200 p-1 text-xs bg-transparent outline-none focus:border-orange-400" 
                            value={block.description || ""} 
                            onChange={e => handleBlockChange(bIndex, { description: e.target.value })} 
                          />
                        </div>
                      </div>
                      
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] uppercase tracking-widest text-slate-550 font-bold">Frequently Asked Questions</span>
                        <button 
                          type="button"
                          onClick={() => {
                            const defaults = [
                              { question: 'What is the dress code?', answer: 'We would love to see you in our warm Semi-Formal attire.' },
                              { question: 'What time is the ceremony?', answer: 'Please arrive at 3:00 PM to celebrate with us.' },
                              { question: 'Can I bring a plus one?', answer: 'Due to strict guest boundaries we can only reserve seats for named guests.' }
                            ];
                            handleBlockChange(bIndex, { items: defaults });
                          }} 
                          className="text-[9px] uppercase tracking-widest font-bold text-orange-500 hover:text-orange-600 transition"
                        >
                          Load Defaults
                        </button>
                      </div>

                      <div className="space-y-3">
                        {(block.items || []).map((faq: any, faqIdx: number) => (
                          <div key={faqIdx} className="p-3 border border-slate-150 bg-white rounded-xl relative group">
                            <button 
                              type="button"
                              onClick={() => {
                                const items = (block.items || []).filter((_: any, i: number) => i !== faqIdx);
                                handleBlockChange(bIndex, { items });
                              }}
                              className="absolute -top-2 right-2 bg-white text-red-500 hover:bg-red-50 hover:text-red-700 shadow-xs border border-slate-150 rounded-full p-1 transition"
                            >
                              <Trash size={10} />
                            </button>
                            <div className="space-y-2">
                              <input 
                                placeholder="Question (e.g. Is there parking?)" 
                                className="w-full border-b border-slate-100 p-1 text-xs font-bold text-slate-800 focus:border-slate-800 outline-none bg-transparent" 
                                value={faq.question || ""} 
                                onChange={e => {
                                  const items = [...(block.items || [])];
                                  items[faqIdx].question = e.target.value;
                                  handleBlockChange(bIndex, { items });
                                }} 
                              />
                              <textarea 
                                placeholder="Answer..." 
                                className="w-full border border-slate-100 p-2 text-xs min-h-[50px] rounded-lg bg-slate-50/50 outline-none focus:bg-white transition" 
                                value={faq.answer || ""} 
                                onChange={e => {
                                  const items = [...(block.items || [])];
                                  items[faqIdx].answer = e.target.value;
                                  handleBlockChange(bIndex, { items });
                                }} 
                              />
                            </div>
                          </div>
                        ))}
                        <Button 
                          type="button"
                          onClick={() => {
                            const items = [...(block.items || []), { question: '', answer: '' }];
                            handleBlockChange(bIndex, { items });
                          }}
                          variant="outline"
                          className="w-full text-xs font-semibold hover:bg-slate-50 border-dashed rounded-xl"
                        >
                          + Add FAQ Row
                        </Button>
                      </div>
                    </div>
                  )}

                {(block.type === 'entourage' || block.type === 'carousel') && (
                  <div className="space-y-4 pt-1.5">
                     {block.type === 'entourage' && (
                       <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Entourage Title Alignment</label>
                          <div className="flex gap-1 bg-white/50 p-1 rounded-lg border border-slate-150">
                            {[
                              { val: 'left', icon: <AlignLeft size={13} /> },
                              { val: 'center', icon: <AlignCenter size={13} /> },
                              { val: 'right', icon: <AlignRight size={13} /> }
                            ].map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={() => handleBlockChange(bIndex, { alignment: opt.val })}
                                className={`p-1.5 rounded-md transition-all ${
                                  (block.alignment || 'center') === opt.val
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-400 hover:text-slate-600'
                                }`}
                              >
                                {opt.icon}
                              </button>
                            ))}
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[9px] uppercase tracking-widest text-slate-500 font-bold block">Entourage Title</label>
                            <input 
                              placeholder="Title (e.g. Principal Sponsors)" 
                              className="w-full border-b border-slate-150 p-2 text-xs bg-transparent outline-none focus:border-orange-400" 
                              value={block.title || ""} 
                              onChange={e => handleBlockChange(bIndex, { title: e.target.value })} 
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[9px] uppercase tracking-widest text-slate-500 font-bold block">Instructional Description</label>
                            <input 
                              placeholder="Short description..." 
                              className="w-full border-b border-slate-150 p-2 text-xs bg-transparent outline-none focus:border-orange-400" 
                              value={block.description || ""} 
                              onChange={e => handleBlockChange(bIndex, { description: e.target.value })} 
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-3 bg-slate-105 p-3 rounded-xl border border-slate-150/70">
                           <span className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">Image Frame Outline:</span>
                          <div className="flex gap-1">
                            {['circle', 'square', 'rounded'].map(shape => (
                              <button 
                                key={shape}
                                type="button"
                                onClick={() => handleBlockChange(bIndex, { imageShape: shape })}
                                className={`px-3 py-1 text-[9px] uppercase font-bold rounded-lg border transition-all ${
                                  block.imageShape === shape ? 'bg-slate-900 text-white border-slate-900 shadow-2xs' : 'bg-white text-slate-500 border-slate-200'
                                }`}
                              >
                                {shape}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                      {block.type === 'carousel' && (
                    <div className="space-y-4 mb-4 bg-white p-4 border border-slate-150 rounded-xl">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Carousel Text Alignment</label>
                        <div className="flex gap-1 bg-slate-50 p-1 rounded-lg border border-slate-100">
                          {[
                            { val: 'left', icon: <AlignLeft size={13} /> },
                            { val: 'center', icon: <AlignCenter size={13} /> },
                            { val: 'right', icon: <AlignRight size={13} /> },
                            { val: 'justify', icon: <AlignJustify size={13} /> }
                          ].map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => handleBlockChange(bIndex, { alignment: opt.val })}
                              className={`p-1.5 rounded-md transition-all ${
                                (block.alignment || 'center') === opt.val
                                  ? 'bg-white text-slate-900 shadow-sm'
                                  : 'text-slate-400 hover:text-slate-600'
                              }`}
                            >
                              {opt.icon}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input 
                        placeholder="Carousel Title" 
                        className="w-full border-b border-slate-150 p-2 text-sm font-serif text-slate-800 bg-transparent outline-none focus:border-orange-500" 
                        value={block.title || ''} 
                        onChange={e => handleBlockChange(bIndex, { title: e.target.value })} 
                      />

                      <WysiwygEditor 
                        id={`carousel-desc-${bIndex}`}
                        placeholder="Carousel Paragraph" 
                        value={block.description || ''} 
                        onChange={(val: string) => handleBlockChange(bIndex, { description: val })} 
                        fontSize={block.fontSize}
                        onFontSizeChange={(val) => handleBlockChange(bIndex, { fontSize: val })}
                      />
                    </div>
                  )}

                    {/* Stable ID logic & Sortable Grid */}
                    <SortableGrid
                      items={((block.items && Array.isArray(block.items) && block.items.length > 0) ? block.items : (Array.isArray(block.images) ? block.images : [])).map((rawItem: any, iIdx: number) => {
                        // Use persistent ID if it exists, otherwise generate one from image URL or index
                        // but avoid using bIndex which changes when blocks are reordered.
                        const baseId = typeof rawItem === 'string' ? rawItem : (rawItem.id || rawItem.image || `item-${iIdx}`);
                        const stableId = baseId.toString().replace(/[^a-zA-Z0-9]/g, '-');
                        
                        if (typeof rawItem === 'string') {
                          return { id: stableId, image: rawItem, name: '', role: '' };
                        }
                        return { ...rawItem, id: stableId };
                      })}
                      blockType={block.type}
                      imageShape={block.imageShape}
                      onReorder={(newItems: any) => handleBlockChange(bIndex, { items: newItems, images: newItems })}
                      onEdit={(iIdx: number, item: any) => setEditingItem({ blockIndex: bIndex, itemIndex: iIdx, item })}
                      onDelete={(iIdx: number) => {
                        const currentItems = (block.items && block.items.length > 0) ? block.items : (block.images || []);
                        const newItems = currentItems.filter((_: any, idx: number) => idx !== iIdx);
                        handleBlockChange(bIndex, { items: newItems, images: newItems });
                      }}
                      onAdd={() => {
                        const newItem = { id: Date.now().toString(), name: '', role: '', category: '', image: '', description: '' };
                        setEditingItem({ blockIndex: bIndex, itemIndex: -1, item: newItem });
                      }}
                    />
                  </div>
                )}

                {block.type === 'ceremonyReception' && (
                  <div className="space-y-4 pt-1.5">
                    <div className="p-3.5 bg-white border border-slate-150 rounded-xl space-y-3">
                      <span className="text-[9px] uppercase tracking-widest font-black text-slate-800">Ceremony Chapel Details</span>
                      <div className="space-y-2">
                         <input placeholder="Church / Ceremony Venue Label" className="w-full border-b p-1.5 text-xs bg-slate-50/10 focus:border-orange-500 outline-none" value={block.ceremony?.name || ''} onChange={e => handleBlockChange(bIndex, { ceremony: { ...block.ceremony, name: e.target.value } })} />
                         <input placeholder="Hour / Time (e.g., 3:00 PM)" className="w-full border-b p-1.5 text-xs bg-slate-50/10 focus:border-orange-500 outline-none" value={block.ceremony?.time || ''} onChange={e => handleBlockChange(bIndex, { ceremony: { ...block.ceremony, time: e.target.value } })} />
                         <input placeholder="Location Address" className="w-full border-b p-1.5 text-xs bg-slate-50/10 focus:border-orange-500 outline-none" value={block.ceremony?.address || ''} onChange={e => handleBlockChange(bIndex, { ceremony: { ...block.ceremony, address: e.target.value } })} />
                         <input placeholder="Google Map Coordinates URL" className="w-full border-b p-1.5 text-xs bg-slate-50/10 focus:border-orange-500 outline-none text-blue-500 font-mono" value={block.ceremony?.mapUrl || ''} onChange={e => handleBlockChange(bIndex, { ceremony: { ...block.ceremony, mapUrl: e.target.value } })} />
                         <ImageUploadInput 
                           label="Vibe Image for Ceremony" 
                           value={block.ceremony?.image} 
                           onChange={url => handleBlockChange(bIndex, { ceremony: { ...block.ceremony, image: url } })} 
                           mediaLibrary={mediaLibrary}
                           onMediaLibraryUpdate={onMediaLibraryUpdate}
                           onDeleteImage={onMediaLibraryDelete}
                         />
                      </div>
                    </div>
                    <div className="p-3.5 bg-white border border-slate-150 rounded-xl space-y-3">
                      <span className="text-[9px] uppercase tracking-widest font-black text-slate-800">Reception Party Details</span>
                      <div className="space-y-2">
                         <input placeholder="Reception Venue Label" className="w-full border-b p-1.5 text-xs bg-slate-50/10 focus:border-orange-500 outline-none" value={block.reception?.name || ''} onChange={e => handleBlockChange(bIndex, { reception: { ...block.reception, name: e.target.value } })} />
                         <input placeholder="Reception Hour" className="w-full border-b p-1.5 text-xs bg-slate-50/10 focus:border-orange-500 outline-none" value={block.reception?.time || ''} onChange={e => handleBlockChange(bIndex, { reception: { ...block.reception, time: e.target.value } })} />
                         <input placeholder="Reception Venue Address" className="w-full border-b p-1.5 text-xs bg-slate-50/10 focus:border-orange-500 outline-none" value={block.reception?.address || ''} onChange={e => handleBlockChange(bIndex, { reception: { ...block.reception, address: e.target.value } })} />
                         <input placeholder="Reception Map Link" className="w-full border-b p-1.5 text-xs bg-slate-50/10 focus:border-orange-500 outline-none text-blue-500 font-mono" value={block.reception?.mapUrl || ''} onChange={e => handleBlockChange(bIndex, { reception: { ...block.reception, mapUrl: e.target.value } })} />
                         <ImageUploadInput 
                           label="Vibe Image for Reception" 
                           value={block.reception?.image} 
                           onChange={url => handleBlockChange(bIndex, { reception: { ...block.reception, image: url } })} 
                           mediaLibrary={mediaLibrary}
                           onMediaLibraryUpdate={onMediaLibraryUpdate}
                           onDeleteImage={onMediaLibraryDelete}
                         />
                      </div>
                    </div>
                  </div>
                )}

                {block.type === 'threeImages' && (
                  <div className="space-y-4 pt-1.5 bg-white p-4 border border-slate-150 rounded-xl shadow-3xs">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">3 Edge-to-Edge Images Block</span>
                    <p className="text-[10px] text-slate-450 leading-relaxed">
                      This block places three images side-by-side with <strong>absolutely no gaps, paddings, or margins</strong>, filling the screen edge-to-edge. Perfect for clean panoramas or continuous landscape strips.
                    </p>
                    <div className="space-y-3">
                      <ImageUploadInput 
                        label="Image 1 (Left)"
                        value={block.image1 || ""}
                        onChange={url => handleBlockChange(bIndex, { image1: url })}
                        mediaLibrary={mediaLibrary}
                        onMediaLibraryUpdate={onMediaLibraryUpdate}
                        onDeleteImage={onMediaLibraryDelete}
                      />
                      <ImageUploadInput 
                        label="Image 2 (Center)"
                        value={block.image2 || ""}
                        onChange={url => handleBlockChange(bIndex, { image2: url })}
                        mediaLibrary={mediaLibrary}
                        onMediaLibraryUpdate={onMediaLibraryUpdate}
                        onDeleteImage={onMediaLibraryDelete}
                      />
                      <ImageUploadInput 
                        label="Image 3 (Right)"
                        value={block.image3 || ""}
                        onChange={url => handleBlockChange(bIndex, { image3: url })}
                        mediaLibrary={mediaLibrary}
                        onMediaLibraryUpdate={onMediaLibraryUpdate}
                        onDeleteImage={onMediaLibraryDelete}
                      />
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black block">Block Height (Desktop)</label>
                        <select 
                          className="w-full border-b p-1 text-xs outline-none bg-transparent"
                          value={block.height || "h-[320px]"}
                          onChange={e => handleBlockChange(bIndex, { height: e.target.value })}
                        >
                          <option value="h-[200px]">Short (200px)</option>
                          <option value="h-[320px]">Medium (320px)</option>
                          <option value="h-[450px]">Tall (450px)</option>
                          <option value="h-[600px]">Extra Tall (600px)</option>
                          <option value="h-screen">Full Screen (100vh)</option>
                          <option value="aspect-square">Square Proportions</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {block.type === 'gallery' && (
                  <div className="space-y-4 pt-1.5">
                    <div className="space-y-2 bg-slate-50/50 p-4 border border-slate-150 rounded-2xl">
                      <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Gallery Layout Columns</label>
                      <select 
                        className="w-full border border-slate-200 p-2.5 text-xs outline-none bg-white text-slate-700 rounded-xl focus:border-slate-400 focus:ring-1 focus:ring-slate-400 transition-all cursor-pointer"
                        value={block.columns || 3}
                        onChange={e => handleBlockChange(bIndex, { columns: parseInt(e.target.value) })}
                      >
                        <option value="1">1 Column Grid</option>
                        <option value="2">2 Columns Masonry</option>
                        <option value="3">3 Columns Masonry (Default)</option>
                        <option value="4">4 Columns Masonry</option>
                      </select>
                    </div>
                    <MultiImageUploadInput 
                      label="Upload Gallery Pictures"
                      urls={block.items || block.images || []}
                      onChange={urls => handleBlockChange(bIndex, { items: urls, images: urls })}
                      mediaLibrary={mediaLibrary}
                      onMediaLibraryUpdate={onMediaLibraryUpdate}
                      onDeleteImage={onMediaLibraryDelete}
                    />
                  </div>
                )}

                {block.type === 'image' && (
                  <div className="space-y-4 pt-1.5">
                    <ImageUploadInput 
                      label="Graphic Picture"
                      value={block.url}
                      onChange={url => handleBlockChange(bIndex, { url })}
                      mediaLibrary={mediaLibrary}
                      onMediaLibraryUpdate={onMediaLibraryUpdate}
                      onDeleteImage={onMediaLibraryDelete}
                    />
                    <div className="grid grid-cols-2 gap-3.5 bg-white p-3.5 border border-slate-150 rounded-xl">
                       <div className="space-y-1">
                          <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Display Percent Width</label>
                          <input type="number" min={10} max={100} className="w-full border-b p-1 text-xs outline-none focus:border-orange-400 text-slate-800 bg-transparent font-mono" value={block.width || 100} onChange={e => handleBlockChange(bIndex, { width: Math.min(100, Math.max(10, parseInt(e.target.value) || 100)) })} />
                       </div>
                       <div className="space-y-1">
                          <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Graphic Align</label>
                          <select className="w-full border-b p-1 text-xs outline-none bg-transparent text-slate-700" value={block.alignment || 'center'} onChange={e => handleBlockChange(bIndex, { alignment: e.target.value })}>
                             <option value="left">Left</option>
                             <option value="center">Center</option>
                             <option value="right">Right</option>
                          </select>
                       </div>
                    </div>
                  </div>
                )}

                {block.type === 'whatToWear' && (
                  <div className="space-y-6 pt-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Title/Content Alignment</label>
                      <div className="flex gap-1 bg-white/50 p-1 rounded-lg border border-slate-150">
                        {[
                          { val: 'left', icon: <AlignLeft size={13} /> },
                          { val: 'center', icon: <AlignCenter size={13} /> },
                          { val: 'right', icon: <AlignRight size={13} /> }
                        ].map((opt) => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => handleBlockChange(bIndex, { alignment: opt.val })}
                            className={`p-1.5 rounded-md transition-all ${
                              (block.alignment || 'center') === opt.val
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-400 hover:text-slate-600'
                            }`}
                          >
                            {opt.icon}
                          </button>
                        ))}
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-3 bg-white p-3 border border-slate-150 rounded-xl shadow-3xs">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Block Title</label>
                        <input 
                          placeholder="What to Wear" 
                          className="w-full border-b border-slate-200 p-1 text-xs font-semibold bg-transparent outline-none focus:border-orange-400" 
                          value={block.title || ""} 
                          onChange={e => handleBlockChange(bIndex, { title: e.target.value })} 
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Block Subtitle</label>
                        <input 
                          placeholder="Attire Guidelines" 
                          className="w-full border-b border-slate-200 p-1 text-xs bg-transparent outline-none focus:border-orange-400" 
                          value={block.description || ""} 
                          onChange={e => handleBlockChange(bIndex, { description: e.target.value })} 
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Left Column (Sponsors) */}
                      <div className="p-4 bg-white border border-slate-150 rounded-2xl space-y-4 shadow-3xs">
                        <span className="text-[10px] uppercase tracking-[0.2em] font-black text-slate-800 block">Left Column (Sponsors)</span>
                        <div className="space-y-3">
                          <div className="space-y-1">
                            <label className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">Column Title</label>
                            <input 
                              placeholder="Sponsors" 
                              className="w-full border-b border-slate-100 p-1.5 text-xs font-semibold focus:border-slate-900 outline-none bg-transparent" 
                              value={block.sponsorData?.title || ''} 
                              onChange={e => handleBlockChange(bIndex, { sponsorData: { ...(block.sponsorData || {}), title: e.target.value } })} 
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">Description Paragraph</label>
                            <textarea 
                              placeholder="Describe attire requirements..." 
                              className="w-full border border-slate-100 p-2 text-xs min-h-[80px] rounded-xl bg-slate-50/30 focus:bg-white outline-none focus:border-slate-300 transition-all font-sans" 
                              value={block.sponsorData?.text || ''} 
                              onChange={e => handleBlockChange(bIndex, { sponsorData: { ...(block.sponsorData || {}), text: e.target.value } })} 
                            />
                          </div>
                          <ImageUploadInput 
                            label="Reference Image"
                            value={block.sponsorData?.image}
                            onChange={url => handleBlockChange(bIndex, { sponsorData: { ...(block.sponsorData || {}), image: url } })}
                            mediaLibrary={mediaLibrary}
                            onMediaLibraryUpdate={onMediaLibraryUpdate}
                            onDeleteImage={onMediaLibraryDelete}
                            cloudinaryCloudName={cloudinaryCloudName}
                            cloudinaryUploadPreset={cloudinaryUploadPreset}
                          />
                          <div className="space-y-3 pt-2">
                             <div className="flex items-center justify-between">
                               <div className="space-y-0.5">
                                 <label className="text-[9px] uppercase tracking-widest text-slate-400 font-bold block">Recommended Colors</label>
                                 <p className="text-[8px] text-slate-400">Click circle to choose color</p>
                               </div>
                               <button 
                                 type="button"
                                 onClick={() => {
                                   const current = (block.sponsorData?.colors || "").split(',').filter(Boolean).length > 0 ? (block.sponsorData.colors.split(',').map((s: string) => { const [col, nam] = s.split(':'); return { color: col, name: nam || col }; })) : [{color: '#E5E4E2', name: 'Champagne'}, {color: '#818589', name: 'Slate'}, {color: '#1A1110', name: 'Onyx'}];
                                   const updated = [...current, { color: '#000000', name: 'New Color' }];
                                   handleBlockChange(bIndex, { sponsorData: { ...(block.sponsorData || {}), colors: updated.map((x: any) => `${x.color}:${x.name}`).join(',') } });
                                 }}
                                 className="text-[9px] uppercase tracking-widest font-black text-slate-900 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors shadow-sm active:scale-95"
                               >
                                 + Add
                               </button>
                             </div>
                             <div className="grid grid-cols-2 gap-2">
                               {(((block.sponsorData?.colors || "").split(',').filter(Boolean).length > 0) ? (block.sponsorData.colors.split(',').map((s: string) => { const [c, n] = s.split(':'); return { color: c, name: n || c }; })) : [{color: '#E5E4E2', name: 'Champagne'}, {color: '#818589', name: 'Slate'}, {color: '#1A1110', name: 'Onyx'}]).map((c: any, cIdx: number) => (
                                 <div key={cIdx} className="relative group/color p-2 bg-white rounded-xl border border-slate-100 flex items-center gap-3 shadow-3xs hover:border-slate-300 transition-all">
                                    <div className="relative group/picker">
                                      <input 
                                        type="color" 
                                        className="w-10 h-10 rounded-lg cursor-pointer border-none p-0 bg-transparent overflow-hidden" 
                                        value={c.color} 
                                        onChange={e => {
                                          const current = (block.sponsorData?.colors || "").split(',').filter(Boolean).length > 0 ? (block.sponsorData.colors.split(',').map((s: string) => { const [col, nam] = s.split(':'); return { color: col, name: nam || col }; })) : [{color: '#E5E4E2', name: 'Champagne'}, {color: '#818589', name: 'Slate'}, {color: '#1A1110', name: 'Onyx'}];
                                          current[cIdx] = { ...current[cIdx], color: e.target.value };
                                          handleBlockChange(bIndex, { sponsorData: { ...(block.sponsorData || {}), colors: current.map((x: any) => `${x.color}:${x.name}`).join(',') } });
                                        }} 
                                      />
                                      <div className="absolute inset-0 rounded-lg pointer-events-none border border-slate-200/50" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <input 
                                        className="w-full text-[9px] uppercase tracking-wider font-black border-none outline-none bg-transparent placeholder:text-slate-300" 
                                        placeholder="Color Name"
                                        value={c.name} 
                                        onChange={e => {
                                          const current = (block.sponsorData?.colors || "").split(',').filter(Boolean).length > 0 ? (block.sponsorData.colors.split(',').map((s: string) => { const [col, nam] = s.split(':'); return { color: col, name: nam || col }; })) : [{color: '#E5E4E2', name: 'Champagne'}, {color: '#818589', name: 'Slate'}, {color: '#1A1110', name: 'Onyx'}];
                                          current[cIdx] = { ...current[cIdx], name: e.target.value };
                                          handleBlockChange(bIndex, { sponsorData: { ...(block.sponsorData || {}), colors: current.map((x: any) => `${x.color}:${x.name}`).join(',') } });
                                        }} 
                                      />
                                      <div className="text-[7px] text-slate-400 font-mono uppercase truncate">{c.color}</div>
                                    </div>
                                    <button 
                                      type="button"
                                      onClick={() => {
                                        const current = block.sponsorData.colors.split(',').map((s: string) => { const [col, nam] = s.split(':'); return { color: col, name: nam || col }; });
                                        const updated = current.filter((_: any, i: number) => i !== cIdx);
                                        handleBlockChange(bIndex, { sponsorData: { ...(block.sponsorData || {}), colors: updated.map((x: any) => `${x.color}:${x.name}`).join(',') } });
                                      }}
                                      className="w-6 h-6 flex items-center justify-center rounded-md bg-slate-50 text-slate-400 group-hover/color:bg-red-50 group-hover/color:text-red-500 transition-colors"
                                    >
                                      ×
                                    </button>
                                 </div>
                               ))}
                             </div>
                          </div>
                        </div>
                      </div>

                      {/* Right Column (Guests) */}
                      <div className="p-4 bg-white border border-slate-150 rounded-2xl space-y-4 shadow-3xs">
                        <span className="text-[10px] uppercase tracking-[0.2em] font-black text-slate-800 block">Right Column (Guests)</span>
                        <div className="space-y-3">
                          <div className="space-y-1">
                            <label className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">Column Title</label>
                            <input 
                              placeholder="Guests" 
                              className="w-full border-b border-slate-100 p-1.5 text-xs font-semibold focus:border-slate-900 outline-none bg-transparent" 
                              value={block.guestData?.title || ''} 
                              onChange={e => handleBlockChange(bIndex, { guestData: { ...(block.guestData || {}), title: e.target.value } })} 
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">Description Paragraph</label>
                            <textarea 
                              placeholder="Describe attire requirements..." 
                              className="w-full border border-slate-100 p-2 text-xs min-h-[80px] rounded-xl bg-slate-50/30 focus:bg-white outline-none focus:border-slate-300 transition-all font-sans" 
                              value={block.guestData?.text || ''} 
                              onChange={e => handleBlockChange(bIndex, { guestData: { ...(block.guestData || {}), text: e.target.value } })} 
                            />
                          </div>
                          <ImageUploadInput 
                            label="Reference Image"
                            value={block.guestData?.image}
                            onChange={url => handleBlockChange(bIndex, { guestData: { ...(block.guestData || {}), image: url } })}
                            mediaLibrary={mediaLibrary}
                            onMediaLibraryUpdate={onMediaLibraryUpdate}
                            onDeleteImage={onMediaLibraryDelete}
                            cloudinaryCloudName={cloudinaryCloudName}
                            cloudinaryUploadPreset={cloudinaryUploadPreset}
                          />
                          <div className="space-y-3 pt-2">
                             <div className="flex items-center justify-between">
                               <div className="space-y-0.5">
                                 <label className="text-[9px] uppercase tracking-widest text-slate-400 font-bold block">Recommended Colors</label>
                                 <p className="text-[8px] text-slate-400">Click circle to choose color</p>
                               </div>
                               <button 
                                 type="button"
                                 onClick={() => {
                                   const current = (block.guestData?.colors || "").split(',').filter(Boolean).length > 0 ? (block.guestData.colors.split(',').map((s: string) => { const [col, nam] = s.split(':'); return { color: col, name: nam || col }; })) : [{color: '#F5F5DC', name: 'Beige'}, {color: '#704214', name: 'Sepia'}, {color: '#FDFCFB', name: 'Pearl'}];
                                   const updated = [...current, { color: '#000000', name: 'New Color' }];
                                   handleBlockChange(bIndex, { guestData: { ...(block.guestData || {}), colors: updated.map((x: any) => `${x.color}:${x.name}`).join(',') } });
                                 }}
                                 className="text-[9px] uppercase tracking-widest font-black text-slate-900 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors shadow-sm active:scale-95"
                               >
                                 + Add
                               </button>
                             </div>
                             <div className="grid grid-cols-2 gap-2">
                               {(((block.guestData?.colors || "").split(',').filter(Boolean).length > 0) ? (block.guestData.colors.split(',').map((s: string) => { const [c, n] = s.split(':'); return { color: c, name: n || c }; })) : [{color: '#F5F5DC', name: 'Beige'}, {color: '#704214', name: 'Sepia'}, {color: '#FDFCFB', name: 'Pearl'}]).map((c: any, cIdx: number) => (
                                 <div key={cIdx} className="relative group/color p-2 bg-white rounded-xl border border-slate-100 flex items-center gap-3 shadow-3xs hover:border-slate-300 transition-all">
                                    <div className="relative group/picker">
                                      <input 
                                        type="color" 
                                        className="w-10 h-10 rounded-lg cursor-pointer border-none p-0 bg-transparent overflow-hidden" 
                                        value={c.color} 
                                        onChange={e => {
                                          const current = (block.guestData?.colors || "").split(',').filter(Boolean).length > 0 ? (block.guestData.colors.split(',').map((s: string) => { const [col, nam] = s.split(':'); return { color: col, name: nam || col }; })) : [{color: '#F5F5DC', name: 'Beige'}, {color: '#704214', name: 'Sepia'}, {color: '#FDFCFB', name: 'Pearl'}];
                                          current[cIdx] = { ...current[cIdx], color: e.target.value };
                                          handleBlockChange(bIndex, { guestData: { ...(block.guestData || {}), colors: current.map((x: any) => `${x.color}:${x.name}`).join(',') } });
                                        }} 
                                      />
                                      <div className="absolute inset-0 rounded-lg pointer-events-none border border-slate-200/50" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <input 
                                        className="w-full text-[9px] uppercase tracking-wider font-black border-none outline-none bg-transparent placeholder:text-slate-300" 
                                        placeholder="Color Name"
                                        value={c.name} 
                                        onChange={e => {
                                          const current = (block.guestData?.colors || "").split(',').filter(Boolean).length > 0 ? (block.guestData.colors.split(',').map((s: string) => { const [col, nam] = s.split(':'); return { color: col, name: nam || col }; })) : [{color: '#F5F5DC', name: 'Beige'}, {color: '#704214', name: 'Sepia'}, {color: '#FDFCFB', name: 'Pearl'}];
                                          current[cIdx] = { ...current[cIdx], name: e.target.value };
                                          handleBlockChange(bIndex, { guestData: { ...(block.guestData || {}), colors: current.map((x: any) => `${x.color}:${x.name}`).join(',') } });
                                        }} 
                                      />
                                      <div className="text-[7px] text-slate-400 font-mono uppercase truncate">{c.color}</div>
                                    </div>
                                    <button 
                                      type="button"
                                      onClick={() => {
                                        const current = block.guestData.colors.split(',').map((s: string) => { const [col, nam] = s.split(':'); return { color: col, name: nam || col }; });
                                        const updated = current.filter((_: any, i: number) => i !== cIdx);
                                        handleBlockChange(bIndex, { guestData: { ...(block.guestData || {}), colors: updated.map((x: any) => `${x.color}:${x.name}`).join(',') } });
                                      }}
                                      className="w-6 h-6 flex items-center justify-center rounded-md bg-slate-50 text-slate-400 group-hover/color:bg-red-50 group-hover/color:text-red-500 transition-colors"
                                    >
                                      ×
                                    </button>
                                 </div>
                                ))}
                             </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {block.type === 'ourStory' && (
                  <div className="space-y-4 pt-1.5 bg-white p-4 border border-slate-150 rounded-xl shadow-3xs">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Our Story Block Details</span>
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Story Title</label>
                        <input className="w-full border-b p-1.5 text-xs font-semibold outline-none focus:border-orange-400 bg-transparent" value={block.storyTitle || ""} onChange={e => handleBlockChange(bIndex, { storyTitle: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Narrative Content</label>
                        <textarea className="w-full border p-2 text-xs min-h-[100px] rounded-xl outline-none focus:border-slate-400 bg-slate-50/50" value={block.narrative || ""} onChange={e => handleBlockChange(bIndex, { narrative: e.target.value })} />
                      </div>
                      <div className="space-y-1.5 pb-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black block">Layout Position / Alignment</label>
                        <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                          {[
                            { val: 'left', icon: <AlignLeft size={13} />, label: 'Left/Default' },
                            { val: 'center', icon: <AlignCenter size={13} />, label: 'Centered' },
                            { val: 'right', icon: <AlignRight size={13} />, label: 'Right' }
                          ].map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => handleBlockChange(bIndex, { alignment: opt.val })}
                              className={`p-1 px-2.5 rounded-md transition-all text-[10px] flex items-center gap-1 font-bold w-full justify-center ${
                                (block.alignment || (block.coupleImage ? 'left' : 'center')) === opt.val
                                  ? 'bg-white text-slate-900 shadow-3xs'
                                  : 'text-slate-400 hover:text-slate-600'
                              }`}
                              title={opt.label}
                            >
                              {opt.icon}
                              <span>{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                      <ImageUploadInput 
                        label="Couple Illustration / Graphic (Optional)"
                        value={block.coupleImage}
                        onChange={url => handleBlockChange(bIndex, { coupleImage: url })}
                        mediaLibrary={mediaLibrary}
                        onMediaLibraryUpdate={onMediaLibraryUpdate}
                        onDeleteImage={onMediaLibraryDelete}
                      />
                    </div>
                  </div>
                )}

                {block.type === 'video' && (
                  <div className="space-y-4 pt-1.5 bg-white p-4 border border-slate-150 rounded-xl shadow-3xs">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Save-the-Date Video</span>
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Video Block Title</label>
                        <input className="w-full border-b p-1.5 text-xs font-semibold outline-none focus:border-orange-400 bg-transparent" value={block.title || ""} onChange={e => handleBlockChange(bIndex, { title: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Video Link or URL</label>
                        <input className="w-full border-b p-1.5 text-xs outline-none focus:border-orange-400 bg-transparent font-mono" placeholder="YouTube, Vimeo, Google Drive, or raw .mp4 link" value={block.videoUrl || ""} onChange={e => handleBlockChange(bIndex, { videoUrl: e.target.value })} />
                        <div className="text-[10px] text-slate-400 mt-1 leading-relaxed bg-slate-50 p-2.5 rounded-lg border border-slate-100 space-y-1">
                          <p className="font-semibold text-slate-600">Supported Formats:</p>
                          <ul className="list-disc pl-4 space-y-0.5 font-sans">
                            <li><strong>YouTube:</strong> Standard, watch, or embed links</li>
                            <li><strong>Vimeo:</strong> Regular or share copy links (e.g., <code>vimeo.com/1201907533</code>)</li>
                            <li><strong>Google Drive:</strong> View links (e.g., <code>drive.google.com/file/d/.../view</code>)</li>
                            <li><strong>Direct File:</strong> Direct links ending in <code>.mp4</code>, <code>.mov</code>, etc.</li>
                          </ul>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Subtext Description</label>
                        <input className="w-full border-b p-1.5 text-xs outline-none focus:border-orange-400 bg-transparent" value={block.description || ""} onChange={e => handleBlockChange(bIndex, { description: e.target.value })} />
                      </div>
                    </div>
                  </div>
                )}

                {block.type === 'timeline' && (
                  <div className="space-y-4 pt-1.5 bg-white p-4 border border-slate-150 rounded-xl shadow-3xs">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Wedding Day Timeline Editor</span>
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Timeline Title</label>
                        <input className="w-full border-b p-1.5 text-xs font-semibold outline-none focus:border-orange-400 bg-transparent" value={block.title || ""} onChange={e => handleBlockChange(bIndex, { title: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Timeline Description</label>
                        <input className="w-full border-b p-1.5 text-xs outline-none focus:border-orange-400 bg-transparent" value={block.description || ""} onChange={e => handleBlockChange(bIndex, { description: e.target.value })} />
                      </div>
                      
                      <div className="space-y-2 pt-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[9px] uppercase tracking-widest text-slate-400 font-extrabold block">Timeline Schedule Milestone Events</label>
                          <button type="button" onClick={() => {
                            const current = block.items || [];
                            const updated = [...current, { time: "00:00 AM", label: "New Milestone Event", details: "Describe event milestone details..." }];
                            handleBlockChange(bIndex, { items: updated });
                          }} className="text-[9px] uppercase tracking-widest font-black text-slate-900 bg-slate-50 border border-slate-200 px-3 py-1 rounded-md hover:bg-slate-100">+ Add Milestone</button>
                        </div>
                        <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                          {(block.items || []).map((milestone: any, mIdx: number) => (
                            <div key={mIdx} className="p-3 bg-slate-50/50 border border-slate-100 rounded-xl space-y-2 relative group/milestone">
                              <div className="grid grid-cols-3 gap-2">
                                <input placeholder="1:30 PM" className="border-b p-1 text-xs outline-none focus:border-orange-400 bg-transparent font-mono" value={milestone.time || ""} onChange={e => {
                                  const current = [...(block.items || [])];
                                  current[mIdx] = { ...current[mIdx], time: e.target.value };
                                  handleBlockChange(bIndex, { items: current });
                                }} />
                                <input placeholder="Preparation" className="col-span-2 border-b p-1 text-xs outline-none focus:border-orange-400 bg-transparent font-semibold" value={milestone.label || ""} onChange={e => {
                                  const current = [...(block.items || [])];
                                  current[mIdx] = { ...current[mIdx], label: e.target.value };
                                  handleBlockChange(bIndex, { items: current });
                                }} />
                              </div>
                              <input placeholder="Details..." className="w-full border-b p-1 text-xs outline-none focus:border-orange-400 bg-transparent" value={milestone.details || ""} onChange={e => {
                                const current = [...(block.items || [])];
                                  current[mIdx] = { ...current[mIdx], details: e.target.value };
                                  handleBlockChange(bIndex, { items: current });
                              }} />
                              <button type="button" onClick={() => {
                                const current = (block.items || []).filter((_: any, idx: number) => idx !== mIdx);
                                handleBlockChange(bIndex, { items: current });
                              }} className="absolute top-2 right-2 text-slate-400 hover:text-red-500 opacity-0 group-hover/milestone:opacity-100 transition-opacity">×</button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {block.type === 'physicalGiftRegistry' && (
                  <div className="space-y-4 pt-1.5 bg-white p-4 border border-slate-150 rounded-xl shadow-3xs">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Physical Gift Registry Editor</span>
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Registry Title</label>
                        <input className="w-full border-b p-1.5 text-xs font-semibold outline-none focus:border-orange-450 bg-transparent" value={block.title || ""} onChange={e => handleBlockChange(bIndex, { title: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Registry Description / Instructions</label>
                          <select
                            value={block.fontSize || ""}
                            onChange={e => handleBlockChange(bIndex, { fontSize: e.target.value })}
                            title="Description Font Size (matches Paragraph sizes)"
                            className="text-[9px] bg-white border border-slate-200 rounded-lg px-2 py-0.5 focus:border-slate-800 outline-none font-bold text-slate-600 cursor-pointer"
                          >
                            <option value="">Auto (Match Paragraph)</option>
                            <option value="base">S</option>
                            <option value="lg">M</option>
                            <option value="xl">L</option>
                            <option value="2xl">XL</option>
                          </select>
                        </div>
                        <textarea className="w-full border p-2 text-xs min-h-[70px] rounded-xl outline-none focus:border-slate-400 bg-slate-50/50" value={block.description || ""} onChange={e => handleBlockChange(bIndex, { description: e.target.value })} />
                      </div>
                      
                      <div className="space-y-3 pt-2">
                        <div className="flex items-center justify-between border-b pb-1.5 border-slate-100">
                          <label className="text-[10px] uppercase tracking-widest text-slate-900 font-bold block">Registry Physical Gift Items</label>
                          <button type="button" onClick={() => {
                            const current = block.items || [];
                            const updated = [...current, { id: 'fg-' + Date.now() + Math.random().toString(36).substring(2, 5), name: "New Gift Item", description: "Describe this item...", image: "", quantity: 1, priority: "Medium", link: "" }];
                            handleBlockChange(bIndex, { items: updated });
                          }} className="text-[9px] uppercase tracking-widest font-black text-slate-900 bg-slate-50 border border-slate-200 px-3 py-1 rounded-md hover:bg-slate-100">+ Add Gift Item</button>
                        </div>

                        <div className="space-y-4 max-h-[400px] overflow-y-auto pr-1">
                          {(block.items || []).map((item: any, itemIdx: number) => (
                            <div key={item.id || itemIdx} className="p-4 bg-slate-50/50 border border-slate-200/60 rounded-xl space-y-3 relative group/item">
                              <button type="button" onClick={() => {
                                const current = (block.items || []).filter((_: any, idx: number) => idx !== itemIdx);
                                handleBlockChange(bIndex, { items: current });
                              }} className="absolute top-2 right-2 text-slate-400 hover:text-red-500 text-xs bg-white rounded-full p-1 border border-slate-100 shadow-3xs" title="Remove Gift Item">🗑️</button>

                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {/* Left column: Name, Description, Link */}
                                <div className="md:col-span-2 space-y-2">
                                  <div>
                                    <label className="text-[8px] uppercase tracking-widest text-slate-400 font-bold">Item Name</label>
                                    <input className="w-full border-b p-1 text-xs font-semibold outline-none focus:border-orange-450 bg-transparent" placeholder="e.g. Dyson Vacuum" value={item.name || ""} onChange={e => {
                                      const current = [...(block.items || [])];
                                      current[itemIdx] = { ...current[itemIdx], name: e.target.value };
                                      handleBlockChange(bIndex, { items: current });
                                    }} />
                                  </div>
                                  <div>
                                    <label className="text-[8px] uppercase tracking-widest text-slate-400 font-bold">Description</label>
                                    <input className="w-full border-b p-1 text-xs outline-none focus:border-orange-450 bg-transparent" placeholder="Details or notes about the item..." value={item.description || ""} onChange={e => {
                                      const current = [...(block.items || [])];
                                      current[itemIdx] = { ...current[itemIdx], description: e.target.value };
                                      handleBlockChange(bIndex, { items: current });
                                    }} />
                                  </div>
                                  <div>
                                    <label className="text-[8px] uppercase tracking-widest text-slate-400 font-bold">Purchase Link / Registry URL (Optional)</label>
                                    <input className="w-full border-b p-1 text-xs outline-none focus:border-orange-450 bg-transparent text-blue-600 font-mono" placeholder="e.g. https://amazon.com/dp/..." value={item.link || ""} onChange={e => {
                                      const current = [...(block.items || [])];
                                      current[itemIdx] = { ...current[itemIdx], link: e.target.value };
                                      handleBlockChange(bIndex, { items: current });
                                    }} />
                                  </div>
                                </div>

                                {/* Right column: Quantity, Priority */}
                                <div className="space-y-2">
                                  <div className="grid grid-cols-2 gap-2">
                                    <div>
                                      <label className="text-[8px] uppercase tracking-widest text-slate-400 font-bold">Quantity Needed</label>
                                      <input type="number" min="1" className="w-full border-b p-1 text-xs outline-none focus:border-orange-450 bg-transparent" value={item.quantity || 1} onChange={e => {
                                        const current = [...(block.items || [])];
                                        current[itemIdx] = { ...current[itemIdx], quantity: parseInt(e.target.value, 10) || 1 };
                                        handleBlockChange(bIndex, { items: current });
                                      }} />
                                    </div>
                                    <div>
                                      <label className="text-[8px] uppercase tracking-widest text-slate-400 font-bold">Priority</label>
                                      <select className="w-full border-b p-1 text-xs bg-transparent font-semibold outline-none focus:border-orange-450" value={item.priority || "Medium"} onChange={e => {
                                        const current = [...(block.items || [])];
                                        current[itemIdx] = { ...current[itemIdx], priority: e.target.value };
                                        handleBlockChange(bIndex, { items: current });
                                      }}>
                                        <option value="High">🔥 High</option>
                                        <option value="Medium">⚡ Medium</option>
                                        <option value="Low">💤 Low</option>
                                      </select>
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Image Input */}
                              <div className="pt-2">
                                <ImageUploadInput
                                  label="Gift Image (optional)"
                                  value={item.image || ""}
                                  onChange={(url: string) => {
                                    const current = [...(block.items || [])];
                                    current[itemIdx] = { ...current[itemIdx], image: url };
                                    handleBlockChange(bIndex, { items: current });
                                  }}
                                  mediaLibrary={mediaLibrary}
                                  onMediaLibraryUpdate={onMediaLibraryUpdate}
                                  onDeleteImage={onMediaLibraryDelete}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                    </div>
                  </div>
                )}

                {block.type === 'giftRegistry' && (
                  <div className="space-y-4 pt-1.5 bg-white p-4 border border-slate-150 rounded-xl shadow-3xs">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Cash Gift Registry / Monetary Portals Editor</span>
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Registry Title</label>
                        <input className="w-full border-b p-1.5 text-xs font-semibold outline-none focus:border-orange-450 bg-transparent" value={block.title || ""} onChange={e => handleBlockChange(bIndex, { title: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Cash Gift Instructions</label>
                          <select
                            value={block.fontSize || ""}
                            onChange={e => handleBlockChange(bIndex, { fontSize: e.target.value })}
                            title="Description Font Size (matches Paragraph sizes)"
                            className="text-[9px] bg-white border border-slate-200 rounded-lg px-2 py-0.5 focus:border-slate-800 outline-none font-bold text-slate-600 cursor-pointer"
                          >
                            <option value="">Auto (Match Paragraph)</option>
                            <option value="base">S</option>
                            <option value="lg">M</option>
                            <option value="xl">L</option>
                            <option value="2xl">XL</option>
                          </select>
                        </div>
                        <textarea className="w-full border p-2 text-xs min-h-[70px] rounded-xl outline-none focus:border-slate-400 bg-slate-50/50" value={block.description || ""} onChange={e => handleBlockChange(bIndex, { description: e.target.value })} />
                      </div>
                      
                      <div className="space-y-2 pt-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[9px] uppercase tracking-widest text-slate-400 font-extrabold block">Monetary Methods (GCash, Banks, etc.)</label>
                          <button type="button" onClick={() => {
                            const current = block.methods || [];
                            const updated = [...current, { type: "bank", name: "Bank Transfer", bankName: "BDO", accountName: "", accountNumber: "", qrImage: "" }];
                            handleBlockChange(bIndex, { methods: updated });
                          }} className="text-[9px] uppercase tracking-widest font-black text-slate-900 bg-slate-50 border border-slate-200 px-3 py-1 rounded-md hover:bg-slate-100">+ Add Method</button>
                        </div>
                        <div className="space-y-3">
                          {(block.methods || []).map((method: any, mIdx: number) => (
                            <div key={mIdx} className="p-3.5 bg-slate-50/50 border border-slate-100 rounded-xl space-y-2.5 relative group/method">
                              <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <label className="text-[8px] uppercase tracking-widest text-slate-400 font-bold">Method Portal Type</label>
                                  <select className="w-full border-b p-1 text-xs bg-transparent outline-none focus:border-orange-450 font-semibold" value={method.type || "gcash"} onChange={e => {
                                    const current = [...(block.methods || [])];
                                    current[mIdx] = { ...current[mIdx], type: e.target.value, name: e.target.value === "gcash" ? "GCash" : e.target.value === "paymaya" ? "Maya" : "Bank Transfer" };
                                    handleBlockChange(bIndex, { methods: current });
                                  }}>
                                    <option value="gcash">GCash</option>
                                    <option value="paymaya">Maya</option>
                                    <option value="bank">Bank Transfer</option>
                                  </select>
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[8px] uppercase tracking-widest text-slate-400 font-bold">Custom Display Name</label>
                                  <input className="w-full border-b p-1 text-xs outline-none focus:border-orange-450 bg-transparent" value={method.name || ""} onChange={e => {
                                    const current = [...(block.methods || [])];
                                    current[mIdx] = { ...current[mIdx], name: e.target.value };
                                    handleBlockChange(bIndex, { methods: current });
                                  }} />
                                </div>
                              </div>
                              
                              {method.type === 'bank' && (
                                <div className="space-y-1">
                                  <label className="text-[8px] uppercase tracking-widest text-slate-400 font-bold">Bank Bank / Network Name</label>
                                  <input className="w-full border-b p-1 text-xs outline-none focus:border-orange-450 bg-transparent font-medium" placeholder="e.g. BPI, BDO, Metrobank" value={method.bankName || ""} onChange={e => {
                                    const current = [...(block.methods || [])];
                                    current[mIdx] = { ...current[mIdx], bankName: e.target.value };
                                    handleBlockChange(bIndex, { methods: current });
                                  }} />
                                </div>
                              )}
                              
                              <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <label className="text-[8px] uppercase tracking-widest text-slate-400 font-bold font-mono">Account Name Holder</label>
                                  <input placeholder="A/C Holder Name" className="w-full border-b p-1 text-xs outline-none focus:border-orange-450 bg-transparent font-sans" value={method.accountName || ""} onChange={e => {
                                    const current = [...(block.methods || [])];
                                    current[mIdx] = { ...current[mIdx], accountName: e.target.value };
                                    handleBlockChange(bIndex, { methods: current });
                                  }} />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[8px] uppercase tracking-widest text-slate-400 font-bold font-mono">Mobile / Account Number</label>
                                  <input placeholder="Number digits" className="w-full border-b p-1 text-xs outline-none focus:border-orange-450 bg-transparent font-mono" value={method.accountNumber || ""} onChange={e => {
                                    const current = [...(block.methods || [])];
                                    current[mIdx] = { ...current[mIdx], accountNumber: e.target.value };
                                    handleBlockChange(bIndex, { methods: current });
                                  }} />
                                </div>
                              </div>
                              
                              <ImageUploadInput 
                                label="Portal QR Code Picture Upload"
                                value={method.qrImage}
                                onChange={url => {
                                  const current = [...(block.methods || [])];
                                  current[mIdx] = { ...current[mIdx], qrImage: url };
                                  handleBlockChange(bIndex, { methods: current });
                                }}
                                mediaLibrary={mediaLibrary}
                                onMediaLibraryUpdate={onMediaLibraryUpdate}
                                onDeleteImage={onMediaLibraryDelete}
                              />
                              
                              <button type="button" onClick={() => {
                                const current = (block.methods || []).filter((_: any, idx: number) => idx !== mIdx);
                                handleBlockChange(bIndex, { methods: current });
                              }} className="absolute top-2 right-2 text-slate-400 hover:text-red-500 opacity-0 group-hover/method:opacity-100 transition-opacity">×</button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {block.type === 'weddingHashtag' && (
                  <div className="space-y-4 pt-1.5 bg-white p-4 border border-slate-150 rounded-xl shadow-3xs">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Wedding Hashtag Element</span>
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Wedding Hashtag (Include #)</label>
                        <input className="w-full border-b p-1.5 text-sm font-bold text-orange-600 outline-none focus:border-orange-400 bg-transparent font-mono" placeholder="#JoyAndJoe2026" value={block.hashtag || ""} onChange={e => handleBlockChange(bIndex, { hashtag: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Tagline Subtext</label>
                        <input className="w-full border-b p-1.5 text-xs outline-none focus:border-orange-400 bg-transparent" value={block.subtext || ""} onChange={e => handleBlockChange(bIndex, { subtext: e.target.value })} />
                      </div>
                    </div>
                  </div>
                )}



                {block.type === 'announcements' && (
                  <div className="space-y-4 pt-1.5 bg-white p-4 border border-slate-150 rounded-xl shadow-3xs">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Wedding Day Announcements & Updates</span>
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Title</label>
                        <input className="w-full border-b p-1.5 text-xs font-semibold outline-none focus:border-orange-400 bg-transparent" value={block.title || ""} onChange={e => handleBlockChange(bIndex, { title: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Intro description text</label>
                        <input className="w-full border-b p-1.5 text-xs outline-none focus:border-orange-400 bg-transparent" value={block.description || ""} onChange={e => handleBlockChange(bIndex, { description: e.target.value })} />
                      </div>
                      
                      <div className="space-y-2 pt-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[9px] uppercase tracking-widest text-slate-400 font-extrabold block">Announcements Log</label>
                          <button type="button" onClick={() => {
                            const current = block.items || [];
                            const updated = [...current, { date: "New Date", text: "New announcements post content..." }];
                            handleBlockChange(bIndex, { items: updated });
                          }} className="text-[9px] uppercase tracking-widest font-black text-slate-900 bg-slate-50 border border-slate-200 px-3 py-1 rounded-md hover:bg-slate-100">+ Add Update</button>
                        </div>
                        <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                          {(block.items || []).map((ann: any, aIdx: number) => (
                            <div key={aIdx} className="p-3 bg-slate-50/50 border border-slate-100 rounded-xl space-y-2 relative group/ann">
                              <input placeholder="Header Tag" className="border-b p-1 text-xs outline-none focus:border-orange-400 bg-transparent font-black" value={ann.date || ""} onChange={e => {
                                const current = [...(block.items || [])];
                                current[aIdx] = { ...current[aIdx], date: e.target.value };
                                handleBlockChange(bIndex, { items: current });
                              }} />
                              <textarea placeholder="Announcement content..." className="w-full border p-1.5 text-xs bg-transparent outline-none focus:border-slate-300 rounded-lg min-h-[40px]" value={ann.text || ""} onChange={e => {
                                const current = [...(block.items || [])];
                                current[aIdx] = { ...current[aIdx], text: e.target.value };
                                handleBlockChange(bIndex, { items: current });
                              }} />
                              <button type="button" onClick={() => {
                                const current = (block.items || []).filter((_: any, idx: number) => idx !== aIdx);
                                handleBlockChange(bIndex, { items: current });
                              }} className="absolute top-2 right-2 text-slate-400 hover:text-red-500 opacity-0 group-hover/ann:opacity-100 transition-opacity">×</button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {block.type === 'transportation' && (
                  <div className="space-y-4 pt-1.5 bg-white p-4 border border-slate-150 rounded-xl shadow-3xs">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Transportation & Parking Information</span>
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Title</label>
                        <input className="w-full border-b p-1.5 text-xs font-semibold outline-none focus:border-orange-400 bg-transparent" value={block.title || ""} onChange={e => handleBlockChange(bIndex, { title: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Parking Guideline details</label>
                        <textarea className="w-full border p-2 text-xs min-h-[50px] rounded-xl outline-none focus:border-slate-400 bg-slate-50/50" value={block.parkingInfo || ""} onChange={e => handleBlockChange(bIndex, { parkingInfo: e.target.value })} />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Shuttle / Routing details</label>
                        <textarea className="w-full border p-2 text-xs min-h-[50px] rounded-xl outline-none focus:border-slate-400 bg-slate-50/50" value={block.shuttleInfo || ""} onChange={e => handleBlockChange(bIndex, { shuttleInfo: e.target.value })} />
                      </div>
                    </div>
                  </div>
                )}

                {block.type === 'customMonogram' && (
                  <div className="space-y-4 pt-1.5 bg-white p-4 border border-slate-150 rounded-xl shadow-3xs">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Animated Monogram Maker</span>
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Groom & Bride Initials</label>
                          <input className="w-full border-b p-1.5 text-xs font-semibold outline-none focus:border-orange-400 bg-transparent" placeholder="e.g. J & J" value={block.initials || ""} onChange={e => handleBlockChange(bIndex, { initials: e.target.value })} />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] uppercase tracking-widest text-slate-500 font-black">Wedding Date text</label>
                          <input className="w-full border-b p-1.5 text-xs outline-none focus:border-orange-400 bg-transparent" placeholder="e.g. June 16, 2026" value={block.date || ""} onChange={e => handleBlockChange(bIndex, { date: e.target.value })} />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] uppercase tracking-widest text-slate-400 font-bold">Animation Transition Effect</label>
                        <select className="w-full border p-2 text-xs outline-none bg-transparent text-slate-700 rounded-xl" value={block.animationStyle || 'pulse-slow'} onChange={e => handleBlockChange(bIndex, { animationStyle: e.target.value })}>
                          <option value="pulse-slow">Elegant Soft Pulse Anim</option>
                          <option value="spin-slow">Spacious Circular Rotation</option>
                          <option value="bounce-slow">Warm Levitation Float</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                  </div>
                );
              })}
          </div>

          {/* Add block button */}
          <div className="flex justify-center">
            <Button 
              type="button" 
              onClick={() => setIsAddBlockModalOpen(true)} 
              variant="outline" 
              className="w-full border-dashed border-slate-300 hover:border-slate-900 hover:bg-slate-50 text-[10px] uppercase tracking-[0.2em] font-bold py-5 rounded-2xl group transition h-14"
            >
              {isBlockLimitReached ? <span className="flex items-center gap-1.5 font-black text-amber-700 bg-amber-50 px-3 py-1.5 border border-amber-250/50 rounded-xl"><Lock size={12} className="text-amber-500 fill-amber-500" /> Max block count reached 🔒</span> : '+ Insert Block element'}
            </Button>
          </div>
        </div>

      </div>

      {/* Dynamic select block Modal */}
      <AnimatePresence>
        {isAddBlockModalOpen && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsAddBlockModalOpen(false)} className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" />
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white p-6 max-w-md w-full relative z-[210] rounded-2xl shadow-2xl font-sans">
               <div className="flex justify-between items-center mb-4">
                 <h3 className="font-serif text-lg font-bold text-slate-850">Choose Element Block</h3>
                 <button type="button" onClick={() => setIsAddBlockModalOpen(false)} className="text-slate-400 hover:text-slate-800"><CloseIcon size={18} /></button>
               </div>
               <div className="grid grid-cols-2 gap-2 max-h-[380px] overflow-y-auto pr-1">
                 {[
                   { type: 'heading', label: 'Heading', desc: 'Sleek custom text subtitle' },
                   { type: 'paragraph', label: 'Paragraph', desc: 'Rich style paragraph editor' },

                   { type: 'gallery', label: 'Masonry Gallery', desc: 'Grid/collages of photos' },
                   { type: 'threeImages', label: '3 Edge-to-Edge Images', desc: 'Renders 3 beautiful pictures side-by-side without any spacing/gaps', init: { image1: '', image2: '', image3: '', height: 'h-[320px]' } },
                   { type: 'carousel', label: 'Carousel', desc: 'Horizontal swipe picture carousel', init: { items: [] } },
                   { type: 'entourage', label: 'Entourage Columns', desc: 'Circular profile wedding list', init: { items: [] } },
                   { type: 'ceremonyReception', label: 'Map Place Card', desc: 'Ceremony details with direct link maps', init: { ceremony: {}, reception: {} } },
                   { type: 'countdown', label: 'Countdown Counter', desc: 'Real-time clock counter', init: { date: '' } },
                   { type: 'faq', label: 'FAQ Accordion', desc: 'Collapsing answers accordion', init: { items: [] } },
                   { type: 'rsvpForm', label: 'RSVP Checkin', desc: 'Simulated check-in QR link container', init: { title: '', description: '' } },
                    { type: 'ourStory', label: 'Our Story', desc: 'Narrative description template with couple image', init: { storyTitle: 'Our Story', narrative: 'We met in college...', coupleImage: '' } },
                    { type: 'video', label: 'Save-the-Date Video', desc: 'Embedded YouTube/Vimeo video player placeholder', init: { title: 'Save-the-Date Video', videoUrl: '', description: 'Watch our story here' } },
                    { type: 'timeline', label: 'Day Timeline', desc: 'Milestone schedules vertical timeline list', init: { title: 'Wedding Day Timeline', description: 'Schedule of key moments', items: [{ time: "01:30 PM", label: "Preparation & Gown-up Prep", details: "Loves & Sponsors get ready" }, { time: "03:30 PM", label: "Ceremony Proper Processional", details: "Exchange of vows and rings" }] } },
                    { type: 'giftRegistry', label: 'Cash Gift Registry', desc: 'Monetary gifts methods list & upload QR codes', init: { title: 'Cash Gift Registry', description: 'Your presence is a present enough, but if you wish to gift us...', methods: [{ type: 'gcash', name: 'GCash', accountName: 'John Doe', accountNumber: '09171234567', qrImage: '' }] } },
                    { type: 'physicalGiftRegistry', label: 'Gift Registry', desc: 'Sleek list of physical gifts guests can purchase', init: { title: 'Gift Registry', description: 'Should you wish to bless us with a physical gift, here are some items we would greatly appreciate.', items: [{ id: 'fg-1', name: 'Dyson V11 Vacuum', description: 'To keep our home tidy.', image: '', quantity: 1, priority: 'High' }] } },
                     { type: 'weddingHashtag', label: 'Wedding Hashtag', desc: 'Featured social media tag banner', init: { hashtag: '#JoyAndJoe2026', subtext: 'Tag your photos and videos' } },
                    { type: 'travelGuide', label: 'Travel & Hotels Guide', desc: 'Nearby hotels and guides directory list', init: { title: 'Travel & Staying Guide', description: 'Hotel choices and details directory', items: [{ type: 'hotel', name: 'Serenity Springs Hotel', description: '5-star accommodation offering discounts for wedding invitation slots', link: '' }] } },
                    { type: 'contactInfo', label: 'Contact Support Info', desc: 'Coordinator phones and helplines listing', init: { title: 'Contact Support Help', subtitle: 'If you have any questions or concerns', items: [{ name: 'Maria Liaison Coordinator', role: 'Chief Coordinator Lead Liaison', phone: '+63 917 987 6543' }] } },
                    { type: 'announcements', label: 'Live Announcements Log', desc: 'Realtime text bulletins stream of updates', init: { title: 'Announcements Bulletin', description: 'Live wedding day details tracking updates', items: [{ date: 'Wedding Day Reminder', text: 'Ceremony starts sharp at 3:30 PM. See you there!' }] } },
                    { type: 'transportation', label: 'Route & Parking Info', desc: 'Shuttle routes and parking lots instructions', init: { title: 'Transportation & Parking Guide', parkingInfo: 'Complimentary private parking available inside the resort compound.', shuttleInfo: 'Free shuttle buses commute every 15 mins from church to reception.' } },
                    { type: 'customMonogram', label: 'Animated Monogram', desc: 'Stylized monogram graphics logo element', init: { initials: 'J & J', date: 'June 16, 2026', animationStyle: 'pulse-slow' } },
                   { type: 'whatToWear', label: 'Wedding Attire Swatch', desc: 'Sponsors & Guests column guidelines', init: { title: 'What to Wear', description: 'Attire Guidelines', sponsorData: { title: 'Sponsors', text: '', colors: '#E5E4E2:Champagne,#818589:Slate,#1A1110:Onyx' }, guestData: { title: 'Guests', text: '', colors: '#F5F5DC:Beige,#704214:Sepia,#FDFCFB:Pearl' } } }
                 ].map(option => (
                   <button 
                     key={option.type} 
                     type="button"
                     onClick={() => {
                       if (isBlockLimitReached) { onUpgradeClick?.(); setIsAddBlockModalOpen(false); return; }
                       onChange({ ...section, blocks: [...(section.blocks || []), { id: 'b-' + Date.now(), type: option.type, ...(option.init || {}) }] });
                       setIsAddBlockModalOpen(false);
                     }} 
                     className="p-3 text-left border border-slate-200 hover:border-slate-800 rounded-xl hover:bg-slate-50 transition flex flex-col gap-0.5 group cursor-pointer"
                   >
                     <span className="text-xs font-bold text-slate-800 group-hover:text-slate-950 flex items-center gap-1.5">
                       ✦ {option.label}
                     </span>
                     <span className="text-[10px] text-slate-450 leading-snug">{option.desc}</span>
                   </button>
                 ))}
               </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Editing individual item popup Modal */}
      <AnimatePresence>
        {editingItem && localItem && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setEditingItem(null)} className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" />
            <motion.div 
              initial={{ opacity: 0, y: 15 }} 
              animate={{ opacity: 1, y: 0 }} 
              exit={{ opacity: 0, y: 15 }} 
              className={`bg-white p-6 ${
                section.blocks[editingItem.blockIndex].type === 'carousel' ? 'max-w-3xl' : 'max-w-sm'
              } w-full relative z-[310] rounded-2xl shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto font-sans`}
            >
              <div className="flex justify-between items-center mb-2">
                <h3 className="font-serif text-lg font-bold text-slate-850">
                  {section.blocks[editingItem.blockIndex].type === 'carousel' ? 'Carousel Slide Details' : 'Member Details'}
                </h3>
                <button type="button" onClick={() => setEditingItem(null)} className="text-slate-400 hover:text-slate-900"><CloseIcon size={18} /></button>
              </div>

              <div className={`grid grid-cols-1 ${
                section.blocks[editingItem.blockIndex].type === 'carousel' ? 'md:grid-cols-2 gap-6' : 'gap-4'
              }`}>
                {/* Form fields (Left column in Carousel mode, Full width in generic mode) */}
                <div className="space-y-4">
                  <ImageUploadInput 
                    label="Image Asset"
                    value={localItem.image}
                    onChange={(url: string) => setLocalItem({...localItem, image: url})}
                    mediaLibrary={mediaLibrary}
                    onMediaLibraryUpdate={onMediaLibraryUpdate}
                    onDeleteImage={onMediaLibraryDelete}
                    cloudinaryCloudName={cloudinaryCloudName}
                    cloudinaryUploadPreset={cloudinaryUploadPreset}
                  />
                  
                  {section.blocks[editingItem.blockIndex].type !== 'carousel' && (
                    <div className="space-y-1.5">
                      <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Title Name</label>
                      <input 
                        className="w-full border p-2.5 text-xs bg-slate-50/50 hover:bg-white focus:bg-white hover:border-slate-300 focus:border-slate-950 outline-none transition rounded-xl" 
                        placeholder="Full Name" 
                        value={localItem.name || ''} 
                        onChange={e => setLocalItem({...localItem, name: e.target.value})} 
                      />
                    </div>
                  )}

                  {section.blocks[editingItem.blockIndex].type === 'entourage' && (
                     <>
                        <div className="space-y-1.5">
                          <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Page Category Group</label>
                          <select 
                            className="w-full border p-2.5 text-xs bg-slate-50/50 hover:bg-white focus:bg-white focus:border-slate-950 outline-none transition-all rounded-xl cursor-pointer"
                            value={localItem.category || ''}
                            onChange={e => {
                              const cat = e.target.value;
                              const roles = CATEGORY_ROLE_MAP[cat] || [];
                              setLocalItem({...localItem, category: cat, role: roles[0] || ''});
                            }}
                          >
                            <option value="">Choose Wedding Group...</option>
                            {CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Sponsor Role</label>
                          <select 
                            className="w-full border p-2.5 text-xs bg-slate-50/50 hover:bg-white focus:bg-white focus:border-slate-950 outline-none transition-all rounded-xl cursor-pointer disabled:opacity-50"
                            value={localItem.role || ''}
                            onChange={e => setLocalItem({...localItem, role: e.target.value})}
                            disabled={!localItem.category}
                          >
                            <option value="">Choose Designated Role...</option>
                            {(CATEGORY_ROLE_MAP[localItem.category] || []).map(r => <option key={r} value={r}>{r}</option>)}
                          </select>
                        </div>
                     </>
                  )}

                  {section.blocks[editingItem.blockIndex].type === 'carousel' && (
                    <div className="space-y-1.5">
                      <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Image Slide Caption</label>
                      <input 
                        className="w-full border p-2.5 text-xs bg-slate-50/50 hover:bg-white focus:bg-white outline-none rounded-xl" 
                        placeholder="E.g., Walking along the beach..." 
                        value={localItem.role || localItem.name || ''} 
                        onChange={e => setLocalItem({...localItem, name: e.target.value, role: e.target.value})} 
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block">Short Narrative Bio / Story</label>
                    <textarea 
                      className="w-full border p-2.5 text-xs min-h-[80px] bg-slate-50/50 hover:bg-white focus:bg-white outline-none transition-colors rounded-xl" 
                      placeholder="Tell something lovely about this moment o person..." 
                      value={localItem.description || ''} 
                      onChange={e => setLocalItem({...localItem, description: e.target.value})} 
                    />
                  </div>

                  <div className="flex gap-2 pt-2">
                    <Button variant="outline" onClick={() => setEditingItem(null)} className="flex-1 rounded-xl text-xs h-10">Discard</Button>
                    <Button onClick={saveEditedItem} className="flex-1 bg-slate-950 hover:bg-slate-900 transition rounded-xl text-xs text-white h-10">Save Item</Button>
                  </div>
                </div>

                {/* Sample visual output preview (Right column, Carousel only) */}
                {section.blocks[editingItem.blockIndex].type === 'carousel' && (
                  <div className="space-y-3">
                    <span className="text-[10px] uppercase tracking-widest text-slate-400 font-extrabold block">✦ Live Carousel Slide Preview</span>
                    
                    <div className="border border-slate-150 rounded-2xl overflow-hidden aspect-[3/4] relative bg-slate-950 shadow-md group/preview select-none">
                      {localItem.image ? (
                        <img 
                          src={localItem.image} 
                          alt={localItem.name || "Preview Slide"} 
                          className="w-full h-full object-cover transition-transform duration-700 scale-100 md:group-hover/preview:scale-[1.08]"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-slate-500 p-6 text-center space-y-2">
                          <span className="text-xl">🖼️</span>
                          <p className="text-xs font-semibold">Image Asset Placeholder</p>
                          <p className="text-[10px] text-slate-600">Upload or select an image to live-view your slide mockup here</p>
                        </div>
                      )}

                      {/* Visual info card overlay matching custom site rendering */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-transparent flex flex-col justify-end p-6 text-left">
                        <div className="transform transition-all duration-500 translate-y-0 md:group-hover/preview:-translate-y-20">
                          <div className="space-y-1">
                            <h4 className="font-serif text-xl text-white leading-tight tracking-tight">
                              {localItem.name || "Slide Caption Heading"}
                            </h4>
                            <p className="text-[9px] uppercase tracking-[0.2em] font-black text-amber-500">
                              OUR GALLERY
                            </p>
                          </div>
                          
                          <div className="absolute top-full left-0 w-full pt-3 transition-opacity duration-300 transform translate-y-0 opacity-100 md:opacity-0 md:group-hover/preview:opacity-100">
                            <p className="text-xs text-white/80 line-clamp-4 leading-relaxed font-normal">
                              {localItem.description || "Write your narrative bio or memory story descriptions on the left to watch them appear here."}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                    
                    <p className="text-[10px] text-slate-400 text-center italic">Hover in preview above to preview description reveal effect</p>
                  </div>
                )}
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}

export function GiftClaimManager({ weddingId, blockItems }: { weddingId: string; blockItems: any[] }) {
  const [claims, setClaims] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!weddingId) return;

    const q = query(collection(db, 'gift_claims'), where('weddingId', '==', weddingId));
    const unsub = onSnapshot(q, (snapshot) => {
      const list = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setClaims(list);
      setLoading(false);
    }, (error) => {
      console.error("Error reading gift claims:", error);
      try {
        handleFirestoreError(error, OperationType.GET, 'gift_claims');
      } catch (err) {
        // Fallback if permission error
      }
    });

    return () => unsub();
  }, [weddingId]);

  const handleDeleteClaim = async (claimId: string) => {
    try {
      await deleteDoc(doc(db, 'gift_claims', claimId));
    } catch (error) {
      console.error("Error deleting claim:", error);
      handleFirestoreError(error, OperationType.DELETE, `gift_claims/${claimId}`);
    }
  };

  const getGiftName = (itemId: string) => {
    const matched = blockItems.find(i => i.id === itemId);
    return matched ? matched.name : 'Unknown Item';
  };

  if (loading) {
    return <p className="text-[11px] text-slate-400 italic">Loading purchase tracker...</p>;
  }

  if (claims.length === 0) {
    return (
      <div className="bg-slate-50 border border-dashed border-slate-200 p-4 rounded-xl text-center">
        <p className="text-xs text-slate-400 italic">No physical gifts have been claimed by guests yet.</p>
      </div>
    );
  }

  return (
    <div className="bg-slate-50 border border-slate-200/60 rounded-xl overflow-hidden text-xs">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-slate-100 text-slate-500 font-bold border-b border-slate-200">
            <th className="p-2 py-1.5 font-semibold text-[10px] uppercase">Gift Item</th>
            <th className="p-2 py-1.5 font-semibold text-[10px] uppercase">Purchaser Name</th>
            <th className="p-2 py-1.5 font-semibold text-[10px] uppercase text-center">Qty</th>
            <th className="p-2 py-1.5 font-semibold text-[10px] uppercase text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {claims.map((claim) => (
            <tr key={claim.id} className="border-b border-slate-100 hover:bg-white/50 transition-colors">
              <td className="p-2 font-semibold text-slate-800 truncate max-w-[120px]" title={getGiftName(claim.itemId)}>
                {getGiftName(claim.itemId)}
              </td>
              <td className="p-2 text-slate-600 font-medium italic truncate max-w-[100px]" title={claim.purchaserName}>
                {claim.purchaserName}
              </td>
              <td className="p-2 text-slate-600 text-center font-mono">
                {claim.quantity || 1}
              </td>
              <td className="p-2 text-right">
                <button
                  type="button"
                  onClick={() => handleDeleteClaim(claim.id)}
                  className="text-[10px] font-bold text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 px-2 py-0.5 rounded transition-colors"
                  title="Remove claim and make item available again"
                >
                  Reset Claim
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
