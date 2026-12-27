import React, { useState, useEffect } from 'react';
import { UploadCloud, Loader2, Image as ImageIcon } from 'lucide-react';
import { ImageLibraryModal } from './ImageLibraryModal';
import { useSettings } from '../lib/settings';
import { useDeveloperSettings } from '../lib/developerSettings';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage, db } from '../lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';

interface Props {
  label: string;
  value: string;
  onChange: (url: string) => void;
  mediaLibrary?: string[];
  onMediaLibraryUpdate?: (url: string) => void;
  onDeleteImage?: (url: string) => Promise<void>;
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
  onlyUpload?: boolean;
  isLocked?: boolean;
  onUpgradeClick?: () => void;
}

export function ImageUploadInput({ 
  label, 
  value, 
  onChange, 
  mediaLibrary = [], 
  onMediaLibraryUpdate, 
  onDeleteImage, 
  cloudinaryCloudName, 
  cloudinaryUploadPreset,
  onlyUpload = false,
  isLocked = false,
  onUpgradeClick
}: Props) {
  const [uploading, setUploading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { settings } = useSettings();
  const { developerSettings } = useDeveloperSettings();

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const uploadImage = async (file: File): Promise<string> => {
    let url = "";

    const isPlaceholderValue = (val?: string) => {
      if (!val) return true;
      const lower = val.toLowerCase().trim();
      return lower === "" || lower.includes("your-") || lower.includes("placeholder") || lower.includes("upload_preset") || lower.includes("cloud_name");
    };

    const uploadToFirebase = async (f: File): Promise<string> => {
      console.log(`[ImageUpload] Attempting Firebase Storage upload for: ${f.name}`);
      try {
        const cleanFileName = f.name.replace(/[^a-zA-Z0-9.]/g, '');
        const storagePath = `uploads/${Date.now()}_${cleanFileName}`;
        const fileRef = ref(storage, storagePath);
        
        console.log(`[ImageUpload] Firebase Storage target path: ${storagePath}`);
        await uploadBytes(fileRef, f);
        
        const downloadUrl = await getDownloadURL(fileRef);
        console.log(`[ImageUpload] Firebase Storage upload success: ${downloadUrl}`);
        
        if (onMediaLibraryUpdate && downloadUrl) {
          onMediaLibraryUpdate(downloadUrl);
        }
        return downloadUrl;
      } catch (err: any) {
        console.error(`[ImageUpload] Firebase Storage error:`, err);
        if (err.message?.includes('unauthorized') || err.code === 'storage/unauthorized') {
          throw new Error("Firebase Storage unauthorized. Please check your Firebase Storage Rules in the console.");
        }
        throw new Error("Firebase Storage upload failed: " + (err.message || String(err)));
      }
    };

    // 1. Try Cloudinary First (If Configured)
    // Priority: Props > Global Settings (merged in developerSettings) > Site Settings > Env
    const getCloudinaryConfig = () => {
      const candidates = [
        { name: 'Props', cloud: cloudinaryCloudName, preset: cloudinaryUploadPreset },
        { name: 'Developer Global', cloud: developerSettings?.cloudinaryCloudName, preset: developerSettings?.cloudinaryUploadPreset },
        { name: 'Site Settings', cloud: settings?.cloudinaryCloudName, preset: settings?.cloudinaryUploadPreset },
        { name: 'Env Variables', cloud: import.meta.env.VITE_CLOUDINARY_CLOUD_NAME, preset: import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET }
      ];

      for (const candidate of candidates) {
        if (candidate.cloud && candidate.preset && !isPlaceholderValue(candidate.cloud) && !isPlaceholderValue(candidate.preset)) {
          console.log(`[ImageUpload] Using Cloudinary Config from ${candidate.name}:`, candidate.cloud);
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
        
        // If they pasted a full URL, try to extract the cloud name from it
        // Format: https://api.cloudinary.com/v1_1/CLOUD_NAME/image/upload
        if (cleanCloudName.includes('api.cloudinary.com')) {
          const parts = cleanCloudName.split('/');
          const v11Index = parts.indexOf('v1_1');
          if (v11Index !== -1 && parts[v11Index + 1]) {
            cleanCloudName = parts[v11Index + 1];
          }
        }
        
        const uploadUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cleanCloudName)}/image/upload`;
        console.log(`[ImageUpload] Attempting Cloudinary upload to: ${uploadUrl} using preset: ${cleanPreset}`);

        const response = await fetch(uploadUrl, {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          const errorMessage = errorData.error?.message || `HTTP ${response.status} Error`;
          console.error(`[ImageUpload] Cloudinary returned error:`, errorMessage);
          
          if (errorMessage.includes("Unknown API key") || errorMessage.includes("Upload preset") || errorMessage.includes("not found") || response.status === 404) {
            console.warn("[ImageUpload] Cloudinary configuration error, falling back to Firebase Storage:", errorMessage);
            return await uploadToFirebase(file);
          }
          
          throw new Error(errorMessage);
        }

        const data = await response.json();
        url = data.secure_url;
        console.log(`[ImageUpload] Cloudinary upload success:`, url);
        
        if (onMediaLibraryUpdate && url) {
          onMediaLibraryUpdate(url);
        }
        return url;
      } catch (err: any) {
        // If it's a network error (Failed to fetch) or any other issue, try Firebase fallback
        console.warn("[ImageUpload] Cloudinary upload error/network issue, falling back to Firebase Storage:", err.message || err);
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
      // 2. Fallback to Firebase Storage (Default)
      console.log("[ImageUpload] No valid Cloudinary configuration found. Using Firebase Storage.");
      return await uploadToFirebase(file);
    }
  };

  const handleUploadClick = () => {
    if (isLocked) {
      onUpgradeClick?.();
      return;
    }
    setIsModalOpen(true);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isLocked) {
      onUpgradeClick?.();
      return;
    }
    let url = e.target.value.trim();
    
    // Automatically convert Unsplash photo page links to usable direct image links
    // Format: https://unsplash.com/photos/XYZ or https://unsplash.com/photos/slug-XYZ
    const unsplashRegex = /unsplash\.com\/photos\/([a-zA-Z0-9_-]+)/;
    const unsplashMatch = url.match(unsplashRegex);
    if (unsplashMatch && unsplashMatch[1]) {
      const fullId = unsplashMatch[1];
      // If it's a slug like 'a-cake-ID', we try to get the ID (last part)
      const id = fullId.includes('-') ? fullId.split('-').pop() : fullId;
      
      if (id && id.length >= 5) {
        url = `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=80`;
      }
    }

    // Optimize direct Unsplash image links if they have huge dimensions
    if (url.includes('images.unsplash.com')) {
      if (url.includes('w=')) {
        url = url.replace(/w=\d+/, 'w=1200');
      } else {
        url += (url.includes('?') ? '&' : '?') + 'w=1200&q=80&auto=format';
      }
    }

    // Automatically convert Google Drive share links to raw image links
    const driveRegex = /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/;
    const driveMatch = url.match(driveRegex);
    if (driveMatch && driveMatch[1]) {
      url = `https://drive.google.com/uc?export=view&id=${driveMatch[1]}`;
    }

    // Automatically convert standard Imgur page links (imgur.com/XYZ) to direct image links (i.imgur.com/XYZ.jpg)
    // Only target base alphanumeric imgur ids, not gallery/user pages
    const imgurRegex = /^https?:\/\/imgur\.com\/([a-zA-Z0-9]{5,7})$/i;
    const imgurMatch = url.match(imgurRegex);
    if (imgurMatch && imgurMatch[1]) {
      url = `https://i.imgur.com/${imgurMatch[1]}.jpg`;
    }

    // Automatically convert Dropbox links to raw instead of rendering site viewer
    if (url.includes('dropbox.com') && url.includes('dl=0')) {
      url = url.replace('dl=0', 'raw=1');
    }
    
    onChange(url);
  };

  if (onlyUpload) {
    return (
      <div className="space-y-2">
        <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block mb-1">{label}</label>
        <input 
          type="file" 
          ref={fileInputRef} 
          className="hidden" 
          accept="image/*" 
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setUploading(true);
            try {
              const url = await uploadImage(file);
              onChange(url);
            } catch (err: any) {
              console.error('[ImageUpload] Failed to upload image:', err);
              // alert is handled inside uploadImage
            } finally {
              setUploading(false);
            }
          }}
        />
        
        <div className="flex flex-col gap-3">
          {value ? (
            <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 relative flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-slate-200">
                  <img src={value} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-800">Screenshot Uploaded</p>
                  <p className="text-[10px] text-slate-400 font-medium">Reference Image Active</p>
                </div>
              </div>
              
              <button
                type="button"
                onClick={() => onChange('')}
                className="text-xs text-red-500 hover:text-red-700 bg-transparent border-none font-bold uppercase tracking-wider cursor-pointer"
              >
                Remove
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-24 border-2 border-dashed border-slate-200 rounded-lg hover:border-orange-400 transition-colors flex flex-col items-center justify-center gap-2 text-slate-500 bg-transparent cursor-pointer"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Uploading Screenshot...</span>
                </>
              ) : (
                <>
                  <UploadCloud className="w-6 h-6 text-slate-400" />
                  <div className="text-center">
                    <span className="text-xs font-bold uppercase tracking-widest text-slate-600 block">Click to upload screenshot</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">JPEG, PNG receipt screenshot</span>
                  </div>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (value) {
    return (
      <div className="space-y-2 animate-in fade-in duration-200">
        <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">{label} {isLocked ? '🔒' : ''}</label>
        
        <div className="border border-slate-200 rounded-2xl p-3.5 bg-slate-50/50 relative flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-slate-200 bg-white shadow-xs">
              <img src={value} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
            </div>
            <div className="overflow-hidden">
              <p className="text-xs font-bold text-slate-800 truncate">{label || 'Image'}</p>
              <p className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Active</span>
                {isLocked && <span className="text-orange-500 font-bold text-[9px] uppercase tracking-wider ml-1">(Locked)</span>}
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-2 shrink-0">
            <button 
              type="button"
              onClick={handleUploadClick}
              className="bg-white hover:bg-slate-50 text-slate-600 px-3 py-2 rounded-xl border border-slate-200/80 text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ImageIcon size={12} /> Library {isLocked ? '🔒' : ''}
            </button>
            <button
              type="button"
              onClick={() => onChange('')}
              className="text-[10px] text-red-500 hover:text-red-700 bg-white hover:bg-red-50/50 px-3 py-2 rounded-xl border border-red-100 font-black uppercase tracking-widest cursor-pointer transition-colors"
            >
              Remove
            </button>
          </div>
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
          onSelect={onChange}
          onUpload={uploadImage}
          onDelete={onDeleteImage}
        />
      </div>
    );
  }

  return (
    <div className="space-y-2 animate-in fade-in duration-200">
      <label className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">{label} {isLocked ? '🔒' : ''}</label>
      <div className="flex gap-4 items-center">
        <input 
          type="text"
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50/20 px-4 py-3 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/5 focus:border-slate-900 transition-all duration-200 text-slate-600"
          value={value || ""}
          onChange={handleTextChange}
          onClick={() => { if (isLocked) onUpgradeClick?.(); }}
          readOnly={isLocked}
          placeholder={isLocked ? "Locked (Premium / Standard plans only)" : "Paste image URL or browse library..."}
        />
        <button 
          onClick={handleUploadClick}
          className="bg-slate-100 hover:bg-slate-200 text-slate-600 px-4 py-3 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors shrink-0 cursor-pointer"
        >
          <ImageIcon size={14} /> Library {isLocked ? '🔒' : ''}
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
        onSelect={onChange}
        onUpload={uploadImage}
        onDelete={onDeleteImage}
      />
    </div>
  );
}
