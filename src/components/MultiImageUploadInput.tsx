import React, { useState, useRef, useEffect } from 'react';
import { UploadCloud, Loader2, X, ArrowLeft, ArrowRight, Image as ImageIcon, GripVertical } from 'lucide-react';
import { ImageLibraryModal } from './ImageLibraryModal';
import { useSettings } from '../lib/settings';
import { useDeveloperSettings } from '../lib/developerSettings';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage, db } from '../lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';

// Drag and drop imports matching SortableGrid
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  defaultDropAnimationSideEffects,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface Props {
  label: string;
  urls: string[];
  onChange: (urls: string[]) => void;
  mediaLibrary?: string[];
  onMediaLibraryUpdate?: (url: string) => void;
  onDeleteImage?: (url: string) => Promise<void>;
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
}

interface SortableImageItemProps {
  key?: React.Key;
  id: string;
  url: string;
  index: number;
  totalCount: number;
  onRemove: () => void;
  onMoveLeft: () => void;
  onMoveRight: () => void;
}

// Draggable Image item component inside the sortable context
function SortableImageItem({
  id,
  url,
  index,
  totalCount,
  onRemove,
  onMoveLeft,
  onMoveRight,
}: SortableImageItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    over,
  } = useSortable({ id });

  const isActiveDropTarget = over && over.id === id && !isDragging;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
  };

  return (
    <div 
      ref={setNodeRef} 
      style={style}
      className={`group/item relative bg-white p-2.5 rounded-2xl border flex flex-col gap-2 transition-all duration-200 ${
        isDragging 
          ? 'opacity-0 scale-95' 
          : isActiveDropTarget 
            ? 'border-orange-500 ring-2 ring-orange-200 scale-105 z-10'
            : 'border-slate-200/85 hover:border-slate-300 shadow-xs hover:shadow-md'
      }`}
    >
      {/* Drag Handle Icon - Appears on hover */}
      <div 
        {...attributes} 
        {...listeners} 
        className="absolute top-1.5 left-1.5 p-1 text-slate-400 hover:text-slate-700 bg-white/90 rounded-lg shadow-2xs border border-slate-200/50 cursor-grab active:cursor-grabbing z-30 opacity-0 group-hover/item:opacity-100 transition-opacity"
        title="Drag to reorder"
      >
        <GripVertical className="w-3.5 h-3.5" />
      </div>

      <div className="relative aspect-video rounded-xl bg-slate-100 overflow-hidden border border-slate-200/60">
        <img 
          src={url} 
          alt={`Gallery ${index}`} 
          className="w-full h-full object-cover select-none pointer-events-none" 
          referrerPolicy="no-referrer" 
        />
        
        {/* Delete button overlay - Always accessible, elevated */}
        <div className="absolute top-1.5 right-1.5 flex gap-1.5 z-20">
          <button 
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRemove();
            }}
            className="p-1.5 bg-white/95 backdrop-blur-xs text-red-500 hover:text-red-700 rounded-lg shadow-xs border border-slate-200/50 hover:bg-red-50 transition-colors cursor-pointer"
            title="Remove image"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Accessibility Move controls on hover */}
        <div className="absolute bottom-1.5 left-1.5 flex gap-1 z-20 opacity-0 group-hover/item:opacity-100 transition-opacity">
          {index > 0 && (
            <button 
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onMoveLeft();
              }}
              className="p-1 bg-white/95 backdrop-blur-xs text-slate-600 hover:text-slate-900 rounded-md shadow-2xs border border-slate-200/50 hover:bg-slate-50 transition-colors cursor-pointer"
              title="Move left"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
          {index < totalCount - 1 && (
            <button 
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onMoveRight();
              }}
              className="p-1 bg-white/95 backdrop-blur-xs text-slate-600 hover:text-slate-900 rounded-md shadow-2xs border border-slate-200/50 hover:bg-slate-50 transition-colors cursor-pointer"
              title="Move right"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
      
      <div className="px-1 py-0.5 select-none">
        <p className="text-[11px] font-bold text-slate-800 truncate">Image {index + 1}</p>
        <p className="text-[9px] text-emerald-600 font-bold flex items-center gap-1 mt-0.5">
          <span className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>Active</span>
        </p>
      </div>
    </div>
  );
}

// Drag Overlay element shown during drag action
function ImageOverlay({ url, index }: { url: string; index: number }) {
  return (
    <div className="relative bg-white p-2.5 rounded-2xl border border-orange-200 shadow-xl ring-2 ring-orange-100 opacity-90 scale-105 flex flex-col gap-2">
      <div className="relative aspect-video rounded-xl bg-slate-100 overflow-hidden border border-slate-200/60">
        <img 
          src={url} 
          alt="Gallery dragging" 
          className="w-full h-full object-cover select-none pointer-events-none" 
          referrerPolicy="no-referrer" 
        />
      </div>
      <div className="px-1 py-0.5 select-none">
        <p className="text-[11px] font-bold text-slate-800 truncate">Image {index + 1}</p>
        <p className="text-[9px] text-emerald-650 font-bold flex items-center gap-1 mt-0.5">
          <span className="w-1 h-1 rounded-full bg-orange-500 animate-pulse"></span>
          <span>Sorting...</span>
        </p>
      </div>
    </div>
  );
}

export function MultiImageUploadInput({ 
  label, 
  urls, 
  onChange, 
  mediaLibrary = [], 
  onMediaLibraryUpdate, 
  onDeleteImage, 
  cloudinaryCloudName, 
  cloudinaryUploadPreset 
}: Props) {
  const [uploading, setUploading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { settings } = useSettings();
  const { developerSettings } = useDeveloperSettings();

  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const uploadImage = async (file: File): Promise<string> => {
    let url = "";

    const isPlaceholderValue = (val?: string) => {
      if (!val) return true;
      const lower = val.toLowerCase().trim();
      return lower === "" || lower.includes("your-") || lower.includes("placeholder") || lower.includes("upload_preset") || lower.includes("cloud_name");
    };

    const uploadToFirebase = async (f: File): Promise<string> => {
      console.log(`[MultiImageUpload] Attempting Firebase Storage upload for: ${f.name}`);
      try {
        const cleanFileName = f.name.replace(/[^a-zA-Z0-9.]/g, '');
        const storagePath = `uploads/${Date.now()}_${cleanFileName}`;
        const fileRef = ref(storage, storagePath);
        
        console.log(`[MultiImageUpload] Firebase Storage target path: ${storagePath}`);
        await uploadBytes(fileRef, f);
        
        const downloadUrl = await getDownloadURL(fileRef);
        console.log(`[MultiImageUpload] Firebase Storage upload success: ${downloadUrl}`);

        if (onMediaLibraryUpdate && downloadUrl) {
          onMediaLibraryUpdate(downloadUrl);
        }
        return downloadUrl;
      } catch (err: any) {
        console.error(`[MultiImageUpload] Firebase Storage error:`, err);
        if (err.message?.includes('unauthorized') || err.code === 'storage/unauthorized') {
          throw new Error("Firebase Storage unauthorized. Please check your Firebase Storage Rules in the console.");
        }
        throw new Error("Firebase Storage upload failed: " + (err.message || String(err)));
      }
    };

    // 1. Try Cloudinary First (If Configured)
    const getCloudinaryConfig = () => {
      const candidates = [
        { name: 'Props', cloud: cloudinaryCloudName, preset: cloudinaryUploadPreset },
        { name: 'Developer Global', cloud: developerSettings?.cloudinaryCloudName, preset: developerSettings?.cloudinaryUploadPreset },
        { name: 'Site Settings', cloud: settings?.cloudinaryCloudName, preset: settings?.cloudinaryUploadPreset },
        { name: 'Env Variables', cloud: import.meta.env.VITE_CLOUDINARY_CLOUD_NAME, preset: import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET }
      ];

      for (const candidate of candidates) {
        if (candidate.cloud && candidate.preset && !isPlaceholderValue(candidate.cloud) && !isPlaceholderValue(candidate.preset)) {
          console.log(`[MultiImageUpload] Using Cloudinary Config from ${candidate.name}:`, candidate.cloud);
          return { cloudName: candidate.cloud, uploadPreset: candidate.preset };
        }
      }
      return null;
    };

    const config = getCloudinaryConfig();

    if (config) {
      const { cloudName, uploadPreset } = config;
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('upload_preset', uploadPreset);

        let cleanCloudName = String(cloudName || '').trim();
        const cleanPreset = String(uploadPreset || '').trim();

        if (cleanCloudName.includes('api.cloudinary.com')) {
          const parts = cleanCloudName.split('/');
          const v11Index = parts.indexOf('v1_1');
          if (v11Index !== -1 && parts[v11Index + 1]) {
            cleanCloudName = parts[v11Index + 1];
          }
        }

        const uploadUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cleanCloudName)}/image/upload`;
        console.log(`[MultiImageUpload] Attempting Cloudinary upload to: ${uploadUrl} using preset: ${cleanPreset}`);

        const response = await fetch(uploadUrl, {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          const errorMessage = errorData.error?.message || `HTTP ${response.status} Error`;
          console.error(`[MultiImageUpload] Cloudinary returned error:`, errorMessage);
          
          if (errorMessage.includes("Unknown API key") || errorMessage.includes("Upload preset") || errorMessage.includes("not found") || response.status === 404) {
            console.warn("[MultiImageUpload] Cloudinary configuration error, falling back to Firebase Storage:", errorMessage);
            return await uploadToFirebase(file);
          }
          
          throw new Error(errorMessage);
        }

        const data = await response.json();
        url = data.secure_url;
        console.log(`[MultiImageUpload] Cloudinary upload success:`, url);
        
        if (onMediaLibraryUpdate && url) {
          onMediaLibraryUpdate(url);
        }
        return url;
      } catch (err: any) {
        console.warn("[MultiImageUpload] Cloudinary upload error/network issue, falling back to Firebase Storage:", err.message || err);
        try {
          return await uploadToFirebase(file);
        } catch (firebaseErr: any) {
          const finalError = `Upload failed completely.
Cloudinary error: ${err.message || 'Network (Failed to fetch)'}. 
Firebase error: ${firebaseErr.message}.

TIPS:
1. Ensure your Cloudinary Cloud Name and Upload Preset are correct.
2. Ensure your Cloudinary Upload Preset is set to "Unsigned".
3. Check your internet connection.`;
          alert(finalError);
          throw new Error(finalError);
        }
      }
    } else {
      console.log("[MultiImageUpload] No valid Cloudinary configuration found. Using Firebase Storage.");
      return await uploadToFirebase(file);
    }
  };

  const handleSelectFromLibrary = (selected: string | string[]) => {
    if (Array.isArray(selected)) {
      onChange([...urls, ...selected]);
    } else {
      onChange([...urls, selected]);
    }
  };

  const removeUrl = (index: number) => {
    const newUrls = [...urls];
    newUrls.splice(index, 1);
    onChange(newUrls);
  };

  const moveLeft = (index: number) => {
    if (index === 0) return;
    const newUrls = [...urls];
    const temp = newUrls[index];
    newUrls[index] = newUrls[index - 1];
    newUrls[index - 1] = temp;
    onChange(newUrls);
  };

  const moveRight = (index: number) => {
    if (index === urls.length - 1) return;
    const newUrls = [...urls];
    const temp = newUrls[index];
    newUrls[index] = newUrls[index + 1];
    newUrls[index + 1] = temp;
    onChange(newUrls);
  };

  // Build the list of stable items for dnd-kit
  const items = urls.map((url, index) => {
    const urlStr = typeof url === 'string' ? url : '';
    // Stable unique ID
    const cleanUrl = urlStr.replace(/[^a-zA-Z0-9]/g, '-');
    const stableId = cleanUrl ? `${cleanUrl}-${index}` : `img-${index}`;
    return { id: stableId, url: urlStr };
  });

  const handleDragStart = (event: any) => {
    setActiveId(event.active.id);
  };

  const handleDragEnd = (event: any) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = items.findIndex((item) => item.id === active.id);
      const newIndex = items.findIndex((item) => item.id === over.id);
      
      const newUrls = arrayMove(urls, oldIndex, newIndex);
      onChange(newUrls);
    }

    setActiveId(null);
  };

  const activeItem = activeId ? items.find((item) => item.id === activeId) : null;

  return (
    <div className="space-y-4">
      <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">{label}</label>

      <div className="space-y-3">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={items.map((it) => it.id)} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {items.map((item, index) => (
                <SortableImageItem
                  key={item.id}
                  id={item.id}
                  url={item.url}
                  index={index}
                  totalCount={urls.length}
                  onRemove={() => removeUrl(index)}
                  onMoveLeft={() => moveLeft(index)}
                  onMoveRight={() => moveRight(index)}
                />
              ))}
            </div>
          </SortableContext>

          <DragOverlay dropAnimation={{
            sideEffects: defaultDropAnimationSideEffects({
              styles: {
                active: {
                  opacity: '0.3',
                },
              },
            }),
          }}>
            {activeId && activeItem ? (
              <ImageOverlay 
                url={activeItem.url} 
                index={items.findIndex((it) => it.id === activeId)} 
              />
            ) : null}
          </DragOverlay>
        </DndContext>
        
        {urls.length === 0 && (
          <div className="text-sm text-slate-500 italic p-4 bg-slate-50 rounded border border-slate-100/50 flex justify-center">
            No images in gallery. Upload some to get started.
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 mt-2">
        <button 
          onClick={() => setIsModalOpen(true)}
          className="bg-slate-100 hover:bg-slate-200 text-slate-600 px-4 py-2 rounded-sm text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors shrink-0 cursor-pointer"
        >
          <ImageIcon size={14} /> Library
        </button>
      </div>

      <ImageLibraryModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        mediaLibrary={(() => {
          const combined = [...mediaLibrary];
          if (developerSettings.mediaLibraryEnabled && developerSettings.mediaLibrary) {
            developerSettings.mediaLibrary.forEach(url => {
              if (!combined.includes(url)) combined.push(url);
            });
          }
          return combined;
        })()}
        onSelect={handleSelectFromLibrary}
        onUpload={uploadImage}
        multiSelect={true}
        onDelete={onDeleteImage}
      />
    </div>
  );
}
